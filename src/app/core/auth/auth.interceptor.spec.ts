import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { Session } from '../models';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { SessionStore } from './session.store';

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
  accessToken: 'old-token',
  expiresIn: 900,
};

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let store: SessionStore;
  let refresh: ReturnType<typeof vi.fn>;
  let me: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    refresh = vi.fn();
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
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    store = TestBed.inject(SessionStore);
  });

  afterEach(() => backend.verify());

  it('sends no header when anonymous and the bearer token when signed in', async () => {
    const anonymous = firstValueFrom(http.get('/api/v1/health'));
    const first = backend.expectOne('/api/v1/health');
    expect(first.request.headers.has('Authorization')).toBe(false);
    first.flush({});
    await anonymous;

    store.start(session);
    const signedIn = firstValueFrom(http.get('/api/v1/auth/me'));
    const second = backend.expectOne('/api/v1/auth/me');
    expect(second.request.headers.get('Authorization')).toBe('Bearer old-token');
    second.flush({});
    await signedIn;
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    store.start(session);
    refresh.mockImplementation(async () => {
      const renewed = { ...session, accessToken: 'new-token' };
      store.start(renewed);
      return renewed;
    });
    const call = firstValueFrom(http.get<{ ok: boolean }>('/api/v1/records'));
    backend
      .expectOne('/api/v1/records')
      .flush({ code: 'UNAUTHENTICATED' }, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    await Promise.resolve();
    const retry = backend.expectOne('/api/v1/records');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new-token');
    retry.flush({ ok: true });
    expect(await call).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('sends the user to sign-in when the refresh fails', async () => {
    store.start(session);
    refresh.mockResolvedValue(null);
    const call = firstValueFrom(http.get('/api/v1/records'));
    backend.expectOne('/api/v1/records').flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(call).rejects.toBeTruthy();
    expect(navigate).toHaveBeenCalledWith(['/sign-in'], {
      queryParams: { returnUrl: '/records/1' },
    });
    backend.expectNone('/api/v1/records');
  });

  it('leaves the #fragment out of the return url after a failed refresh', async () => {
    (TestBed.inject(Router) as unknown as { url: string }).url = '/s?x=1#share-token';
    store.start(session);
    refresh.mockResolvedValue(null);
    const call = firstValueFrom(http.get('/api/v1/records'));
    backend.expectOne('/api/v1/records').flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(call).rejects.toBeTruthy();
    expect(navigate).toHaveBeenCalledWith(['/sign-in'], { queryParams: { returnUrl: '/s?x=1' } });
  });

  it('never resends a request for another user a refresh brought in, and signs out', async () => {
    const other: Session = {
      ...session,
      user: { ...session.user, id: 'u2', email: 'b@b.io', displayName: 'B' },
      accessToken: 'token-of-b',
    };
    store.start(session);
    refresh.mockImplementation(async () => {
      store.start(other);
      return other;
    });
    const call = firstValueFrom(http.get('/api/v1/records'));
    backend.expectOne('/api/v1/records').flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(call).rejects.toMatchObject({ status: 401 });
    expect(refresh).toHaveBeenCalledOnce();
    expect(store.isSignedIn()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/sign-in'], {
      queryParams: { returnUrl: '/records/1' },
    });
    backend.expectNone('/api/v1/records');
  });

  it('does not renew a request of the user who was signed in before, and keeps the new one', async () => {
    const other: Session = {
      ...session,
      user: { ...session.user, id: 'u2', email: 'b@b.io', displayName: 'B' },
      accessToken: 'token-of-b',
    };
    store.start(session);
    const call = firstValueFrom(http.get('/api/v1/records'));
    store.start(other);
    backend.expectOne('/api/v1/records').flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(call).rejects.toMatchObject({ status: 401 });
    expect(refresh).not.toHaveBeenCalled();
    expect(store.user()?.id).toBe('u2');
    expect(navigate).not.toHaveBeenCalled();
    backend.expectNone('/api/v1/records');
  });

  it('never retries the auth endpoints themselves', async () => {
    store.start(session);
    const call = firstValueFrom(http.post('/api/v1/auth/sign-in', {}));
    backend
      .expectOne('/api/v1/auth/sign-in')
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(call).rejects.toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('re-reads the signed-in user on a 403, and passes the refusal on without a retry', async () => {
    store.start(session);
    const call = firstValueFrom(http.get('/api/v1/invitations'));
    backend
      .expectOne('/api/v1/invitations')
      .flush({ code: 'FORBIDDEN' }, { status: 403, statusText: 'Forbidden' });
    await expect(call).rejects.toMatchObject({ status: 403 });
    expect(me).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does not re-read the user for a 403 from the auth endpoints, or when anonymous', async () => {
    store.start(session);
    const own = firstValueFrom(http.get('/api/v1/auth/me'));
    backend.expectOne('/api/v1/auth/me').flush({}, { status: 403, statusText: 'Forbidden' });
    await expect(own).rejects.toBeTruthy();

    store.clear();
    const anonymous = firstValueFrom(http.get('/api/v1/records'));
    backend.expectOne('/api/v1/records').flush({}, { status: 403, statusText: 'Forbidden' });
    await expect(anonymous).rejects.toBeTruthy();
    expect(me).not.toHaveBeenCalled();
  });
});
