import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TrashApi } from '../../core/api/admin.api';
import { SessionStore } from '../../core/auth/session.store';
import type { Trash, TrashedFolder, TrashedRecord } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { EmptyState } from '../../core/ui/empty-state';
import { PluralPipe, pluralize, RelativeTimePipe } from '../../core/ui/pipes';
import { PageHeader } from '../../core/ui/page-header';

@Component({
  selector: 'app-trash-page',
  imports: [
    PageHeader,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    RelativeTimePipe,
    PluralPipe,
    EmptyState,
    LoadState,
  ],
  template: `
    <app-page-header
      title="Trash"
      [subtitle]="
        'Trashed items are hidden from the repository and search. ' +
        (session.isAdmin()
          ? 'Restore them, or purge them permanently.'
          : 'Restore them, or ask an admin to purge them permanently.')
      "
    >
      @if (session.isAdmin() && hasItems() && !loader.error()) {
        <button mat-flat-button class="danger" (click)="empty()" [disabled]="loader.loading()">
          <mat-icon>delete_forever</mat-icon> Empty trash
        </button>
      }
    </app-page-header>
    <app-load-state
      [loading]="loader.loading()"
      [error]="loader.error()"
      what="the trash"
      (retry)="load()"
    />

    @if (!loader.error() && trash(); as t) {
      @if (!hasItems()) {
        <app-empty-state
          icon="delete_outline"
          heading="The trash is empty"
          message="Folders and records moved to the trash appear here until they are restored or purged."
        />
      } @else {
        <h2>Folders</h2>
        @if (t.folders.length === 0) {
          <p class="empty">No trashed folders.</p>
        } @else {
          <div class="table-wrap">
            <table
              mat-table
              [dataSource]="t.folders"
              class="full stack-table"
              aria-label="Trashed folders"
            >
              <ng-container matColumnDef="name">
                <th mat-header-cell *matHeaderCellDef>Folder</th>
                <td mat-cell *matCellDef="let f" class="stack-title">
                  <mat-icon class="icon-inline" aria-hidden="true">folder</mat-icon> {{ f.name }}
                </td>
              </ng-container>
              <ng-container matColumnDef="contents">
                <th mat-header-cell *matHeaderCellDef>Contents</th>
                <td mat-cell *matCellDef="let f" data-label="Contents">
                  {{ f.folderCount - 1 | plural: 'subfolder' }},
                  {{ f.recordCount | plural: 'record' }}
                </td>
              </ng-container>
              <ng-container matColumnDef="deleted">
                <th mat-header-cell *matHeaderCellDef>Trashed</th>
                <td mat-cell *matCellDef="let f" data-label="Trashed">
                  {{ f.deletedAt | relativeTime }} by {{ f.deletedBy?.displayName }}
                </td>
              </ng-container>
              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef>
                  <span class="cdk-visually-hidden">Actions</span>
                </th>
                <td mat-cell *matCellDef="let f" class="stack-actions">
                  <button
                    mat-icon-button
                    (click)="restoreFolder(f)"
                    matTooltip="Restore"
                    aria-label="Restore folder"
                  >
                    <mat-icon>restore_from_trash</mat-icon>
                  </button>
                  @if (session.isAdmin()) {
                    <button
                      mat-icon-button
                      (click)="purgeFolder(f)"
                      matTooltip="Purge (delete permanently)"
                      aria-label="Purge folder"
                    >
                      <mat-icon>delete_forever</mat-icon>
                    </button>
                  }
                </td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="folderColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: folderColumns"></tr>
            </table>
          </div>
        }

        <h2>Records</h2>
        @if (t.records.length === 0) {
          <p class="empty">No trashed records.</p>
        } @else {
          <div class="table-wrap">
            <table
              mat-table
              [dataSource]="t.records"
              class="full stack-table"
              aria-label="Trashed records"
            >
              <ng-container matColumnDef="name">
                <th mat-header-cell *matHeaderCellDef>Record</th>
                <td mat-cell *matCellDef="let r" class="stack-title">
                  {{ r.name }}
                  @if (r.trashedWithFolder) {
                    <span class="chip">with folder "{{ r.folderName }}"</span>
                  }
                </td>
              </ng-container>
              <ng-container matColumnDef="type">
                <th mat-header-cell *matHeaderCellDef>Content type</th>
                <td mat-cell *matCellDef="let r" data-label="Content type">
                  {{ r.contentTypeName }}
                </td>
              </ng-container>
              <ng-container matColumnDef="versions">
                <th mat-header-cell *matHeaderCellDef>Versions</th>
                <td mat-cell *matCellDef="let r" data-label="Versions">{{ r.currentVersion }}</td>
              </ng-container>
              <ng-container matColumnDef="deleted">
                <th mat-header-cell *matHeaderCellDef>Trashed</th>
                <td mat-cell *matCellDef="let r" data-label="Trashed">
                  {{ r.deletedAt | relativeTime }} by {{ r.deletedBy?.displayName }}
                </td>
              </ng-container>
              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef>
                  <span class="cdk-visually-hidden">Actions</span>
                </th>
                <td mat-cell *matCellDef="let r" class="stack-actions">
                  <button
                    mat-icon-button
                    (click)="restoreRecord(r)"
                    matTooltip="Restore"
                    aria-label="Restore record"
                  >
                    <mat-icon>restore_from_trash</mat-icon>
                  </button>
                  @if (session.isAdmin()) {
                    <button
                      mat-icon-button
                      (click)="purgeRecord(r)"
                      matTooltip="Purge (delete permanently)"
                      aria-label="Purge record"
                    >
                      <mat-icon>delete_forever</mat-icon>
                    </button>
                  }
                </td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="recordColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: recordColumns"></tr>
            </table>
          </div>
        }
      }
    }
  `,
})
export class TrashPage implements OnInit {
  protected readonly session = inject(SessionStore);
  private readonly api = inject(TrashApi);
  private readonly dialogs = inject(Dialogs);
  private readonly notify = inject(NotifyService);
  protected readonly loader = new Loader();
  protected readonly trash = signal<Trash | null>(null);
  protected readonly hasItems = computed(() => {
    const t = this.trash();
    return !!t && (t.folders.length > 0 || t.records.length > 0);
  });
  protected readonly folderColumns = ['name', 'contents', 'deleted', 'actions'];
  protected readonly recordColumns = ['name', 'type', 'versions', 'deleted', 'actions'];

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected restoreRecord(record: TrashedRecord): Promise<void> {
    const note = record.trashedWithFolder
      ? ' Its folder is still in the trash, so it goes to the repository root.'
      : '';
    return this.run(() => this.api.restoreRecord(record.id), `Restored "${record.name}".${note}`);
  }

  protected restoreFolder(folder: TrashedFolder): Promise<void> {
    return this.run(
      () => this.api.restoreFolder(folder.id),
      `Restored "${folder.name}" and its contents`,
    );
  }

  protected async purgeRecord(record: TrashedRecord): Promise<void> {
    if (
      !(await this.confirmPurge(
        `"${record.name}" and ${record.currentVersion === 1 ? 'its only version' : `all ${record.currentVersion} versions`}`,
      ))
    )
      return;
    await this.run(() => this.api.purgeRecord(record.id), 'Record purged');
  }

  protected async purgeFolder(folder: TrashedFolder): Promise<void> {
    if (
      !(await this.confirmPurge(`"${folder.name}" with ${pluralize(folder.recordCount, 'record')}`))
    )
      return;
    await this.run(() => this.api.purgeFolder(folder.id), 'Folder purged');
  }

  protected async empty(): Promise<void> {
    if (!(await this.confirmPurge('everything in the trash'))) return;
    await this.run(() => this.api.empty(), 'Trash emptied');
  }

  private confirmPurge(what: string): Promise<boolean> {
    return this.dialogs.confirm({
      title: 'Purge',
      message: `Purge ${what}? Purging deletes permanently: files no other version uses are removed. This cannot be undone.`,
      confirmLabel: 'Purge',
      danger: true,
    });
  }

  private async run(action: () => Promise<unknown>, success: string): Promise<void> {
    try {
      await action();
      this.notify.success(success);
    } catch (error) {
      this.notify.error(error);
    }
    await this.load();
  }

  protected async load(): Promise<void> {
    await this.loader.run(
      () => this.api.list(),
      (trash) => this.trash.set(trash),
    );
  }
}
