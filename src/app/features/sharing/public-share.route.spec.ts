import type { Route } from '@angular/router';
import { routes } from '../../app.routes';
import { adminGuard } from '../../core/auth/auth.guards';
import { AdminShareLinksPage } from './admin-share-links-page';
import { PublicSharePage } from './public-share-page';
import { ADMIN_SHARE_LINKS_ROUTE, PUBLIC_SHARE_ROUTE } from './sharing.routes';

function flatten(list: readonly Route[], depth = 0): { route: Route; depth: number }[] {
  return list.flatMap((route) => [{ route, depth }, ...flatten(route.children ?? [], depth + 1)]);
}

describe('PUBLIC_SHARE_ROUTE', () => {
  it('is /s, titled "Shared file", and loads the public share page', async () => {
    expect(PUBLIC_SHARE_ROUTE.path).toBe('s');
    expect(PUBLIC_SHARE_ROUTE.title).toBe('Shared file');
    expect(await PUBLIC_SHARE_ROUTE.loadComponent?.()).toBe(PublicSharePage);
  });

  it('has no guard, resolver, children or redirect', () => {
    expect(PUBLIC_SHARE_ROUTE.canActivate).toBeUndefined();
    expect(PUBLIC_SHARE_ROUTE.canActivateChild).toBeUndefined();
    expect(PUBLIC_SHARE_ROUTE.canMatch).toBeUndefined();
    expect(PUBLIC_SHARE_ROUTE.canDeactivate).toBeUndefined();
    expect(PUBLIC_SHARE_ROUTE.resolve).toBeUndefined();
    expect(PUBLIC_SHARE_ROUTE.children).toBeUndefined();
    expect(PUBLIC_SHARE_ROUTE.loadChildren).toBeUndefined();
    expect(PUBLIC_SHARE_ROUTE.redirectTo).toBeUndefined();
    expect(PUBLIC_SHARE_ROUTE.component).toBeUndefined();
  });

  it('is never nested under the Shell, and once registered comes before the wildcard', () => {
    const all = flatten(routes);
    expect(all.filter(({ route, depth }) => route.path === 's' && depth > 0)).toEqual([]);
    const index = routes.findIndex((route) => route.path === 's');
    if (index === -1) return;
    const registered = routes[index];
    expect(registered.canActivate).toBeUndefined();
    expect(registered.canMatch).toBeUndefined();
    expect(registered.children).toBeUndefined();
    const wildcard = routes.findIndex((route) => route.path === '**');
    expect(wildcard === -1 || index < wildcard).toBe(true);
  });
});

describe('ADMIN_SHARE_LINKS_ROUTE', () => {
  it('is admin/share-links, titled "Share links", and loads the admin page', async () => {
    expect(ADMIN_SHARE_LINKS_ROUTE.path).toBe('admin/share-links');
    expect(ADMIN_SHARE_LINKS_ROUTE.title).toBe('Share links');
    expect(await ADMIN_SHARE_LINKS_ROUTE.loadComponent?.()).toBe(AdminShareLinksPage);
  });

  it('is guarded by adminGuard itself, wherever it is placed', () => {
    expect(ADMIN_SHARE_LINKS_ROUTE.canActivate).toEqual([adminGuard]);
  });
});
