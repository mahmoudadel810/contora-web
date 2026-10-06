import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { Invitation } from '../../core/models';
import { InviteDialog, type InviteDialogData } from './invite-dialog';

const invitation: Invitation = {
  id: 'i1',
  email: 'max@example.test',
  role: 'admin',
  status: 'pending',
  invitedBy: { id: 'u1', displayName: 'Ada' },
  expiresAt: '2026-10-05T10:00:00.000Z',
  createdAt: '2026-09-28T10:00:00.000Z',
  acceptUrl: 'http://localhost:4300/invitations/accept?token=t',
};

describe('InviteDialog', () => {
  let fixture: ComponentFixture<InviteDialog>;
  let backend: HttpTestingController;
  let closed: unknown[];
  let snacks: string[];

  async function open(data: InviteDialogData | null): Promise<HTMLElement> {
    closed = [];
    snacks = [];
    TestBed.configureTestingModule({
      imports: [InviteDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: (value: unknown) => closed.push(value) } },
        { provide: MatSnackBar, useValue: { open: (message: string) => snacks.push(message) } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(InviteDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };

  afterEach(() => backend.verify());

  it('opens empty for a new invitation', async () => {
    const el = await open(null);
    expect(el.querySelector('h2')?.textContent).toContain('Invite someone');
    expect(el.querySelector('input')?.value).toBe('');
    expect(el.textContent).not.toContain('get their account back');
  });

  it('opens prefilled for a re-invite and closes with the invitation', async () => {
    const el = await open({ email: 'max@example.test', role: 'admin', rejoining: 'Max Member' });
    expect(el.querySelector('h2')?.textContent).toContain('Re-invite Max Member');
    expect(el.querySelector('input')?.value).toBe('max@example.test');
    const role = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatSelectHarness);
    expect(await role.getValueText()).toBe('Admin');
    expect(el.textContent).toContain('get their account back');
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    const request = backend.expectOne('/api/v1/invitations');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'max@example.test', role: 'admin' });
    request.flush(invitation);
    await settle();
    expect(closed).toEqual([invitation]);
  });

  it('stays open and shows the server message when the invitation is refused', async () => {
    const el = await open({ email: 'max@example.test', role: 'member', rejoining: 'Max' });
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    backend
      .expectOne('/api/v1/invitations')
      .flush(
        { code: 'MEMBER_SUSPENDED', message: 'This member is suspended; reactivate them first' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    expect(closed).toEqual([]);
    expect(snacks).toEqual(['This member is suspended; reactivate them first']);
  });

  it('does not send an invalid email', async () => {
    const el = await open({ email: 'not-an-email' });
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await settle();
    backend.expectNone('/api/v1/invitations');
    expect(closed).toEqual([]);
  });
});
