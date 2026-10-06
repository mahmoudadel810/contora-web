import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  type CanActivateFn,
} from '@angular/router';
import type { Session } from '../models';
import { adminGuard, guestGuard, signedInGuard } from './auth.guards';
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
  accessToken: 'token',
  expiresIn: 900,
};
const route = {} as ActivatedRouteSnapshot;
const state = { url: '/records/1' } as RouterStateSnapshot;

function run(guard: CanActivateFn): boolean | UrlTree {
  return TestBed.runInInjectionContext(() => guard(route, state)) as boolean | UrlTree;
}

describe('auth guards', () => {
  let store: SessionStore;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(SessionStore);
    router = TestBed.inject(Router);
  });

  it('sends anonymous users to sign-in with a return url', () => {
    expect(router.serializeUrl(run(signedInGuard) as UrlTree)).toBe(
      '/sign-in?returnUrl=%2Frecords%2F1',
    );
    expect(run(guestGuard)).toBe(true);
  });

  it('leaves the #fragment out of the return url and keeps the query', () => {
    const shared = { url: '/s?view=1#share-token' } as RouterStateSnapshot;
    const tree = TestBed.runInInjectionContext(() => signedInGuard(route, shared)) as UrlTree;
    expect(router.serializeUrl(tree)).toBe('/sign-in?returnUrl=%2Fs%3Fview%3D1');
    expect(tree.fragment).toBeNull();
  });

  it('keeps admin routes for admins and bounces members to the dashboard', () => {
    store.start(session);
    expect(run(signedInGuard)).toBe(true);
    expect(router.serializeUrl(run(adminGuard) as UrlTree)).toBe('/dashboard');
    expect(router.serializeUrl(run(guestGuard) as UrlTree)).toBe('/dashboard');
    store.start({ ...session, user: { ...session.user, role: 'admin' } });
    expect(run(adminGuard)).toBe(true);
  });
});
