import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api-error';
import { MyRecordsApi } from '../../core/api/my-records.api';
import { PeopleStore } from '../../core/api/people.store';
import { RecordsApi } from '../../core/api/records.api';
import { SessionStore } from '../../core/auth/session.store';
import { hasUserField } from '../../core/fields';
import type { FileRef, RecordDetail, Version } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { saveBlob } from '../../core/ui/files';
import { EmptyState } from '../../core/ui/empty-state';
import { Loader, LoadState } from '../../core/ui/load-state';
import { brandTitle } from '../../core/brand-title.strategy';
import { NotifyService } from '../../core/ui/notify.service';
import { PageHeader, type Crumb } from '../../core/ui/page-header';
import { FileSizePipe, RelativeTimePipe } from '../../core/ui/pipes';
import { FolderPicker } from '../repository/folder-picker';
import { FilePreview, previewKind } from './file-preview';
import { formatMetadataValue } from './metadata-form';
import { RecordDialogs } from './record-dialogs';
import { ActivityPanel } from './activity-panel';
import { CommentsPanel } from './comments-panel';
import { RelationsPanel } from './relations-panel';
import { TagEditor } from './tag-editor';
import { VersionDialogs } from './version-dialogs';
import { canShare, type AccessLevel } from '../sharing/can-share';
import { ShareDialog, type ShareDialogData } from '../sharing/share-dialog';
import { ShareLinksPanel } from '../sharing/share-links-panel';
import { canEdit, canMoveRecord } from '../access/access-level';
import { ManageAccess } from '../access/manage-access-dialog';
import type { ShareLinkView } from '../../core/api/share-links.models';

@Component({
  selector: 'app-record-page',
  imports: [
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTableModule,
    MatTooltipModule,
    RouterLink,
    DatePipe,
    FileSizePipe,
    RelativeTimePipe,
    FilePreview,
    TagEditor,
    RelationsPanel,
    CommentsPanel,
    ActivityPanel,
    ShareLinksPanel,
    LoadState,
    PageHeader,
    EmptyState,
  ],
  template: `
    <app-load-state
      [loading]="loader.loading() && !detail()"
      [error]="notFound() ? null : loader.error()"
      what="this record"
      (retry)="reload()"
    />
    @if (detail(); as d) {
      <app-page-header
        [title]="d.record.name"
        [breadcrumbs]="crumbs()"
        breadcrumbLabel="Folder path"
        [subtitle]="
          d.contentType.name +
          ' · created ' +
          (d.record.createdAt | relativeTime) +
          ' by ' +
          d.record.createdBy.displayName
        "
      >
        <button
          pageHeaderMeta
          mat-icon-button
          (click)="toggleFavorite()"
          [attr.aria-pressed]="favorite()"
          [attr.aria-label]="favorite() ? 'Remove from favorites' : 'Add to favorites'"
        >
          <mat-icon [class.filled]="favorite()">star</mat-icon>
        </button>
        <span pageHeaderMeta class="chip">v{{ d.record.currentVersion }}</span>
        @if (d.record.checkedOut; as lock) {
          <span pageHeaderMeta class="chip" [class.warn]="!heldByMe()" [class.ok]="heldByMe()">
            <mat-icon class="icon-inline">lock</mat-icon>
            {{ heldByMe() ? 'Checked out by you' : 'Checked out by ' + lock.displayName }} ·
            {{ lock.at | relativeTime }}
          </span>
        }
        <button mat-icon-button [matMenuTriggerFor]="menu" aria-label="Record actions">
          <mat-icon>more_vert</mat-icon>
        </button>
        <mat-menu #menu="matMenu">
          @if (canEdit(d)) {
            <button mat-menu-item (click)="rename()" [disabled]="locked()">
              <mat-icon>edit</mat-icon> Rename
            </button>
          }
          @if (canMoveRecord(d)) {
            <button mat-menu-item (click)="move()">
              <mat-icon>drive_file_move</mat-icon> Move…
            </button>
          }
          @if (session.isAdmin()) {
            <button mat-menu-item (click)="openAccess(d)">
              <mat-icon>group_add</mat-icon> Manage access
            </button>
          }
          @if (shareable()) {
            <button
              mat-menu-item
              (click)="share()"
              [disabled]="!d.record.file"
              [matTooltip]="d.record.file ? '' : 'This record has no file to share'"
            >
              <mat-icon>link</mat-icon> Share
            </button>
          }
          @if (canEdit(d)) {
            <button mat-menu-item (click)="trash()" [disabled]="locked()">
              <mat-icon>delete</mat-icon> Move to trash
            </button>
          }
        </mat-menu>
      </app-page-header>

      <div class="tags row">
        @if (editingTags()) {
          <app-tag-editor class="tag-editor" [(tags)]="draftTags" />
          <button mat-flat-button (click)="saveTags()">Save tags</button>
          <button mat-button (click)="editingTags.set(false)">Cancel</button>
        } @else {
          <mat-icon class="icon-inline">sell</mat-icon>
          @for (tag of d.record.tags; track tag) {
            <a class="chip" [routerLink]="['/search']" [queryParams]="{ tag }">{{ tag }}</a>
          } @empty {
            <span class="muted">No tags</span>
          }
          <button mat-button (click)="editTags()" [disabled]="locked()">Edit tags</button>
        }
      </div>

      <div class="actions row">
        <button mat-flat-button (click)="newVersion('file')" [disabled]="locked()">
          <mat-icon>upload_file</mat-icon> Upload new version
        </button>
        <button mat-stroked-button (click)="newVersion('metadata')" [disabled]="locked()">
          <mat-icon>edit_note</mat-icon> Edit metadata
        </button>
        @if (!d.record.checkedOut) {
          <button mat-stroked-button (click)="checkOut()">
            <mat-icon>lock</mat-icon> Check out
          </button>
        } @else if (heldByMe()) {
          <button mat-stroked-button (click)="checkIn()">
            <mat-icon>lock_open</mat-icon> Check in
          </button>
        } @else if (session.isAdmin()) {
          <button mat-stroked-button (click)="forceRelease()">
            <mat-icon>lock_reset</mat-icon> Force release
          </button>
        }
      </div>

      <div class="columns">
        <mat-card appearance="outlined">
          <mat-card-header><mat-card-title>Metadata</mat-card-title></mat-card-header>
          <mat-card-content>
            <dl class="meta">
              @for (field of d.contentType.fields; track field.key) {
                <dt>{{ field.label }}</dt>
                <dd>
                  @if (field.type === 'url' && d.record.metadata[field.key]) {
                    <a
                      [href]="d.record.metadata[field.key]"
                      target="_blank"
                      rel="noopener noreferrer"
                      >{{ display(field.key) }}</a
                    >
                  } @else {
                    {{ display(field.key) }}
                  }
                </dd>
              }
            </dl>
            <details class="tech">
              <summary>About these fields</summary>
              <p>
                Saved with schema version {{ d.record.schemaVersion }} of the content type “{{
                  d.contentType.name
                }}”.
                @if (d.record.schemaVersion !== d.contentType.schemaVersion) {
                  The content type is now at schema version {{ d.contentType.schemaVersion }}.
                }
              </p>
            </details>
          </mat-card-content>
        </mat-card>
        <mat-card appearance="outlined">
          <mat-card-header><mat-card-title>Current file</mat-card-title></mat-card-header>
          <mat-card-content>
            @if (d.record.file; as file) {
              <p><mat-icon class="icon-inline">description</mat-icon> {{ file.fileName }}</p>
              <p class="muted">{{ file.size | fileSize }} · {{ file.mimeType }}</p>
              <div class="row">
                <button mat-stroked-button (click)="download('current', file)">
                  <mat-icon>download</mat-icon> Download
                </button>
                @if (viewable(file)) {
                  <button mat-button (click)="view('current')">
                    <mat-icon>visibility</mat-icon> View
                  </button>
                }
              </div>
              <details class="tech">
                <summary>Checksum</summary>
                <p>SHA-256, to check that a downloaded copy is intact:</p>
                <code class="hash">{{ file.sha256 }}</code>
              </details>
            } @else {
              <p class="muted">No file attached. Upload a new version to add one.</p>
            }
          </mat-card-content>
        </mat-card>
      </div>

      @if (d.record.file && viewable(d.record.file)) {
        <h2>Preview</h2>
        <app-file-preview [recordId]="d.record.id" version="current" [file]="d.record.file" />
      }

      <div class="row history-header">
        <h2>Version history</h2>
        <span class="spacer"></span>
        @if (versions().length > 1) {
          <button mat-stroked-button (click)="compare()">
            <mat-icon>difference</mat-icon> Compare versions
          </button>
        }
      </div>
      <div class="table-wrap">
        <table
          mat-table
          [dataSource]="versions()"
          class="full stack-table"
          aria-label="Version history"
        >
          <ng-container matColumnDef="version">
            <th mat-header-cell *matHeaderCellDef>Version</th>
            <td mat-cell *matCellDef="let v" class="stack-title">
              v{{ v.versionNumber }}
              @if (v.isCurrent) {
                <span class="chip ok">current</span>
              }
            </td>
          </ng-container>
          <ng-container matColumnDef="comment">
            <th mat-header-cell *matHeaderCellDef>Comment</th>
            <td
              mat-cell
              *matCellDef="let v"
              data-label="Comment"
              [class.stack-omit]="!v.comment && !v.restoredFrom"
            >
              {{ v.comment }}
              @if (v.restoredFrom) {
                <span class="chip">restored from v{{ v.restoredFrom }}</span>
              }
            </td>
          </ng-container>
          <ng-container matColumnDef="author">
            <th mat-header-cell *matHeaderCellDef>Author</th>
            <td mat-cell *matCellDef="let v" data-label="Author">{{ v.createdBy.displayName }}</td>
          </ng-container>
          <ng-container matColumnDef="date">
            <th mat-header-cell *matHeaderCellDef>Date</th>
            <td mat-cell *matCellDef="let v" data-label="Date">
              {{ v.createdAt | date: 'medium' }}
            </td>
          </ng-container>
          <ng-container matColumnDef="file">
            <th mat-header-cell *matHeaderCellDef>File</th>
            <td mat-cell *matCellDef="let v" data-label="File">
              {{ v.file ? v.file.fileName + ' · ' + (v.size | fileSize) : '—' }}
            </td>
          </ng-container>
          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef>
              <span class="cdk-visually-hidden">Actions</span>
            </th>
            <td mat-cell *matCellDef="let v" class="stack-actions">
              <div class="version-actions">
                @if (v.file) {
                  <button
                    mat-icon-button
                    class="slot-download"
                    (click)="download(v.versionNumber, v.file)"
                    matTooltip="Download"
                    [attr.aria-label]="'Download version ' + v.versionNumber"
                  >
                    <mat-icon>download</mat-icon>
                  </button>
                  @if (viewable(v.file)) {
                    <button
                      mat-icon-button
                      class="slot-view"
                      (click)="view(v.versionNumber)"
                      matTooltip="View"
                      [attr.aria-label]="'View version ' + v.versionNumber"
                    >
                      <mat-icon>visibility</mat-icon>
                    </button>
                  }
                }
                @if (v.versionNumber > 1) {
                  <button
                    mat-icon-button
                    class="slot-compare"
                    (click)="compare(v.versionNumber)"
                    matTooltip="Compare with previous"
                    [attr.aria-label]="
                      'Compare version ' + v.versionNumber + ' with the previous one'
                    "
                  >
                    <mat-icon>difference</mat-icon>
                  </button>
                }
                @if (!v.isCurrent) {
                  <button
                    mat-icon-button
                    class="slot-restore"
                    (click)="restore(v)"
                    [disabled]="locked()"
                    matTooltip="Restore as new version"
                    [attr.aria-label]="'Restore version ' + v.versionNumber"
                  >
                    <mat-icon>restore</mat-icon>
                  </button>
                }
              </div>
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let row; columns: columns"></tr>
        </table>
      </div>
      @if (shareable()) {
        <app-share-links-panel [recordId]="d.record.id" [canManageAll]="session.isAdmin()" />
      }
      <app-relations-panel [recordId]="d.record.id" />
      <app-comments-panel [recordId]="d.record.id" />
      <app-activity-panel [recordId]="d.record.id" [changedAt]="d.record.updatedAt" />
    } @else if (notFound()) {
      <app-empty-state
        icon="find_in_page"
        heading="Record not found"
        message="This record does not exist or was moved to the trash."
      >
        <a mat-stroked-button routerLink="/search"><mat-icon>search</mat-icon> Search records</a>
        <a mat-button routerLink="/trash"><mat-icon>delete</mat-icon> Open the trash</a>
      </app-empty-state>
    }
  `,
  styles: `
    .actions {
      margin-bottom: 16px;
    }
    .tags {
      margin-bottom: 12px;
    }
    .tag-editor {
      flex: 1;
      min-width: 280px;
    }
    a.chip {
      text-decoration: none;
      color: inherit;
    }
    .history-header h2 {
      margin-bottom: 0;
    }
    .columns {
      display: grid;
      grid-template-columns: 2fr 1fr;
      gap: 16px;
      align-items: start;
    }
    @media (max-width: 900px) {
      .columns {
        grid-template-columns: 1fr;
      }
    }
    .meta {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 6px 16px;
      margin: 8px 0 0;
    }
    .meta dt {
      font-weight: 500;
    }
    .meta dd {
      margin: 0;
      white-space: pre-wrap;
    }
    .tech {
      margin-top: 12px;
      font: var(--mat-sys-body-small);
    }
    .tech summary {
      cursor: pointer;
      color: var(--mat-sys-on-surface-variant);
    }
    .tech p {
      margin: 6px 0 4px;
    }
    .hash {
      display: block;
      font-family: monospace;
      font-size: 12px;
      overflow-wrap: anywhere;
    }
    .version-actions {
      display: inline-grid;
      grid-template-columns: repeat(4, 40px);
      justify-items: center;
      gap: 0 4px;
    }
    .slot-download {
      grid-column: 1;
    }
    .slot-view {
      grid-column: 2;
    }
    .slot-compare {
      grid-column: 3;
    }
    .slot-restore {
      grid-column: 4;
    }
  `,
})
export class RecordPage {
  readonly id = input.required<string>();
  protected readonly session = inject(SessionStore);
  private readonly manageAccess = inject(ManageAccess);
  protected readonly canEdit = canEdit;
  protected readonly canMoveRecord = canMoveRecord;
  private readonly records = inject(RecordsApi);
  private readonly myRecords = inject(MyRecordsApi);
  private readonly people = inject(PeopleStore);
  private readonly dialogs = inject(Dialogs);
  private readonly versionDialogs = inject(VersionDialogs);
  private readonly recordDialogs = inject(RecordDialogs);
  private readonly folderPicker = inject(FolderPicker);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly shareLinks = viewChild(ShareLinksPanel);

  protected readonly detail = signal<RecordDetail | null>(null);
  protected readonly versions = signal<Version[]>([]);
  protected readonly loader = new Loader();
  protected readonly notFound = computed(() => {
    const error = this.loader.error();
    return error !== null && toApiError(error).status === 404;
  });
  protected readonly crumbs = computed<Crumb[]>(() =>
    (this.detail()?.breadcrumbs ?? []).map((c) => ({
      label: c.name,
      link: ['/repository', c.id],
    })),
  );
  protected readonly favorite = signal(false);
  protected readonly editingTags = signal(false);
  protected readonly draftTags = signal<string[]>([]);
  protected readonly columns = ['version', 'comment', 'author', 'date', 'file', 'actions'];
  protected readonly heldByMe = computed(
    () => this.detail()?.record.checkedOut?.id === this.session.user()?.id,
  );
  protected readonly locked = computed(
    () => !!this.detail()?.record.checkedOut && !this.heldByMe(),
  );

  constructor() {
    this.showNameAsTabTitle();
    effect(() => {
      const id = this.id();
      this.detail.set(null);
      this.versions.set([]);
      this.editingTags.set(false);
      this.draftTags.set([]);
      void this.load(id);
      void this.openedRecord(id);
    });
  }

  private showNameAsTabTitle(): void {
    const title = inject(Title);
    const routeTitle = brandTitle(inject(ActivatedRoute).snapshot.title ?? 'Record');
    let shown: string | null = null;
    effect(() => {
      const name = this.detail()?.record.name;
      shown = name ? brandTitle(name) : null;
      title.setTitle(shown ?? routeTitle);
    });
    inject(DestroyRef).onDestroy(() => {
      if (shown !== null && title.getTitle() === shown) title.setTitle(routeTitle);
    });
  }

  protected async toggleFavorite(): Promise<void> {
    const id = this.id();
    const next = !this.favorite();
    try {
      await this.myRecords.setFavorite(id, next);
      if (id !== this.id()) return;
      this.favorite.set(next);
      this.notify.success(next ? 'Added to favorites' : 'Removed from favorites');
    } catch (error) {
      this.notify.error(error);
    }
  }

  private async openedRecord(id: string): Promise<void> {
    this.favorite.set(false);
    try {
      const [favorite] = await Promise.all([
        this.myRecords.isFavorite(id),
        this.myRecords.viewed(id),
      ]);
      if (id === this.id()) this.favorite.set(favorite);
    } catch {
      // handled by load()
    }
  }

  protected display(key: string): string {
    const detail = this.detail();
    const field = detail?.contentType.fields.find((f) => f.key === key);
    return field && detail
      ? formatMetadataValue(field, detail.record.metadata[key], this.people.names())
      : '—';
  }

  protected viewable(file: FileRef): boolean {
    return previewKind(file) !== 'none';
  }

  protected compare(to?: number): Promise<unknown> {
    const detail = this.detail();
    const versions = this.versions();
    if (!detail || versions.length < 2) return Promise.resolve();
    const target = to ?? versions[0].versionNumber;
    return this.recordDialogs.compare({
      fields: detail.contentType.fields,
      versions,
      from: target - 1,
      to: target,
    });
  }

  protected async newVersion(mode: 'file' | 'metadata'): Promise<void> {
    const detail = this.detail();
    if (!detail) return;
    const version = await this.versionDialogs.open({
      record: detail.record,
      contentType: detail.contentType,
      mode,
    });
    if (version) {
      this.notify.success(`Version ${version.versionNumber} created`);
      await this.load(this.id());
    }
  }

  protected editTags(): void {
    this.draftTags.set([...(this.detail()?.record.tags ?? [])]);
    this.editingTags.set(true);
  }

  protected async saveTags(): Promise<void> {
    await this.act(async () => {
      await this.records.setTags(this.id(), this.draftTags());
      this.editingTags.set(false);
      this.notify.success('Tags saved');
    });
  }

  protected async restore(version: Version): Promise<void> {
    const confirmed = await this.dialogs.confirm({
      title: `Restore version ${version.versionNumber}`,
      message:
        'This creates a new version with the file and metadata of the selected version. History is kept.',
      confirmLabel: 'Restore',
    });
    if (!confirmed) return;
    await this.act(async () => {
      const created = await this.records.restore(this.id(), version.versionNumber);
      this.notify.success(`Restored as version ${created.versionNumber}`);
    });
  }

  protected async download(version: number | 'current', file: FileRef): Promise<void> {
    try {
      saveBlob(await this.records.download(this.id(), version), file.fileName);
    } catch (error) {
      this.notify.error(error);
    }
  }

  protected async view(version: number | 'current'): Promise<void> {
    const detail = this.detail();
    const number = version === 'current' ? detail?.record.currentVersion : version;
    const target = this.versions().find((v) => v.versionNumber === number);
    if (!detail || !target) return;
    await this.recordDialogs.preview({
      recordId: detail.record.id,
      recordName: detail.record.name,
      version: target,
    });
  }

  protected readonly shareable = computed(() => {
    const d = this.detail();
    return (
      d !== null && canShare(this.session.user()?.role, (d as { access?: AccessLevel }).access)
    );
  });

  protected share(): void {
    const record = this.detail()?.record;
    if (!record?.file) return;
    const data: ShareDialogData = { recordId: record.id, fileName: record.file.fileName };
    this.dialog
      .open<ShareDialog, ShareDialogData, ShareLinkView | undefined>(ShareDialog, { data })
      .afterClosed()
      .subscribe((view) => {
        if (view) void this.shareLinks()?.reload();
      });
  }

  protected checkOut(): Promise<void> {
    return this.act(async () => {
      await this.records.checkOut(this.id());
      this.notify.success('Checked out — only you can add versions now');
    });
  }

  protected checkIn(): Promise<void> {
    return this.act(async () => {
      await this.records.checkIn(this.id());
      this.notify.success('Checked in');
    });
  }

  protected async forceRelease(): Promise<void> {
    const holder = this.detail()?.record.checkedOut?.displayName ?? 'another user';
    if (
      !(await this.dialogs.confirm({
        title: 'Force release',
        message: `Release the check-out held by ${holder}?`,
        confirmLabel: 'Release',
      }))
    )
      return;
    await this.act(async () => {
      await this.records.forceRelease(this.id());
      this.notify.success('Check-out released');
    });
  }

  protected async openAccess(detail: RecordDetail): Promise<void> {
    const changed = await this.manageAccess.open({
      targetType: 'record',
      targetId: detail.record.id,
      name: detail.record.name,
    });
    if (changed) await this.reload();
  }

  protected async rename(): Promise<void> {
    const current = this.detail()?.record;
    if (!current) return;
    const name = await this.dialogs.prompt({
      title: 'Rename record',
      label: 'Name',
      value: current.name,
    });
    if (!name || name === current.name) return;
    await this.act(() => this.records.rename(this.id(), name));
  }

  protected async move(): Promise<void> {
    const current = this.detail()?.record;
    if (!current) return;
    const target = await this.folderPicker.pick({
      title: 'Move record to…',
      currentId: current.folderId,
    });
    if (!target || target.id === current.folderId) return;
    await this.act(async () => {
      await this.records.move(this.id(), target.id);
      this.notify.success(`Moved to ${target.path}`);
    });
  }

  protected async trash(): Promise<void> {
    const current = this.detail()?.record;
    if (!current) return;
    const confirmed = await this.dialogs.confirm({
      title: 'Move to trash',
      message: `Move "${current.name}" to the trash?`,
      confirmLabel: 'Move to trash',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.records.trash(this.id());
      this.notify.success('Record moved to trash');
      await this.router.navigate(['/repository', current.folderId]);
    } catch (error) {
      this.notify.error(error);
    }
  }

  private async act(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
      await this.load(this.id());
    } catch (error) {
      this.notify.error(error);
      await this.load(this.id());
    }
  }

  protected reload(): Promise<void> {
    return this.load(this.id());
  }

  private async load(id: string): Promise<void> {
    const applied = await this.loader.run(
      () => Promise.all([this.records.get(id), this.records.versions(id)]),
      ([detail, versions]) => {
        if (id !== this.id()) return;
        this.detail.set(detail);
        this.versions.set(versions);
        if (hasUserField(detail.contentType.fields)) {
          this.people.load().catch(() => undefined);
        }
      },
    );
    if (!applied && id === this.id() && this.loader.error() !== null) {
      this.detail.set(null);
      this.versions.set([]);
    }
  }
}
