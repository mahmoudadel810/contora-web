import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { RouterLink } from '@angular/router';
import { DashboardApi } from '../../core/api/dashboard.api';
import { MyRecordsApi } from '../../core/api/my-records.api';
import { NotificationsStore } from '../../core/api/notifications.api';
import { SessionStore } from '../../core/auth/session.store';
import type { Dashboard, RecordItem } from '../../core/models';
import { Actor } from '../../core/ui/actor';
import { Loader, LoadState } from '../../core/ui/load-state';
import { ActionLabelPipe, FileSizePipe, PluralPipe, RelativeTimePipe } from '../../core/ui/pipes';
import { PageHeader } from '../../core/ui/page-header';
import { RelativeTime } from '../../core/ui/relative-time';
import { activityLink } from './activity-link';

const FAVORITES_SHOWN = 5;

@Component({
  selector: 'app-dashboard-page',
  imports: [
    PluralPipe,
    PageHeader,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatListModule,
    RouterLink,
    RelativeTimePipe,
    FileSizePipe,
    ActionLabelPipe,
    Actor,
    RelativeTime,
    LoadState,
  ],
  template: `
    <app-page-header [title]="'Welcome, ' + (session.user()?.displayName ?? '')">
      <a mat-flat-button routerLink="/records/new"><mat-icon>note_add</mat-icon> New record</a>
      <a mat-stroked-button routerLink="/search"><mat-icon>search</mat-icon> Search</a>
    </app-page-header>
    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="the dashboard"
      (retry)="load()"
    />
    @if (!loader.error() && data(); as d) {
      <div class="tiles">
        <a class="tile" routerLink="/search"
          ><span class="n">{{ d.counts.records }}</span
          ><span>Records</span></a
        >
        <div class="tile" role="group" aria-label="Versions">
          <span class="n">{{ d.counts.versions }}</span
          ><span>Versions</span>
        </div>
        <a class="tile" routerLink="/repository"
          ><span class="n">{{ d.counts.folders }}</span
          ><span>Folders</span></a
        >
        <a class="tile" routerLink="/content-types"
          ><span class="n">{{ d.counts.contentTypes }}</span
          ><span>Content types</span></a
        >
        <a class="tile" [routerLink]="session.isAdmin() ? '/members' : null"
          ><span class="n">{{ d.counts.members }}</span
          ><span>Members</span></a
        >
        <a class="tile" routerLink="/trash"
          ><span class="n">{{ d.counts.trashed }}</span
          ><span>In trash</span></a
        >
        <a class="tile" routerLink="/notifications"
          ><span class="n">{{ inbox.unread() }}</span
          ><span>Unread notifications</span></a
        >
        <div class="tile" role="group" aria-label="Storage">
          <span class="n">{{ d.storage.storedBytes | fileSize }}</span>
          <span>Stored in {{ d.storage.storedFiles | plural: 'file' }}</span>
          @if (savedBytes() > 0) {
            <span class="muted small">{{ savedBytes() | fileSize }} saved by de-duplication</span>
          }
        </div>
      </div>

      <div class="columns">
        <section>
          <h2><mat-icon class="icon-inline">lock</mat-icon> Checked out by me</h2>
          @if (d.myCheckouts.length === 0) {
            <p class="empty">You are not holding any records.</p>
          }
          <mat-nav-list>
            @for (record of d.myCheckouts; track record.id) {
              <a mat-list-item [routerLink]="['/records', record.id]">
                <mat-icon matListItemIcon>lock</mat-icon>
                <span matListItemTitle [title]="record.name">{{ record.name }}</span>
                <span matListItemLine
                  >{{ record.folderName }} · since {{ record.checkedOut?.at | relativeTime }}</span
                >
              </a>
            }
          </mat-nav-list>

          <h2><mat-icon class="icon-inline">star</mat-icon> My favorites</h2>
          @if (favorites().length === 0) {
            <p class="empty">Star a record to keep it here.</p>
          }
          <mat-nav-list aria-label="My favorites">
            @for (record of favorites(); track record.id) {
              <a mat-list-item [routerLink]="['/records', record.id]">
                <mat-icon matListItemIcon>star</mat-icon>
                <span matListItemTitle [title]="record.name"
                  >{{ record.name }} · v{{ record.currentVersion }}</span
                >
                <span matListItemLine
                  >{{ record.folderName }} · updated {{ record.updatedAt | relativeTime }}</span
                >
              </a>
            }
          </mat-nav-list>
          @if (moreFavorites()) {
            <a mat-button routerLink="/my-records">All favorites</a>
          }

          <h2>Recently updated</h2>
          @if (d.recentRecords.length === 0) {
            <p class="empty">Nothing here yet. Create a content type, then a record.</p>
          }
          <mat-nav-list>
            @for (record of d.recentRecords; track record.id) {
              <a mat-list-item [routerLink]="['/records', record.id]">
                <mat-icon matListItemIcon>{{
                  record.checkedOut ? 'lock' : record.file ? 'description' : 'article'
                }}</mat-icon>
                <span matListItemTitle [title]="record.name"
                  >{{ record.name }} · v{{ record.currentVersion }}</span
                >
                <span matListItemLine
                  >{{ record.contentTypeName }} in {{ record.folderName }} ·
                  {{ record.updatedAt | relativeTime }} by {{ record.updatedBy.displayName }}</span
                >
              </a>
            }
          </mat-nav-list>
        </section>
        <section>
          <h2>{{ d.activityScope === 'tenant' ? 'Recent activity' : 'My recent activity' }}</h2>
          <mat-list>
            @for (entry of d.recentActivity; track entry.id) {
              @if (linkOf(entry); as link) {
                <a mat-list-item [routerLink]="link">
                  <span matListItemTitle
                    >{{ entry.action | actionLabel
                    }}{{ entry.resource?.label ? ' · ' + entry.resource?.label : '' }}</span
                  >
                  <span matListItemLine
                    ><app-actor [entry]="entry" /> · <app-relative-time [value]="entry.createdAt"
                  /></span>
                </a>
              } @else {
                <mat-list-item>
                  <span matListItemTitle
                    >{{ entry.action | actionLabel
                    }}{{ entry.resource?.label ? ' · ' + entry.resource?.label : '' }}</span
                  >
                  <span matListItemLine
                    ><app-actor [entry]="entry" /> · <app-relative-time [value]="entry.createdAt"
                  /></span>
                </mat-list-item>
              }
            }
          </mat-list>
          <a mat-button routerLink="/audit">Open the audit log</a>
        </section>
      </div>
    }
  `,
  styles: `
    .tiles {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }
    .tile {
      display: grid;
      gap: 2px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--mat-sys-outline-variant);
      text-decoration: none;
      color: inherit;
    }
    @media (max-width: 600px) {
      .tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    a.tile:hover {
      background: var(--mat-sys-surface-container);
    }
    .n {
      font: var(--mat-sys-headline-small);
    }
    .small {
      font: var(--mat-sys-label-small);
    }
    .columns {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      gap: 24px;
    }
    @media (max-width: 900px) {
      .columns {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class DashboardPage implements OnInit {
  protected readonly session = inject(SessionStore);
  private readonly api = inject(DashboardApi);
  private readonly myRecords = inject(MyRecordsApi);
  protected readonly inbox = inject(NotificationsStore);
  protected readonly data = signal<Dashboard | null>(null);
  private readonly allFavorites = signal<RecordItem[]>([]);
  protected readonly favorites = computed(() => this.allFavorites().slice(0, FAVORITES_SHOWN));
  protected readonly moreFavorites = computed(() => this.allFavorites().length > FAVORITES_SHOWN);
  protected readonly savedBytes = computed(() => {
    const d = this.data();
    return d ? Math.max(0, d.storage.versionBytes - d.storage.storedBytes) : 0;
  });

  protected readonly loader = new Loader();
  protected readonly linkOf = activityLink;

  ngOnInit(): Promise<void> {
    return this.load();
  }

  protected async load(): Promise<void> {
    await this.loader.run(
      () => Promise.all([this.api.get(), this.myRecords.favorites()]),
      ([data, favorites]) => {
        this.data.set(data);
        this.allFavorites.set(favorites);
      },
    );
  }
}
