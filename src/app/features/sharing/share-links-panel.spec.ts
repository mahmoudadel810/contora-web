import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { ShareLinksApi } from '../../core/api/share-links.api';
import type { ShareLinkView } from '../../core/api/share-links.models';
import { SessionStore } from '../../core/auth/session.store';
import type { Page, Session } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import { SHARE_PANEL_PAGE_SIZE, ShareLinksPanel } from './share-links-panel';

const ME = { id: 'u-me', displayName: 'Ada' };
const COLLEAGUE = { id: 'u-other', displayName: 'Bob' };

const link = (id: string, over: Partial<ShareLinkView> = {}): ShareLinkView => ({
  id,
  recordId: 'a',
  status: 'active',
  expiresAt: '2026-10-07T12:00:00.000Z',
  hasPassword: false,
  sharedBy: ME,
  createdAt: '2026-09-30T12:00:00.000Z',
  accessCount: 0,
  lastAccessedAt: null,
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
  ...over,
});

const page = (items: ShareLinkView[], total = items.length): Page<ShareLinkView> => ({
  items,
  total,
  page: 1,
  pageSize: SHARE_PANEL_PAGE_SIZE,
});

const session = (role: 'admin' | 'member'): Session => ({
  user: {
    id: ME.id,
    email: 'ada@example.test',
    displayName: ME.displayName,
    role,
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'Org', slug: 'org' },
  accessToken: 'token',
  expiresIn: 900,
});
describe('ShareLinksPanel', () => {
  let fixture: ComponentFixture<ShareLinksPanel>;
  const listForRecord = vi.fn<ShareLinksApi['listForRecord']>();
  const revoke = vi.fn<ShareLinksApi['revoke']>();
  const confirm = vi.fn<Dialogs['confirm']>();
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };

  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';
  const revokeButtons = () => [...host().querySelectorAll('button[aria-label^="Revoke link"]')];
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  async function mount(role: 'admin' | 'member', canManageAll = false): Promise<void> {
    TestBed.configureTestingModule({
      imports: [ShareLinksPanel],
      providers: [
        { provide: ShareLinksApi, useValue: { listForRecord, revoke } },
        { provide: Dialogs, useValue: { confirm } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    TestBed.inject(SessionStore).start(session(role));
    fixture = TestBed.createComponent(ShareLinksPanel);
    fixture.componentRef.setInput('recordId', 'a');
    fixture.componentRef.setInput('canManageAll', canManageAll);
    fixture.detectChanges();
    await settle();
  }

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('lists the record’s links with status, expiry, password, sharer and opens', async () => {
    listForRecord.mockResolvedValue(
      page([
        link('1', {
          hasPassword: true,
          accessCount: 2,
          lastAccessedAt: '2026-09-30T11:00:00.000Z',
        }),
        link('2', { status: 'expired', sharedBy: COLLEAGUE }),
      ]),
    );
    await mount('member');
    expect(listForRecord).toHaveBeenCalledWith('a', { page: 1, pageSize: SHARE_PANEL_PAGE_SIZE });
    expect(host().querySelector('h2')?.textContent).toContain('Share links (2)');
    const rows = host().querySelectorAll('ul[aria-label="Share links"] > li');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Active');
    expect(rows[0].textContent).toContain('Password: yes');
    expect(rows[0].textContent).toContain('Shared by Ada');
    expect(rows[0].textContent).toContain('Accessed 2 times');
    expect(rows[1].textContent).toContain('Expired');
    expect(rows[1].textContent).toContain('Password: no');
    expect(rows[1].textContent).toContain('Shared by Bob');
    expect(rows[1].textContent).toContain('Not opened yet');
  });

  it('never shows a url', async () => {
    listForRecord.mockResolvedValue(page([{ ...link('1'), url: 'http://x/s#secret' } as never]));
    await mount('member');
    expect(text()).not.toContain('s#secret');
  });

  it('offers Revoke only on the member’s own live links', async () => {
    listForRecord.mockResolvedValue(
      page([
        link('mine'),
        link('theirs', { sharedBy: COLLEAGUE }),
        link('old', { status: 'expired' }),
      ]),
    );
    await mount('member');
    const buttons = revokeButtons();
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute('aria-label')).toContain('Revoke link shared by Ada');
  });

  it('offers Revoke on every live link with canManageAll', async () => {
    listForRecord.mockResolvedValue(
      page([
        link('mine'),
        link('theirs', { sharedBy: COLLEAGUE }),
        link('gone', { status: 'revoked', sharedBy: COLLEAGUE }),
      ]),
    );
    await mount('admin', true);
    expect(revokeButtons()).toHaveLength(2);
  });

  it('asks before revoking, and does nothing on Cancel', async () => {
    listForRecord.mockResolvedValue(page([link('1')]));
    confirm.mockResolvedValue(false);
    await mount('member');
    (revokeButtons()[0] as HTMLButtonElement).click();
    await settle();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Revoke this link?', danger: true }),
    );
    expect(revoke).not.toHaveBeenCalled();
  });

  it('revokes after confirming and shows the link’s new state', async () => {
    listForRecord.mockResolvedValueOnce(page([link('1')]));
    listForRecord.mockResolvedValueOnce(
      page([link('1', { status: 'revoked', revokedBy: ME, revokeReason: 'REVOKED' })]),
    );
    confirm.mockResolvedValue(true);
    revoke.mockResolvedValue(undefined);
    await mount('member');
    (revokeButtons()[0] as HTMLButtonElement).click();
    await settle();
    expect(revoke).toHaveBeenCalledWith('1');
    expect(notify.success).toHaveBeenCalledWith('Link revoked');
    expect(listForRecord).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Revoked by Ada');
    expect(revokeButtons()).toHaveLength(0);
  });

  it('shows the server message for a link that stopped being active meanwhile, and reloads', async () => {
    listForRecord.mockResolvedValue(page([link('1')]));
    confirm.mockResolvedValue(true);
    revoke.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: {
          statusCode: 409,
          code: 'SHARE_LINK_NOT_ACTIVE',
          message: 'Share link is not active',
        },
      }),
    );
    await mount('member');
    (revokeButtons()[0] as HTMLButtonElement).click();
    await settle();
    expect(notify.error).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'SHARE_LINK_NOT_ACTIVE',
        message: 'Share link is not active',
      }),
    );
    expect(listForRecord).toHaveBeenCalledTimes(2);
  });

  it('ignores a late answer for the previous record', async () => {
    let finishA!: (value: Page<ShareLinkView>) => void;
    listForRecord.mockImplementation((id) =>
      id === 'a'
        ? new Promise((resolve) => (finishA = resolve))
        : Promise.resolve(page([link('b1', { recordId: 'b', sharedBy: COLLEAGUE })])),
    );
    await mount('member');
    fixture.componentRef.setInput('recordId', 'b');
    await settle();
    finishA(page([link('a1', { sharedBy: { id: 'u-x', displayName: 'Stale Sharer' } })]));
    await settle();
    expect(text()).toContain('Shared by Bob');
    expect(text()).not.toContain('Stale Sharer');
  });

  it('clears the previous record’s links as soon as the record changes', async () => {
    listForRecord.mockResolvedValueOnce(page([link('a1')]));
    listForRecord.mockReturnValueOnce(new Promise(() => undefined));
    await mount('member');
    expect(text()).toContain('Shared by Ada');
    fixture.componentRef.setInput('recordId', 'b');
    await settle();
    expect(text()).not.toContain('Shared by Ada');
    expect(revokeButtons()).toHaveLength(0);
  });

  it('shows an empty state', async () => {
    listForRecord.mockResolvedValue(page([]));
    await mount('member');
    expect(text()).toContain('No share links yet');
  });

  it('shows a failure with Retry, and retries', async () => {
    listForRecord.mockRejectedValueOnce(new Error('Cannot reach the server'));
    listForRecord.mockResolvedValueOnce(page([]));
    await mount('member');
    expect(host().querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load the share links: Cannot reach the server',
    );
    const retry = [...host().querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Retry'),
    );
    retry?.click();
    await settle();
    expect(text()).toContain('No share links yet');
  });

  it('reloads on demand, for the caller after a new link was created', async () => {
    listForRecord.mockResolvedValueOnce(page([]));
    listForRecord.mockResolvedValueOnce(page([link('new')]));
    await mount('member');
    await fixture.componentInstance.reload();
    await settle();
    expect(listForRecord).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Share links (1)');
  });

  it('asks for the next page of the record’s links', async () => {
    listForRecord.mockResolvedValueOnce(page([link('1')], 25));
    listForRecord.mockResolvedValueOnce({ ...page([link('11')], 25), page: 2 });
    await mount('member');
    const paginator =
      await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await settle();
    expect(listForRecord).toHaveBeenLastCalledWith('a', {
      page: 2,
      pageSize: SHARE_PANEL_PAGE_SIZE,
    });
  });

  it('starts again from page 1 for another record', async () => {
    listForRecord.mockResolvedValueOnce(page([link('1')], 25));
    listForRecord.mockResolvedValueOnce({ ...page([link('11')], 25), page: 2 });
    listForRecord.mockResolvedValueOnce(page([link('b1', { recordId: 'b' })]));
    await mount('member');
    const paginator =
      await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await settle();
    fixture.componentRef.setInput('recordId', 'b');
    await settle();
    expect(listForRecord).toHaveBeenLastCalledWith('b', {
      page: 1,
      pageSize: SHARE_PANEL_PAGE_SIZE,
    });
  });
});
