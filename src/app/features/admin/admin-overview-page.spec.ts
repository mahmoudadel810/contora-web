import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { AdminOverview } from '../../core/models';
import { AdminOverviewPage } from './admin-overview-page';

const overview: AdminOverview = {
  generatedAt: '2026-09-28T10:00:00.000Z',
  members: { active: 7, suspended: 1, removed: 2, activeAdmins: 3 },
  invitations: { pending: 4 },
  records: { live: 41, trashed: 5, createdLast7Days: 6, createdLast30Days: 29 },
  folders: { live: 12, trashed: 1 },
  contentTypes: { active: 8, archived: 2 },
  storage: { bytes: 2 * 1024 * 1024, files: 17 },
  security: {
    last7Days: { signInFailed: 9, accessDenied: 11, tokenReuse: 13 },
    recent: [
      {
        id: 's1',
        action: 'SIGN_IN_FAILED',
        actor: { id: 'u2', email: 'max@example.test', displayName: 'Max Member' },
        resource: null,
        context: { email: 'max@example.test', reason: 'credentials' },
        createdAt: '2026-09-28T09:00:00.000Z',
      },
    ],
  },
};

describe('AdminOverviewPage', () => {
  let fixture: ComponentFixture<AdminOverviewPage>;
  let backend: HttpTestingController;

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const tile = (label: string) =>
    [...el().querySelectorAll('.tile')]
      .find((t) => [...t.querySelectorAll('span')].some((s) => s.textContent?.trim() === label))
      ?.querySelector('.n')
      ?.textContent?.trim();

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [AdminOverviewPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminOverviewPage);
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => backend.verify());

  it('shows every count exactly as the server sent it', async () => {
    backend.expectOne('/api/v1/admin/overview').flush(overview);
    await settle();
    expect(tile('Active members')).toBe('7');
    expect(tile('Admins')).toBe('3');
    expect(tile('Suspended')).toBe('1');
    expect(tile('Removed')).toBe('2');
    expect(tile('Pending invitations')).toBe('4');
    expect(tile('Records')).toBe('41');
    expect(tile('Records in trash')).toBe('5');
    expect(tile('Created in the last 7 days')).toBe('6');
    expect(tile('Created in the last 30 days')).toBe('29');
    expect(tile('Folders')).toBe('12');
    expect(tile('Content types')).toBe('8');
    expect(tile('Stored in 17 files')).toBe('2.0 MB');
    expect(tile('Failed sign-ins')).toBe('9');
    expect(tile('Access denied')).toBe('11');
    expect(tile('Token reuse detected')).toBe('13');
    expect(el().textContent).toContain('includes records that were purged since');
  });

  it('lists the recent security events and links to the full list', async () => {
    backend.expectOne('/api/v1/admin/overview').flush(overview);
    await settle();
    const list = el().querySelector('ul[aria-label="Recent security events"]');
    expect(list?.textContent).toContain('Sign in failed');
    expect(list?.textContent).toContain('Max Member');
    expect(list?.textContent).toContain('Wrong email or password');
    const all = [...el().querySelectorAll('a')].find((a) =>
      a.textContent?.includes('All security events'),
    );
    expect(all?.getAttribute('href')).toBe('/admin/security');
  });

  it('shows the failure and no numbers when the overview cannot load', async () => {
    backend
      .expectOne('/api/v1/admin/overview')
      .flush(
        { code: 'FORBIDDEN', message: 'You are not allowed to do this' },
        { status: 403, statusText: 'Forbidden' },
      );
    await settle();
    expect(el().textContent).toContain('Could not load the overview');
    expect(el().querySelectorAll('.tile').length).toBe(0);
  });
});
