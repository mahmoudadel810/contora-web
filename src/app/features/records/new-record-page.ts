import { Component, computed, effect, inject, OnInit, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AI_EXTRACTION_CODES,
  toAiExtractionError,
  type AiExtractionError,
} from '../../core/api/ai-extraction.api';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { FoldersApi } from '../../core/api/folders.api';
import { RecordsApi } from '../../core/api/records.api';
import type { ContentType } from '../../core/models';
import { errorText } from '../../core/ui/form-errors';
import { NotifyService } from '../../core/ui/notify.service';
import { PageHeader, type Crumb } from '../../core/ui/page-header';
import { FileSizePipe } from '../../core/ui/pipes';
import { TagEditor } from './tag-editor';
import { FolderPicker, type FolderOption } from '../repository/folder-picker';
import {
  applyMetadataErrors,
  buildMetadataGroup,
  MetadataForm,
  metadataFromGroup,
  type MetadataGroup,
} from './metadata-form';
import { AiExtractionStore } from '../ai-extraction/ai-extraction.store';
import type { AiFieldMark } from '../ai-extraction/ai-field-mark';
import { AiMetadataReview } from '../ai-extraction/ai-metadata-review';

export const NOT_SAVED_YET =
  'This record is not saved yet: an earlier save is still finishing. Try again in a moment.';
export const AI_FILL_EXPIRED =
  'The automatic fill has expired. Select Create record again to save without it.';

@Component({
  selector: 'app-new-record-page',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    RouterLink,
    MetadataForm,
    TagEditor,
    FileSizePipe,
    PageHeader,
    AiMetadataReview,
  ],
  template: `
    <app-page-header title="New record" [back]="backTo()">
      <a mat-button [routerLink]="folder() ? ['/repository', folder()!.id] : ['/repository']"
        >Cancel</a
      >
    </app-page-header>
    @if (types().length === 0 && loaded()) {
      <p class="empty">There is no active content type yet. An admin must create one first.</p>
    }
    <form [formGroup]="form" (ngSubmit)="create()" class="stack page">
      <div class="row">
        <mat-form-field appearance="outline" class="grow">
          <mat-label>Name</mat-label>
          <input matInput [formControl]="name" />
          <mat-error>{{ errorOf(name, 'Name') }}</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Content type</mat-label>
          <mat-select [formControl]="typeId" (selectionChange)="selectType($event.value)">
            @for (t of types(); track t.id) {
              <mat-option [value]="t.id">{{ t.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </div>
      <div class="row">
        <span
          ><mat-icon class="icon-inline">folder</mat-icon>
          {{ folder()?.path ?? 'Repository' }}</span
        >
        <button mat-button type="button" (click)="pickFolder()">Change folder</button>
      </div>
      @if (selectedType(); as type) {
        <h2>{{ type.name }} metadata</h2>
        @if (showReview()) {
          <app-ai-metadata-review
            [file]="file()!"
            [contentType]="type"
            [folderId]="folder()!.id"
            [group]="group()"
            (marksChange)="aiMarks.set($event)"
            (jobIdChange)="aiJobId.set($event)"
          />
        }
        <app-metadata-form
          [fields]="type.fields"
          [group]="group()"
          [aiMarks]="showReview() ? aiMarks() : {}"
        />
      }
      <app-tag-editor [(tags)]="tags" />
      <h2>File</h2>
      <div class="row">
        <button mat-stroked-button type="button" (click)="picker.click()">
          <mat-icon>attach_file</mat-icon> Choose file
        </button>
        @if (file(); as f) {
          <span>{{ f.name }} ({{ f.size | fileSize }})</span>
          <button mat-icon-button type="button" (click)="file.set(null)" aria-label="Remove file">
            <mat-icon>close</mat-icon>
          </button>
        } @else {
          <span class="muted">Optional, up to 100 MB</span>
        }
        <input #picker type="file" hidden (change)="choose(picker)" />
      </div>
      <mat-form-field appearance="outline">
        <mat-label>Version comment</mat-label>
        <input matInput [formControl]="comment" placeholder="Initial version" />
      </mat-form-field>
      @if (failure()) {
        <p class="failure" role="alert">{{ failure() }}</p>
      }
      <div class="row">
        <button mat-flat-button type="submit" [disabled]="busy() || !selectedType()">
          Create record
        </button>
      </div>
    </form>
  `,
  styles: `
    .page {
      max-width: 960px;
    }
    .grow {
      flex: 1;
      min-width: 260px;
    }
  `,
})
export class NewRecordPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly contentTypes = inject(ContentTypesApi);
  private readonly folders = inject(FoldersApi);
  private readonly records = inject(RecordsApi);
  private readonly folderPicker = inject(FolderPicker);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);

  protected readonly types = signal<ContentType[]>([]);
  protected readonly loaded = signal(false);
  protected readonly selectedType = signal<ContentType | null>(null);
  protected readonly group = signal<MetadataGroup>(buildMetadataGroup([]));
  protected readonly folder = signal<FolderOption | null>(null);
  private readonly openedFrom = signal<FolderOption | null>(null);
  protected readonly backTo = computed<Crumb>(() => {
    const folder = this.openedFrom();
    return folder
      ? { label: folder.name, link: ['/repository', folder.id] }
      : { label: 'Repository', link: ['/repository'] };
  });
  protected readonly file = signal<File | null>(null);
  protected readonly tags = signal<string[]>([]);
  protected readonly busy = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly name = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(200)],
  });
  protected readonly typeId = new FormControl<string | null>(null, [Validators.required]);
  protected readonly comment = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(500)],
  });
  protected readonly form = new FormGroup({
    name: this.name,
    typeId: this.typeId,
    comment: this.comment,
  });
  protected readonly showReview = computed(
    () => this.selectedType()?.aiExtraction === true && !!this.file() && !!this.folder(),
  );
  protected readonly aiMarks = signal<Record<string, AiFieldMark>>({});
  protected readonly aiJobId = signal<string | null>(null);
  private readonly extraction = inject(AiExtractionStore);

  constructor() {
    effect(() => {
      if (this.showReview()) return;
      untracked(() => {
        this.aiJobId.set(null);
        this.aiMarks.set({});
      });
    });
  }

  async ngOnInit(): Promise<void> {
    const folderId = this.route.snapshot.queryParamMap.get('folderId');
    try {
      const [types, detail] = await Promise.all([
        this.contentTypes.list('active'),
        folderId ? this.folders.get(folderId) : this.folders.root(),
      ]);
      this.types.set(types);
      this.folder.set({
        id: detail.folder.id,
        name: detail.folder.name,
        depth: detail.breadcrumbs.length - 1,
        path: detail.breadcrumbs.map((c) => c.name).join(' / '),
      });
      this.openedFrom.set(this.folder());
      if (types.length > 0) {
        this.typeId.setValue(types[0].id);
        this.selectType(types[0].id);
      }
    } catch (error) {
      this.notify.error(error);
    } finally {
      this.loaded.set(true);
    }
  }

  protected errorOf(control: FormControl, label: string): string | null {
    return errorText(control, label);
  }

  protected selectType(id: string): void {
    const type = this.types().find((t) => t.id === id) ?? null;
    this.selectedType.set(type);
    this.group.set(buildMetadataGroup(type?.fields ?? []));
  }

  protected choose(picker: HTMLInputElement): void {
    this.file.set(picker.files?.[0] ?? null);
    picker.value = '';
  }

  protected async pickFolder(): Promise<void> {
    const picked = await this.folderPicker.pick({
      title: 'Place record in…',
      currentId: this.folder()?.id,
    });
    if (picked) this.folder.set(picked);
  }

  protected async create(): Promise<void> {
    const type = this.selectedType();
    const folder = this.folder();
    this.name.markAsTouched();
    this.group().markAllAsTouched();
    if (!type || !folder || this.name.invalid || this.group().invalid) return;
    this.busy.set(true);
    this.failure.set(null);
    const jobId = this.showReview() ? this.aiJobId() : null;
    const input = {
      name: this.name.value.trim(),
      contentTypeId: type.id,
      folderId: folder.id,
      metadata: metadataFromGroup(type.fields, this.group()),
      comment: this.comment.value.trim(),
      tags: this.tags(),
    };
    try {
      const created = jobId
        ? await this.extraction.confirm(jobId, {
            ...input,
            comment: input.comment || undefined,
            tags: input.tags.length > 0 ? input.tags : undefined,
          })
        : await this.records.create({ ...input, file: this.file() });
      this.notify.success('Record created');
      await this.router.navigate(['/records', created.id]);
    } catch (error) {
      const apiError = toAiExtractionError(error);
      if (jobId && apiError.code === AI_EXTRACTION_CODES.notConfirmable) {
        await this.notConfirmable(apiError.job);
        return;
      }
      applyMetadataErrors(this.group(), apiError.details);
      this.failure.set(apiError.message);
    } finally {
      this.busy.set(false);
    }
  }

  private async notConfirmable(job: AiExtractionError['job']): Promise<void> {
    if (job?.recordId) {
      this.notify.success('Record created');
      await this.router.navigate(['/records', job.recordId]);
      return;
    }
    if (job?.status === 'discarded' || job?.status === 'expired' || job?.saving === false) {
      this.aiJobId.set(null);
      this.failure.set(AI_FILL_EXPIRED);
      return;
    }
    this.failure.set(NOT_SAVED_YET);
  }
}
