import { Component, computed, effect, inject, Injectable, signal } from '@angular/core';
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
import { MatListModule, type MatSelectionListChange } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/api/api-error';
import { RecordsApi } from '../../core/api/records.api';
import { RelationsApi } from '../../core/api/relations.api';
import type { RecordItem } from '../../core/models';
import { RELATION_OPTIONS, type RelationOption } from '../../core/relation-kinds';

export interface RelationDialogData {
  recordId: string;
}

export interface AddedRelation {
  label: string;
  otherId: string;
  otherName: string;
}

export const SEARCH_DEBOUNCE_MS = 300;
const PAGE_SIZE = 10;

@Component({
  selector: 'app-relation-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatListModule,
    MatIconModule,
  ],
  template: `
    <h2 mat-dialog-title>Add relation</h2>
    <mat-dialog-content class="stack">
      <mat-form-field appearance="outline">
        <mat-label>Relation</mat-label>
        <mat-select [value]="option()" (valueChange)="option.set($event); failure.set(null)">
          @for (o of options; track o.label) {
            <mat-option [value]="o">{{ o.label }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>Find a record</mat-label>
        <mat-icon matPrefix>search</mat-icon>
        <input
          matInput
          [value]="query()"
          (input)="query.set($any($event.target).value)"
          maxlength="200"
          autocomplete="off"
        />
      </mat-form-field>
      @if (searchFailure()) {
        <p class="failure" role="alert">{{ searchFailure() }}</p>
      } @else if (searching() && results().length === 0) {
        <p class="muted">Searching…</p>
      } @else if (results().length === 0) {
        <p class="muted">No matching records.</p>
      } @else {
        <mat-selection-list
          [multiple]="false"
          aria-label="Matching records"
          (selectionChange)="pick($event)"
        >
          @for (record of results(); track record.id) {
            <mat-list-option [value]="record" [selected]="record.id === other()?.id">
              <span matListItemTitle>{{ record.name }}</span>
              <span matListItemLine class="muted">
                {{ record.contentTypeName ?? 'Unknown type' }}
                @if (record.folderName) {
                  · {{ record.folderName }}
                }
              </span>
            </mat-list-option>
          }
        </mat-selection-list>
      }
      @if (other(); as t) {
        <p>
          Selected: <strong>{{ t.name }}</strong>
        </p>
      }
      @if (failure()) {
        <p class="failure" role="alert">{{ failure() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancel</button>
      <button mat-flat-button (click)="submit()" [disabled]="!canSubmit()">Add</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content {
      min-width: min(560px, 80vw);
    }
    mat-selection-list {
      max-height: 320px;
      overflow: auto;
    }
  `,
})
export class RelationDialog {
  protected readonly data = inject<RelationDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<RelationDialog, AddedRelation | undefined>);
  private readonly records = inject(RecordsApi);
  private readonly relations = inject(RelationsApi);

  protected readonly options = RELATION_OPTIONS;
  protected readonly option = signal<RelationOption | null>(null);
  protected readonly query = signal('');
  protected readonly results = signal<RecordItem[]>([]);
  protected readonly other = signal<RecordItem | null>(null);
  protected readonly searching = signal(false);
  protected readonly searchFailure = signal<string | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly canSubmit = computed(() => !!this.option() && !!this.other() && !this.busy());
  private searchSeq = 0;

  constructor() {
    effect((onCleanup) => {
      const q = this.query().trim();
      const timer = setTimeout(() => void this.search(q), q ? SEARCH_DEBOUNCE_MS : 0);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected pick(event: MatSelectionListChange): void {
    const chosen = event.options.find((o) => o.selected)?.value as RecordItem | undefined;
    this.other.set(chosen ?? null);
    this.failure.set(null);
  }

  protected async submit(): Promise<void> {
    const option = this.option();
    const other = this.other();
    if (!option || !other || this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    try {
      await this.relations.add(this.data.recordId, {
        kind: option.kind,
        otherId: other.id,
        direction: option.direction,
      });
      this.ref.close({ label: option.label, otherId: other.id, otherName: other.name });
    } catch (error) {
      this.failure.set(toApiError(error).message);
    } finally {
      this.busy.set(false);
    }
  }

  private async search(q: string): Promise<void> {
    const seq = ++this.searchSeq;
    this.searching.set(true);
    try {
      const page = await this.records.list({ q: q || undefined, pageSize: PAGE_SIZE + 1 });
      if (seq !== this.searchSeq) return;
      this.results.set(page.items.filter((r) => r.id !== this.data.recordId).slice(0, PAGE_SIZE));
      this.searchFailure.set(null);
    } catch (error) {
      if (seq !== this.searchSeq) return;
      this.results.set([]);
      this.searchFailure.set(toApiError(error).message);
    } finally {
      if (seq === this.searchSeq) this.searching.set(false);
    }
  }
}

@Injectable({ providedIn: 'root' })
export class RelationDialogs {
  private readonly dialog = inject(MatDialog);

  open(data: RelationDialogData): Promise<AddedRelation | undefined> {
    const ref = this.dialog.open<RelationDialog, RelationDialogData, AddedRelation | undefined>(
      RelationDialog,
      { data, maxWidth: '95vw' },
    );
    return firstValueFrom(ref.afterClosed());
  }
}
