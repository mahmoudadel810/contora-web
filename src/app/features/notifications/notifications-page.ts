import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router } from '@angular/router';
import {
  notificationLink,
  NotificationsStore,
  type AppNotification,
} from '../../core/api/notifications.api';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { RelativeTimePipe } from '../../core/ui/pipes';
import { PageHeader } from '../../core/ui/page-header';

export const NOTIFICATION_ICONS: Record<AppNotification['kind'], string> = {
  COMMENT_ON_RECORD: 'chat',
  NEW_VERSION_OF_FAVORITE: 'upload_file',
  CHECKOUT_FORCE_RELEASED: 'lock_open',
  ROLE_CHANGED: 'manage_accounts',
  MENTION: 'alternate_email',
};

@Component({
  selector: 'app-notifications-page',
  imports: [
    PageHeader,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatSlideToggleModule,
    RelativeTimePipe,
    LoadState,
    EmptyState,
  ],
  template: `
    <app-page-header title="Notifications">
      <button
        type="button"
        class="chip filter-chip"
        [class.ok]="mentionsOnly()"
        [attr.aria-pressed]="mentionsOnly()"
        (click)="toggleMentions()"
      >
        <mat-icon aria-hidden="true">alternate_email</mat-icon> Mentions
      </button>
      <mat-slide-toggle [checked]="unreadOnly()" (change)="toggleUnread($event.checked)"
        >Unread only</mat-slide-toggle
      >
      <button mat-stroked-button (click)="readAll()" [disabled]="store.unread() === 0">
        <mat-icon>done_all</mat-icon> Mark all as read
      </button>
    </app-page-header>
    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="notifications"
      (retry)="load()"
    />
    @if (!loader.error()) {
      @if (loaded() && shown().length === 0) {
        <app-empty-state
          icon="notifications_none"
          [heading]="
            mentionsOnly()
              ? 'No mentions'
              : unreadOnly()
                ? 'Nothing unread'
                : 'No notifications yet'
          "
          message="Mentions, comments on your records, new versions of your favorites, released check-outs and role changes appear here."
        >
          @if ((unreadOnly() || mentionsOnly()) && store.items().length > 0) {
            <button mat-stroked-button type="button" (click)="showAll()">
              Show all notifications
            </button>
          }
        </app-empty-state>
      }
      <mat-action-list aria-label="Notifications">
        @for (n of shown(); track n.id) {
          <button mat-list-item type="button" (click)="open(n)" [class.unread]="!n.read">
            <mat-icon matListItemIcon>{{ icons[n.kind] }}</mat-icon>
            <span matListItemTitle>{{ n.title }}</span>
            <span matListItemLine
              >{{ n.body ? n.body + ' · ' : '' }}{{ n.createdAt | relativeTime
              }}{{ n.read ? '' : ' · unread' }}</span
            >
          </button>
        }
      </mat-action-list>
    }
  `,
  styles: `
    .filter-chip {
      display: inline-flex;
      align-items: center;
      gap: var(--ct-space-1);
      min-height: 32px;
      padding: 0 var(--ct-space-3);
      border: 1px solid var(--ct-color-border-strong);
      border-radius: var(--ct-radius-pill);
      color: inherit;
      cursor: pointer;
    }
    .filter-chip mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .filter-chip.ok {
      border-color: transparent;
    }
    .filter-chip:focus-visible {
      outline: var(--ct-focus-width) solid var(--ct-color-focus);
      outline-offset: var(--ct-focus-offset);
    }
    .unread {
      background: var(--mat-sys-secondary-container);
      border-radius: 8px;
    }
  `,
})
export class NotificationsPage implements OnInit {
  protected readonly store = inject(NotificationsStore);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  protected readonly unreadOnly = signal(false);
  protected readonly mentionsOnly = signal(false);
  protected readonly shown = computed(() =>
    this.store
      .items()
      .filter(
        (n) => (!this.unreadOnly() || !n.read) && (!this.mentionsOnly() || n.kind === 'MENTION'),
      ),
  );
  protected readonly icons = NOTIFICATION_ICONS;
  protected readonly loader = new Loader();
  protected readonly loaded = signal(false);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected toggleUnread(value: boolean): void {
    this.unreadOnly.set(value);
  }

  protected toggleMentions(): void {
    this.mentionsOnly.update((on) => !on);
  }

  protected showAll(): void {
    this.unreadOnly.set(false);
    this.mentionsOnly.set(false);
  }

  protected async readAll(): Promise<void> {
    try {
      await this.store.markAllRead();
    } catch (error) {
      this.notify.error(error);
    }
  }

  protected async open(n: AppNotification): Promise<void> {
    try {
      await this.store.markRead(n);
      const link = notificationLink(n);
      if (link) await this.router.navigate(link.commands, { queryParams: link.queryParams });
    } catch (error) {
      this.notify.error(error);
    }
  }

  protected async load(): Promise<void> {
    await this.loader.run(
      () => this.store.refresh(),
      () => this.loaded.set(true),
    );
  }
}
