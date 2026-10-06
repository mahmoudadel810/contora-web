import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { toApiError } from '../../core/api/api-error';
import { RecordsApi } from '../../core/api/records.api';
import type { ContentType } from '../../core/models';
import { FileSizePipe, PluralPipe } from '../../core/ui/pipes';
import {
  buildMetadataGroup,
  MetadataForm,
  metadataFromGroup,
  type MetadataGroup,
} from '../records/metadata-form';
import { TagEditor } from '../records/tag-editor';

export interface BatchUploadData {
  folderId: string;
  folderPath: string;
}

interface FileRow {
  file: File;
  status: 'waiting' | 'uploading' | 'done' | 'failed';
  message?: string;
}

const MAX_FILES = 50;

export function recordNameOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  return base.trim().slice(0, 200) || fileName;
}

@Component({
  selector: 'app-batch-upload-dialog',
  imports: [
    PluralPipe,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatIconModule,
    MetadataForm,
    TagEditor,
    FileSizePipe,
  ],
  template: `
    <h2 mat-dialog-title>Upload files to {{ data.folderPath }}</h2>
    <mat-dialog-content>
      <div
        class="drop"
        [class.over]="dragging()"
        [class.locked]="locked()"
        (dragover)="dragOver($event)"
        (dragleave)="dragging.set(false)"
        (drop)="drop($event)"
      >
        <mat-icon aria-hidden="true">upload_file</mat-icon>
        <span>Drag files here, or</span>
        <input
          #picker
          type="file"
          multiple
          hidden
          (change)="choose(picker.files); picker.value = ''"
          aria-label="Files to upload"
        />
        <button mat-stroked-button type="button" (click)="picker.click()" [disabled]="locked()">
          <mat-icon>attach_file</mat-icon> Choose files
        </button>
        <span class="muted hint"
          >Up to {{ maxFiles }} files; each becomes a record named after it.</span
        >
      </div>
      @if (tooMany()) {
        <p class="error">Only the first {{ maxFiles }} files were kept.</p>
      }
      @if (rows().length > 0) {
        <ul class="files" aria-label="Files">
          @for (row of rows(); track $index) {
            <li>
              <mat-icon>{{ icon(row) }}</mat-icon>
              <span class="name">{{ row.file.name }}</span>
              <span class="muted">{{ row.file.size | fileSize }}</span>
              @if (row.message) {
                <span class="error">{{ row.message }}</span>
              }
            </li>
          }
        </ul>
      }
      @if (finished()) {
        <p role="status">{{ doneCount() }} of {{ rows().length }} uploaded.</p>
      }
      <mat-form-field appearance="outline" class="full-width type">
        <mat-label>Content type</mat-label>
        <mat-select [ngModel]="type()?.id" (ngModelChange)="pickType($event)" [disabled]="locked()">
          @for (t of types(); track t.id) {
            <mat-option [value]="t.id">{{ t.name }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      @if (loadError(); as problem) {
        <p class="error" role="alert">{{ problem }}</p>
      }
      @if (type(); as t) {
        <p class="muted">These values and tags are applied to every file.</p>
        <app-metadata-form [fields]="t.fields" [group]="group()" />
        <app-tag-editor [(tags)]="tags" [disabled]="locked()" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="close()" [disabled]="busy()">
        {{ finished() ? 'Close' : 'Cancel' }}
      </button>
      @if (!finished()) {
        <button
          mat-flat-button
          type="button"
          (click)="upload()"
          [disabled]="busy() || !type() || rows().length === 0"
        >
          Upload {{ rows().length | plural: 'file' }}
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .drop {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px 12px;
      padding: 20px 16px;
      border: 2px dashed var(--mat-sys-outline-variant);
      border-radius: 12px;
      text-align: center;
    }
    .drop.over {
      border-color: var(--mat-sys-primary);
      background: var(--mat-sys-primary-container);
    }
    .drop.locked {
      opacity: 0.6;
    }
    .hint {
      flex-basis: 100%;
    }
    .type {
      margin-top: 16px;
    }
    .files {
      list-style: none;
      padding: 0;
      margin: 8px 0 0;
      display: grid;
      gap: 4px;
    }
    .files li {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .name {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .error {
      color: var(--mat-sys-error);
    }
  `,
})
export class BatchUploadDialog implements OnInit {
  protected readonly data = inject<BatchUploadData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<BatchUploadDialog, number>>(MatDialogRef);
  private readonly contentTypes = inject(ContentTypesApi);
  private readonly records = inject(RecordsApi);
  protected readonly maxFiles = MAX_FILES;
  protected readonly types = signal<ContentType[]>([]);
  protected readonly type = signal<ContentType | null>(null);
  protected readonly group = signal<MetadataGroup>(buildMetadataGroup([]));
  protected readonly tags = signal<string[]>([]);
  protected readonly rows = signal<FileRow[]>([]);
  protected readonly tooMany = signal(false);
  protected readonly busy = signal(false);
  protected readonly finished = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly dragging = signal(false);
  protected readonly locked = computed(() => this.busy() || this.finished());
  private stopped = false;
  protected readonly doneCount = computed(
    () => this.rows().filter((r) => r.status === 'done').length,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.stopped = true));
  }

  async ngOnInit(): Promise<void> {
    try {
      const types = await this.contentTypes.list('active');
      this.types.set(types);
      if (types.length > 0) this.pickType(types[0].id);
      else this.loadError.set('There are no active content types yet. Create one first.');
    } catch (error) {
      this.loadError.set(toApiError(error).message);
    }
  }

  protected pickType(id: string): void {
    const type = this.types().find((t) => t.id === id) ?? null;
    this.type.set(type);
    this.group.set(buildMetadataGroup(type?.fields ?? []));
  }

  protected dragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = this.locked() ? 'none' : 'copy';
    this.dragging.set(!this.locked());
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    if (this.locked()) return;
    this.choose(event.dataTransfer?.files ?? null);
  }

  protected choose(list: FileList | null): void {
    const key = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
    const seen = new Set<string>();
    const files = [...this.rows().map((r) => r.file), ...Array.from(list ?? [])].filter((f) =>
      seen.has(key(f)) ? false : (seen.add(key(f)), true),
    );
    this.tooMany.set(files.length > MAX_FILES);
    this.rows.set(files.slice(0, MAX_FILES).map((file) => ({ file, status: 'waiting' })));
  }

  protected icon(row: FileRow): string {
    return {
      waiting: 'description',
      uploading: 'hourglass_top',
      done: 'check_circle',
      failed: 'error',
    }[row.status];
  }

  protected async upload(): Promise<void> {
    const type = this.type();
    const group = this.group();
    group.markAllAsTouched();
    if (!type || group.invalid) return;
    this.busy.set(true);
    const metadata = metadataFromGroup(type.fields, group);
    for (let i = 0; i < this.rows().length && !this.stopped; i += 1) {
      this.setRow(i, { status: 'uploading' });
      const file = this.rows()[i].file;
      try {
        await this.records.create({
          name: recordNameOf(file.name),
          contentTypeId: type.id,
          folderId: this.data.folderId,
          metadata,
          tags: this.tags(),
          comment: 'Batch upload',
          file,
        });
        this.setRow(i, { status: 'done' });
      } catch (error) {
        this.setRow(i, { status: 'failed', message: toApiError(error).message });
      }
    }
    this.busy.set(false);
    this.finished.set(true);
  }

  protected close(): void {
    this.ref.close(this.doneCount());
  }

  private setRow(index: number, change: Partial<FileRow>): void {
    this.rows.update((rows) => rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }
}
