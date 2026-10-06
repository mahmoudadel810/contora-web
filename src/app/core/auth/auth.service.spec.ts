import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../api/api.service';
import type { Session, User } from '../models';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { SessionStore } from './session.store';

const admin: User = {
  id: 'u1',
  email: 'a@b.io',
  displayName: 'A',
  role: 'admin',
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
};
const session: Session = {
  user: admin,
  tenant: { id: 't1', name: 'Acme', slug: 'acme' },
  accessToken: 'token',
  expiresIn: 900,
};

describe('AuthService role re-sync', () => {
  let backend: HttpTestingController;
  let store: SessionStore;
  let auth: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    store = TestBed.inject(SessionStore);
    auth = TestBed.inject(AuthService);
    store.start(session);
  });

  afterEach(() => backend.verify());

  it('reads the user once for callers that ask at the same time, and applies the new role', async () => {
    const first = auth.me();
    const second = auth.me();
    backend
      .expectOne('/api/v1/auth/me')
      .flush({ user: { ...admin, role: 'member' }, tenant: session.tenant });
    await Promise.all([first, second]);
    expect(store.isAdmin()).toBe(false);
  });

  it('does not put a late answer for the previous user onto the next one', async () => {
    const late = auth.me();
    store.start({ ...session, user: { ...admin, id: 'u2', displayName: 'B' } });
    backend
      .expectOne('/api/v1/auth/me')
      .flush({ user: { ...admin, role: 'member' }, tenant: session.tenant });
    await late;
    expect(store.user()?.id).toBe('u2');
    expect(store.isAdmin()).toBe(true);
  });

  it('reads again for the next user instead of joining the read of the previous one', async () => {
    const next: User = { ...admin, id: 'u2', displayName: 'B', role: 'member' };
    const forA = auth.me();
    store.start({ ...session, user: next });
    const forB = auth.me();
    const reads = backend.match('/api/v1/auth/me');
    expect(reads).toHaveLength(2);
    reads[0].flush({ user: admin, tenant: session.tenant });
    await forA;
    expect(store.user()?.id).toBe('u2');
    const again = auth.me();
    backend.expectNone('/api/v1/auth/me');
    reads[1].flush({ user: next, tenant: session.tenant });
    expect((await forB).user.id).toBe('u2');
    expect((await again).user.id).toBe('u2');
    expect(store.user()?.id).toBe('u2');
  });

  it('drops an answer read before the same user signed out and back in', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const late = auth.me();
    const signedOut = auth.signOut();
    backend.expectOne('/api/v1/auth/sign-out').flush({});
    await signedOut;
    const signedIn = auth.signIn({ email: admin.email, password: 'secret' });
    backend.expectOne('/api/v1/auth/sign-in').flush(session);
    await signedIn;
    backend
      .expectOne('/api/v1/auth/me')
      .flush({ user: { ...admin, role: 'member' }, tenant: session.tenant });
    await late;
    expect(store.isAdmin()).toBe(true);
  });

  it('keeps applying a read across a token refresh for the same user', async () => {
    const read = auth.me();
    const refreshed = auth.refresh();
    backend.expectOne('/api/v1/auth/refresh').flush({ ...session, accessToken: 'token-2' });
    await refreshed;
    backend
      .expectOne('/api/v1/auth/me')
      .flush({ user: { ...admin, role: 'member' }, tenant: session.tenant });
    await read;
    expect(store.isAdmin()).toBe(false);
  });

  it('keeps a saved display name when a read started before the save answers after it', async () => {
    const read = auth.me();
    const saved = auth.updateProfile('Ada Renamed');
    backend
      .expectOne({ method: 'PATCH', url: '/api/v1/auth/me' })
      .flush({ ...admin, displayName: 'Ada Renamed' });
    await saved;
    backend
      .expectOne({ method: 'GET', url: '/api/v1/auth/me' })
      .flush({ user: admin, tenant: session.tenant });
    await read;
    expect(store.user()?.displayName).toBe('Ada Renamed');
  });

  it('keeps the user a password change returns when a read started before it answers after it', async () => {
    const read = auth.me();
    const changed = auth.changePassword('old-secret', 'new-secret');
    backend
      .expectOne('/api/v1/auth/change-password')
      .flush({ ...session, user: { ...admin, role: 'member' }, accessToken: 'token-2' });
    await changed;
    backend.expectOne('/api/v1/auth/me').flush({ user: admin, tenant: session.tenant });
    await read;
    expect(store.isAdmin()).toBe(false);
    expect(store.accessToken()).toBe('token-2');
  });

  it('does not put a profile save that answers after a sign-out onto the next user', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const next: User = { ...admin, id: 'u2', email: 'b@b.io', displayName: 'B', role: 'member' };
    const saved = auth.updateProfile('Ada Renamed');
    const save = backend.expectOne({ method: 'PATCH', url: '/api/v1/auth/me' });
    const signedOut = auth.signOut();
    backend.expectOne('/api/v1/auth/sign-out').flush({});
    await signedOut;
    const signedIn = auth.signIn({ email: next.email, password: 'secret' });
    backend
      .expectOne('/api/v1/auth/sign-in')
      .flush({ ...session, user: next, accessToken: 'token-b' });
    await signedIn;
    const version = store.userVersion;
    save.flush({ ...admin, displayName: 'Ada Renamed' });
    await saved;
    expect(store.user()).toEqual(next);
    expect(store.isAdmin()).toBe(false);
    expect(store.accessToken()).toBe('token-b');
    expect(store.userVersion).toBe(version);
  });

  it('still applies a read that started after a save', async () => {
    const saved = auth.updateProfile('Ada Renamed');
    backend
      .expectOne({ method: 'PATCH', url: '/api/v1/auth/me' })
      .flush({ ...admin, displayName: 'Ada Renamed' });
    await saved;
    const read = auth.me();
    backend.expectOne({ method: 'GET', url: '/api/v1/auth/me' }).flush({
      user: { ...admin, displayName: 'Ada Renamed', role: 'member' },
      tenant: session.tenant,
    });
    await read;
    expect(store.isAdmin()).toBe(false);
    expect(store.user()?.displayName).toBe('Ada Renamed');
  });

  it('reads again after a save instead of joining a read that started before it', async () => {
    const before = auth.me();
    const saved = auth.updateProfile('Ada Renamed');
    backend
      .expectOne({ method: 'PATCH', url: '/api/v1/auth/me' })
      .flush({ ...admin, displayName: 'Ada Renamed' });
    await saved;
    const after = auth.me();
    const reads = backend.match({ method: 'GET', url: '/api/v1/auth/me' });
    expect(reads).toHaveLength(2);
    reads[0].flush({ user: admin, tenant: session.tenant });
    await before;
    expect(store.user()?.displayName).toBe('Ada Renamed');
    reads[1].flush({
      user: { ...admin, displayName: 'Ada Renamed', role: 'member' },
      tenant: session.tenant,
    });
    expect((await after).user.role).toBe('member');
    expect(store.isAdmin()).toBe(false);
  });

  it('asks the server once when several requests are refused together', async () => {
    const api = TestBed.inject(ApiService);
    const paths = ['/invitations', '/members'];
    const calls = paths.map((path) => api.get(path).catch(() => 'refused'));
    for (const path of paths) {
      backend.expectOne(`/api/v1${path}`).flush({}, { status: 403, statusText: 'Forbidden' });
    }
    expect(await Promise.all(calls)).toEqual(['refused', 'refused']);
    backend
      .expectOne('/api/v1/auth/me')
      .flush({ user: { ...admin, role: 'member' }, tenant: session.tenant });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.isAdmin()).toBe(false);
  });
});

describe('AuthService refresh', () => {
  let backend: HttpTestingController;
  let store: SessionStore;
  let auth: AuthService;
  let http: HttpClient;
  const other: Session = {
    ...session,
    user: { ...admin, id: 'u2', email: 'b@b.io', displayName: 'B' },
    accessToken: 'token-of-b',
  };
  const unauthorized = { status: 401, statusText: 'Unauthorized' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    store = TestBed.inject(SessionStore);
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpClient);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    store.start(session);
  });

  afterEach(() => backend.verify());

  it('drops an answer that arrives after a sign-out, and the request is not resent', async () => {
    const call = firstValueFrom(http.get('/api/v1/records'));
    backend.expectOne('/api/v1/records').flush({}, unauthorized);
    const refresh = backend.expectOne('/api/v1/auth/refresh');
    store.clear();
    refresh.flush({ ...session, accessToken: 'token-2' });
    await expect(call).rejects.toMatchObject({ status: 401 });
    expect(store.isSignedIn()).toBe(false);
    backend.expectNone('/api/v1/records');
  });

  it('does not clear a session started while a failing refresh was on its way', async () => {
    const answer = auth.refresh();
    const refresh = backend.expectOne('/api/v1/auth/refresh');
    store.start(other);
    refresh.flush({}, unauthorized);
    expect(await answer).toBeNull();
    expect(store.user()?.id).toBe('u2');
  });

  it('does not start another user while one is signed in, and hands the answer back', async () => {
    const answer = auth.refresh();
    backend.expectOne('/api/v1/auth/refresh').flush(other);
    expect((await answer)?.user.id).toBe('u2');
    expect(store.user()?.id).toBe('u1');
    expect(store.accessToken()).toBe('token');
  });

  it('signs out, without a retry, when the refresh cookie now belongs to another user', async () => {
    const call = firstValueFrom(http.get('/api/v1/records'));
    backend.expectOne('/api/v1/records').flush({}, unauthorized);
    backend.expectOne('/api/v1/auth/refresh').flush(other);
    await expect(call).rejects.toMatchObject({ status: 401 });
    expect(store.isSignedIn()).toBe(false);
    backend.expectNone('/api/v1/records');
  });

  it('starts the user found at start-up, when nobody is signed in', async () => {
    store.clear();
    const answer = auth.refresh();
    backend.expectOne('/api/v1/auth/refresh').flush(other);
    expect((await answer)?.user.id).toBe('u2');
    expect(store.user()?.id).toBe('u2');
  });

  it('shares one refresh between requests refused together, and retries each once', async () => {
    const first = firstValueFrom(http.get<{ n: number }>('/api/v1/records'));
    const second = firstValueFrom(http.get<{ n: number }>('/api/v1/folders'));
    backend.expectOne('/api/v1/records').flush({}, unauthorized);
    backend.expectOne('/api/v1/folders').flush({}, unauthorized);
    backend.expectOne('/api/v1/auth/refresh').flush({ ...session, accessToken: 'token-2' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const retries = [backend.expectOne('/api/v1/records'), backend.expectOne('/api/v1/folders')];
    for (const retry of retries) {
      expect(retry.request.headers.get('Authorization')).toBe('Bearer token-2');
    }
    retries[0].flush({ n: 1 });
    retries[1].flush({ n: 2 });
    expect(await Promise.all([first, second])).toEqual([{ n: 1 }, { n: 2 }]);
  });
});
