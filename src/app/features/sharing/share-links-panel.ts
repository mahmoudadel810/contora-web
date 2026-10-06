import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatTooltipModule } from '@angular/material/tooltip';
import { toApiError } from '../../core/api/api-error';
import { ShareLinksApi } from '../../core/api/share-links.api';
import type { ShareLinkView } from '../../core/api/share-links.models';
import { SessionStore } from '../../core/auth/session.store';
import type { Page } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { accessSummary, canRevoke, revokedSummary, SHARE_STATUS_LABELS } from './share-link-format';
import { shareErrorMessage } from './share-messages';

export const SHARE_PANEL_PAGE_SIZE = 10;

@Component({
  selector: 'app-share-links-panel',
  imports: [
    DatePipe,
    MatButtonModule,
    MatIconModule,
    MatPaginatorModule,
    MatTooltipModule,
    EmptyState,
    LoadState,
  ],
  template: `
    <section class="ct-panel panel" aria-labelledby="share-links-heading">
      <h2 id="share-links-heading">
        {{ heading() }}
      </h2>
      <app-load-state
        [loading]="loader.loading()"
        [error]="loader.error()"
        what="the share links"
        (retry)="reload()"
      />
      @if (!loader.error() && page(); as p) {
        @if (p.total === 0) {
          <app-empty-state
            icon="link"
            heading="No share links yet"
            message="Links created with Share appear here, with how often they were opened."
            [compact]="true"
            [level]="3"
          />
        } @else {
          <ul class="links" aria-label="Share links">
            @for (link of p.items; track link.id) {
              <li>
                <div class="line">
                  <span class="chip" [class.ok]="link.status === 'active'">{{
                    statusLabel[link.status]
                  }}</span>
                  <span>
                    @if (link.status === 'revoked') {
                      {{ revoked(link) }}
                    } @else {
                      {{ link.status === 'expired' ? 'Expired' : 'Expires' }}
                      {{ link.expiresAt | date: 'medium' }}
                    }
                  </span>
                  <span class="spacer"></span>
                  @if (revocable(link)) {
                    <button
                      mat-icon-button
                      type="button"
                      (click)="revoke(link)"
                      [disabled]="busy()"
                      matTooltip="Revoke link"
                      [attr.aria-label]="
                        'Revoke link shared by ' +
                        link.sharedBy.displayName +
                        ', created ' +
                        (link.createdAt | date: 'medium')
                      "
                    >
                      <mat-icon>link_off</mat-icon>
                    </button>
                  }
                </div>
                <div class="meta muted">
                  <span>Password: {{ link.hasPassword ? 'yes' : 'no' }}</span>
                  <span
                    >Shared by {{ link.sharedBy.displayName }} ·
                    {{ link.createdAt | date: 'medium' }}</span
                  >
                  <span>{{ accessed(link) }}</span>
                </div>
              </li>
            }
          </ul>
          @if (p.total > p.pageSize) {
            <mat-paginator
              [length]="p.total"
              [pageIndex]="p.page - 1"
              [pageSize]="p.pageSize"
              [hidePageSize]="true"
              (page)="paged($event)"
              aria-label="Share links pages"
            ></mat-paginator>
          }
        }
      }
    </section>
  `,
  styles: `
    .panel {
      display: block;
      margin-block: var(--ct-space-4);
      padding: var(--ct-space-4);
    }
    h2 {
      margin-block: 0 var(--ct-space-3);
    }
    .links {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--ct-space-2);
    }
    li {
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      padding-block: var(--ct-space-2);
      padding-inline: var(--ct-space-3) var(--ct-space-1);
      min-inline-size: 0;
    }
    .line,
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ct-space-1) var(--ct-space-3);
      overflow-wrap: anywhere;
    }
    .meta {
      font: var(--ct-font-meta);
    }
  `,
})
export class ShareLinksPanel {
  readonly recordId = input.required<string>();
  readonly canManageAll = input(false);

  private readonly api = inject(ShareLinksApi);
  private readonly session = inject(SessionStore);
  private readonly dialogs = inject(Dialogs);
  private readonly notify = inject(NotifyService);

  protected readonly loader = new Loader();
  protected readonly page = signal<Page<ShareLinkView> | null>(null);
  protected readonly busy = signal(false);
  protected readonly statusLabel = SHARE_STATUS_LABELS;
  protected readonly revoked = revokedSummary;
  protected readonly heading = computed(() => {
    const page = this.page();
    return page && !this.loader.error() ? `Share links (${page.total})` : 'Share links';
  });
  private pageNumber = 1;

  constructor() {
    effect(() => {
      const id = this.recordId();
      untracked(() => {
        this.page.set(null);
        this.pageNumber = 1;
        void this.load(id);
      });
    });
  }

  reload(): Promise<void> {
    return this.load(this.recordId());
  }

  protected accessed(link: ShareLinkView): string {
    return accessSummary(link);
  }

  protected revocable(link: ShareLinkView): boolean {
    return canRevoke(link, this.session.user()?.id, this.canManageAll());
  }

  protected paged(event: PageEvent): void {
    this.pageNumber = event.pageIndex + 1;
    void this.reload();
  }

  protected async revoke(link: ShareLinkView): Promise<void> {
    const id = this.recordId();
    const confirmed = await this.dialogs.confirm({
      title: 'Revoke this link?',
      message:
        'Anyone who has it can no longer open the file. This cannot be undone; to share again, create a new link.',
      confirmLabel: 'Revoke',
      danger: true,
    });
    if (!confirmed || id !== this.recordId()) return;
    this.busy.set(true);
    try {
      await this.api.revoke(link.id);
      if (id !== this.recordId()) return;
      this.notify.success('Link revoked');
      await this.load(id);
    } catch (error) {
      this.notify.error({ ...toApiError(error), message: shareErrorMessage(error) });
      if (id === this.recordId()) await this.load(id);
    } finally {
      this.busy.set(false);
    }
  }

  private async load(id: string): Promise<void> {
    await this.loader.run(
      () => this.api.listForRecord(id, { page: this.pageNumber, pageSize: SHARE_PANEL_PAGE_SIZE }),
      (result) => {
        if (id === this.recordId()) this.page.set(result);
      },
    );
  }
}
