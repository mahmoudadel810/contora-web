import { Component, inject, Injectable, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/api/api-error';
import { RecordsApi } from '../../core/api/records.api';
import type { ContentType, RecordItem, Version } from '../../core/models';
import { FileSizePipe } from '../../core/ui/pipes';
import {
  applyMetadataErrors,
  buildMetadataGroup,
  MetadataForm,
  metadataFromGroup,
} from './metadata-form';

export interface NewVersionData {
  record: RecordItem;
  contentType: ContentType;
  mode: 'file' | 'metadata';
}

@Component({
  selector: 'app-new-version-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    ReactiveFormsModule,
    MetadataForm,
    FileSizePipe,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.mode === 'file' ? 'Upload a new version' : 'Edit metadata' }}</h2>
    <mat-dialog-content class="stack">
      <p class="muted">
        This creates version {{ data.record.currentVersion + 1 }} of "{{ data.record.name }}".
        Earlier versions stay unchanged.
      </p>
      @if (data.mode === 'file') {
        <div class="row">
          <button mat-stroked-button type="button" (click)="picker.click()">
            <mat-icon>attach_file</mat-icon> Choose file
          </button>
          @if (file(); as f) {
            <span>{{ f.name }} ({{ f.size | fileSize }})</span>
          }
          <input #picker type="file" hidden (change)="file.set(picker.files?.[0] ?? null)" />
        </div>
      } @else {
        @if (data.record.schemaVersion !== data.contentType.schemaVersion) {
          <p class="chip">
            The content type changed since this version (schema v{{ data.record.schemaVersion }} →
            v{{ data.contentType.schemaVersion }}). The new version uses the current fields.
          </p>
        }
        <app-metadata-form [fields]="data.contentType.fields" [group]="group" />
      }
      <mat-form-field appearance="outline">
        <mat-label>Comment</mat-label>
        <input matInput [formControl]="comment" />
      </mat-form-field>
      @if (failure()) {
        <p class="failure" role="alert">{{ failure() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button
        mat-flat-button
        (click)="submit()"
        [disabled]="busy() || (data.mode === 'file' && !file())"
      >
        Create version
      </button>
    </mat-dialog-actions>
  `,
})
export class NewVersionDialog {
  protected readonly data = inject<NewVersionData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<NewVersionDialog, Version | undefined>);
  private readonly records = inject(RecordsApi);
  protected readonly group = buildMetadataGroup(
    this.data.contentType.fields,
    this.data.record.metadata,
    false,
  );
  protected readonly comment = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(500)],
  });
  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly failure = signal<string | null>(null);

  protected async submit(): Promise<void> {
    if (this.data.mode === 'metadata') {
      this.group.markAllAsTouched();
      if (this.group.invalid) return;
    }
    this.busy.set(true);
    this.failure.set(null);
    try {
      const version = await this.records.addVersion(this.data.record.id, {
        comment: this.comment.value.trim(),
        file: this.data.mode === 'file' ? this.file() : null,
        metadata:
          this.data.mode === 'metadata'
            ? metadataFromGroup(this.data.contentType.fields, this.group)
            : undefined,
      });
      this.ref.close(version);
    } catch (error) {
      const apiError = toApiError(error);
      applyMetadataErrors(this.group, apiError.details);
      this.failure.set(apiError.message);
    } finally {
      this.busy.set(false);
    }
  }
}

@Injectable({ providedIn: 'root' })
export class VersionDialogs {
  private readonly dialog = inject(MatDialog);

  open(data: NewVersionData): Promise<Version | undefined> {
    const ref = this.dialog.open<NewVersionDialog, NewVersionData, Version | undefined>(
      NewVersionDialog,
      { data, width: '640px', maxWidth: '95vw' },
    );
    return firstValueFrom(ref.afterClosed());
  }
}
