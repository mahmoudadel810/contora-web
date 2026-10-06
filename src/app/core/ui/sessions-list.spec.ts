import { TestBed } from '@angular/core/testing';
import type { SessionView } from '../models';
import {
  deviceLabel,
  isPhone,
  revokeLabel,
  SessionsList,
  signOutDelay,
  timeUntil,
} from './sessions-list';

const CHROME_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const HEADLESS =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36';
const EDGE_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0';
const FIREFOX_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const OPERA_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 OPR/125.0.0.0';
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

const now = new Date('2026-09-28T12:00:00.000Z');

const session = (over: Partial<SessionView> = {}): SessionView => ({
  id: '8f14e45f-ceea-4e7a-9f6b-1b2c3d4e5f60',
  startedAt: '2026-09-28T11:55:00.000Z',
  lastRefreshedAt: '2026-09-28T11:58:00.000Z',
  expiresAt: '2026-10-05T11:58:00.000Z',
  userAgent: FIREFOX_WINDOWS,
  current: false,
  ...over,
});

describe('deviceLabel', () => {
  it('names the browser and the system', () => {
    expect(deviceLabel(CHROME_LINUX)).toBe('Chrome on Linux');
    expect(deviceLabel(HEADLESS)).toBe('Chrome on Linux');
    expect(deviceLabel(EDGE_WINDOWS)).toBe('Edge on Windows');
    expect(deviceLabel(OPERA_MAC)).toBe('Opera on macOS');
    expect(deviceLabel(FIREFOX_WINDOWS)).toBe('Firefox on Windows');
    expect(deviceLabel(SAFARI_IPHONE)).toBe('Safari on iOS');
    expect(deviceLabel(SAFARI_MAC)).toBe('Safari on macOS');
    expect(deviceLabel(CHROME_ANDROID)).toBe('Chrome on Android');
  });

  it('falls back when the user agent is missing or unknown', () => {
    expect(deviceLabel(null)).toBe('Unknown device');
    expect(deviceLabel('   ')).toBe('Unknown device');
    expect(deviceLabel('curl/8.5.0')).toBe('Unknown device');
    expect(deviceLabel('SomeBot (Linux)')).toBe('Linux');
  });

  it('tells phones apart for the icon', () => {
    expect(isPhone(SAFARI_IPHONE)).toBe(true);
    expect(isPhone(CHROME_ANDROID)).toBe(true);
    expect(isPhone(CHROME_LINUX)).toBe(false);
    expect(isPhone(null)).toBe(false);
  });
});

describe('signOutDelay', () => {
  it('reads the access-token lifetime as minutes, or seconds when shorter', () => {
    expect(signOutDelay(900)).toBe('within 15 minutes');
    expect(signOutDelay(60)).toBe('within 1 minute');
    expect(signOutDelay(90)).toBe('within 2 minutes');
    expect(signOutDelay(30)).toBe('within 30 seconds');
  });
});

describe('timeUntil', () => {
  it('describes a future time, and a past one as expired', () => {
    expect(timeUntil('2026-09-28T12:10:00.000Z', now)).toBe('in 10 min');
    expect(timeUntil('2026-09-28T12:00:20.000Z', now)).toBe('in 1 min');
    expect(timeUntil('2026-09-28T15:00:00.000Z', now)).toBe('in 3 h');
    expect(timeUntil('2026-10-05T12:00:00.000Z', now)).toBe('in 7 d');
    expect(timeUntil('2026-09-28T11:00:00.000Z', now)).toBe('expired');
  });
});

describe('revokeLabel', () => {
  it('names the device and when the session started', () => {
    expect(revokeLabel(session(), now)).toBe('Sign out Firefox on Windows, started 5 min ago');
  });
});

describe('SessionsList', () => {
  function render(sessions: SessionView[]) {
    TestBed.configureTestingModule({ imports: [SessionsList] });
    const fixture = TestBed.createComponent(SessionsList);
    fixture.componentRef.setInput('sessions', sessions);
    fixture.componentRef.setInput('label', 'Your sessions');
    fixture.detectChanges();
    return fixture;
  }

  it('marks this device and offers no sign-out for it', () => {
    const fixture = render([
      session({ id: 'a', userAgent: CHROME_LINUX, current: true }),
      session({ id: 'b' }),
    ]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('ul')?.getAttribute('aria-label')).toBe('Your sessions');
    const items = el.querySelectorAll('li');
    expect(items.length).toBe(2);
    expect(items[0].textContent).toContain('Chrome on Linux');
    expect(items[0].textContent).toContain('This device');
    expect(items[0].querySelector('button')).toBeNull();
    expect(items[1].textContent).not.toContain('This device');
    const button = items[1].querySelector('button');
    expect(button?.getAttribute('aria-label')).toMatch(/^Sign out Firefox on Windows, started /);
  });

  it('emits the session to sign out', () => {
    const fixture = render([session({ id: 'b' })]);
    const emitted: SessionView[] = [];
    fixture.componentInstance.revoke.subscribe((s) => emitted.push(s));
    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    expect(emitted.map((s) => s.id)).toEqual(['b']);
  });

  it('says when there are no sessions', () => {
    const fixture = render([]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No signed-in sessions.');
  });
});
