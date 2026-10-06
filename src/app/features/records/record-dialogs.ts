import { Component, computed, inject, Injectable, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { PeopleStore } from '../../core/api/people.store';
import type { FieldDefinition, Version } from '../../core/models';
import { FileSizePipe, PluralPipe } from '../../core/ui/pipes';
import { FilePreview } from './file-preview';
import { formatMetadataValue } from './metadata-form';
import { diffVersions } from './version-diff';

export interface PreviewData {
  recordId: string;
  recordName: string;
  version: Version;
}

export interface CompareData {
  fields: FieldDefinition[];
  versions: Version[];
  from: number;
  to: number;
}

@Component({
  selector: 'app-preview-dialog',
  imports: [MatDialogModule, MatButtonModule, FilePreview],
  template: `
    <h2 mat-dialog-title>
      {{ data.recordName }} · v{{ data.version.versionNumber }} · {{ data.version.file?.fileName }}
    </h2>
    <mat-dialog-content>
      <app-file-preview
        [recordId]="data.recordId"
        [version]="data.version.versionNumber"
        [file]="data.version.file"
      />
    </mat-dialog-content>
    <mat-dialog-actions align="end"
      ><button mat-button mat-dialog-close>Close</button></mat-dialog-actions
    >
  `,
  styles: `
    mat-dialog-content {
      width: min(960px, 85vw);
    }
  `,
})
export class PreviewDialog {
  protected readonly data = inject<PreviewData>(MAT_DIALOG_DATA);
}

@Component({
  selector: 'app-compare-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatIconModule,
    FormsModule,
    FileSizePipe,
    PluralPipe,
  ],
  template: `
    <h2 mat-dialog-title>Compare versions</h2>
    <mat-dialog-content>
      <div class="row">
        <mat-form-field appearance="outline">
          <mat-label>From</mat-label>
          <mat-select [ngModel]="from()" (ngModelChange)="from.set($event)">
            @for (v of data.versions; track v.versionNumber) {
              <mat-option [value]="v.versionNumber"
                >v{{ v.versionNumber }} · {{ v.comment }}</mat-option
              >
            }
          </mat-select>
        </mat-form-field>
        <mat-icon>arrow_forward</mat-icon>
        <mat-form-field appearance="outline">
          <mat-label>To</mat-label>
          <mat-select [ngModel]="to()" (ngModelChange)="to.set($event)">
            @for (v of data.versions; track v.versionNumber) {
              <mat-option [value]="v.versionNumber"
                >v{{ v.versionNumber }} · {{ v.comment }}</mat-option
              >
            }
          </mat-select>
        </mat-form-field>
      </div>
      @if (diff(); as d) {
        @if (d.schemaChanged) {
          <p class="chip">The content type schema changed between these versions.</p>
        }
        <table class="diff">
          <thead>
            <tr>
              <th>Field</th>
              <th>v{{ d.from }}</th>
              <th>v{{ d.to }}</th>
            </tr>
          </thead>
          <tbody>
            <tr [class.changed]="d.fileChanged">
              <td>File</td>
              <td>
                {{
                  d.fileBefore
                    ? d.fileBefore.fileName + ' · ' + (d.fileBefore.size | fileSize)
                    : '—'
                }}
              </td>
              <td>
                {{
                  d.fileAfter ? d.fileAfter.fileName + ' · ' + (d.fileAfter.size | fileSize) : '—'
                }}
              </td>
            </tr>
            @for (change of d.fields; track change.key) {
              <tr [class.changed]="change.changed">
                <td>{{ change.label }}</td>
                <td>{{ show(change.key, change.before) }}</td>
                <td>{{ show(change.key, change.after) }}</td>
              </tr>
            }
          </tbody>
        </table>
        <p class="muted">{{ changedCount() | plural: 'change' }}. Changed rows are highlighted.</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end"
      ><button mat-button mat-dialog-close>Close</button></mat-dialog-actions
    >
  `,
  styles: `
    mat-dialog-content {
      width: min(820px, 85vw);
    }
    .diff {
      width: 100%;
      border-collapse: collapse;
    }
    .diff th,
    .diff td {
      text-align: left;
      padding: 6px 8px;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      vertical-align: top;
      white-space: pre-wrap;
    }
    .diff tr.changed td {
      background: var(--mat-sys-tertiary-container);
      color: var(--mat-sys-on-tertiary-container);
    }
  `,
})
export class CompareDialog {
  protected readonly data = inject<CompareData>(MAT_DIALOG_DATA);
  private readonly people = inject(PeopleStore);
  protected readonly from = signal(this.data.from);
  protected readonly to = signal(this.data.to);
  protected readonly diff = computed(() => {
    const from = this.data.versions.find((v) => v.versionNumber === this.from());
    const to = this.data.versions.find((v) => v.versionNumber === this.to());
    return from && to ? diffVersions(this.data.fields, from, to) : null;
  });
  protected readonly changedCount = computed(() => {
    const d = this.diff();
    return d ? d.fields.filter((f) => f.changed).length + (d.fileChanged ? 1 : 0) : 0;
  });

  protected show(key: string, value: unknown): string {
    const field = this.data.fields.find((f) => f.key === key);
    if (field) return formatMetadataValue(field, value, this.people.names());
    return value === undefined || value === null || value === '' ? '—' : String(value);
  }
}

@Injectable({ providedIn: 'root' })
export class RecordDialogs {
  private readonly dialog = inject(MatDialog);

  preview(data: PreviewData): Promise<unknown> {
    return firstValueFrom(
      this.dialog.open(PreviewDialog, { data, maxWidth: '95vw' }).afterClosed(),
    );
  }

  compare(data: CompareData): Promise<unknown> {
    return firstValueFrom(
      this.dialog.open(CompareDialog, { data, maxWidth: '95vw' }).afterClosed(),
    );
  }
}
