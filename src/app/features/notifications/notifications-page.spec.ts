import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { AppNotification } from '../../core/api/notifications.api';
import { NotifyService } from '../../core/ui/notify.service';
import { NOTIFICATION_ICONS, NotificationsPage } from './notifications-page';

const note = (
  id: string,
  kind: AppNotification['kind'],
  title: string,
  read = false,
  commentId: string | null = null,
): AppNotification => ({
  id,
  kind,
  title,
  body: '',
  recordId: 'r1',
  commentId,
  actor: { id: 'alice', displayName: 'Alice Admin' },
  read,
  createdAt: '2026-09-30T10:00:00.000Z',
});

describe('NotificationsPage', () => {
  let fixture: ComponentFixture<NotificationsPage>;
  let backend: HttpTestingController;
  const router = { navigate: vi.fn() };
  const notify = { success: vi.fn(), error: vi.fn(), info: vi.fn() };

  const el = () => fixture.nativeElement as HTMLElement;
  const titles = () =>
    Array.from(el().querySelectorAll('[matListItemTitle]')).map((t) => t.textContent?.trim());
  const mentionsChip = () =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes('Mentions'))!;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    router.navigate.mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [NotificationsPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: router },
        { provide: NotifyService, useValue: notify },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NotificationsPage);
    await settle();
    backend.expectOne('/api/v1/notifications').flush({
      items: [
        note('m1', 'MENTION', 'Alice Admin mentioned you on "Invoice"', false, 'c1'),
        note('c2', 'COMMENT_ON_RECORD', 'Alice Admin commented on "Invoice"', true),
        note('m2', 'MENTION', 'Alice Admin mentioned you on "Offer"', true, 'c3'),
      ],
      unread: 1,
    });
    await settle();
  });

  afterEach(() => backend.verify());

  it('maps a mention to the alternate_email icon', () => {
    expect(NOTIFICATION_ICONS.MENTION).toBe('alternate_email');
    const icons = Array.from(el().querySelectorAll('mat-icon[matListItemIcon]')).map((i) =>
      i.textContent?.trim(),
    );
    expect(icons).toEqual(['alternate_email', 'chat', 'alternate_email']);
  });

  it('filters to mentions with the Mentions chip, and back', async () => {
    expect(mentionsChip().getAttribute('aria-pressed')).toBe('false');
    mentionsChip().click();
    await settle();
    expect(mentionsChip().getAttribute('aria-pressed')).toBe('true');
    expect(titles()).toEqual([
      'Alice Admin mentioned you on "Invoice"',
      'Alice Admin mentioned you on "Offer"',
    ]);
    mentionsChip().click();
    await settle();
    expect(titles()).toHaveLength(3);
  });

  it('combines the Mentions chip with Unread only', async () => {
    mentionsChip().click();
    await settle();
    const toggle = el().querySelector<HTMLButtonElement>('mat-slide-toggle button')!;
    toggle.click();
    await settle();
    expect(titles()).toEqual(['Alice Admin mentioned you on "Invoice"']);
  });

  it('opens a mention at its comment', async () => {
    const item = Array.from(el().querySelectorAll<HTMLButtonElement>('mat-action-list button'))[0]!;
    item.click();
    await settle();
    backend.expectOne({ method: 'POST', url: '/api/v1/notifications/m1/read' }).flush(null);
    await settle();
    expect(router.navigate).toHaveBeenCalledWith(['/records', 'r1'], {
      queryParams: { comment: 'c1' },
    });
  });

  it('opens a notification without a comment at its record', async () => {
    const item = Array.from(el().querySelectorAll<HTMLButtonElement>('mat-action-list button'))[1]!;
    item.click();
    await settle();
    expect(router.navigate).toHaveBeenCalledWith(['/records', 'r1'], { queryParams: undefined });
  });
});
