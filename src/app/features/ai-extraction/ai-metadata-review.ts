import { BreakpointObserver } from '@angular/cdk/layout';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { AbstractControl } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { map } from 'rxjs';
import {
  AI_EXTRACTION_MAX_FILE_BYTES,
  toAiExtractionError,
  type ConfidenceBand,
  type ExtractionJobView,
  type FieldSuggestion,
} from '../../core/api/ai-extraction.api';
import type { ContentType, FieldDefinition } from '../../core/models';
import { rememberStoredUtc } from '../../core/ui/datetime-local';
import type { MetadataGroup } from '../records/metadata-form';
import { AiExtractionStore } from './ai-extraction.store';
import { AI_NARROW_QUERY, type AiFieldMark } from './ai-field-mark';
import {
  AI_REVIEW_TEXT,
  controlValueFor,
  emptyValueFor,
  HIDDEN_VIEW,
  isEmptyValue,
  jobView,
  notAvailable,
  processingView,
  QUIET_VIEW,
  rejectedText,
  sameValue,
  startRefusedView,
  suggestionText,
  type AiReviewState,
  type AiReviewView,
} from './ai-review';

interface Applied {
  control: AbstractControl;
  value: unknown;
  previous: unknown;
  band: ConfidenceBand;
  snippet: string | null;
}

interface Pending {
  control: AbstractControl;
  field: FieldDefinition;
  suggestion: FieldSuggestion;
}

const noop = () => undefined;

@Component({
  selector: 'app-ai-metadata-review',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatProgressSpinnerModule],
  template: `
    @if (visible()) {
      <section
        class="strip"
        [class.narrow]="narrow()"
        [attr.data-state]="view().state"
        aria-label="Automatic fill"
      >
        <div class="row">
          <div class="status" role="status">
            @if (view().state === 'processing') {
              <mat-spinner diameter="20" aria-hidden="true" />
            } @else {
              <mat-icon aria-hidden="true">auto_awesome</mat-icon>
            }
            <span class="text">
              <span class="message">{{ view().message }}</span>
              @for (note of view().notes; track note) {
                <span class="note">{{ note }}</span>
              }
            </span>
          </div>
          @if (narrow()) {
            @if (hasActions()) {
              <button
                mat-icon-button
                type="button"
                class="more"
                [matMenuTriggerFor]="actions"
                aria-label="Automatic fill actions"
              >
                <mat-icon>more_vert</mat-icon>
              </button>
              <mat-menu #actions="matMenu">
                @if (canAcceptAll()) {
                  <button mat-menu-item type="button" (click)="acceptAll()">
                    {{ acceptLabel() }}
                  </button>
                }
                @if (canClear()) {
                  <button mat-menu-item type="button" (click)="clearAiValues()">
                    Clear AI values
                  </button>
                }
                @if (canCancel()) {
                  <button mat-menu-item type="button" (click)="cancel()">Cancel</button>
                }
                @if (view().retry) {
                  <button mat-menu-item type="button" (click)="tryAgain()">Try again</button>
                }
              </mat-menu>
            }
          } @else {
            <div class="actions">
              @if (canAcceptAll()) {
                <button mat-flat-button type="button" (click)="acceptAll()">
                  {{ acceptLabel() }}
                </button>
              }
              @if (canClear()) {
                <button mat-stroked-button type="button" (click)="clearAiValues()">
                  Clear AI values
                </button>
              }
              @if (canCancel()) {
                <button mat-button type="button" (click)="cancel()">Cancel</button>
              }
              @if (view().retry) {
                <button mat-stroked-button type="button" (click)="tryAgain()">Try again</button>
              }
            </div>
          }
        </div>
        @if (disclosed()) {
          <p class="disclosure">{{ text.disclosure }}</p>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .strip {
      margin: 0 0 var(--ct-space-3);
      padding: var(--ct-space-2) var(--ct-space-3);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface-sunken);
      color: var(--ct-color-text);
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
    }
    .strip[data-state='failed'],
    .strip[data-state='stale'] {
      border-color: var(--ct-color-warning-border);
      background: var(--ct-color-warning-soft);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ct-space-2) var(--ct-space-3);
    }
    .status {
      display: flex;
      align-items: center;
      gap: var(--ct-space-2);
      flex: 1 1 260px;
      min-width: 0;
    }
    .status mat-icon {
      color: var(--ct-color-primary-text);
      flex: none;
    }
    .text {
      display: flex;
      flex-direction: column;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .note,
    .disclosure {
      font: var(--mat-sys-body-small);
      color: var(--ct-color-text-secondary);
    }
    .disclosure {
      margin: var(--ct-space-1) 0 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ct-space-2);
    }
    .narrow .row {
      flex-wrap: nowrap;
    }
    .narrow .status {
      flex: 1 1 auto;
    }
    .narrow .more {
      flex: none;
      width: 44px;
      height: 44px;
    }
  `,
})
export class AiMetadataReview {
  readonly file = input.required<File>();
  readonly contentType = input.required<ContentType>();
  readonly folderId = input.required<string>();
  readonly group = input.required<MetadataGroup>();
  readonly marksChange = output<Record<string, AiFieldMark>>();
  readonly stateChange = output<AiReviewState>();
  readonly jobIdChange = output<string | null>();

  private readonly store = inject(AiExtractionStore);
  protected readonly text = AI_REVIEW_TEXT;
  protected readonly narrow = toSignal(
    inject(BreakpointObserver)
      .observe(AI_NARROW_QUERY)
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );

  private readonly local = signal<AiReviewView | null>(null);
  private readonly jobId = signal<string | null>(null);
  private readonly applied = signal<ReadonlyMap<string, Applied>>(new Map());
  private readonly pending = signal<ReadonlyMap<string, Pending>>(new Map());
  private readonly formTick = signal(0);
  private appliedFor: string | null = null;
  private startedFor: { file: File; typeId: string; enabled: boolean } | null = null;
  private run = 0;
  private destroyed = false;
  private writing = false;

  private readonly job = computed<ExtractionJobView | null>(() => {
    const id = this.jobId();
    return id ? this.store.job(id) : null;
  });

  protected readonly view = computed<AiReviewView>(() => {
    const type = this.contentType();
    if (!type.aiExtraction) return HIDDEN_VIEW;
    const local = this.local();
    if (local) return local;
    const id = this.jobId();
    if (!id) return processingView(null);
    if (this.store.gone(id)) return QUIET_VIEW;
    const job = this.job();
    return job ? jobView(job, type) : processingView(null);
  });

  protected readonly visible = computed(() => {
    const state = this.view().state;
    return state !== 'hidden' && state !== 'quiet';
  });
  private readonly reviewing = computed(() => {
    const state = this.view().state;
    return state === 'ready' || state === 'partial';
  });
  protected readonly lowCount = computed(() => (this.reviewing() ? this.pending().size : 0));
  protected readonly canAcceptAll = computed(() => this.lowCount() > 0);
  protected readonly canClear = computed(
    () => this.reviewing() && (this.applied().size > 0 || this.pending().size > 0),
  );
  protected readonly canCancel = computed(
    () => this.view().state === 'processing' && this.jobId() !== null,
  );
  protected readonly hasActions = computed(
    () => this.canAcceptAll() || this.canClear() || this.canCancel() || this.view().retry,
  );
  protected readonly disclosed = computed(() => {
    const state = this.view().state;
    return state === 'processing' || state === 'ready' || state === 'partial';
  });
  protected readonly acceptLabel = computed(() => {
    const n = this.lowCount();
    return `Accept ${n} low-confidence suggestion${n === 1 ? '' : 's'}`;
  });

  readonly marks = computed<Record<string, AiFieldMark>>(() => {
    this.formTick();
    if (!this.reviewing()) return {};
    const type = this.contentType();
    const group = this.group();
    const applied = this.applied();
    const pending = this.pending();
    const suggestions = new Map((this.job()?.fields ?? []).map((s) => [s.key, s]));
    const out: Record<string, AiFieldMark> = {};
    for (const field of type.fields) {
      const control = group.controls[field.key];
      if (!control) continue;
      const done = applied.get(field.key);
      if (done) {
        out[field.key] = {
          band: done.band,
          snippet: done.snippet,
          suggestion: null,
          rejected: null,
          warn: done.band === 'low',
          clear: () => this.clearField(field),
        };
        continue;
      }
      const waiting = pending.get(field.key);
      if (waiting) {
        out[field.key] = {
          band: 'low',
          snippet: waiting.suggestion.sourceSnippet,
          suggestion: suggestionText(waiting.suggestion.value),
          rejected: null,
          warn: true,
          use: () => this.use(field.key),
        };
        continue;
      }
      const suggestion = suggestions.get(field.key);
      const rejected = suggestion?.status === 'invalid' ? rejectedText(suggestion.reason) : null;
      const emptyRequired =
        field.required && field.type !== 'boolean' && isEmptyValue(control.value);
      if (rejected || emptyRequired) {
        const warn = emptyRequired;
        out[field.key] = { band: null, snippet: null, suggestion: null, rejected, warn };
      }
    }
    return out;
  });

  constructor() {
    effect(() => {
      const file = this.file();
      const type = this.contentType();
      untracked(() => this.restartIfChanged(file, type));
    });
    effect((onCleanup) => {
      const subscription = this.group().valueChanges.subscribe(() => this.formChanged());
      onCleanup(() => subscription.unsubscribe());
    });
    effect(() => {
      const job = this.job();
      if (!job || !this.reviewing() || this.appliedFor === job.id) return;
      untracked(() => this.apply(job));
    });
    effect(() => {
      const id = this.jobId();
      if (!id) return;
      const status = this.job()?.status;
      if (this.store.gone(id) || status === 'discarded' || status === 'expired') {
        untracked(() => this.forgetJob(QUIET_VIEW, false));
      }
    });
    effect(() => this.marksChange.emit(this.marks()));
    effect(() => this.stateChange.emit(this.view().state));
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.run++;
      const id = this.jobId();
      if (id) {
        this.store.stop(id);
        this.store.discard(id).catch(noop);
      }
    });
  }

  protected acceptAll(): void {
    const applied = new Map(this.applied());
    const writes: [AbstractControl, unknown][] = [];
    for (const [key, waiting] of this.pending()) {
      if (waiting.control.dirty) continue;
      const value = this.aiValue(waiting.field, waiting.control, waiting.suggestion.value);
      applied.set(key, this.appliedValue(waiting, value));
      writes.push([waiting.control, value]);
    }
    this.pending.set(new Map());
    this.applied.set(applied);
    this.write(writes);
  }

  protected clearAiValues(): void {
    const writes: [AbstractControl, unknown][] = [];
    for (const done of this.applied().values()) {
      if (!done.control.dirty) writes.push([done.control, done.previous]);
    }
    this.applied.set(new Map());
    this.pending.set(new Map());
    this.write(writes);
  }

  protected cancel(): void {
    this.run++;
    this.forgetJob(QUIET_VIEW);
  }

  protected tryAgain(): void {
    this.startedFor = null;
    this.restartIfChanged(this.file(), this.contentType());
  }

  private use(key: string): void {
    const waiting = this.pending().get(key);
    if (!waiting || waiting.control.dirty) return;
    const value = this.aiValue(waiting.field, waiting.control, waiting.suggestion.value);
    const pending = new Map(this.pending());
    pending.delete(key);
    this.pending.set(pending);
    this.applied.set(new Map(this.applied()).set(key, this.appliedValue(waiting, value)));
    this.write([[waiting.control, value]]);
  }

  private clearField(field: FieldDefinition): void {
    const done = this.applied().get(field.key);
    if (!done) return;
    const applied = new Map(this.applied());
    applied.delete(field.key);
    this.applied.set(applied);
    this.write([[done.control, emptyValueFor(field)]]);
    done.control.markAsDirty();
  }

  private appliedValue(waiting: Pending, value: unknown): Applied {
    return {
      control: waiting.control,
      value,
      previous: waiting.control.value,
      band: 'low',
      snippet: waiting.suggestion.sourceSnippet,
    };
  }

  private restartIfChanged(file: File, type: ContentType): void {
    const enabled = type.aiExtraction === true;
    const last = this.startedFor;
    if (last && last.file === file && last.typeId === type.id && last.enabled === enabled) return;
    this.startedFor = { file, typeId: type.id, enabled };
    void this.begin(file, type);
  }

  private async begin(file: File, type: ContentType): Promise<void> {
    const run = ++this.run;
    this.forgetJob(null);
    this.clearAiValues();
    this.appliedFor = null;
    if (type.aiExtraction !== true) return;
    if (file.size > AI_EXTRACTION_MAX_FILE_BYTES) {
      this.local.set(notAvailable(AI_REVIEW_TEXT.tooLarge()));
      return;
    }
    this.local.set(processingView(null));
    const status = await this.store.aiStatus();
    if (run !== this.run) return;
    if (!status.enabled) {
      this.local.set(notAvailable(AI_REVIEW_TEXT.notAvailableNow));
      return;
    }
    try {
      const job = await this.store.start(file, type.id, untracked(this.folderId));
      if (run !== this.run || this.destroyed) {
        this.store.discard(job.id).catch(noop);
        return;
      }
      this.local.set(null);
      this.jobId.set(job.id);
      this.jobIdChange.emit(job.id);
    } catch (error) {
      if (run !== this.run) return;
      this.local.set(startRefusedView(toAiExtractionError(error)));
    }
  }

  private forgetJob(view: AiReviewView | null, discard = true): void {
    const id = this.jobId();
    this.local.set(view);
    if (!id) return;
    this.jobId.set(null);
    this.jobIdChange.emit(null);
    this.store.stop(id);
    if (discard) this.store.discard(id).catch(noop);
  }

  private apply(job: ExtractionJobView): void {
    this.appliedFor = job.id;
    const type = this.contentType();
    const group = this.group();
    const applied = new Map(this.applied());
    const pending = new Map(this.pending());
    const writes: [AbstractControl, unknown][] = [];
    for (const suggestion of job.fields ?? []) {
      if (suggestion.status !== 'filled' || suggestion.value === null || !suggestion.band) continue;
      const field = type.fields.find((f) => f.key === suggestion.key);
      const control = group.controls[suggestion.key];
      if (!field || !control || control.dirty || field.type === 'user') continue;
      if (suggestion.band === 'low') {
        pending.set(field.key, { control, field, suggestion });
        continue;
      }
      const value = this.aiValue(field, control, suggestion.value);
      applied.set(field.key, {
        control,
        value,
        previous: control.value,
        band: suggestion.band,
        snippet: suggestion.sourceSnippet,
      });
      writes.push([control, value]);
    }
    this.applied.set(applied);
    this.pending.set(pending);
    this.write(writes);
  }

  private aiValue(field: FieldDefinition, control: AbstractControl, value: unknown): unknown {
    if (field.type === 'datetime' && typeof value === 'string') rememberStoredUtc(control, value);
    return controlValueFor(field, value);
  }

  private write(writes: [AbstractControl, unknown][]): void {
    this.writing = true;
    try {
      for (const [control, value] of writes) control.setValue(value);
    } finally {
      this.writing = false;
    }
    this.formTick.update((n) => n + 1);
  }

  private formChanged(): void {
    if (this.writing) return;
    const applied = this.applied();
    const keptApplied = new Map(
      [...applied].filter(
        ([, done]) => !done.control.dirty && sameValue(done.control.value, done.value),
      ),
    );
    if (keptApplied.size !== applied.size) this.applied.set(keptApplied);
    const pending = this.pending();
    const keptPending = new Map([...pending].filter(([, waiting]) => !waiting.control.dirty));
    if (keptPending.size !== pending.size) this.pending.set(keptPending);
    this.formTick.update((n) => n + 1);
  }
}
