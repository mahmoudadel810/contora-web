import type { Route } from '@angular/router';
import { adminGuard } from '../../core/auth/auth.guards';

export const PUBLIC_SHARE_ROUTE: Route = {
  path: 's',
  title: 'Shared file',
  loadComponent: () => import('./public-share-page').then((m) => m.PublicSharePage),
};

export const ADMIN_SHARE_LINKS_ROUTE: Route = {
  path: 'admin/share-links',
  title: 'Share links',
  canActivate: [adminGuard],
  loadComponent: () => import('./admin-share-links-page').then((m) => m.AdminShareLinksPage),
};
