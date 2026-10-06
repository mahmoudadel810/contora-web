import { Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import type { AuditEntry, Page } from '../../core/models';
import { Actor } from '../../core/ui/actor';
import { ActionLabelPipe } from '../../core/ui/pipes';
import { RelativeTime } from '../../core/ui/relative-time';
import { AuditDetailsDialog } from './audit-details-dialog';
import { isWarningAction } from './audit-filters';
import { auditSummary } from './audit-summary';

export const RESOURCE_TYPES = [
  { value: 'record', label: 'Record' },
  { value: 'folder', label: 'Folder' },
  { value: 'contentType', label: 'Content type' },
  { value: 'user', label: 'User' },
  { value: 'invitation', label: 'Invitation' },
  { value: 'tenant', label: 'Tenant' },
];

export function resourceTypeLabel(type: string): string {
  return RESOURCE_TYPES.find((r) => r.value === type)?.label ?? type;
}

export function hasContext(entry: AuditEntry): boolean {
  return Object.keys(entry.context ?? {}).length > 0;
}

export function auditColumns(options: {
  showActor: boolean;
  detail: 'resource' | 'summary';
}): string[] {
  return ['time', 'action', ...(options.showActor ? ['actor'] : []), options.detail, 'details'];
}

@Component({
  selector: 'app-audit-entries-table',
  imports: [
    MatTableModule,
    MatPaginatorModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    RouterLink,
    Actor,
    RelativeTime,
    ActionLabelPipe,
  ],
  template: `
    @if (!(hideWhenEmpty() && entries().total === 0)) {
      <div class="table-wrap">
        <table
          mat-table
          [dataSource]="entries().items"
          class="full stack-table"
          [attr.aria-label]="label()"
        >
          <ng-container matColumnDef="time">
            <th mat-header-cell *matHeaderCellDef>When</th>
            <td mat-cell *matCellDef="let e" data-label="When">
              <app-relative-time [value]="e.createdAt" />
            </td>
          </ng-container>
          <ng-container matColumnDef="action">
            <th mat-header-cell *matHeaderCellDef>{{ actionHeading() }}</th>
            <td mat-cell *matCellDef="let e" class="stack-title">
              <span class="chip" [class.warn]="isWarning(e.action)">{{
                e.action | actionLabel
              }}</span>
            </td>
          </ng-container>
          <ng-container matColumnDef="actor">
            <th mat-header-cell *matHeaderCellDef>Who</th>
            <td mat-cell *matCellDef="let e" data-label="Who">
              <app-actor [entry]="e" /> <span class="muted">{{ e.actor?.email }}</span>
            </td>
          </ng-container>
          <ng-container matColumnDef="resource">
            <th mat-header-cell *matHeaderCellDef>Resource</th>
            <td
              mat-cell
              *matCellDef="let e"
              [attr.data-label]="e.resource ? 'Resource' : null"
              [class.stack-omit]="!e.resource"
            >
              @if (e.resource; as r) {
                {{ resourceLabel(r.type) }}
                @if (r.type === 'record' && r.id) {
                  <a [routerLink]="['/records', r.id]">{{ r.label ?? r.id }}</a>
                } @else {
                  <strong>{{ r.label ?? r.id }}</strong>
                }
              }
            </td>
          </ng-container>
          <ng-container matColumnDef="summary">
            <th mat-header-cell *matHeaderCellDef>Details</th>
            <td mat-cell *matCellDef="let e" data-label="Details">
              {{ summary(e) }}
              @if (e.resource; as r) {
                <span class="muted">{{ r.type }} {{ r.label ?? r.id }}</span>
              }
            </td>
          </ng-container>
          <ng-container matColumnDef="details">
            <th mat-header-cell *matHeaderCellDef>
              <span class="cdk-visually-hidden">{{
                detail() === 'summary' ? 'More' : 'Details'
              }}</span>
            </th>
            <td mat-cell *matCellDef="let e" class="stack-actions">
              @if (detailsForAll() || withContext(e)) {
                <button
                  mat-icon-button
                  type="button"
                  (click)="showDetails(e)"
                  matTooltip="Details"
                  [attr.aria-label]="'Details of ' + (e.action | actionLabel)"
                >
                  <mat-icon>info</mat-icon>
                </button>
              }
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columns()"></tr>
          <tr mat-row *matRowDef="let row; columns: columns()"></tr>
        </table>
      </div>
    }
    <mat-paginator
      [length]="entries().total"
      [pageIndex]="entries().page - 1"
      [pageSize]="entries().pageSize"
      [pageSizeOptions]="[25, 50, 100]"
      (page)="paged.emit($event)"
      [attr.aria-label]="label() + ' pages'"
    ></mat-paginator>
  `,
})
export class AuditEntriesTable {
  private readonly dialog = inject(MatDialog);
  readonly entries = input.required<Page<AuditEntry>>();
  readonly label = input.required<string>();
  readonly actionHeading = input('Action');
  readonly showActor = input(true);
  readonly detail = input<'resource' | 'summary'>('resource');
  readonly detailsForAll = input(false);
  readonly hideWhenEmpty = input(false);
  readonly paged = output<PageEvent>();

  protected readonly columns = computed(() =>
    auditColumns({ showActor: this.showActor(), detail: this.detail() }),
  );
  protected readonly summary = auditSummary;
  protected readonly isWarning = isWarningAction;
  protected readonly resourceLabel = resourceTypeLabel;
  protected readonly withContext = hasContext;

  protected showDetails(entry: AuditEntry): void {
    this.dialog.open(AuditDetailsDialog, { data: entry, width: '560px', maxWidth: '95vw' });
  }
}
