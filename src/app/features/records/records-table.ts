import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatSortModule, type Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { BulkApi, type BulkResult } from '../../core/api/records.api';
import type { Page, RecordItem } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { FileIcon } from '../../core/ui/file-icon';
import { HighlightedText } from '../../core/ui/highlighted-text';
import { NotifyService } from '../../core/ui/notify.service';
import { FileSizePipe, pluralize, RelativeTimePipe } from '../../core/ui/pipes';
import { VersionBadge } from '../../core/ui/version-badge';
import { FolderPicker } from '../repository/folder-picker';
import { RECORD_SORT_KEYS, type RecordSort, type RecordSortKey } from './record-sort';
import { bulkSummary, pruneSelection, toggleSelection } from './record-selection';

export type RecordColumn = 'select' | 'name' | 'type' | 'folder' | 'version' | 'file' | 'updated';

@Component({
  selector: 'app-records-table',
  imports: [
    MatTableModule,
    MatSortModule,
    MatPaginatorModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    RouterLink,
    RelativeTimePipe,
    FileSizePipe,
    FileIcon,
    VersionBadge,
    HighlightedText,
  ],
  template: `
    @if (selectable() && selected().size > 0) {
      <div class="bulk row" role="toolbar" aria-label="Bulk actions">
        <strong>{{ selected().size }} selected</strong>
        <button mat-stroked-button (click)="bulkMove()" [disabled]="busy()">
          <mat-icon>drive_file_move</mat-icon> Move…
        </button>
        <button mat-stroked-button (click)="bulkTag()" [disabled]="busy()">
          <mat-icon>sell</mat-icon> Add tag…
        </button>
        <button mat-stroked-button (click)="bulkTrash()" [disabled]="busy()">
          <mat-icon>delete</mat-icon> Move to trash
        </button>
        <button mat-button (click)="clearSelection()" [disabled]="busy()">Clear</button>
      </div>
    }
    <div class="table-wrap">
      <table
        mat-table
        [dataSource]="page().items"
        class="full stack-table"
        [attr.aria-label]="label()"
        matSort
        matSortDisableClear
        [matSortActive]="sort().active"
        [matSortDirection]="sort().direction"
        (matSortChange)="sorted($event)"
      >
        <ng-container matColumnDef="select">
          <th mat-header-cell *matHeaderCellDef class="select stack-keep">
            <mat-checkbox
              [checked]="allSelected()"
              [indeterminate]="selected().size > 0 && !allSelected()"
              (change)="toggleAll()"
              aria-label="Select all records"
            />
          </th>
          <td mat-cell *matCellDef="let r" class="select stack-inline">
            <mat-checkbox
              [checked]="selected().has(r.id)"
              (change)="toggle(r.id)"
              [aria-label]="'Select ' + r.name"
            />
          </td>
        </ng-container>
        <ng-container matColumnDef="name">
          <th mat-header-cell *matHeaderCellDef mat-sort-header="name" class="stack-keep">Name</th>
          <td mat-cell *matCellDef="let r" class="stack-title">
            <app-file-icon
              class="name-icon"
              [mime]="r.file?.mimeType"
              [fileName]="r.file?.fileName"
              [size]="20"
            />
            <!-- prettier-ignore -->
            <a [routerLink]="['/records', r.id]" dir="auto">@if (highlight()) {<app-highlighted-text [text]="r.name" [query]="highlight()" />} @else {{{ r.name }}}</a>
            @if (r.checkedOut) {
              <mat-icon
                class="icon-inline lock-icon"
                [matTooltip]="'Checked out by ' + r.checkedOut.displayName"
                [attr.aria-label]="'Checked out by ' + r.checkedOut.displayName"
                aria-hidden="false"
                >lock</mat-icon
              >
            }
            @for (tag of r.tags; track tag) {
              <span class="chip small-tag">{{ tag }}</span>
            }
          </td>
        </ng-container>
        <ng-container matColumnDef="type">
          <th mat-header-cell *matHeaderCellDef>Content type</th>
          <td mat-cell *matCellDef="let r" data-label="Content type">{{ r.contentTypeName }}</td>
        </ng-container>
        <ng-container matColumnDef="folder">
          <th mat-header-cell *matHeaderCellDef>Folder</th>
          <td mat-cell *matCellDef="let r" data-label="Folder">
            <a [routerLink]="['/repository', r.folderId]">{{ r.folderName }}</a>
          </td>
        </ng-container>
        <ng-container matColumnDef="version">
          <th mat-header-cell *matHeaderCellDef>Version</th>
          <td mat-cell *matCellDef="let r" data-label="Version">
            <app-version-badge [version]="r.currentVersion" />
          </td>
        </ng-container>
        <ng-container matColumnDef="file">
          <th mat-header-cell *matHeaderCellDef>File</th>
          <td mat-cell *matCellDef="let r" data-label="File">
            {{ r.file ? (r.file.size | fileSize) : '—' }}
          </td>
        </ng-container>
        <ng-container matColumnDef="updated">
          <th
            mat-header-cell
            *matHeaderCellDef
            mat-sort-header="updatedAt"
            start="desc"
            class="stack-keep"
          >
            Updated
          </th>
          <td mat-cell *matCellDef="let r" data-label="Updated">
            {{ r.updatedAt | relativeTime }} by {{ r.updatedBy.displayName }}
          </td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="columns()"></tr>
        <tr mat-row *matRowDef="let row; columns: columns()"></tr>
      </table>
    </div>
    <mat-paginator
      [length]="page().total"
      [pageIndex]="page().page - 1"
      [pageSize]="page().pageSize"
      [pageSizeOptions]="[20, 50, 100]"
      (page)="pageChange.emit($event)"
      [attr.aria-label]="label() + ' pages'"
    ></mat-paginator>
  `,
  styles: `
    :host {
      display: block;
    }
    .bulk {
      padding: 8px 12px;
      margin-bottom: 8px;
      border-radius: 8px;
      background: var(--mat-sys-secondary-container);
    }
    .select {
      width: 48px;
    }
    .name-icon {
      margin-inline-end: 6px;
    }
    .small-tag {
      margin-left: 4px;
    }
    .lock-icon {
      margin-left: 6px;
    }
  `,
})
export class RecordsTable {
  readonly page = input.required<Page<RecordItem>>();
  readonly columns = input.required<readonly RecordColumn[]>();
  readonly sort = input.required<RecordSort>();
  readonly label = input('Records');
  readonly highlight = input('');
  readonly sortChange = output<RecordSort>();
  readonly pageChange = output<PageEvent>();
  readonly changed = output<void>();

  private readonly bulk = inject(BulkApi);
  private readonly dialogs = inject(Dialogs);
  private readonly picker = inject(FolderPicker);
  private readonly notify = inject(NotifyService);

  protected readonly selectable = computed(() => this.columns().includes('select'));
  protected readonly selected = linkedSignal<Page<RecordItem>, ReadonlySet<string>>({
    source: this.page,
    computation: (page, previous) => pruneSelection(previous?.value ?? new Set(), page.items),
  });
  protected readonly allSelected = computed(
    () => this.page().items.length > 0 && this.page().items.every((r) => this.selected().has(r.id)),
  );
  protected readonly busy = signal(false);

  protected sorted(event: Sort): void {
    const active = event.active as RecordSortKey;
    if (!RECORD_SORT_KEYS.includes(active) || !event.direction) return;
    this.sortChange.emit({ active, direction: event.direction });
  }

  protected toggle(id: string): void {
    this.selected.set(toggleSelection(this.selected(), id));
  }

  protected toggleAll(): void {
    this.selected.set(this.allSelected() ? new Set() : new Set(this.page().items.map((r) => r.id)));
  }

  protected clearSelection(): void {
    this.selected.set(new Set());
  }

  protected async bulkMove(): Promise<void> {
    const ids = [...this.selected()];
    const target = await this.picker.pick({ title: `Move ${pluralize(ids.length, 'record')} to…` });
    if (!target) return;
    await this.runBulk(() => this.bulk.move(ids, target.id), `Moved to ${target.path}`);
  }

  protected async bulkTag(): Promise<void> {
    const ids = [...this.selected()];
    const tag = await this.dialogs.prompt({
      title: 'Add a tag to the selected records',
      label: 'Tag',
      confirmLabel: 'Add',
      maxLength: 40,
    });
    if (!tag) return;
    await this.runBulk(
      () => this.bulk.tags(ids, [tag], []),
      `Tagged with "${tag.trim().toLowerCase()}"`,
    );
  }

  protected async bulkTrash(): Promise<void> {
    const ids = [...this.selected()];
    const confirmed = await this.dialogs.confirm({
      title: 'Move to trash',
      message: `Move ${pluralize(ids.length, 'record')} to the trash? Records checked out by someone else are skipped.`,
      confirmLabel: 'Move to trash',
      danger: true,
    });
    if (!confirmed) return;
    await this.runBulk(() => this.bulk.trash(ids), 'Moved to trash');
  }

  private async runBulk(action: () => Promise<BulkResult>, success: string): Promise<void> {
    const names = new Map(this.page().items.map((r) => [r.id, r.name]));
    this.busy.set(true);
    try {
      const summary = bulkSummary(await action(), success, (id) => names.get(id));
      if (summary.ok) this.notify.success(summary.message);
      else this.notify.error(new Error(summary.message));
      this.selected.set(new Set());
      this.changed.emit();
    } catch (error) {
      this.notify.error(error);
    } finally {
      this.busy.set(false);
    }
  }
}
