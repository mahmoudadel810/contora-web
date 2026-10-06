import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonToggleHarness } from '@angular/material/button-toggle/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { provideRouter } from '@angular/router';
import { ShareLinksApi } from '../../core/api/share-links.api';
import type { AdminShareLinkView } from '../../core/api/share-links.models';
import { SessionStore } from '../../core/auth/session.store';
import type { Page, Session } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import {
  ADMIN_SHARE_LINKS_PAGE_SIZE,
  AdminShareLinksPage,
  lastPage,
} from './admin-share-links-page';

const ADMIN = { id: 'u-admin', displayName: 'Ada Admin' };
const MEMBER = { id: 'u-member', displayName: 'Max Member' };

const link = (id: string, over: Partial<AdminShareLinkView> = {}): AdminShareLinkView => ({
  id,
  recordId: `r-${id}`,
  status: 'active',
  expiresAt: '2026-10-07T12:00:00.000Z',
  hasPassword: false,
  sharedBy: MEMBER,
  createdAt: '2026-09-30T12:00:00.000Z',
  accessCount: 0,
  lastAccessedAt: null,
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
  record: { id: `r-${id}`, name: `Record ${id}`, trashed: false },
  ...over,
});

const page = (
  items: AdminShareLinkView[],
  total = items.length,
  pageNumber = 1,
): Page<AdminShareLinkView> => ({
  items,
  total,
  page: pageNumber,
  pageSize: ADMIN_SHARE_LINKS_PAGE_SIZE,
});

const session: Session = {
  user: {
    id: ADMIN.id,
    email: 'ada@example.test',
    displayName: ADMIN.displayName,
    role: 'admin',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'Org', slug: 'org' },
  accessToken: 'token',
  expiresIn: 900,
};

describe('AdminShareLinksPage', () => {
  let fixture: ComponentFixture<AdminShareLinksPage>;
  const listAll = vi.fn<ShareLinksApi['listAll']>();
  const revoke = vi.fn<ShareLinksApi['revoke']>();
  const confirm = vi.fn<Dialogs['confirm']>();
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };

  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';
  const table = () => host().querySelector('table[aria-label="Share links"]');
  const revokeButtons = () => [...host().querySelectorAll('button[aria-label^="Revoke link"]')];
  const toggle = (text: string) =>
    TestbedHarnessEnvironment.loader(fixture).getHarness(MatButtonToggleHarness.with({ text }));
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  async function mount(): Promise<void> {
    TestBed.configureTestingModule({
      imports: [AdminShareLinksPage],
      providers: [
        provideRouter([]),
        { provide: ShareLinksApi, useValue: { listAll, revoke } },
        { provide: Dialogs, useValue: { confirm } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    TestBed.inject(SessionStore).start(session);
    fixture = TestBed.createComponent(AdminShareLinksPage);
    fixture.detectChanges();
    await settle();
  }

  beforeEach(() => vi.resetAllMocks());

  it('loads the active links first, in an accessible table', async () => {
    listAll.mockResolvedValue(
      page([link('1', { hasPassword: true, accessCount: 4, lastAccessedAt: null })]),
    );
    await mount();
    expect(listAll).toHaveBeenCalledWith({
      status: 'active',
      page: 1,
      pageSize: ADMIN_SHARE_LINKS_PAGE_SIZE,
    });
    expect(host().querySelector('h1')?.textContent).toContain('Share links');
    expect(table()).not.toBeNull();
    const headers = [...(table()?.querySelectorAll('th') ?? [])].map((th) =>
      th.textContent?.trim(),
    );
    expect(headers).toEqual([
      'Record',
      'Shared by',
      'Expires',
      'Password',
      'Opened',
      'Status',
      'Actions',
    ]);
    const row = table()?.querySelector('tbody tr');
    expect(row?.textContent).toContain('Record 1');
    expect(row?.textContent).toContain('Max Member');
    expect(row?.textContent).toContain('Yes');
    expect(row?.textContent).toContain('Accessed 4 times');
    expect(row?.textContent).toContain('Active');
    expect(row?.querySelector('a')?.getAttribute('href')).toBe('/records/r-1');
  });

  it('marks a trashed record and a deleted one, without linking them', async () => {
    listAll.mockResolvedValue(
      page([
        link('t', { record: { id: 'r-t', name: 'Old plan', trashed: true } }),
        link('p', { record: null, status: 'revoked' }),
      ]),
    );
    await mount();
    const rows = table()?.querySelectorAll('tbody tr') ?? [];
    expect(rows[0].textContent).toContain('Old plan');
    expect(rows[0].textContent).toContain('(in trash)');
    expect(rows[0].querySelector('a')).toBeNull();
    expect(rows[1].textContent).toContain('(record deleted)');
  });

  it('switches to all links from page 1, and never shows the other filter’s rows meanwhile', async () => {
    listAll.mockResolvedValueOnce(page([link('live')]));
    listAll.mockReturnValueOnce(new Promise(() => undefined));
    await mount();
    await (await toggle('All')).check();
    await settle();
    expect(listAll).toHaveBeenLastCalledWith({
      status: 'all',
      page: 1,
      pageSize: ADMIN_SHARE_LINKS_PAGE_SIZE,
    });
    expect(text()).not.toContain('Record live');
  });

  it('offers Revoke on any live link, including other people’s, and none on dead ones', async () => {
    listAll.mockResolvedValue(
      page([
        link('a'),
        link('b', { sharedBy: ADMIN }),
        link('c', { status: 'expired' }),
        link('d', { status: 'revoked', revokedBy: ADMIN, revokeReason: 'REVOKED' }),
      ]),
    );
    await mount();
    expect(revokeButtons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Revoke link to Record a shared by Max Member',
      'Revoke link to Record b shared by Ada Admin',
    ]);
    expect(text()).toContain('Revoked by Ada Admin');
  });

  it('revokes after confirming, then reloads', async () => {
    listAll.mockResolvedValueOnce(page([link('a')]));
    listAll.mockResolvedValueOnce(page([]));
    confirm.mockResolvedValue(true);
    revoke.mockResolvedValue(undefined);
    await mount();
    (revokeButtons()[0] as HTMLButtonElement).click();
    await settle();
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ confirmLabel: 'Revoke', danger: true }),
    );
    expect(revoke).toHaveBeenCalledWith('a');
    expect(notify.success).toHaveBeenCalledWith('Link revoked');
    expect(text()).toContain('No active share links');
  });

  it('does not revoke on Cancel', async () => {
    listAll.mockResolvedValue(page([link('a')]));
    confirm.mockResolvedValue(false);
    await mount();
    (revokeButtons()[0] as HTMLButtonElement).click();
    await settle();
    expect(revoke).not.toHaveBeenCalled();
    expect(listAll).toHaveBeenCalledTimes(1);
  });

  it('shows the empty state for the filter', async () => {
    listAll.mockResolvedValueOnce(page([]));
    listAll.mockResolvedValueOnce(page([]));
    await mount();
    expect(text()).toContain('No active share links');
    await (await toggle('All')).check();
    await settle();
    expect(text()).toContain('No share links yet');
  });

  it('shows a failure with Retry', async () => {
    listAll.mockRejectedValueOnce(new Error('Cannot reach the server'));
    listAll.mockResolvedValueOnce(page([link('a')]));
    await mount();
    expect(host().querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load the share links: Cannot reach the server',
    );
    expect(table()).toBeNull();
    [...host().querySelectorAll('button')].find((b) => b.textContent?.includes('Retry'))?.click();
    await settle();
    expect(table()).not.toBeNull();
  });

  it('asks for the next page with the same filter and page size', async () => {
    listAll.mockResolvedValueOnce(page([link('a')], 60));
    listAll.mockResolvedValueOnce(page([link('b')], 60, 2));
    await mount();
    const paginator =
      await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await settle();
    expect(listAll).toHaveBeenLastCalledWith({
      status: 'active',
      page: 2,
      pageSize: ADMIN_SHARE_LINKS_PAGE_SIZE,
    });
  });

  it('keeps the All filter when paging', async () => {
    listAll.mockResolvedValueOnce(page([link('a')], 60));
    listAll.mockResolvedValueOnce(page([link('a')], 60));
    listAll.mockResolvedValueOnce(page([link('b')], 60, 2));
    await mount();
    await (await toggle('All')).check();
    await settle();
    const paginator =
      await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await settle();
    expect(listAll).toHaveBeenLastCalledWith({
      status: 'all',
      page: 2,
      pageSize: ADMIN_SHARE_LINKS_PAGE_SIZE,
    });
  });

  it('goes back to the new last page when a reload finds the page shown empty', async () => {
    listAll.mockResolvedValueOnce(page([link('a')], 51));
    listAll.mockResolvedValueOnce(page([link('b')], 51, 2));
    listAll.mockResolvedValueOnce(page([link('last')], 51, 3));
    listAll.mockResolvedValueOnce(page([], 50, 3));
    listAll.mockResolvedValueOnce(page([link('y')], 50, 2));
    confirm.mockResolvedValue(true);
    revoke.mockResolvedValue(undefined);
    await mount();
    const paginator =
      await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await settle();
    await paginator.goToNextPage();
    await settle();
    expect(listAll).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 }));
    (revokeButtons()[0] as HTMLButtonElement).click();
    await settle();
    expect(listAll).toHaveBeenNthCalledWith(4, expect.objectContaining({ page: 3 }));
    expect(listAll).toHaveBeenNthCalledWith(5, {
      status: 'active',
      page: 2,
      pageSize: ADMIN_SHARE_LINKS_PAGE_SIZE,
    });
    expect(text()).toContain('Record y');
    expect(text()).not.toContain('No active share links');
  });

  it('computes the last page, never below 1', () => {
    expect(lastPage(50, 25)).toBe(2);
    expect(lastPage(51, 25)).toBe(3);
    expect(lastPage(0, 25)).toBe(1);
  });
});
