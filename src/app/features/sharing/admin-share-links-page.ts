import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api-error';
import { ShareLinksApi } from '../../core/api/share-links.api';
import type { AdminShareLinkView, ShareLinkListStatus } from '../../core/api/share-links.models';
import { SessionStore } from '../../core/auth/session.store';
import type { Page } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { PageHeader } from '../../core/ui/page-header';
import { shareErrorMessage } from './share-messages';
import { accessSummary, canRevoke, revokedSummary, SHARE_STATUS_LABELS } from './share-link-format';

export const ADMIN_SHARE_LINKS_PAGE_SIZE = 25;

export const ADMIN_SHARE_LINK_COLUMNS = [
  'record',
  'sharer',
  'expiry',
  'password',
  'accessed',
  'status',
  'actions',
] as const;

@Component({
  selector: 'app-admin-share-links-page',
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatPaginatorModule,
    MatTableModule,
    MatTooltipModule,
    PageHeader,
    EmptyState,
    LoadState,
  ],
  template: `
    <app-page-header
      title="Share links"
      subtitle="Links that open a file without an account. Revoke any link that is still active."
    >
      <a mat-button routerLink="/admin"><mat-icon>arrow_back</mat-icon> Overview</a>
    </app-page-header>
    <mat-button-toggle-group
      class="filter"
      [value]="status()"
      (change)="show($event.value)"
      aria-label="Which links to show"
      hideSingleSelectionIndicator
    >
      <mat-button-toggle value="active">Active</mat-button-toggle>
      <mat-button-toggle value="all">All</mat-button-toggle>
    </mat-button-toggle-group>

    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="the share links"
      (retry)="load()"
    />
    @if (!loader.error() && page(); as p) {
      @if (p.total === 0) {
        <app-empty-state
          icon="link_off"
          [heading]="status() === 'active' ? 'No active share links' : 'No share links yet'"
          message="Links appear here when someone shares a record’s file from its page."
        />
      } @else {
        <div class="table-wrap">
          <table mat-table [dataSource]="p.items" class="full stack-table" aria-label="Share links">
            <ng-container matColumnDef="record">
              <th mat-header-cell *matHeaderCellDef>Record</th>
              <td mat-cell *matCellDef="let l" class="stack-title">
                @if (l.record; as r) {
                  @if (r.trashed) {
                    {{ r.name }} <span class="chip">(in trash)</span>
                  } @else {
                    <a [routerLink]="['/records', r.id]">{{ r.name }}</a>
                  }
                } @else {
                  <span class="muted">(record deleted)</span>
                }
              </td>
            </ng-container>
            <ng-container matColumnDef="sharer">
              <th mat-header-cell *matHeaderCellDef>Shared by</th>
              <td mat-cell *matCellDef="let l" data-label="Shared by">
                {{ l.sharedBy.displayName }}
              </td>
            </ng-container>
            <ng-container matColumnDef="expiry">
              <th mat-header-cell *matHeaderCellDef>Expires</th>
              <td mat-cell *matCellDef="let l" data-label="Expires">
                {{ l.expiresAt | date: 'medium' }}
              </td>
            </ng-container>
            <ng-container matColumnDef="password">
              <th mat-header-cell *matHeaderCellDef>Password</th>
              <td mat-cell *matCellDef="let l" data-label="Password">
                {{ l.hasPassword ? 'Yes' : 'No' }}
              </td>
            </ng-container>
            <ng-container matColumnDef="accessed">
              <th mat-header-cell *matHeaderCellDef>Opened</th>
              <td mat-cell *matCellDef="let l" data-label="Opened">{{ accessed(l) }}</td>
            </ng-container>
            <ng-container matColumnDef="status">
              <th mat-header-cell *matHeaderCellDef>Status</th>
              <td mat-cell *matCellDef="let l" data-label="Status">
                <span class="chip" [class.ok]="l.status === 'active'">{{ statusLabelOf(l) }}</span>
                @if (l.status === 'revoked') {
                  <span class="muted"> {{ revoked(l) }}</span>
                }
              </td>
            </ng-container>
            <ng-container matColumnDef="actions">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cdk-visually-hidden">Actions</span>
              </th>
              <td mat-cell *matCellDef="let l" class="stack-actions">
                @if (revocable(l)) {
                  <button
                    mat-icon-button
                    type="button"
                    (click)="revoke(l)"
                    [disabled]="busy()"
                    matTooltip="Revoke link"
                    [attr.aria-label]="
                      'Revoke link to ' +
                      (l.record?.name ?? 'a deleted record') +
                      ' shared by ' +
                      l.sharedBy.displayName
                    "
                  >
                    <mat-icon>link_off</mat-icon>
                  </button>
                }
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columns"></tr>
            <tr mat-row *matRowDef="let row; columns: columns"></tr>
          </table>
        </div>
        <mat-paginator
          [length]="p.total"
          [pageIndex]="p.page - 1"
          [pageSize]="p.pageSize"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="paged($event)"
          aria-label="Share links pages"
        ></mat-paginator>
      }
    }
  `,
  styles: `
    .filter {
      margin-block-end: var(--ct-space-4);
    }
  `,
})
export class AdminShareLinksPage implements OnInit {
  private readonly api = inject(ShareLinksApi);
  private readonly session = inject(SessionStore);
  private readonly dialogs = inject(Dialogs);
  private readonly notify = inject(NotifyService);

  protected readonly loader = new Loader();
  protected readonly page = signal<Page<AdminShareLinkView> | null>(null);
  protected readonly status = signal<ShareLinkListStatus>('active');
  protected readonly busy = signal(false);
  protected readonly columns = [...ADMIN_SHARE_LINK_COLUMNS];
  protected statusLabelOf(link: AdminShareLinkView): string {
    return SHARE_STATUS_LABELS[link.status];
  }
  protected readonly revoked = revokedSummary;
  private pageNumber = 1;
  private pageSize = ADMIN_SHARE_LINKS_PAGE_SIZE;

  ngOnInit(): Promise<void> {
    return this.load();
  }

  protected show(status: ShareLinkListStatus): void {
    if (status === this.status()) return;
    this.status.set(status);
    this.pageNumber = 1;
    this.page.set(null);
    void this.load();
  }

  protected paged(event: PageEvent): void {
    this.pageNumber = event.pageIndex + 1;
    this.pageSize = event.pageSize;
    void this.load();
  }

  protected accessed(link: AdminShareLinkView): string {
    return accessSummary(link);
  }

  protected revocable(link: AdminShareLinkView): boolean {
    return canRevoke(link, this.session.user()?.id, true);
  }

  protected async revoke(link: AdminShareLinkView): Promise<void> {
    const confirmed = await this.dialogs.confirm({
      title: 'Revoke this link?',
      message: `Anyone who has the link to "${link.record?.name ?? 'this file'}" shared by ${link.sharedBy.displayName} can no longer open it. This cannot be undone.`,
      confirmLabel: 'Revoke',
      danger: true,
    });
    if (!confirmed) return;
    this.busy.set(true);
    try {
      await this.api.revoke(link.id);
      this.notify.success('Link revoked');
    } catch (error) {
      this.notify.error({ ...toApiError(error), message: shareErrorMessage(error) });
    } finally {
      this.busy.set(false);
    }
    await this.load();
  }

  protected async load(): Promise<void> {
    const reload = { needed: false };
    await this.loader.run(
      () =>
        this.api.listAll({
          status: this.status(),
          page: this.pageNumber,
          pageSize: this.pageSize,
        }),
      (result) => {
        const last = lastPage(result.total, this.pageSize);
        if (result.items.length === 0 && result.total > 0 && this.pageNumber > last) {
          reload.needed = true;
          this.pageNumber = last;
        } else {
          this.page.set(result);
        }
      },
    );
    if (reload.needed) await this.load();
  }
}

export function lastPage(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}
