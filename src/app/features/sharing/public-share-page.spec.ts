import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { ApiService } from '../../core/api/api.service';
import { PublicShareApi } from '../../core/api/public-share.api';
import { ShareLinksApi } from '../../core/api/share-links.api';
import type { PublicShareView, UnlockResult } from '../../core/api/share-links.models';
import { AuthService } from '../../core/auth/auth.service';
import { SessionStore } from '../../core/auth/session.store';
import { PublicSharePage } from './public-share-page';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcde';
const ACCESS = 'proof-value';

const file = (over: Partial<PublicShareView> = {}): PublicShareView => ({
  passwordRequired: false,
  fileName: 'plan.pdf',
  size: 2048,
  mimeType: 'application/pdf',
  sharedByName: 'Ann Sharer',
  expiresAt: '2026-10-07T12:00:00.000Z',
  inlinePreview: false,
  ...over,
});

const httpError = (status: number, code: string, message: string) =>
  new HttpErrorResponse({ status, error: { statusCode: status, code, message } });

const SERVER_NOT_FOUND = 'That share link does not exist';
const NOT_FOUND = () => httpError(404, 'NOT_FOUND', SERVER_NOT_FOUND);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const forbidden = (token: unknown, name: string) => ({
  provide: token,
  useFactory: () => {
    throw new Error(`${name} must never be injected on the public share page`);
  },
});

describe('PublicSharePage', () => {
  let fixture: ComponentFixture<PublicSharePage>;
  const resolve = vi.fn<PublicShareApi['resolve']>();
  const unlock = vi.fn<PublicShareApi['unlock']>();
  const content = vi.fn<PublicShareApi['content']>();
  const createObjectURL = vi.fn<(blob: Blob) => string>();
  const revokeObjectURL = vi.fn<(url: string) => void>();
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  let clicks: HTMLAnchorElement[];

  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';
  const heading = () => host().querySelector('h1')?.textContent?.trim();
  const button = (label: string) =>
    [...host().querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as
      HTMLButtonElement | undefined;
  const robots = () => TestBed.inject(Meta).getTag("name='robots'");
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
    fixture.detectChanges();
  };

  async function mount(fragment: string | null = TOKEN): Promise<void> {
    TestBed.configureTestingModule({
      imports: [PublicSharePage],
      providers: [
        { provide: PublicShareApi, useValue: { resolve, unlock, content } },
        { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
        forbidden(ApiService, 'ApiService'),
        forbidden(SessionStore, 'SessionStore'),
        forbidden(AuthService, 'AuthService'),
        forbidden(ShareLinksApi, 'ShareLinksApi'),
      ],
    });
    fixture = TestBed.createComponent(PublicSharePage);
    fixture.detectChanges();
    await settle();
  }

  async function typePassword(value: string): Promise<void> {
    const input = host().querySelector<HTMLInputElement>('input');
    if (!input) throw new Error('no password input');
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    host().querySelector('form')?.dispatchEvent(new Event('submit'));
    await settle();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    createObjectURL.mockImplementation(() => `blob:url-${createObjectURL.mock.calls.length}`);
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    clicks = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push(this);
    });
  });

  afterEach(() => {
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke ?? (() => undefined);
    vi.restoreAllMocks();
    document.head.querySelector('meta[name=robots]')?.remove();
  });

  it('shows not found for a missing token without calling the server', async () => {
    await mount(null);
    expect(heading()).toBe('Share link not found');
    expect(resolve).not.toHaveBeenCalled();
    expect(content).not.toHaveBeenCalled();
  });

  it('shows not found for a malformed token without calling the server', async () => {
    await mount(`${TOKEN.slice(0, 42)}+`);
    expect(heading()).toBe('Share link not found');
    expect(resolve).not.toHaveBeenCalled();
  });

  it('reads the token from the fragment and resolves it', async () => {
    resolve.mockResolvedValue(file());
    await mount();
    expect(resolve).toHaveBeenCalledWith(TOKEN, undefined);
  });

  it('shows loading while the link resolves', async () => {
    resolve.mockReturnValue(new Promise(() => undefined));
    await mount();
    expect(host().querySelector('mat-spinner')?.getAttribute('aria-label')).toBe(
      'Opening the shared file',
    );
  });

  it('shows the server’s not-found message for a dead link', async () => {
    resolve.mockRejectedValue(NOT_FOUND());
    await mount();
    expect(heading()).toBe(SERVER_NOT_FOUND);
    expect(text()).toContain('Ask the person who shared it for a new one.');
  });

  it('offers a retry when the server cannot be reached', async () => {
    resolve.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    resolve.mockResolvedValueOnce(file());
    await mount();
    expect(heading()).toBe('Could not open the link');
    expect(text()).toContain('Cannot reach the server');
    button('Try again')?.click();
    await settle();
    expect(heading()).toBe('plan.pdf');
  });

  it('shows the file with its size, sharer and expiry, and nothing else about it', async () => {
    resolve.mockResolvedValue(file());
    await mount();
    expect(heading()).toBe('plan.pdf');
    expect(text()).toContain('2.0 KB');
    expect(text()).toContain('· PDF');
    expect(text()).toContain('Shared by Ann Sharer · expires');
    expect(host().querySelector('app-brand-mark')).not.toBeNull();
    expect(host().querySelector('mat-icon.file-icon')).not.toBeNull();
    expect(button('Download')).toBeDefined();
    expect(host().querySelector('[role=region][aria-label=Preview]')).toBeNull();
  });

  it('downloads through the public API as an attachment and saves it under its name', async () => {
    resolve.mockResolvedValue(file());
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });
    content.mockResolvedValue(blob);
    await mount();
    button('Download')?.click();
    await settle();
    expect(content).toHaveBeenCalledWith(TOKEN, undefined, 'attachment');
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicks.map((a) => a.download)).toEqual(['plan.pdf']);
  });

  it('shows a download failure next to the button', async () => {
    resolve.mockResolvedValue(file());
    content.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await mount();
    button('Download')?.click();
    await settle();
    expect(host().querySelector('[role=alert]')?.textContent).toContain('Cannot reach the server');
    expect(heading()).toBe('plan.pdf');
  });

  it('shows not found when the link dies before the download', async () => {
    resolve.mockResolvedValue(file());
    content.mockRejectedValue(NOT_FOUND());
    await mount();
    button('Download')?.click();
    await settle();
    expect(heading()).toBe(SERVER_NOT_FOUND);
  });

  describe('with a password', () => {
    const unlocked: UnlockResult = {
      access: ACCESS,
      accessExpiresAt: '2026-09-30T12:30:00.000Z',
      file: file({ fileName: 'secret.pdf' }),
    };
    it('moves focus to the file’s heading after the right password', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockResolvedValue(unlocked);
      await mount();
      await typePassword('right-password');
      const h1 = host().querySelector('h1');
      expect(h1?.textContent?.trim()).toBe('secret.pdf');
      expect(h1?.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(h1);
    });

    it('moves focus to the password heading when the proof has expired', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockResolvedValue(unlocked);
      content.mockRejectedValue(
        httpError(403, 'SHARE_LINK_PASSWORD_REQUIRED', 'Password required'),
      );
      await mount();
      await typePassword('right-password');
      button('Download')?.click();
      await settle();
      const h1 = host().querySelector('h1');
      expect(h1?.textContent?.trim()).toBe('This file is protected');
      expect(document.activeElement).toBe(h1);
    });

    it('asks for the password, with a labelled field and a named show/hide toggle', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      await mount();
      expect(heading()).toBe('This file is protected');
      expect(host().querySelector('mat-label')?.textContent).toContain('Password');
      const input = host().querySelector<HTMLInputElement>('input');
      expect(input?.type).toBe('password');
      const toggle = host().querySelector<HTMLButtonElement>('button[aria-label="Show password"]');
      toggle?.click();
      fixture.detectChanges();
      expect(input?.type).toBe('text');
      expect(host().querySelector('button[aria-label="Hide password"]')).not.toBeNull();
      expect(text()).not.toContain('plan.pdf');
    });

    it('shows the server message for a wrong password and stays on the form', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockRejectedValue(
        httpError(403, 'SHARE_LINK_PASSWORD_INCORRECT', 'The password is not correct'),
      );
      await mount();
      await typePassword('wrong-password');
      expect(unlock).toHaveBeenCalledWith(TOKEN, 'wrong-password');
      expect(host().querySelector('[role=alert]')?.textContent).toContain(
        'The password is not correct',
      );
      expect(heading()).toBe('This file is protected');
    });

    it('shows the per-IP throttle message and stays on the form', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockRejectedValue(httpError(429, 'RATE_LIMITED', 'Too many requests, slow down'));
      await mount();
      await typePassword('any-password');
      expect(host().querySelector('[role=alert]')?.textContent).toContain(
        'Too many requests, slow down',
      );
      expect(heading()).toBe('This file is protected');
    });

    it('asks for a password before sending an empty one', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      await mount();
      await typePassword('');
      expect(unlock).not.toHaveBeenCalled();
      expect(host().querySelector('[role=alert]')?.textContent).toContain('Enter the password.');
    });

    it('shows the lockout message', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockRejectedValue(
        httpError(429, 'SHARE_LINK_LOCKED', 'Too many attempts. Try again in 15 minutes.'),
      );
      await mount();
      await typePassword('any-password');
      expect(host().querySelector('[role=alert]')?.textContent).toContain(
        'Too many attempts. Try again in 15 minutes.',
      );
    });

    it('opens the file after the right password, and downloads with the proof', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockResolvedValue(unlocked);
      content.mockResolvedValue(new Blob(['x']));
      await mount();
      await typePassword('right-password');
      expect(heading()).toBe('secret.pdf');
      button('Download')?.click();
      await settle();
      expect(content).toHaveBeenCalledWith(TOKEN, ACCESS, 'attachment');
    });

    it('never puts the proof or token in browser storage', async () => {
      localStorage.clear();
      sessionStorage.clear();
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockResolvedValue(unlocked);
      await mount();
      await typePassword('right-password');
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    });

    it('returns to the password form when the proof has expired', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockResolvedValueOnce(unlocked);
      content.mockRejectedValueOnce(
        httpError(403, 'SHARE_LINK_PASSWORD_REQUIRED', 'Password required'),
      );
      await mount();
      await typePassword('right-password');
      button('Download')?.click();
      await settle();
      expect(heading()).toBe('This file is protected');
      expect(text()).toContain('Password required');
      unlock.mockResolvedValueOnce({ ...unlocked, access: 'new-proof' });
      content.mockResolvedValueOnce(new Blob(['x']));
      await typePassword('right-password');
      button('Download')?.click();
      await settle();
      expect(content).toHaveBeenLastCalledWith(TOKEN, 'new-proof', 'attachment');
    });

    it('shows not found when the link dies while the password is typed', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockRejectedValue(NOT_FOUND());
      await mount();
      await typePassword('any-password');
      expect(heading()).toBe(SERVER_NOT_FOUND);
    });
  });

  describe('inline preview', () => {
    it('makes no preview when the served bytes are not the kind resolve promised', async () => {
      resolve.mockResolvedValue(
        file({ fileName: 'photo.png', mimeType: 'image/png', inlinePreview: true }),
      );
      content.mockResolvedValue(new Blob(['<script>x</script>'], { type: 'text/html' }));
      await mount();
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(host().querySelector('img')).toBeNull();
      expect(host().querySelector('iframe')).toBeNull();
      expect(text()).toContain('No preview right now. Download the file to open it.');
    });

    it('makes no text preview from bytes served as another type', async () => {
      resolve.mockResolvedValue(
        file({ fileName: 'notes.txt', mimeType: 'text/plain', inlinePreview: true }),
      );
      content.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
      await mount();
      expect(host().querySelector('pre')).toBeNull();
      expect(createObjectURL).not.toHaveBeenCalled();
    });

    it('goes back to the password form when the preview finds the proof expired', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockResolvedValue({
        access: ACCESS,
        accessExpiresAt: '2026-09-30T12:30:00.000Z',
        file: file({ mimeType: 'image/png', inlinePreview: true }),
      });
      content.mockRejectedValue(
        httpError(403, 'SHARE_LINK_PASSWORD_REQUIRED', 'Password required again'),
      );
      await mount();
      await typePassword('right-password');
      expect(content).toHaveBeenCalledWith(TOKEN, ACCESS, 'inline');
      expect(heading()).toBe('This file is protected');
      expect(text()).toContain('Password required again');
      expect(createObjectURL).not.toHaveBeenCalled();
    });

    it('previews an image through an object URL, revoked on leaving the page', async () => {
      resolve.mockResolvedValue(
        file({ fileName: 'photo.png', mimeType: 'image/png', inlinePreview: true }),
      );
      content.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
      await mount();
      expect(content).toHaveBeenCalledWith(TOKEN, undefined, 'inline');
      const img = host().querySelector('img');
      expect(img?.getAttribute('src')).toBe('blob:url-1');
      expect(img?.getAttribute('alt')).toBe('photo.png');
      fixture.destroy();
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:url-1');
    });

    it('previews a PDF in a titled frame', async () => {
      resolve.mockResolvedValue(file({ inlinePreview: true }));
      content.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
      await mount();
      const frame = host().querySelector('iframe');
      expect(frame?.getAttribute('title')).toBe('Preview of plan.pdf');
      expect(createObjectURL.mock.calls[0][0].type).toBe('application/pdf');
    });

    it('previews text as text, with no frame and no object URL', async () => {
      resolve.mockResolvedValue(
        file({ fileName: 'notes.txt', mimeType: 'text/plain', inlinePreview: true }),
      );
      content.mockResolvedValue(new Blob(['<b>hello</b>'], { type: 'text/plain' }));
      await mount();
      expect(host().querySelector('pre')?.textContent).toBe('<b>hello</b>');
      expect(host().querySelector('b')).toBeNull();
      expect(host().querySelector('iframe')).toBeNull();
      expect(createObjectURL).not.toHaveBeenCalled();
    });

    it('asks for nothing inline when the server did not mark the file safe to show', async () => {
      resolve.mockResolvedValue(file({ mimeType: 'image/png', inlinePreview: false }));
      await mount();
      expect(content).not.toHaveBeenCalled();
    });

    it('makes no object URL for a preview that arrives after the page is gone', async () => {
      const late = deferred<Blob>();
      resolve.mockResolvedValue(file({ mimeType: 'image/png', inlinePreview: true }));
      content.mockReturnValue(late.promise);
      await mount();
      fixture.destroy();
      late.resolve(new Blob(['png'], { type: 'image/png' }));
      await new Promise((r) => setTimeout(r, 0));
      expect(createObjectURL).not.toHaveBeenCalled();
    });

    it('falls back to Download when the preview fails', async () => {
      resolve.mockResolvedValue(file({ mimeType: 'image/png', inlinePreview: true }));
      content.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
      await mount();
      expect(text()).toContain('No preview right now. Download the file to open it.');
      expect(button('Download')).toBeDefined();
    });

    it('revokes the preview URL when the page goes back to the password form', async () => {
      resolve.mockResolvedValue({ passwordRequired: true });
      unlock.mockResolvedValue({
        access: ACCESS,
        accessExpiresAt: '2026-09-30T12:30:00.000Z',
        file: file({ mimeType: 'image/png', inlinePreview: true }),
      });
      content.mockResolvedValueOnce(new Blob(['png'], { type: 'image/png' }));
      content.mockRejectedValueOnce(
        httpError(403, 'SHARE_LINK_PASSWORD_REQUIRED', 'Password required'),
      );
      await mount();
      await typePassword('right-password');
      expect(host().querySelector('img')).not.toBeNull();
      button('Download')?.click();
      await settle();
      expect(heading()).toBe('This file is protected');
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:url-1');
    });
  });

  it('adds a noindex robots tag while shown, and removes it on leaving', async () => {
    resolve.mockResolvedValue(file());
    expect(document.head.querySelector('meta[name=robots]')).toBeNull();
    await mount();
    expect(robots()?.getAttribute('content')).toBe('noindex');
    fixture.destroy();
    expect(robots()).toBeNull();
  });

  it('offers no theme toggle', async () => {
    resolve.mockResolvedValue(file());
    await mount();
    expect(host().querySelector('[aria-label*="theme" i]')).toBeNull();
  });
});
