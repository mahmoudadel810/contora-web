import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { type PageEvent } from '@angular/material/paginator';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { FoldersApi } from '../../core/api/folders.api';
import { SessionStore } from '../../core/auth/session.store';
import { canChangeItself, canEdit } from '../access/access-level';
import { ManageAccess } from '../access/manage-access-dialog';
import { SharedWithMe } from '../access/shared-with-me';
import { RecordsApi } from '../../core/api/records.api';
import type { Folder, FolderDetail, Page, RecordItem } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { PageHeader, type Crumb } from '../../core/ui/page-header';
import { pluralize } from '../../core/ui/pipes';
import {
  FOLDER_SORT,
  parseSort,
  sameSort,
  sortParams,
  type RecordSort,
} from '../records/record-sort';
import { RecordsTable, type RecordColumn } from '../records/records-table';
import { BatchUploadDialog, type BatchUploadData } from './batch-upload-dialog';
import { FolderPicker } from './folder-picker';
import { FolderTree } from './folder-tree';

const SIDE_TREE_QUERY = '(min-width: 1100px)';

@Component({
  selector: 'app-repository-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    NgTemplateOutlet,
    RouterLink,
    EmptyState,
    FolderTree,
    LoadState,
    PageHeader,
    RecordsTable,
    SharedWithMe,
  ],
  template: `
    <div class="layout" [class.side]="side()" [class.side-open]="side() && sideOpen()">
      @if (side()) {
        @if (sideOpen()) {
          <aside class="tree-panel" aria-labelledby="tree-heading">
            <div class="tree-head">
              <span id="tree-heading" class="tree-title">Folders</span>
              <button
                mat-icon-button
                type="button"
                (click)="sideOpen.set(false)"
                aria-label="Hide folder tree"
                aria-expanded="true"
                aria-controls="folder-tree"
              >
                <mat-icon>chevron_left</mat-icon>
              </button>
            </div>
            <ng-container *ngTemplateOutlet="treeBody" />
          </aside>
        } @else {
          <div class="tree-rail">
            <button
              mat-icon-button
              type="button"
              (click)="sideOpen.set(true)"
              aria-label="Show folder tree"
              aria-expanded="false"
            >
              <mat-icon>account_tree</mat-icon>
            </button>
          </div>
        }
      }
      <div class="main">
        @if (loader.error() && !session.isAdmin()) {
          <app-shared-with-me [level]="2" />
        } @else {
          <app-load-state
            [loading]="loader.loading()"
            [error]="loader.error()"
            what="this folder"
            (retry)="reload()"
          />
        }
        @if (!loader.error() && detail(); as d) {
          <app-page-header
            [title]="d.folder.name"
            [breadcrumbs]="ancestors()"
            breadcrumbLabel="Folder path"
            [keepQuery]="true"
          >
            @if (canEdit(d.folder)) {
              <button mat-stroked-button (click)="newFolder(d.folder)">
                <mat-icon>create_new_folder</mat-icon> New folder
              </button>
              <a mat-flat-button routerLink="/records/new" [queryParams]="{ folderId: d.folder.id }"
                ><mat-icon>note_add</mat-icon> New record</a
              >
              <button mat-stroked-button (click)="batchUpload(d)">
                <mat-icon>upload</mat-icon> Upload files
              </button>
            }
            @if (session.isAdmin() || (!d.folder.isRoot && canChangeItself(d.folder))) {
              <button mat-icon-button [matMenuTriggerFor]="folderMenu" aria-label="Folder actions">
                <mat-icon>more_vert</mat-icon>
              </button>
              <mat-menu #folderMenu="matMenu">
                @if (!d.folder.isRoot && canChangeItself(d.folder)) {
                  <button mat-menu-item (click)="rename(d.folder)">
                    <mat-icon>edit</mat-icon> Rename
                  </button>
                  <button mat-menu-item (click)="move(d.folder)">
                    <mat-icon>drive_file_move</mat-icon> Move…
                  </button>
                  <button mat-menu-item (click)="trash(d.folder)">
                    <mat-icon>delete</mat-icon> Move to trash
                  </button>
                }
                @if (session.isAdmin()) {
                  <button mat-menu-item (click)="openAccess(d.folder)">
                    <mat-icon>group_add</mat-icon> Manage access
                  </button>
                }
              </mat-menu>
            }
          </app-page-header>

          @if (!side()) {
            <div class="tree-section">
              <button
                mat-stroked-button
                type="button"
                (click)="sectionOpen.set(!sectionOpen())"
                [attr.aria-expanded]="sectionOpen()"
                [attr.aria-controls]="sectionOpen() ? 'folder-tree' : null"
              >
                <mat-icon>account_tree</mat-icon> Folder tree
                <mat-icon iconPositionEnd>{{
                  sectionOpen() ? 'expand_less' : 'expand_more'
                }}</mat-icon>
              </button>
              @if (sectionOpen()) {
                <div class="tree-box">
                  <ng-container *ngTemplateOutlet="treeBody" />
                </div>
              }
            </div>
          }

          @if (d.folders.length > 0) {
            <section class="folders" aria-label="Subfolders">
              @for (folder of d.folders; track folder.id) {
                <div class="folder">
                  <a
                    [routerLink]="['/repository', folder.id]"
                    queryParamsHandling="preserve"
                    class="folder-link"
                  >
                    <mat-icon>folder</mat-icon>
                    <span>{{ folder.name }}</span>
                  </a>
                  @if (session.isAdmin() || canChangeItself(folder)) {
                    <button mat-icon-button [matMenuTriggerFor]="menu" aria-label="Folder actions">
                      <mat-icon>more_vert</mat-icon>
                    </button>
                    <mat-menu #menu="matMenu">
                      @if (canChangeItself(folder)) {
                        <button mat-menu-item (click)="rename(folder)">
                          <mat-icon>edit</mat-icon> Rename
                        </button>
                        <button mat-menu-item (click)="move(folder)">
                          <mat-icon>drive_file_move</mat-icon> Move…
                        </button>
                        <button mat-menu-item (click)="trash(folder)">
                          <mat-icon>delete</mat-icon> Move to trash
                        </button>
                      }
                      @if (session.isAdmin()) {
                        <button mat-menu-item (click)="openAccess(folder)">
                          <mat-icon>group_add</mat-icon> Manage access
                        </button>
                      }
                    </mat-menu>
                  }
                </div>
              }
            </section>
          }

          @if (records().total > 0) {
            <h2>Records</h2>
            <app-records-table
              [page]="records()"
              [columns]="columns"
              [sort]="currentSort()"
              label="Records in this folder"
              (sortChange)="sortBy($event)"
              (pageChange)="paged($event)"
              (changed)="reload()"
            />
          } @else if (d.folders.length === 0) {
            <app-empty-state
              icon="folder_open"
              heading="This folder is empty"
              message="Add a record or upload files here, or create a subfolder to organise them."
            >
              <a mat-flat-button routerLink="/records/new" [queryParams]="{ folderId: d.folder.id }"
                ><mat-icon>note_add</mat-icon> Create a record here</a
              >
              <button mat-stroked-button type="button" (click)="batchUpload(d)">
                <mat-icon>upload</mat-icon> Upload files here
              </button>
            </app-empty-state>
          }
        }
      </div>
    </div>

    <ng-template #treeBody>
      @if (tree(); as folders) {
        <app-folder-tree id="folder-tree" [folders]="folders" [currentId]="currentFolderId()" />
      } @else if (treeFailed()) {
        <p class="tree-failure" role="status">
          The folder tree could not be loaded.
          <button mat-button type="button" (click)="loadTree()">Retry</button>
        </p>
      } @else {
        <p class="muted tree-loading">Loading folders…</p>
      }
    </ng-template>
  `,
  styles: `
    .layout.side {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 16px;
      align-items: start;
    }
    .layout.side-open {
      grid-template-columns: 240px minmax(0, 1fr);
      gap: 24px;
    }
    .tree-panel {
      position: sticky;
      top: 0;
      max-height: calc(100vh - 120px);
      overflow: auto;
      padding: 4px 8px 8px 4px;
      border-right: 1px solid var(--mat-sys-outline-variant);
    }
    .tree-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-left: 8px;
    }
    .tree-title {
      font: var(--mat-sys-title-small);
    }
    .tree-rail {
      border-right: 1px solid var(--mat-sys-outline-variant);
      padding-right: 4px;
    }
    .main {
      min-width: 0;
    }
    .tree-section {
      margin-bottom: 12px;
    }
    .tree-box {
      margin-top: 8px;
      padding: 4px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
    }
    .tree-failure,
    .tree-loading {
      margin: 8px;
    }
    .folders {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 8px;
      margin-bottom: 8px;
    }
    .folder {
      display: flex;
      align-items: center;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      padding-left: 12px;
    }
    .folder-link {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      text-decoration: none;
      color: inherit;
      padding: 8px 0;
      overflow: hidden;
    }
    .folder-link span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class RepositoryPage {
  readonly folderId = input<string>();
  readonly sort = input<string>();
  readonly order = input<string>();
  private readonly folders = inject(FoldersApi);
  private readonly recordsApi = inject(RecordsApi);
  private readonly dialogs = inject(Dialogs);
  private readonly picker = inject(FolderPicker);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly manageAccess = inject(ManageAccess);
  protected readonly session = inject(SessionStore);
  protected readonly canEdit = canEdit;
  protected readonly canChangeItself = canChangeItself;

  protected readonly loader = new Loader();
  protected readonly detail = signal<FolderDetail | null>(null);
  protected readonly records = signal<Page<RecordItem>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 50,
  });
  protected readonly columns: readonly RecordColumn[] = [
    'select',
    'name',
    'type',
    'version',
    'file',
    'updated',
  ];
  protected readonly currentSort = computed(
    () => parseSort(this.sort(), this.order(), FOLDER_SORT),
    { equal: sameSort },
  );
  protected readonly ancestors = computed<Crumb[]>(() =>
    (this.detail()?.breadcrumbs ?? [])
      .slice(0, -1)
      .map((crumb) => ({ label: crumb.name, link: ['/repository', crumb.id] })),
  );
  protected readonly side = toSignal(
    inject(BreakpointObserver)
      .observe(SIDE_TREE_QUERY)
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );
  protected readonly sideOpen = signal(true);
  protected readonly sectionOpen = signal(false);
  protected readonly tree = signal<Folder[] | null>(null);
  protected readonly treeFailed = signal(false);
  private treeSeq = 0;
  protected readonly currentFolderId = computed(
    () =>
      this.detail()?.folder.id ??
      this.folderId() ??
      this.tree()?.find((folder) => folder.isRoot)?.id ??
      null,
  );

  constructor() {
    effect(() => {
      const id = this.folderId();
      const sort = this.currentSort();
      untracked(() => void this.load(id, 1, this.records().pageSize, sort));
    });
    effect(() => {
      this.folderId();
      untracked(() => this.sectionOpen.set(false));
    });
    void this.loadTree();
  }

  protected sortBy(sort: RecordSort): void {
    void this.router.navigate([], {
      queryParams: sortParams(sort, FOLDER_SORT),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected paged(event: PageEvent): void {
    void this.load(this.folderId(), event.pageIndex + 1, event.pageSize);
  }

  protected async newFolder(parent: Folder): Promise<void> {
    const name = await this.dialogs.prompt({
      title: 'New folder',
      label: 'Folder name',
      confirmLabel: 'Create',
      maxLength: 120,
    });
    if (!name) return;
    await this.run(() => this.folders.create(name, parent.id), 'Folder created');
  }

  protected async openAccess(folder: Folder): Promise<void> {
    const changed = await this.manageAccess.open({
      targetType: 'folder',
      targetId: folder.id,
      name: folder.isRoot ? 'the whole repository' : folder.name,
    });
    if (changed) await this.reload();
  }

  protected async rename(folder: Folder): Promise<void> {
    const name = await this.dialogs.prompt({
      title: 'Rename folder',
      label: 'Folder name',
      value: folder.name,
      maxLength: 120,
    });
    if (!name || name === folder.name) return;
    await this.run(() => this.folders.rename(folder.id, name), 'Folder renamed');
  }

  protected async move(folder: Folder): Promise<void> {
    const target = await this.picker.pick({
      title: `Move "${folder.name}" to…`,
      excludeSubtreeOf: folder.id,
      currentId: folder.parentId ?? undefined,
    });
    if (!target || target.id === folder.parentId) return;
    await this.run(() => this.folders.move(folder.id, target.id), `Moved to ${target.path}`);
  }

  protected async trash(folder: Folder): Promise<void> {
    const confirmed = await this.dialogs.confirm({
      title: 'Move folder to trash',
      message: `Move "${folder.name}" and everything inside it to the trash? You can restore it from the trash.`,
      confirmLabel: 'Move to trash',
      danger: true,
    });
    if (!confirmed) return;
    const current = this.detail();
    await this.run(async () => {
      await this.folders.trash(folder.id);
      if (current?.folder.id === folder.id) {
        await this.router.navigate(
          folder.parentId ? ['/repository', folder.parentId] : ['/repository'],
          { queryParamsHandling: 'preserve' },
        );
      }
    }, 'Folder moved to trash');
  }

  private async run(action: () => Promise<unknown>, success: string): Promise<void> {
    try {
      await action();
      this.notify.success(success);
    } catch (error) {
      this.notify.error(error);
    }
    await Promise.all([this.load(this.folderId(), this.records().page), this.loadTree()]);
  }

  protected async batchUpload(detail: FolderDetail): Promise<void> {
    const path = detail.breadcrumbs.map((c) => c.name).join(' / ');
    const created = await firstValueFrom(
      this.dialog
        .open<BatchUploadDialog, BatchUploadData, number>(BatchUploadDialog, {
          data: { folderId: detail.folder.id, folderPath: path },
          width: '640px',
          maxWidth: '95vw',
          disableClose: true,
          closeOnNavigation: false,
        })
        .afterClosed(),
    );
    if (created) {
      this.notify.success(`${pluralize(created, 'record')} created`);
      await this.load(this.folderId(), 1);
    }
  }

  protected async loadTree(): Promise<void> {
    const seq = ++this.treeSeq;
    this.treeFailed.set(false);
    try {
      const folders = await this.folders.tree();
      if (seq === this.treeSeq) this.tree.set(folders);
    } catch {
      if (seq === this.treeSeq) this.treeFailed.set(this.tree() === null);
    }
  }

  protected reload(): Promise<void> {
    return this.load(this.folderId(), this.records().page);
  }

  private async load(
    id: string | undefined,
    page: number,
    pageSize = this.records().pageSize,
    sort: RecordSort = this.currentSort(),
  ): Promise<void> {
    const current = this.detail();
    if (current && (id ? current.folder.id !== id : !current.folder.isRoot)) {
      this.detail.set(null);
    }
    await this.loader.run(
      async () => {
        const detail = id ? await this.folders.get(id) : await this.folders.root();
        const records = await this.recordsApi.list({
          folderId: detail.folder.id,
          sort: sort.active,
          order: sort.direction,
          page,
          pageSize,
        });
        return { detail, records };
      },
      ({ detail, records }) => {
        this.detail.set(detail);
        this.records.set(records);
      },
    );
  }
}
