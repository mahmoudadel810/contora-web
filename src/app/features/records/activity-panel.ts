import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { RecordsApi } from '../../core/api/records.api';
import type { AuditActivityPage, AuditEntry } from '../../core/models';
import { Loader, LoadState } from '../../core/ui/load-state';
import { Actor } from '../../core/ui/actor';
import { ActionLabelPipe } from '../../core/ui/pipes';
import { RelativeTime } from '../../core/ui/relative-time';
import { auditSummary } from '../audit/audit-summary';

export const ACTIVITY_PAGE_SIZE = 20;

export function appendActivity(shown: readonly AuditEntry[], next: readonly AuditEntry[]) {
  const seen = new Set(shown.map((entry) => entry.id));
  return [...shown, ...next.filter((entry) => !seen.has(entry.id))];
}

@Component({
  selector: 'app-activity-panel',
  imports: [
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    ActionLabelPipe,
    Actor,
    RelativeTime,
    LoadState,
  ],
  template: `
    <mat-card appearance="outlined" class="activity">
      <mat-card-header>
        <mat-card-title><h2>Activity</h2></mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <p class="muted note">
          Changes made on this record. Folder-level actions (such as trashing its folder) and
          relations added from the other record are not listed here.
        </p>
        @if (items().length > 0) {
          <ul class="entries" aria-label="Record activity">
            @for (entry of items(); track entry.id) {
              <li>
                <div class="line">
                  <strong>{{ entry.action | actionLabel }}</strong>
                  <app-actor [entry]="entry" />
                  <app-relative-time class="muted" [value]="entry.createdAt" />
                </div>
                @if (summary(entry); as text) {
                  <div class="muted context">{{ text }}</div>
                }
              </li>
            }
          </ul>
        } @else if (!loader.loading() && !loader.error() && loaded()) {
          <p class="empty">No activity recorded for this record yet.</p>
        }
        <app-load-state
          [loading]="loader.loading()"
          [error]="loader.error()"
          what="the activity"
          (retry)="retry()"
        />
        @if (!loader.loading() && !loader.error() && items().length < total()) {
          <div class="row">
            <button mat-stroked-button type="button" (click)="more()">
              <mat-icon>expand_more</mat-icon> Load more
            </button>
            <span class="muted">Showing {{ items().length }} of {{ total() }}</span>
          </div>
        }
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    .activity {
      margin: 16px 0;
    }
    h2 {
      margin: 0;
    }
    .note {
      margin: 0 0 8px;
    }
    .entries {
      list-style: none;
      padding: 0;
      margin: 0 0 8px;
      display: grid;
      gap: 4px;
    }
    .entries li {
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      padding: 6px 12px;
      min-width: 0;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      column-gap: 8px;
      align-items: baseline;
    }
    .context {
      overflow-wrap: anywhere;
    }
  `,
})
export class ActivityPanel {
  readonly recordId = input.required<string>();
  readonly changedAt = input<string | null>(null);
  private readonly records = inject(RecordsApi);

  protected readonly items = signal<AuditEntry[]>([]);
  protected readonly total = signal(0);
  protected readonly loaded = signal(false);
  protected readonly loader = new Loader();
  protected readonly summary = auditSummary;
  private page = 1;
  private requested = 1;
  private shownFor: string | null = null;

  constructor() {
    effect(() => {
      const id = this.recordId();
      this.changedAt();
      untracked(() => {
        if (id !== this.shownFor) {
          this.shownFor = id;
          this.items.set([]);
          this.total.set(0);
          this.loaded.set(false);
        }
        void this.load(id, 1);
      });
    });
  }

  protected more(): Promise<void> {
    return this.load(this.recordId(), this.page + 1);
  }

  protected retry(): Promise<void> {
    return this.load(this.recordId(), this.requested);
  }

  private async load(id: string, page: number): Promise<void> {
    this.requested = page;
    await this.loader.run(
      () => this.records.activity(id, page, ACTIVITY_PAGE_SIZE),
      (result: AuditActivityPage) => {
        if (id !== this.recordId()) return;
        this.page = page;
        this.items.set(page === 1 ? result.items : appendActivity(this.items(), result.items));
        this.total.set(result.total);
        this.loaded.set(true);
      },
    );
  }
}
