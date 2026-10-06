import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatRadioButtonHarness } from '@angular/material/radio/testing';
import type { ShareLinkCreated, ShareLinkView } from '../../core/api/share-links.models';
import { NotifyService } from '../../core/ui/notify.service';
import {
  clampExpiry,
  customExpiry,
  effectiveMaxDays,
  localDateString,
  presetsWithin,
  ShareDialog,
  type ShareDialogData,
  shareLinkInput,
  validateCustomDay,
  validateExpiryWithin,
} from './share-dialog';

const URL_SECRET = 'http://localhost:4300/s#AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcde';

const view: ShareLinkView = {
  id: 'l1',
  recordId: 'r1',
  status: 'active',
  expiresAt: '2026-10-07T12:00:00.000Z',
  hasPassword: false,
  sharedBy: { id: 'u1', displayName: 'Ada' },
  createdAt: '2026-09-30T12:00:00.000Z',
  accessCount: 0,
  lastAccessedAt: null,
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
};
const created: ShareLinkCreated = { ...view, url: URL_SECRET };

describe('share dialog helpers', () => {
  const now = new Date(2026, 8, 30, 12, 34, 56, 789);

  it('writes a date as the local YYYY-MM-DD of a date input', () => {
    expect(localDateString(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('reads a custom day as that day at the current time of day', () => {
    const date = customExpiry('2026-10-15', now);
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(9);
    expect(date.getDate()).toBe(15);
    expect([date.getHours(), date.getMinutes(), date.getSeconds()]).toEqual([12, 34, 56]);
  });

  it('gives an invalid date for empty, malformed or impossible days', () => {
    expect(Number.isNaN(customExpiry('', now).getTime())).toBe(true);
    expect(Number.isNaN(customExpiry('15/10/2026', now).getTime())).toBe(true);
    expect(Number.isNaN(customExpiry('2026-02-31', now).getTime())).toBe(true);
  });

  it('leaves the password out of the body when none was typed', () => {
    expect(shareLinkInput('2026-10-07T12:00:00.000Z', '')).toEqual({
      expiresAt: '2026-10-07T12:00:00.000Z',
    });
    expect('password' in shareLinkInput('2026-10-07T12:00:00.000Z', '')).toBe(false);
    expect(shareLinkInput('2026-10-07T12:00:00.000Z', 'long-enough')).toEqual({
      expiresAt: '2026-10-07T12:00:00.000Z',
      password: 'long-enough',
    });
  });
});

describe('ShareDialog', () => {
  const NOW = new Date('2026-09-30T12:00:00.000Z');
  let fixture: ComponentFixture<ShareDialog>;
  let backend: HttpTestingController;
  let closed: unknown[];
  let ref: { close: (value: unknown) => void; disableClose?: boolean };
  const copy = vi.fn<Clipboard['copy']>();
  const success = vi.fn();
  const info = vi.fn();

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    closed = [];
    ref = { close: (value: unknown) => closed.push(value) };
    copy.mockReset().mockReturnValue(true);
    success.mockReset();
    info.mockReset();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [ShareDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { recordId: 'r1', fileName: 'plan.pdf' } },
        { provide: MatDialogRef, useValue: ref },
        { provide: Clipboard, useValue: { copy } },
        { provide: NotifyService, useValue: { success, info, error: vi.fn() } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ShareDialog);
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => {
    backend.verify();
    vi.useRealTimers();
  });

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const loader = () => TestbedHarnessEnvironment.loader(fixture);
  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';
  const button = (label: string) =>
    loader().getHarness(MatButtonHarness.with({ text: new RegExp(`(^|\\s)${label}\\s*$`) }));
  const passwordInput = () =>
    loader().getHarness(MatInputHarness.with({ selector: '[formControlName=password]' }));
  const createRequest = () =>
    backend.expectOne({ method: 'POST', url: '/api/v1/records/r1/share-links' });
  const setDate = (value: string) => {
    const input = host().querySelector<HTMLInputElement>('input[type=date]');
    if (!input) throw new Error('no date input');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };

  it('says plainly that anyone with the link can open it', () => {
    expect(text()).toContain('Anyone with the link can open it — no account needed.');
    expect(text()).toContain('Share “plan.pdf”');
  });

  it('defaults to 7 days and sends no password when none was typed', async () => {
    const seven = await loader().getHarness(MatRadioButtonHarness.with({ label: '7 days' }));
    expect(await seven.isChecked()).toBe(true);
    await (await button('Create link')).click();
    const request = createRequest();
    expect(request.request.body).toEqual({ expiresAt: '2026-10-07T12:00:00.000Z' });
    expect('password' in request.request.body).toBe(false);
    request.flush(created);
    await settle();
  });

  it('sends a typed password, and the chosen preset', async () => {
    await (await loader().getHarness(MatRadioButtonHarness.with({ label: '30 days' }))).check();
    await (await passwordInput()).setValue('correct-horse');
    await (await button('Create link')).click();
    const request = createRequest();
    expect(request.request.body).toEqual({
      expiresAt: '2026-10-30T12:00:00.000Z',
      password: 'correct-horse',
    });
    request.flush({ ...created, hasPassword: true });
    await settle();
  });

  it('refuses a short password without calling the server', async () => {
    await (await passwordInput()).setValue('short');
    await (await button('Create link')).click();
    await settle();
    backend.expectNone('/api/v1/records/r1/share-links');
    expect(text()).toContain('Use at least 8 characters.');
  });

  it('refuses a password over 72 bytes', async () => {
    await (await passwordInput()).setValue('€'.repeat(25));
    await (await button('Create link')).click();
    await settle();
    backend.expectNone('/api/v1/records/r1/share-links');
    expect(text()).toContain('72 bytes');
  });

  it('shows and hides the password with a named toggle', async () => {
    const input = host().querySelector<HTMLInputElement>('[formControlName=password]');
    expect(input?.type).toBe('password');
    const toggle = await loader().getHarness(MatButtonHarness.with({ selector: '[matSuffix]' }));
    expect(await (await toggle.host()).getAttribute('aria-label')).toBe('Show password');
    await toggle.click();
    expect(input?.type).toBe('text');
    expect(await (await toggle.host()).getAttribute('aria-label')).toBe('Hide password');
  });

  it('asks for a valid custom date, refusing the past and beyond 90 days', async () => {
    await (await loader().getHarness(MatRadioButtonHarness.with({ label: 'Custom date' }))).check();
    await settle();
    await (await button('Create link')).click();
    await settle();
    expect(text()).toContain('Enter a valid date.');
    setDate('2026-09-01');
    await settle();
    expect(text()).toContain('Choose a date in the future.');
    setDate('2027-01-15');
    await settle();
    expect(text()).toContain('Choose a date no more than 90 days ahead.');
    backend.expectNone('/api/v1/records/r1/share-links');
  });

  it('sends a valid custom date as that day at the current time', async () => {
    await (await loader().getHarness(MatRadioButtonHarness.with({ label: 'Custom date' }))).check();
    await settle();
    setDate('2026-10-15');
    await (await button('Create link')).click();
    const request = createRequest();
    expect(request.request.body).toEqual({
      expiresAt: customExpiry('2026-10-15', NOW).toISOString(),
    });
    request.flush(created);
    await settle();
  });

  it('cannot be closed while the link is being created, and can again after a failure', async () => {
    expect(ref.disableClose).toBeFalsy();
    await (await button('Create link')).click();
    const request = createRequest();
    expect(ref.disableClose).toBe(true);
    request.flush(
      { statusCode: 500, code: 'INTERNAL', message: 'Boom' },
      { status: 500, statusText: 'Server Error' },
    );
    await settle();
    expect(ref.disableClose).toBe(false);
  });

  it('moves focus to the link once it is created', async () => {
    await (await button('Create link')).click();
    createRequest().flush(created);
    await settle();
    const url = host().querySelector<HTMLInputElement>('input[readonly]');
    expect(url).not.toBeNull();
    expect(document.activeElement).toBe(url);
  });

  it('offers custom days from tomorrow on', async () => {
    await (await loader().getHarness(MatRadioButtonHarness.with({ label: 'Custom date' }))).check();
    await settle();
    const input = host().querySelector<HTMLInputElement>('input[type=date]');
    expect(input?.getAttribute('min')).toBe(localDateString(new Date(NOW.getTime() + 864e5)));
  });

  it('shows the url once with Copy, and closes with the view but never the url', async () => {
    await (await button('Create link')).click();
    createRequest().flush(created);
    await settle();
    const url = await loader().getHarness(MatInputHarness.with({ selector: '[readonly]' }));
    expect(await url.getValue()).toBe(URL_SECRET);
    expect(text()).toContain('it will not be shown again');
    expect(ref.disableClose).toBe(true);

    await (await button('Copy')).click();
    expect(copy).toHaveBeenCalledWith(URL_SECRET);
    expect(success).toHaveBeenCalledWith('Link copied');

    await (await button('Done')).click();
    expect(closed).toEqual([view]);
    expect(closed[0]).not.toHaveProperty('url');
    expect(JSON.stringify(closed)).not.toContain('#AbCd');
  });

  it('keeps the url out of browser storage', async () => {
    await (await button('Create link')).click();
    createRequest().flush(created);
    await settle();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('says so when copying fails, leaving the url to copy by hand', async () => {
    copy.mockReturnValue(false);
    await (await button('Create link')).click();
    createRequest().flush(created);
    await settle();
    await (await button('Copy')).click();
    expect(info).toHaveBeenCalledWith('Could not copy. Select the link and copy it by hand.');
  });

  it('puts the server’s refused-expiry message next to the expiry choice, and stays open', async () => {
    await (await button('Create link')).click();
    createRequest().flush(
      {
        statusCode: 400,
        code: 'SHARE_LINK_EXPIRY_INVALID',
        message: 'The expiry must be in the future and at most 90 days ahead',
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle();
    const fieldset = host().querySelector('fieldset');
    expect(fieldset?.querySelector('[role=alert]')?.textContent).toContain(
      'The expiry must be in the future and at most 90 days ahead',
    );
    expect(closed).toEqual([]);
  });

  it('shows the server’s link-cap message in the dialog', async () => {
    await (await button('Create link')).click();
    createRequest().flush(
      { statusCode: 409, code: 'TOO_MANY_SHARE_LINKS', message: 'Too many active share links' },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(host().querySelector('form [role=alert]')?.textContent).toContain(
      'Too many active share links',
    );
    expect(closed).toEqual([]);
  });

  it('shows the server message for other failures', async () => {
    await (await button('Create link')).click();
    createRequest().flush(
      { statusCode: 403, code: 'FORBIDDEN', message: 'You need Edit access to share' },
      { status: 403, statusText: 'Forbidden' },
    );
    await settle();
    expect(host().querySelector('form [role=alert]')?.textContent).toContain(
      'You need Edit access to share',
    );
  });

  it('marks the password field with a server validation detail', async () => {
    await (await passwordInput()).setValue('long-enough');
    await (await button('Create link')).click();
    createRequest().flush(
      {
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: 'Invalid input',
        details: [{ path: 'password', message: 'Password is too weak' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle();
    expect(text()).toContain('Password is too weak');
  });
});

describe('the workspace expiry limit', () => {
  const now = new Date('2026-09-30T12:00:00.000Z');
  const DAY = 24 * 60 * 60 * 1000;

  it('never sends an expiry past the limit, even across a daylight-saving change', () => {
    const limit = new Date(now.getTime() + 10 * DAY);
    expect(clampExpiry(new Date(limit.getTime() + 3_600_000), now, 10)).toEqual(limit);
    const inside = new Date(now.getTime() + 5 * DAY);
    expect(clampExpiry(inside, now, 10)).toBe(inside);
  });

  it('checks a custom day by the calendar: today is past, the last day passes, the next does not', () => {
    const today = localDateString(now);
    const lastDay = localDateString(new Date(now.getTime() + 10 * DAY));
    const dayAfter = localDateString(new Date(now.getTime() + 11 * DAY));
    expect(validateCustomDay(today, now, 10)).toBe('past');
    expect(validateCustomDay(lastDay, now, 10)).toBeNull();
    expect(validateCustomDay(dayAfter, now, 10)).toBe('too-far');
    expect(validateCustomDay('', now, 10)).toBe('invalid');
  });

  it('is a whole number of days from 1 to 90, and 90 when not given', () => {
    expect(effectiveMaxDays(undefined)).toBe(90);
    expect(effectiveMaxDays(null)).toBe(90);
    expect(effectiveMaxDays(Number.NaN)).toBe(90);
    expect(effectiveMaxDays(30)).toBe(30);
    expect(effectiveMaxDays(12.7)).toBe(12);
    expect(effectiveMaxDays(0)).toBe(1);
    expect(effectiveMaxDays(365)).toBe(90);
  });

  it('offers only the presets within the limit, 7 days first when offered', () => {
    expect(presetsWithin(90)).toEqual({ presets: [1, 7, 30], initial: 7 });
    expect(presetsWithin(10)).toEqual({ presets: [1, 7], initial: 7 });
    expect(presetsWithin(5)).toEqual({ presets: [1], initial: 1 });
  });

  it('refuses a custom date beyond the limit, and keeps the other refusals', () => {
    expect(validateExpiryWithin(new Date(now.getTime() + 10 * DAY), now, 10)).toBeNull();
    expect(validateExpiryWithin(new Date(now.getTime() + 10 * DAY + 60_000), now, 10)).toBe(
      'too-far',
    );
    expect(validateExpiryWithin(new Date(now.getTime() - DAY), now, 10)).toBe('past');
    expect(validateExpiryWithin(new Date(Number.NaN), now, 10)).toBe('invalid');
  });
});

describe('ShareDialog with a lower workspace limit', () => {
  const NOW = new Date('2026-09-30T12:00:00.000Z');
  let fixture: ComponentFixture<ShareDialog>;
  let backend: HttpTestingController;

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const host = () => fixture.nativeElement as HTMLElement;
  const radios = () =>
    [...host().querySelectorAll('mat-radio-button')].map((r) => r.textContent?.trim());

  async function open(data: ShareDialogData): Promise<void> {
    TestBed.configureTestingModule({
      imports: [ShareDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: Clipboard, useValue: { copy: vi.fn() } },
        { provide: NotifyService, useValue: { success: vi.fn(), info: vi.fn(), error: vi.fn() } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ShareDialog);
    fixture.detectChanges();
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    backend.verify();
    vi.useRealTimers();
  });

  it('offers every preset without a limit', async () => {
    await open({ recordId: 'r1', fileName: 'plan.pdf' });
    expect(radios()).toEqual(['1 day', '7 days', '30 days', 'Custom date']);
  });

  it('hides presets beyond the limit and caps the custom date and its hint', async () => {
    await open({ recordId: 'r1', fileName: 'plan.pdf', maxDays: 10 });
    expect(radios()).toEqual(['1 day', '7 days', 'Custom date']);
    const custom = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatRadioButtonHarness.with({ label: 'Custom date' }),
    );
    await custom.check();
    await settle();
    const input = host().querySelector<HTMLInputElement>('input[type=date]');
    expect(input?.getAttribute('max')).toBe(localDateString(new Date(NOW.getTime() + 10 * 864e5)));
    expect(host().textContent).toContain('Up to 10 days ahead');
    if (!input) throw new Error('no date input');
    input.value = '2026-10-20';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    await settle();
    expect(host().textContent).toContain('Choose a date no more than 10 days ahead.');
    backend.expectNone('/api/v1/records/r1/share-links');
  });

  it('starts on 1 day when 7 days is beyond the limit', async () => {
    await open({ recordId: 'r1', fileName: 'plan.pdf', maxDays: 3 });
    const one = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatRadioButtonHarness.with({ label: '1 day' }),
    );
    expect(await one.isChecked()).toBe(true);
    expect(radios()).toEqual(['1 day', 'Custom date']);
  });
});
