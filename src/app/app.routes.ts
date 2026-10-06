import { Routes } from '@angular/router';
import { adminGuard, guestGuard, signedInGuard } from './core/auth/auth.guards';
import { Shell } from './core/layout/shell';
import { SignInPage } from './features/auth/sign-in-page';
import { SignUpPage } from './features/auth/sign-up-page';
import { ADMIN_SHARE_LINKS_ROUTE, PUBLIC_SHARE_ROUTE } from './features/sharing/sharing.routes';

export const routes: Routes = [
  {
    path: 'sign-in',
    component: SignInPage,
    canActivate: [guestGuard],
    title: 'Sign in',
  },
  {
    path: 'sign-up',
    component: SignUpPage,
    canActivate: [guestGuard],
    title: 'Sign up',
  },
  {
    path: 'invitations/accept',
    loadComponent: () =>
      import('./features/members/accept-invitation-page').then((m) => m.AcceptInvitationPage),
    title: 'Accept invitation',
  },
  PUBLIC_SHARE_ROUTE,
  {
    path: '',
    component: Shell,
    canActivate: [signedInGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/dashboard/dashboard-page').then((m) => m.DashboardPage),
        title: 'Dashboard',
      },
      {
        path: 'repository',
        loadComponent: () =>
          import('./features/repository/repository-page').then((m) => m.RepositoryPage),
        title: 'Repository',
      },
      {
        path: 'repository/:folderId',
        loadComponent: () =>
          import('./features/repository/repository-page').then((m) => m.RepositoryPage),
        title: 'Repository',
      },
      {
        path: 'records/new',
        loadComponent: () =>
          import('./features/records/new-record-page').then((m) => m.NewRecordPage),
        title: 'New record',
      },
      {
        path: 'records/:id',
        loadComponent: () => import('./features/records/record-page').then((m) => m.RecordPage),
        title: 'Record',
      },
      {
        path: 'my-records',
        loadComponent: () =>
          import('./features/my-records/my-records-page').then((m) => m.MyRecordsPage),
        title: 'My records',
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./features/notifications/notifications-page').then((m) => m.NotificationsPage),
        title: 'Notifications',
      },
      {
        path: 'search',
        loadComponent: () => import('./features/search/search-page').then((m) => m.SearchPage),
        title: 'Search',
      },
      {
        path: 'trash',
        loadComponent: () => import('./features/trash/trash-page').then((m) => m.TrashPage),
        title: 'Trash',
      },
      {
        path: 'content-types',
        loadComponent: () =>
          import('./features/content-types/content-types-page').then((m) => m.ContentTypesPage),
        title: 'Content types',
      },
      {
        path: 'content-types/new',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/content-types/content-type-editor-page').then(
            (m) => m.ContentTypeEditorPage,
          ),
        title: 'New content type',
      },
      {
        path: 'content-types/:id',
        loadComponent: () =>
          import('./features/content-types/content-type-editor-page').then(
            (m) => m.ContentTypeEditorPage,
          ),
        title: 'Content type',
      },
      {
        path: 'members',
        canActivate: [adminGuard],
        loadComponent: () => import('./features/members/members-page').then((m) => m.MembersPage),
        title: 'Members',
      },
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/admin/admin-overview-page').then((m) => m.AdminOverviewPage),
        title: 'Administration',
      },
      {
        path: 'admin/security',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/admin/security-events-page').then((m) => m.SecurityEventsPage),
        title: 'Security events',
      },
      ADMIN_SHARE_LINKS_ROUTE,
      {
        path: 'audit',
        canActivate: [adminGuard],
        loadComponent: () => import('./features/audit/audit-page').then((m) => m.AuditPage),
        title: 'Audit log',
      },
      {
        path: 'reports/activity',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/reports/activity-report-page').then((m) => m.ActivityReportPage),
        title: 'Activity report',
      },
      {
        path: 'account',
        loadComponent: () => import('./features/account/account-page').then((m) => m.AccountPage),
        title: 'Account',
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
