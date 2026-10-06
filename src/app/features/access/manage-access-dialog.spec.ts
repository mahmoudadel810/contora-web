import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import type { GrantView, TargetGrants } from '../../core/api/access.models';
import type { User } from '../../core/models';
import {
  ManageAccess,
  ManageAccessDialog,
  memberOptions,
  type ManageAccessData,
} from './manage-access-dialog';

const at = '2026-09-30T10:00:00.000Z';
const user = (id: string, displayName: string, over: Partial<User> = {}): User => ({
  id,
  email: `${displayName.toLowerCase()}@example.test`,
  displayName,
  role: 'member',
  status: 'active',
  createdAt: at,
  ...over,
});
const grant = (id: string, userId: string, userName: string | null, level: 'view' | 'edit') =>
  ({
    id,
    userId,
    userName,
    targetType: 'folder',
    targetId: 'f2',
    targetName: 'Invoices',
    level,
    createdBy: 'u1',
    createdByName: 'Ada',
    createdAt: at,
    updatedAt: at,
  }) satisfies GrantView;

const members = [
  user('u1', 'Ada', { role: 'admin' }),
  user('u2', 'Max'),
  user('u3', 'Carol', { status: 'suspended' }),
  user('u4', 'Bob'),
  user('u5', 'Dan', { status: 'removed' }),
];

const grants = (direct: GrantView[] = [grant('g1', 'u2', 'Max', 'view')]): TargetGrants => ({
  target: { type: 'folder', id: 'f2', name: 'Invoices' },
  direct,
  inherited: [
    {
      ...grant('g0', 'u4', 'Bob', 'edit'),
      targetId: 'f1',
      targetName: 'Finance',
      from: { type: 'folder', id: 'f1', name: 'Finance' },
    },
  ],
});

describe('memberOptions', () => {
  it('offers active and suspended members without a direct grant, by name, suspended disabled', () => {
    expect(memberOptions(members, [grant('g1', 'u2', 'Max', 'view')])).toEqual([
      { id: 'u4', label: 'Bob (bob@example.test)', disabled: false },
      { id: 'u3', label: 'Carol (carol@example.test) — suspended', disabled: true },
    ]);
  });

  it('never offers admins or removed users', () => {
    expect(memberOptions(members, []).map((o) => o.id)).toEqual(['u4', 'u3', 'u2']);
  });
});

describe('ManageAccessDialog', () => {
  let fixture: ComponentFixture<ManageAccessDialog>;
  let backend: HttpTestingController;
  let snacks: string[];
  const data: ManageAccessData = { targetType: 'folder', targetId: 'f2', name: 'Invoices' };
  const el = () => fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    [...el().querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
    );
  const harness = (label: string) =>
    TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatSelectHarness.with({ selector: `[aria-label="${label}"]` }),
    );
  const harnessInField = async (label: string) => {
    const field = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatFormFieldHarness.with({ floatingLabelText: label }),
    );
    const control = await field.getControl(MatSelectHarness);
    if (!control) throw new Error(`No select labelled ${label}`);
    return control;
  };

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  const loadWith = async (target = grants(), people = members) => {
    backend.expectOne('/api/v1/access/grants?targetType=folder&targetId=f2').flush(target);
    backend.expectOne('/api/v1/members').flush(people);
    await settle();
  };

  const reloadGrants = async (target = grants()) => {
    backend.expectOne('/api/v1/access/grants?targetType=folder&targetId=f2').flush(target);
    await settle();
  };

  beforeEach(() => {
    snacks = [];
    TestBed.configureTestingModule({
      imports: [ManageAccessDialog],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: () => undefined } },
        { provide: MatSnackBar, useValue: { open: (message: string) => snacks.push(message) } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ManageAccessDialog);
    fixture.detectChanges();
  });

  afterEach(() => backend.verify());

  it('lists direct grants with a level and Remove, and inherited ones read-only', async () => {
    await loadWith();
    expect(el().querySelector('h2')?.textContent).toContain('Manage access to Invoices');
    const direct = el().querySelector('[aria-label="People with access"]');
    expect(direct?.textContent).toContain('Max');
    expect(await (await harness('Access level for Max')).getValueText()).toBe('View');
    expect(button('Remove access for Max')).toBeDefined();
    const inherited = el().querySelector('[aria-label="Inherited access"]');
    expect(inherited?.textContent).toContain('Bob');
    expect(inherited?.textContent).toContain('Edit');
    expect(inherited?.textContent).toContain('from Finance');
    expect(inherited?.querySelector('button, mat-select')).toBeNull();
  });

  it('names a grant whose user is gone', async () => {
    await loadWith(grants([grant('g9', 'u9', null, 'edit')]));
    expect(el().querySelector('[aria-label="People with access"]')?.textContent).toContain(
      'Removed user',
    );
    expect(button('Remove access for Removed user')).toBeDefined();
  });

  it('says when no one has direct access', async () => {
    await loadWith(grants([]));
    expect(el().textContent).toContain('No one has been given access here directly.');
  });

  it('offers only grantable members and gives access at the chosen level', async () => {
    await loadWith();
    const member = await harnessInField('Member');
    await member.open();
    const options = await member.getOptions();
    expect(await Promise.all(options.map((o) => o.getText()))).toEqual([
      'Bob (bob@example.test)',
      'Carol (carol@example.test) — suspended',
    ]);
    expect(await options[1].isDisabled()).toBe(true);
    await options[0].click();
    const level = await harnessInField('Access level');
    await level.open();
    await level.clickOptions({ text: 'Edit' });
    button('Give access')?.click();
    const put = backend.expectOne('/api/v1/access/grants');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({
      userId: 'u4',
      targetType: 'folder',
      targetId: 'f2',
      level: 'edit',
    });
    put.flush({ ...grant('g2', 'u4', 'Bob', 'edit'), created: true });
    await settle();
    await reloadGrants();
    expect(snacks).toEqual(['Bob can now edit Invoices']);
    expect(fixture.componentInstance.changed()).toBe(true);
  });

  it('does not give access before a member is chosen', async () => {
    await loadWith();
    expect(button('Give access')?.disabled).toBe(true);
  });

  it('changes a level in place', async () => {
    await loadWith();
    const level = await harness('Access level for Max');
    await level.open();
    await level.clickOptions({ text: 'Edit' });
    const put = backend.expectOne('/api/v1/access/grants');
    expect(put.request.body).toEqual({
      userId: 'u2',
      targetType: 'folder',
      targetId: 'f2',
      level: 'edit',
    });
    put.flush({ ...grant('g1', 'u2', 'Max', 'edit'), created: false });
    await settle();
    await reloadGrants(grants([grant('g1', 'u2', 'Max', 'edit')]));
    expect(snacks).toEqual(['Max can now edit Invoices']);
  });

  it('removes a grant and reports the check-outs still held', async () => {
    await loadWith();
    button('Remove access for Max')?.click();
    const del = backend.expectOne('/api/v1/access/grants/g1');
    expect(del.request.method).toBe('DELETE');
    del.flush({
      heldCheckouts: [
        { id: 'r1', name: 'Invoice ACME-001' },
        { id: 'r2', name: 'Invoice ACME-002' },
      ],
    });
    await settle();
    await reloadGrants(grants([]));
    const held = el().querySelector('[role="status"]');
    expect(held?.textContent?.replace(/\s+/g, ' ')).toContain(
      '2 check-outs still held: Invoice ACME-001, Invoice ACME-002',
    );
    expect(held?.textContent?.replace(/\s+/g, ' ')).toContain('Force release');
    expect([...(held?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))).toEqual([
      '/records/r1',
      '/records/r2',
    ]);
    expect(snacks).toEqual(["Removed Max's access to Invoices"]);
    expect(fixture.componentInstance.changed()).toBe(true);
  });

  it('shows no check-out note when nothing is held, and moves focus to the member picker', async () => {
    await loadWith();
    button('Remove access for Max')?.click();
    backend.expectOne('/api/v1/access/grants/g1').flush({ heldCheckouts: [] });
    await settle();
    await reloadGrants(grants([]));
    expect(el().querySelector('[role="status"]')).toBeNull();
    await settle();
    expect(document.activeElement?.closest('mat-form-field')?.textContent).toContain('Member');
  });

  it('shows the server message and reloads the grants when the grant changed meanwhile', async () => {
    await loadWith();
    const level = await harness('Access level for Max');
    await level.open();
    await level.clickOptions({ text: 'Edit' });
    backend.expectOne('/api/v1/access/grants').flush(
      {
        code: 'GRANT_CHANGED_CONCURRENTLY',
        message: 'This grant was changed meanwhile; reload and try again',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    await reloadGrants();
    backend.expectNone('/api/v1/members');
    expect(snacks).toEqual(['This grant was changed meanwhile; reload and try again']);
    expect(await (await harness('Access level for Max')).getValueText()).toBe('View');
  });

  for (const [code, message] of [
    ['GRANTEE_SUSPENDED', 'This member is suspended; reactivate them first'],
    ['GRANTEE_IS_ADMIN', 'Admins already have access to everything'],
  ] as const) {
    it(`shows the server message and reloads the members on ${code}`, async () => {
      await loadWith();
      const level = await harness('Access level for Max');
      await level.open();
      await level.clickOptions({ text: 'Edit' });
      backend
        .expectOne('/api/v1/access/grants')
        .flush({ code, message }, { status: 409, statusText: 'Conflict' });
      await settle();
      await loadWith();
      expect(snacks).toEqual([message]);
    });
  }

  it('shows the server message on a refused removal and reloads', async () => {
    await loadWith();
    button('Remove access for Max')?.click();
    backend
      .expectOne('/api/v1/access/grants/g1')
      .flush({ code: 'NOT_FOUND', message: 'Grant not found' }, { status: 404, statusText: 'x' });
    await settle();
    await loadWith(grants([]));
    expect(snacks).toEqual(['Grant not found']);
  });

  it('shows the server message for the grant limit without reloading the members', async () => {
    await loadWith();
    const member = await harnessInField('Member');
    await member.open();
    await member.clickOptions({ text: 'Bob (bob@example.test)' });
    button('Give access')?.click();
    backend.expectOne('/api/v1/access/grants').flush(
      {
        code: 'GRANT_LIMIT',
        message: 'A user can hold at most 500 grants; grant a folder above instead',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    await reloadGrants();
    expect(snacks).toEqual(['A user can hold at most 500 grants; grant a folder above instead']);
    expect(fixture.componentInstance.changed()).toBe(false);
  });

  it('unpicks a member who cannot be given access any more, and records no change', async () => {
    await loadWith();
    const member = await harnessInField('Member');
    await member.open();
    await member.clickOptions({ text: 'Bob (bob@example.test)' });
    button('Give access')?.click();
    backend
      .expectOne('/api/v1/access/grants')
      .flush(
        { code: 'GRANTEE_IS_ADMIN', message: 'Admins already have access to everything' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    await loadWith(
      grants(),
      members.map((u) => (u.id === 'u4' ? { ...u, role: 'admin' as const } : u)),
    );
    expect(snacks).toEqual(['Admins already have access to everything']);
    expect(await (await harnessInField('Member')).getValueText()).toBe('');
    expect(button('Give access')?.disabled).toBe(true);
    expect(fixture.componentInstance.changed()).toBe(false);
  });

  it('shows a load failure, and Retry loads again', async () => {
    backend
      .expectOne('/api/v1/access/grants?targetType=folder&targetId=f2')
      .flush({ code: 'NOT_FOUND', message: 'Folder not found' }, { status: 404, statusText: 'x' });
    backend.expectOne('/api/v1/members').flush(members);
    await settle();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load who has access: Folder not found',
    );
    expect(el().querySelector('[aria-label="People with access"]')).toBeNull();
    el().querySelector<HTMLButtonElement>('app-load-state button')?.click();
    await loadWith();
    expect(el().querySelector('[role="alert"]')).toBeNull();
    expect(el().querySelector('[aria-label="People with access"]')?.textContent).toContain('Max');
  });

  it('gives every control an accessible name', async () => {
    await loadWith();
    const selects = [...el().querySelectorAll('mat-select')];
    expect(selects.length).toBe(3);
    for (const select of selects) {
      const named = select.getAttribute('aria-label') || select.getAttribute('aria-labelledby');
      expect(named, select.outerHTML).toBeTruthy();
    }
    for (const control of el().querySelectorAll('button')) {
      const named = control.getAttribute('aria-label') || control.textContent?.trim();
      expect(named, control.outerHTML).toBeTruthy();
    }
  });
});

describe('ManageAccess', () => {
  it('opens the dialog and says whether anything changed', async () => {
    const instance = { changed: () => true };
    const ref: { componentInstance: unknown; afterClosed: () => Observable<undefined> } = {
      componentInstance: instance,
      afterClosed: () => {
        ref.componentInstance = null;
        return of(undefined);
      },
    };
    const open = vi.fn().mockReturnValue(ref);
    TestBed.configureTestingModule({ providers: [{ provide: MatDialog, useValue: { open } }] });
    const data: ManageAccessData = { targetType: 'record', targetId: 'r1', name: 'Invoice' };
    await expect(TestBed.inject(ManageAccess).open(data)).resolves.toBe(true);
    expect(open).toHaveBeenCalledWith(ManageAccessDialog, expect.objectContaining({ data }));
  });
});
