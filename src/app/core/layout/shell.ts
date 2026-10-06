import { BreakpointObserver } from '@angular/cdk/layout';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import {
  notificationLink,
  NotificationsStore,
  type AppNotification,
} from '../api/notifications.api';
import { AuthService } from '../auth/auth.service';
import { AssistantPanel } from '../../features/assistant/assistant-panel';
import { AssistantTriggerButton } from '../../features/assistant/assistant-trigger-button';
import { QuickSearch } from './quick-search';
import { initials, isTypingTarget } from './shell-utils';
import { SessionStore } from '../auth/session.store';
import { BRAND } from '../brand';
import { BrandMark } from '../ui/brand-mark';
import { ThemeService, type ThemeChoice } from '../ui/theme.service';

interface NavItem {
  path: string;
  label: string;
  icon: string;
  adminOnly?: boolean;
  exact?: boolean;
}

const POLL_MS = 30_000;
const LIVE_POLL_MS = 5 * 60_000;

const THEMES: { value: ThemeChoice; label: string; icon: string }[] = [
  { value: 'system', label: 'System theme', icon: 'contrast' },
  { value: 'light', label: 'Light theme', icon: 'light_mode' },
  { value: 'dark', label: 'Dark theme', icon: 'dark_mode' },
];

const NAV: NavItem[] = [
  { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { path: '/repository', label: 'Repository', icon: 'folder' },
  { path: '/my-records', label: 'My records', icon: 'star' },
  { path: '/search', label: 'Search', icon: 'search' },
  { path: '/content-types', label: 'Content types', icon: 'schema' },
  { path: '/trash', label: 'Trash', icon: 'delete' },
  { path: '/audit', label: 'Audit log', icon: 'history', adminOnly: true },
];

const ADMIN_NAV: NavItem[] = [
  { path: '/admin', label: 'Overview', icon: 'admin_panel_settings', exact: true },
  { path: '/members', label: 'Members', icon: 'group' },
  { path: '/admin/security', label: 'Security events', icon: 'shield' },
  { path: '/admin/share-links', label: 'Share links', icon: 'link' },
  { path: '/reports/activity', label: 'Activity report', icon: 'insights' },
];

@Component({
  selector: 'app-shell',
  host: { '(document:keydown)': 'shortcut($event)' },
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatBadgeModule,
    MatDividerModule,
    BrandMark,
    AssistantPanel,
    AssistantTriggerButton,
  ],
  template: `
    <a class="skip-link" href="#main-content" (click)="skipToContent($event, main)"
      >Skip to content</a
    >
    <mat-sidenav-container class="shell">
      <mat-sidenav
        #nav
        [mode]="handset() ? 'over' : 'side'"
        [opened]="!handset()"
        class="nav app-nav"
      >
        <div class="brand app-lockup">
          <app-brand-mark [size]="28" /><span class="brand-name">{{ brand.name }}</span>
        </div>
        <mat-nav-list>
          @for (item of items; track item.path) {
            @if (!item.adminOnly || session.isAdmin()) {
              <a
                mat-list-item
                [routerLink]="item.path"
                routerLinkActive="active"
                #rla="routerLinkActive"
                (click)="handset() && nav.close()"
              >
                <mat-icon matListItemIcon [class.filled]="rla.isActive">{{ item.icon }}</mat-icon>
                <span matListItemTitle>{{ item.label }}</span>
              </a>
            }
          }
        </mat-nav-list>
        @if (session.isAdmin()) {
          <div mat-subheader id="admin-nav-heading" class="group-heading">Administration</div>
          <mat-nav-list aria-labelledby="admin-nav-heading">
            @for (item of adminItems; track item.path) {
              <a
                mat-list-item
                [routerLink]="item.path"
                routerLinkActive="active"
                [routerLinkActiveOptions]="{ exact: !!item.exact }"
                #rla="routerLinkActive"
                (click)="handset() && nav.close()"
              >
                <mat-icon matListItemIcon [class.filled]="rla.isActive">{{ item.icon }}</mat-icon>
                <span matListItemTitle>{{ item.label }}</span>
              </a>
            }
          </mat-nav-list>
        }
      </mat-sidenav>
      <mat-sidenav-content>
        <mat-toolbar class="toolbar">
          @if (handset()) {
            <button mat-icon-button (click)="nav.toggle()" aria-label="Menu">
              <mat-icon>menu</mat-icon>
            </button>
          }
          <span class="tenant">{{ session.tenant()?.name }}</span>
          <span class="role">{{ session.isAdmin() ? 'Admin' : 'Member' }}</span>
          <span class="spacer"></span>
          @if (handset()) {
            <button
              mat-icon-button
              type="button"
              (click)="quickSearch.open()"
              aria-label="Search records"
              aria-keyshortcuts="/"
            >
              <mat-icon>search</mat-icon>
            </button>
          } @else {
            <form class="quick-search" role="search" (submit)="search($event, box)">
              <mat-icon aria-hidden="true">search</mat-icon>
              <input
                #box
                type="search"
                name="q"
                aria-label="Search records"
                aria-keyshortcuts="/"
                placeholder="Search records"
                autocomplete="off"
                enterkeyhint="search"
              />
              <kbd aria-hidden="true">/</kbd>
            </form>
          }
          <app-assistant-trigger-button
            [expanded]="assistantOpen()"
            (activated)="assistantOpen.set(!assistantOpen())"
          />
          <button
            mat-icon-button
            [matMenuTriggerFor]="bellMenu"
            (menuOpened)="openBell()"
            [attr.aria-label]="'Notifications, ' + inbox.unread() + ' unread'"
          >
            <mat-icon
              [matBadge]="inbox.unread() > 99 ? '99+' : inbox.unread()"
              [matBadgeHidden]="inbox.unread() === 0"
              aria-hidden="false"
              >notifications</mat-icon
            >
          </button>
          @if (handset()) {
            <button
              mat-icon-button
              [matMenuTriggerFor]="userMenu"
              [attr.aria-label]="'Account menu, ' + session.user()?.displayName"
            >
              <span class="avatar" aria-hidden="true">{{ userInitials() }}</span>
            </button>
          } @else {
            <button mat-button [matMenuTriggerFor]="userMenu" class="user">
              <mat-icon>account_circle</mat-icon>
              <span class="user-name">{{ session.user()?.displayName }}</span>
            </button>
          }
        </mat-toolbar>
        <mat-menu #bellMenu="matMenu" class="bell-menu">
          @for (n of latest(); track n.id) {
            <button mat-menu-item (click)="openNotification(n)" [class.unread]="!n.read">
              <mat-icon>{{
                n.kind === 'MENTION'
                  ? 'alternate_email'
                  : n.read
                    ? 'notifications_none'
                    : 'notifications_active'
              }}</mat-icon>
              <span>{{ n.title }}</span>
            </button>
          } @empty {
            <p class="menu-empty">No notifications yet.</p>
          }
          <a mat-menu-item routerLink="/notifications"
            ><mat-icon>inbox</mat-icon> All notifications</a
          >
        </mat-menu>
        <mat-menu #userMenu="matMenu">
          <a mat-menu-item routerLink="/account"><mat-icon>person</mat-icon> Account</a>
          <mat-divider />
          @for (option of themes; track option.value) {
            <button
              mat-menu-item
              role="menuitemradio"
              [attr.aria-checked]="theme.choice() === option.value"
              (click)="theme.set(option.value)"
            >
              <mat-icon>{{ option.icon }}</mat-icon>
              <span class="menu-choice"
                >{{ option.label }}
                @if (theme.choice() === option.value) {
                  <span class="material-symbols-rounded menu-check" aria-hidden="true">check</span>
                }
              </span>
            </button>
          }
          <mat-divider />
          <button mat-menu-item (click)="signOut()"><mat-icon>logout</mat-icon> Sign out</button>
        </mat-menu>
        <main #main id="main-content" class="content" tabindex="-1"><router-outlet /></main>
      </mat-sidenav-content>
      <mat-sidenav
        position="end"
        class="assistant-nav"
        [mode]="handset() ? 'over' : 'side'"
        [opened]="assistantOpen()"
        (closedStart)="assistantOpen.set(false)"
      >
        @if (assistantOpen()) {
          <app-assistant-panel
            (closed)="assistantOpen.set(false)"
            (navigated)="handset() && assistantOpen.set(false)"
          />
        }
      </mat-sidenav>
    </mat-sidenav-container>
  `,
  styles: `
    .assistant-nav {
      width: min(420px, 100vw);
      max-width: 100vw;
    }
    .skip-link {
      position: absolute;
      top: 8px;
      left: 8px;
      z-index: 1000;
      padding: 8px 16px;
      border-radius: 8px;
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
      font: var(--mat-sys-label-large);
      transform: translateY(-200%);
    }
    .skip-link:focus {
      transform: none;
    }
    .content:focus {
      outline: none;
    }
    .shell {
      height: 100vh;
    }
    .nav {
      width: 232px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 20px 20px 16px;
    }
    .brand-name {
      font: 650 19px/24px var(--ct-font-family);
      letter-spacing: -0.02em;
    }
    .group-heading {
      margin-block-start: 8px;
      border-block-start: 1px solid var(--ct-color-b-side-border);
    }
    .menu-choice {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .menu-check {
      margin-inline-start: auto;
      font-size: 20px;
    }
    .toolbar {
      gap: 4px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface);
    }
    .tenant {
      font: var(--mat-sys-title-medium);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .quick-search {
      display: flex;
      align-items: center;
      gap: 6px;
      width: min(320px, 32vw);
      height: 40px;
      padding: 0 8px 0 12px;
      margin-right: 4px;
      border-radius: 20px;
      background: var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-medium);
    }
    .quick-search:focus-within {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: 0;
    }
    .quick-search input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--mat-sys-on-surface);
      font: inherit;
    }
    .quick-search kbd {
      padding: 0 6px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 4px;
      font: var(--mat-sys-label-small);
    }
    .user-name {
      display: inline-block;
      max-width: 180px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      vertical-align: middle;
    }
    .avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
      font: var(--mat-sys-label-large);
    }
    .role {
      flex: 0 0 auto;
      margin-left: 12px;
      font: var(--mat-sys-label-medium);
      padding: 2px 8px;
      border-radius: 12px;
      background: var(--mat-sys-surface-container-high);
    }
    .spacer {
      flex: 1;
    }
    .content {
      padding: 20px 24px;
      max-width: 1280px;
    }
    .menu-empty {
      padding: 8px 16px;
      margin: 0;
    }
    .unread {
      font-weight: 600;
    }
  `,
})
export class Shell {
  protected readonly assistantOpen = signal(false);
  protected readonly session = inject(SessionStore);
  private readonly auth = inject(AuthService);
  protected readonly handset = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 900px)')
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );
  protected readonly items = NAV;
  protected readonly adminItems = ADMIN_NAV;
  protected readonly brand = BRAND;
  protected readonly theme = inject(ThemeService);
  protected readonly themes = THEMES;
  protected readonly inbox = inject(NotificationsStore);
  protected readonly quickSearch = inject(QuickSearch);
  protected readonly userInitials = computed(() => initials(this.session.user()?.displayName));
  private readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('box');
  protected readonly latest = computed(() => this.inbox.items().slice(0, 8));
  private readonly router = inject(Router);

  constructor() {
    let polledAt = 0;
    const poll = () => {
      if (this.inbox.connected() && Date.now() - polledAt < LIVE_POLL_MS) return;
      polledAt = Date.now();
      void this.inbox.refreshCount().catch(() => undefined);
    };
    poll();
    this.inbox.startLive();
    const timer = setInterval(poll, POLL_MS);
    const navigation = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(poll);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      navigation.unsubscribe();
      this.inbox.stopLive();
    });
  }

  protected skipToContent(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
  }

  protected search(event: Event, box: HTMLInputElement): void {
    event.preventDefault();
    const text = box.value;
    void this.quickSearch.search(text).then(() => {
      box.value = '';
      box.blur();
    });
  }

  protected shortcut(event: KeyboardEvent): void {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.defaultPrevented || isTypingTarget(event.target)) return;
    event.preventDefault();
    const box = this.searchBox()?.nativeElement;
    if (box) box.focus();
    else void this.quickSearch.open();
  }

  protected openBell(): void {
    void this.inbox.refresh().catch(() => undefined);
  }

  protected async openNotification(n: AppNotification): Promise<void> {
    await this.inbox.markRead(n).catch(() => undefined);
    const link = notificationLink(n);
    await this.router.navigate(link?.commands ?? ['/notifications'], {
      queryParams: link?.queryParams,
    });
  }

  protected signOut(): Promise<void> {
    return this.auth.signOut();
  }
}
