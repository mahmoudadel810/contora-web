import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatSelectChange, type MatSelect } from '@angular/material/select';
import { provideRouter, Router } from '@angular/router';
import { MembersApi } from '../../core/api/admin.api';
import { AuthService } from '../../core/auth/auth.service';
import { SessionStore } from '../../core/auth/session.store';
import type { Invitation, Role, Session, User } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import {
  MembersPage,
  memberActions,
  removeConfirmation,
  roleChangeConfirmation,
  sortMembers,
  statusLabel,
  suspendConfirmation,
} from './members-page';

const max = { id: 'u2', displayName: 'Max Member', role: 'member' } as User;

describe('roleChangeConfirmation', () => {
  it('asks before a promotion and says what admins can do', () => {
    const ask = roleChangeConfirmation(max, 'admin', false);
    expect(ask.title).toBe('Make admin');
    expect(ask.confirmLabel).toBe('Make admin');
    expect(ask.message).toContain('Make Max Member an admin?');
    expect(ask.message).toContain('purge the trash');
    expect(ask.danger).toBeFalsy();
  });

  it('asks before a demotion', () => {
    const ask = roleChangeConfirmation({ ...max, role: 'admin' }, 'member', false);
    expect(ask.title).toBe('Make member');
    expect(ask.message).toBe('Make Max Member a member? They lose admin rights at once.');
    expect(ask.danger).toBe(false);
  });

  it('warns loudly when admins demote themselves', () => {
    const ask = roleChangeConfirmation({ ...max, role: 'admin' }, 'member', true);
    expect(ask.message).toContain('Make yourself a member?');
    expect(ask.message).toContain('another admin must give them back');
    expect(ask.danger).toBe(true);
  });
});

describe('suspendConfirmation', () => {
  it('says the member is cut off at once and their check-outs stay', () => {
    const ask = suspendConfirmation(max);
    expect(ask.title).toBe('Suspend member');
    expect(ask.confirmLabel).toBe('Suspend');
    expect(ask.message).toContain('Suspend Max Member?');
    expect(ask.message).toContain('signed out everywhere at once');
    expect(ask.message).toContain('stay checked out');
    expect(ask.message).toContain('force-release');
    expect(ask.danger).toBe(true);
  });
});

describe('removeConfirmation', () => {
  it('says records stay and they can come back', () => {
    const ask = removeConfirmation(max);
    expect(ask.message).toContain('Remove Max Member?');
    expect(ask.message).toContain('re-invited');
    expect(ask.danger).toBe(true);
  });
});

describe('memberActions', () => {
  it('offers the actions that fit the member status', () => {
    expect(memberActions({ ...max, status: 'active' }, false)).toEqual([
      'sessions',
      'suspend',
      'remove',
    ]);
    expect(memberActions({ ...max, status: 'suspended' }, false)).toEqual([
      'sessions',
      'reactivate',
      'remove',
    ]);
    expect(memberActions({ ...max, status: 'removed' }, false)).toEqual(['reinvite']);
  });

  it('leaves your own row without a menu', () => {
    expect(memberActions({ ...max, status: 'active' }, true)).toEqual([]);
  });
});

describe('statusLabel', () => {
  it('names each member status', () => {
    expect(statusLabel('active')).toBe('Active');
    expect(statusLabel('suspended')).toBe('Suspended');
    expect(statusLabel('removed')).toBe('Removed');
  });
});

describe('sortMembers', () => {
  const m = (displayName: string, status: User['status']) => ({ ...max, displayName, status });

  it('lists active members first, then suspended, then removed, each by name', () => {
    const sorted = sortMembers([
      m('Dan Former', 'removed'),
      m('bob Member', 'active'),
      m('Carol Contractor', 'suspended'),
      m('Alice Admin', 'active'),
      m('Ann Gone', 'removed'),
    ]);
    expect(sorted.map((u) => u.displayName)).toEqual([
      'Alice Admin',
      'bob Member',
      'Carol Contractor',
      'Ann Gone',
      'Dan Former',
    ]);
  });
});

interface RoleActions {
  changeRole(member: User, change: MatSelectChange<Role>): Promise<void>;
}

describe('MembersPage role change', () => {
  let fixture: ComponentFixture<MembersPage>;
  let store: SessionStore;
  let navigate: ReturnType<typeof vi.spyOn>;
  const ada = {
    id: 'u1',
    email: 'ada@x.test',
    displayName: 'Ada Admin',
    role: 'admin',
    status: 'active',
    createdAt: '2026-09-28T10:00:00.000Z',
  } as User;
  const api = {
    list: vi.fn<MembersApi['list']>(),
    invitations: vi.fn<MembersApi['invitations']>(),
    changeRole: vi.fn<MembersApi['changeRole']>(),
  };
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  const confirm = vi.fn<Dialogs['confirm']>();
  const page = () => fixture.componentInstance as unknown as RoleActions;
  const pick = (role: Role) =>
    new MatSelectChange<Role>({ value: 'admin' } as unknown as MatSelect, role);

  beforeEach(async () => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [MembersPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MembersApi, useValue: api },
        { provide: NotifyService, useValue: notify },
        { provide: Dialogs, useValue: { confirm } },
      ],
    });
    store = TestBed.inject(SessionStore);
    store.start({
      user: ada,
      tenant: { id: 'x', name: 'Acme', slug: 'acme' },
      accessToken: 'token',
      expiresIn: 900,
    } as Session);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    api.list.mockResolvedValue([ada]);
    api.invitations.mockResolvedValue([]);
    confirm.mockResolvedValue(true);
    fixture = TestBed.createComponent(MembersPage);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(api.invitations).toHaveBeenCalledOnce();
  });

  it('takes admins who make themselves a member off the page at once', async () => {
    const demoted = { ...ada, role: 'member' } as User;
    api.changeRole.mockResolvedValue(demoted);
    await page().changeRole(ada, pick('member'));
    expect(api.changeRole).toHaveBeenCalledWith('u1', 'member');
    expect(store.isAdmin()).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/');
    expect(api.invitations).toHaveBeenCalledOnce();
  });

  it('leaves at once on the role the change returns, even if an earlier read still says admin', async () => {
    const demoted = { ...ada, role: 'member' } as User;
    api.changeRole.mockImplementation(async () => {
      store.setUser(ada);
      return demoted;
    });
    await page().changeRole(ada, pick('member'));
    expect(store.user()).toEqual(demoted);
    expect(store.isAdmin()).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/');
    expect(api.invitations).toHaveBeenCalledOnce();
  });

  it('keeps the role the change returns when a read started before it answers after it', async () => {
    const backend = TestBed.inject(HttpTestingController);
    const demoted = { ...ada, role: 'member' } as User;
    const read = TestBed.inject(AuthService).me();
    api.changeRole.mockResolvedValue(demoted);
    await page().changeRole(ada, pick('member'));
    expect(navigate).toHaveBeenCalledWith('/');
    backend
      .expectOne('/api/v1/auth/me')
      .flush({ user: ada, tenant: { id: 'x', name: 'Acme', slug: 'acme' } });
    await read;
    expect(store.user()).toEqual(demoted);
    expect(store.isAdmin()).toBe(false);
    backend.verify();
  });

  it('reloads the list after changing someone else’s role, and leaves your own user alone', async () => {
    const other = { ...ada, id: 'u2', displayName: 'Max Member', role: 'member' } as User;
    api.changeRole.mockResolvedValue({ ...other, role: 'admin' });
    await page().changeRole(other, pick('admin'));
    expect(store.user()).toEqual(ada);
    expect(navigate).not.toHaveBeenCalled();
    expect(api.invitations).toHaveBeenCalledTimes(2);
  });
});

describe('MembersPage reload', () => {
  let fixture: ComponentFixture<MembersPage>;
  const ada = {
    id: 'u1',
    email: 'ada@x.test',
    displayName: 'Ada Admin',
    role: 'admin',
    status: 'active',
    createdAt: '2026-09-28T10:00:00.000Z',
  } as User;
  const max: User = {
    ...ada,
    id: 'u2',
    email: 'max@x.test',
    displayName: 'Max Member',
    role: 'member',
  };
  const invitation = {
    id: 'i1',
    email: 'new@x.test',
    role: 'member',
    status: 'pending',
    invitedBy: { id: 'u1', displayName: 'Ada Admin' },
    createdAt: '2026-09-28T10:00:00.000Z',
    expiresAt: '2026-10-05T10:00:00.000Z',
  } as unknown as Invitation;
  const api = {
    list: vi.fn<MembersApi['list']>(),
    invitations: vi.fn<MembersApi['invitations']>(),
  };
  const reload = async () => {
    await (fixture.componentInstance as unknown as { load(): Promise<void> }).load();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const host = (): HTMLElement => fixture.nativeElement;

  beforeEach(async () => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [MembersPage],
      providers: [
        provideRouter([]),
        { provide: MembersApi, useValue: api },
        { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
        { provide: Dialogs, useValue: { confirm: vi.fn() } },
      ],
    });
    TestBed.inject(SessionStore).start({
      user: ada,
      tenant: { id: 'x', name: 'Acme', slug: 'acme' },
      accessToken: 'token',
      expiresIn: 900,
    } as Session);
    api.list.mockImplementation(async () => [{ ...ada }, { ...max }]);
    api.invitations.mockImplementation(async () => [{ ...invitation }]);
    fixture = TestBed.createComponent(MembersPage);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(api.list).toHaveBeenCalledOnce();
  });

  it('keeps a member row, and a role menu opened in it, through a reload of the same members', async () => {
    const select = host().querySelector<HTMLElement>('[aria-label="Role of Max Member"]')!;
    const row = select.closest('tr')!;
    select.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(select.getAttribute('aria-expanded')).toBe('true');

    await reload();

    expect(api.list).toHaveBeenCalledTimes(2);
    expect(row.isConnected).toBe(true);
    expect(host().querySelector('[aria-label="Role of Max Member"]')).toBe(select);
    expect(select.getAttribute('aria-expanded')).toBe('true');
  });

  it('shows a changed role and status in the kept row after a reload', async () => {
    const roleOf = () => host().querySelector<HTMLElement>('[aria-label="Role of Max Member"]');
    const row = roleOf()!.closest('tr')!;
    const cell = (label: string) =>
      row.querySelector<HTMLElement>(`[data-label="${label}"]`)!.textContent!.trim();
    expect(cell('Role')).toBe('Member');
    expect(cell('Status')).toBe('Active');

    api.list.mockImplementation(async () => [{ ...ada }, { ...max, role: 'admin' }]);
    await reload();
    expect(row.isConnected).toBe(true);
    expect(roleOf()!.closest('tr')).toBe(row);
    expect(cell('Role')).toBe('Admin');
    expect(cell('Status')).toBe('Active');

    api.list.mockImplementation(async () => [{ ...ada }, { ...max, status: 'suspended' }]);
    await reload();
    expect(row.isConnected).toBe(true);
    expect(cell('Status')).toBe('Suspended');
    expect(roleOf()).toBeNull();
    expect(cell('Role')).toBe('Member');
  });

  it('keeps an invitation row through a reload of the same invitations', async () => {
    const revoke = host().querySelector('[aria-label="Revoke the invitation for new@x.test"]')!;
    const row = revoke.closest('tr')!;

    await reload();

    expect(api.invitations).toHaveBeenCalledTimes(2);
    expect(row.isConnected).toBe(true);
  });
});
