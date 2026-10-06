import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { AdminApi } from '../../core/api/admin.api';
import type { AdminOverview } from '../../core/models';
import { Actor } from '../../core/ui/actor';
import { Loader, LoadState } from '../../core/ui/load-state';
import { PageHeader } from '../../core/ui/page-header';
import { ActionLabelPipe, FileSizePipe, PluralPipe } from '../../core/ui/pipes';
import { RelativeTime } from '../../core/ui/relative-time';
import { isWarningAction } from '../audit/audit-filters';
import { auditSummary } from '../audit/audit-summary';

@Component({
  selector: 'app-admin-overview-page',
  imports: [
    PluralPipe,
    PageHeader,
    MatButtonModule,
    MatIconModule,
    RouterLink,
    DatePipe,
    ActionLabelPipe,
    FileSizePipe,
    Actor,
    RelativeTime,
    LoadState,
  ],
  template: `
    <app-page-header
      title="Administration"
      [subtitle]="data()?.generatedAt ? 'As of ' + (data()?.generatedAt | date: 'medium') : ''"
    >
      <button mat-stroked-button type="button" (click)="load()" [disabled]="loader.loading()">
        <mat-icon>refresh</mat-icon> Refresh
      </button>
    </app-page-header>
    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="the overview"
      (retry)="load()"
    />
    @if (!loader.error() && data(); as d) {
      <section aria-labelledby="members-heading">
        <h2 id="members-heading">Members</h2>
        <div class="tiles">
          <a class="tile" routerLink="/members"
            ><span class="n">{{ d.members.active }}</span
            ><span>Active members</span></a
          >
          <a class="tile" routerLink="/members"
            ><span class="n">{{ d.members.activeAdmins }}</span
            ><span>Admins</span></a
          >
          <a class="tile" routerLink="/members"
            ><span class="n">{{ d.members.suspended }}</span
            ><span>Suspended</span></a
          >
          <a class="tile" routerLink="/members"
            ><span class="n">{{ d.members.removed }}</span
            ><span>Removed</span></a
          >
          <a class="tile" routerLink="/members"
            ><span class="n">{{ d.invitations.pending }}</span
            ><span>Pending invitations</span></a
          >
        </div>
      </section>

      <section aria-labelledby="content-heading">
        <h2 id="content-heading">Content</h2>
        <div class="tiles">
          <a class="tile" routerLink="/search"
            ><span class="n">{{ d.records.live }}</span
            ><span>Records</span></a
          >
          <a class="tile" routerLink="/trash"
            ><span class="n">{{ d.records.trashed }}</span
            ><span>Records in trash</span></a
          >
          <div class="tile" role="group" aria-label="Created in the last 7 days">
            <span class="n">{{ d.records.createdLast7Days }}</span>
            <span>Created in the last 7 days</span>
          </div>
          <div class="tile" role="group" aria-label="Created in the last 30 days">
            <span class="n">{{ d.records.createdLast30Days }}</span>
            <span>Created in the last 30 days</span>
          </div>
          <a class="tile" routerLink="/repository"
            ><span class="n">{{ d.folders.live }}</span
            ><span>Folders</span
            ><span class="muted small">{{ d.folders.trashed }} in trash</span></a
          >
          <a class="tile" routerLink="/content-types"
            ><span class="n">{{ d.contentTypes.active }}</span
            ><span>Content types</span
            ><span class="muted small">{{ d.contentTypes.archived }} archived</span></a
          >
          <div class="tile" role="group" aria-label="Storage">
            <span class="n">{{ d.storage.bytes | fileSize }}</span>
            <span>Stored in {{ d.storage.files | plural: 'file' }}</span>
          </div>
        </div>
        <p class="muted small note">
          "Created" counts record creations in the audit log, so it includes records that were
          purged since.
        </p>
      </section>

      <section aria-labelledby="security-heading">
        <h2 id="security-heading">Security, last 7 days</h2>
        <div class="tiles">
          <a class="tile" routerLink="/admin/security"
            ><span class="n">{{ d.security.last7Days.signInFailed }}</span
            ><span>Failed sign-ins</span></a
          >
          <a class="tile" routerLink="/admin/security"
            ><span class="n">{{ d.security.last7Days.accessDenied }}</span
            ><span>Access denied</span></a
          >
          <a class="tile" routerLink="/admin/security"
            ><span class="n">{{ d.security.last7Days.tokenReuse }}</span
            ><span>Token reuse detected</span></a
          >
        </div>
        <h3>Recent security events</h3>
        @if (d.security.recent.length === 0) {
          <p class="empty">No security events recorded.</p>
        } @else {
          <ul class="events" aria-label="Recent security events">
            @for (entry of d.security.recent; track entry.id) {
              <li>
                <span class="chip" [class.warn]="isWarning(entry.action)">{{
                  entry.action | actionLabel
                }}</span>
                <app-actor [entry]="entry" />
                @if (summary(entry); as text) {
                  <span class="muted">{{ text }}</span>
                }
                <app-relative-time class="muted when" [value]="entry.createdAt" />
              </li>
            }
          </ul>
        }
        <a mat-button routerLink="/admin/security">All security events</a>
      </section>
    }
  `,
  styles: `
    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
      gap: 12px;
    }
    @media (max-width: 600px) {
      .tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .tile {
      display: grid;
      align-content: start;
      gap: 2px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--mat-sys-outline-variant);
      text-decoration: none;
      color: inherit;
      min-width: 0;
      overflow-wrap: anywhere;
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
    .note {
      margin: 8px 0 0;
    }
    h3 {
      margin: 20px 0 8px;
    }
    .events {
      list-style: none;
      padding: 0;
      margin: 0 0 8px;
      display: grid;
      gap: 4px;
    }
    .events li {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 8px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      padding: 6px 12px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .when {
      margin-left: auto;
    }
  `,
})
export class AdminOverviewPage implements OnInit {
  private readonly admin = inject(AdminApi);
  protected readonly data = signal<AdminOverview | null>(null);
  protected readonly loader = new Loader();
  protected readonly summary = auditSummary;
  protected readonly isWarning = isWarningAction;

  ngOnInit(): Promise<void> {
    return this.load();
  }

  protected async load(): Promise<void> {
    await this.loader.run(
      () => this.admin.overview(),
      (overview) => this.data.set(overview),
    );
  }
}
