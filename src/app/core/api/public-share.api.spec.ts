import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { authInterceptor } from '../auth/auth.interceptor';
import { AuthService } from '../auth/auth.service';
import { SessionStore } from '../auth/session.store';
import type { Session } from '../models';
import { toApiError } from './api-error';
import { API_TIMEOUT_MS, ApiService } from './api.service';
import { PublicShareApi } from './public-share.api';
import type { PublicShareView, UnlockResult } from './share-links.models';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcde';
const ACCESS = 'proof-value';

const session: Session = {
  user: {
    id: 'u1',
    email: 'a@b.io',
    displayName: 'A',
    role: 'member',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'Acme', slug: 'acme' },
  accessToken: 'session-token',
  expiresIn: 900,
};

const file: PublicShareView = {
  passwordRequired: false,
  fileName: 'plan.pdf',
  size: 1024,
  mimeType: 'application/pdf',
  sharedByName: 'Ann',
  expiresAt: '2026-10-07T12:00:00.000Z',
  inlinePreview: true,
};

describe('PublicShareApi', () => {
  let api: PublicShareApi;
  let backend: HttpTestingController;
  let refresh: ReturnType<typeof vi.fn>;
  let me: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    refresh = vi.fn().mockResolvedValue(null);
    me = vi.fn().mockResolvedValue({ user: session.user, tenant: session.tenant });
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { refresh, me } },
        { provide: Router, useValue: { navigate, url: '/records/1' } },
      ],
    });
    TestBed.inject(SessionStore).start(session);
    api = TestBed.inject(PublicShareApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('sends no session token, while the app’s own calls do', async () => {
    const own = TestBed.inject(ApiService).get('/folders/root');
    const ownRequest = backend.expectOne('/api/v1/folders/root');
    expect(ownRequest.request.headers.get('Authorization')).toBe('Bearer session-token');
    ownRequest.flush({});
    await own;

    const resolving = api.resolve(TOKEN);
    const request = backend.expectOne('/api/v1/public/share-link');
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.withCredentials).toBe(false);
    request.flush(file);
    await resolving;
  });

  it('resolves a link with the token in a header and nowhere in the URL', async () => {
    const resolving = api.resolve(TOKEN);
    const request = backend.expectOne({ method: 'GET', url: '/api/v1/public/share-link' });
    expect(request.request.headers.get('X-Share-Token')).toBe(TOKEN);
    expect(request.request.headers.has('X-Share-Access')).toBe(false);
    expect(request.request.urlWithParams).not.toContain(TOKEN);
    expect(request.request.params.keys()).toEqual([]);
    request.flush(file);
    expect(await resolving).toEqual(file);
  });

  it('sends the access proof once the link is unlocked', async () => {
    const resolving = api.resolve(TOKEN, ACCESS);
    const request = backend.expectOne('/api/v1/public/share-link');
    expect(request.request.headers.get('X-Share-Token')).toBe(TOKEN);
    expect(request.request.headers.get('X-Share-Access')).toBe(ACCESS);
    request.flush({ passwordRequired: true });
    expect(await resolving).toEqual({ passwordRequired: true });
  });

  it('unlocks with the password in the body and the token in a header', async () => {
    const result: UnlockResult = {
      access: ACCESS,
      accessExpiresAt: '2026-09-30T12:30:00.000Z',
      file,
    };
    const unlocking = api.unlock(TOKEN, 'secret-pass');
    const request = backend.expectOne({ method: 'POST', url: '/api/v1/public/share-link/unlock' });
    expect(request.request.body).toEqual({ password: 'secret-pass' });
    expect(request.request.headers.get('X-Share-Token')).toBe(TOKEN);
    expect(request.request.headers.has('X-Share-Access')).toBe(false);
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.urlWithParams).not.toContain(TOKEN);
    request.flush(result);
    expect(await unlocking).toEqual(result);
  });

  it('downloads the file as a Blob, asking only for the disposition in the URL', async () => {
    const downloading = api.content(TOKEN, ACCESS, 'attachment');
    const request = backend.expectOne(
      (r) => r.method === 'GET' && r.url === '/api/v1/public/share-link/content',
    );
    expect(request.request.responseType).toBe('blob');
    expect(request.request.params.keys()).toEqual(['disposition']);
    expect(request.request.params.get('disposition')).toBe('attachment');
    expect(request.request.headers.get('X-Share-Token')).toBe(TOKEN);
    expect(request.request.headers.get('X-Share-Access')).toBe(ACCESS);
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.urlWithParams).not.toContain(TOKEN);
    expect(request.request.urlWithParams).not.toContain(ACCESS);
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });
    request.flush(blob);
    expect(await downloading).toBe(blob);
  });

  it('asks for an inline copy without a proof on an unprotected link', async () => {
    const previewing = api.content(TOKEN, undefined, 'inline');
    const request = backend.expectOne((r) => r.url === '/api/v1/public/share-link/content');
    expect(request.request.params.get('disposition')).toBe('inline');
    expect(request.request.headers.has('X-Share-Access')).toBe(false);
    request.flush(new Blob(['x']));
    await previewing;
  });

  it('passes a refusal through without refreshing the session or leaving the page', async () => {
    const resolving = api.resolve(TOKEN);
    backend
      .expectOne('/api/v1/public/share-link')
      .flush(
        { statusCode: 401, code: 'UNAUTHORIZED', message: 'x' },
        { status: 401, statusText: 'Unauthorized' },
      );
    await expect(resolving).rejects.toMatchObject({ status: 401 });
    const unlocking = api.unlock(TOKEN, 'wrong-pass');
    backend
      .expectOne('/api/v1/public/share-link/unlock')
      .flush(
        { statusCode: 403, code: 'SHARE_LINK_PASSWORD_INCORRECT', message: 'Wrong password' },
        { status: 403, statusText: 'Forbidden' },
      );
    await expect(unlocking).rejects.toMatchObject({ status: 403 });
    expect(refresh).not.toHaveBeenCalled();
    expect(me).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  describe('a refused download', () => {
    const jsonBlob = (body: unknown) =>
      new Blob([JSON.stringify(body)], { type: 'application/json' });

    it('keeps the server’s error code although the body arrived as a Blob', async () => {
      const downloading = api.content(TOKEN, undefined, 'attachment');
      backend
        .expectOne((r) => r.url === '/api/v1/public/share-link/content')
        .flush(
          jsonBlob({
            statusCode: 403,
            code: 'SHARE_LINK_PASSWORD_REQUIRED',
            message: 'This link needs its password',
          }),
          { status: 403, statusText: 'Forbidden' },
        );
      const error = toApiError(await downloading.catch((e: unknown) => e));
      expect(error).toMatchObject({
        status: 403,
        code: 'SHARE_LINK_PASSWORD_REQUIRED',
        message: 'This link needs its password',
      });
    });

    it('keeps the uniform not-found answer of a dead link', async () => {
      const downloading = api.content(TOKEN, ACCESS, 'inline');
      backend
        .expectOne((r) => r.url === '/api/v1/public/share-link/content')
        .flush(jsonBlob({ statusCode: 404, code: 'NOT_FOUND', message: 'Share link not found' }), {
          status: 404,
          statusText: 'Not Found',
        });
      const error = await downloading.catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HttpErrorResponse);
      const url = (error as HttpErrorResponse).url ?? '';
      expect(url).toBe('/api/v1/public/share-link/content?disposition=inline');
      expect(url).not.toContain(TOKEN);
      expect(url).not.toContain(ACCESS);
      expect(toApiError(error)).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    });

    it('leaves a body that is not JSON as it came', async () => {
      const downloading = api.content(TOKEN, undefined, 'attachment');
      const body = new Blob(['<html>Bad gateway</html>'], { type: 'text/html' });
      backend
        .expectOne((r) => r.url === '/api/v1/public/share-link/content')
        .flush(body, { status: 502, statusText: 'Bad Gateway' });
      const error = await downloading.catch((e: unknown) => e);
      expect((error as HttpErrorResponse).error).toBe(body);
      expect(toApiError(error)).toMatchObject({ status: 502, code: 'HTTP_502' });
    });
  });
});

describe('PublicShareApi timeout', () => {
  let api: PublicShareApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_TIMEOUT_MS, useValue: 10 },
      ],
    });
    api = TestBed.inject(PublicShareApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('fails a resolve that gets no answer with TIMEOUT and cancels it', async () => {
    const resolving = api.resolve(TOKEN);
    const request = backend.expectOne('/api/v1/public/share-link');
    expect(toApiError(await resolving.catch((e: unknown) => e)).code).toBe('TIMEOUT');
    expect(request.cancelled).toBe(true);
  });

  it('fails an unlock that gets no answer with TIMEOUT', async () => {
    const unlocking = api.unlock(TOKEN, 'secret-pass');
    const request = backend.expectOne('/api/v1/public/share-link/unlock');
    expect(toApiError(await unlocking.catch((e: unknown) => e)).code).toBe('TIMEOUT');
    expect(request.cancelled).toBe(true);
  });

  it('never times out the file download', async () => {
    const downloading = api.content(TOKEN, undefined, 'attachment');
    await wait(30);
    const request = backend.expectOne((r) => r.url === '/api/v1/public/share-link/content');
    expect(request.cancelled).toBe(false);
    request.flush(new Blob(['data']));
    expect(await downloading).toBeInstanceOf(Blob);
  });
});
