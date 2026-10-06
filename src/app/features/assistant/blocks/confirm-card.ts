import { Component, computed, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import type { ConfirmOptions } from '../../../core/api/assistant.api';
import type {
  ActionBulkResult,
  ActionResourceResult,
  ConfirmBlock,
} from '../../../core/api/assistant.types';
import { timeUntil } from '../../../core/ui/sessions-list';
import { injectNow } from '../assistant-clock';
import { confirmButtonText } from '../assistant-copy';
import { executingTooLong, isExpired, type ActionState } from '../assistant.store';
import { AssistantLink } from './assistant-link';

/** What the card shows: the action's status, with expiry and "outcome unknown" worked out. */
export type CardState =
  | 'gone'
  | 'unavailable'
  | 'pending'
  | 'expired'
  | 'executing'
  | 'unknown'
  | 'done'
  | 'partial'
  | 'failed'
  | 'cancelled';

/** `AI_REQUEST_TIMEOUT_MS`'s default (§8.3), until the panel passes the status's value. */
const DEFAULT_TIMEOUT_MS = 120_000;

let ids = 0;

/**
 * A proposed change (contract §7, §15.8, §17.10, §17.11). It lists every change the server built
 * from the action's arguments, and runs only on an explicit click: the buttons are never the
 * default of a form or of Enter, and nothing focuses them on render. A destructive card has danger
 * styling, a button that names what happens (from the server's `confirmLabel`: "Move to trash"),
 * and sends `acknowledgeDestructive`.
 * The flags fail closed: a card without an action state never offers Confirm.
 */
@Component({
  selector: 'app-assistant-confirm-card',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, AssistantLink],
  template: `
    <article [class.danger]="destructive() && !gone()" [attr.aria-labelledby]="titleId">
      <header>
        @if (destructive() && !gone()) {
          <mat-icon class="warn" aria-hidden="true">warning</mat-icon>
        }
        <h3 [id]="titleId">{{ heading() }}</h3>
      </header>
      @if (derived() && !gone()) {
        <p class="derived">
          <mat-icon aria-hidden="true">description</mat-icon>Suggested from document content
        </p>
      }
      @if (!gone() && block().summary) {
        <p class="summary">{{ block().summary }}</p>
      }
      @if (changes().length) {
        <ul class="changes" aria-label="Changes">
          @for (change of changes(); track $index) {
            <li>
              <span class="label">{{ change.label }}</span>
              <span class="values">
                @if (change.before !== null) {
                  <span class="before"
                    ><span class="cdk-visually-hidden">Before: </span>{{ change.before }}</span
                  >
                  <mat-icon aria-hidden="true">arrow_forward</mat-icon>
                }
                <span class="after"
                  ><span class="cdk-visually-hidden">After: </span
                  >{{ change.after ?? '(removed)' }}</span
                >
              </span>
            </li>
          }
        </ul>
      }

      <div class="state" role="status">
        @switch (state()) {
          @case ('pending') {
            @if (errorText()) {
              <p class="error">{{ errorText() }}</p>
            }
            @if (expiresIn()) {
              <p class="meta">Expires {{ expiresIn() }}</p>
            }
          }
          @case ('executing') {
            <p class="line"><mat-spinner diameter="16" aria-hidden="true" />Working…</p>
          }
          @case ('unknown') {
            <p class="line warn-text">
              <mat-icon aria-hidden="true">help</mat-icon>The outcome is unknown — check the item's
              activity.
            </p>
          }
          @case ('done') {
            <p class="line ok">
              <mat-icon aria-hidden="true">check_circle</mat-icon>Done
              @if (resource(); as r) {
                ·
                <app-assistant-link
                  [link]="r.link"
                  [label]="r.name ? 'Open ' + r.name : 'Open the result'"
                />
              }
              @if (bulk(); as b) {
                · {{ b.count }} {{ b.count === 1 ? 'item' : 'items' }} changed
              }
            </p>
          }
          @case ('partial') {
            <p class="line warn-text">
              <mat-icon aria-hidden="true">warning</mat-icon>Partly done
              @if (bulk(); as b) {
                · {{ b.count }} changed, {{ b.failed.length }} could not be changed
              }
            </p>
          }
          @case ('failed') {
            <p class="line error">
              <mat-icon aria-hidden="true">error</mat-icon>{{ errorText() || "This didn't work." }}
            </p>
          }
          @case ('cancelled') {
            <p class="line meta">Cancelled</p>
          }
          @case ('expired') {
            <p class="line meta">Expired — ask again</p>
          }
          @case ('gone') {
            <!-- The title already says the item is no longer available; nothing else to say. -->
          }
          @case ('unavailable') {
            <p class="line meta">This suggestion is no longer available — ask again.</p>
          }
        }
      </div>

      @if (state() === 'pending') {
        @if (needsFile()) {
          <div class="file">
            <label [for]="fileId">File for this change</label>
            <input [id]="fileId" type="file" (change)="pick($event)" />
          </div>
        }
        <div class="actions">
          <button mat-button type="button" (click)="cancelAction.emit()">Cancel</button>
          <button
            mat-flat-button
            type="button"
            class="go"
            [class.danger]="destructive()"
            [disabled]="needsFile() && !file()"
            (click)="confirm()"
          >
            {{ confirmLabel() }}
          </button>
        </div>
      }
    </article>
  `,
  styles: `
    article {
      display: grid;
      gap: var(--ct-space-2);
      padding: var(--ct-space-3);
      border: 1px solid var(--ct-color-border-strong);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface);
      min-inline-size: 0;
    }
    article.danger {
      border-color: var(--ct-color-danger);
      background: var(--ct-color-danger-soft);
    }
    header {
      display: flex;
      gap: var(--ct-space-2);
      align-items: center;
    }
    h3 {
      margin: 0;
      font: var(--ct-font-body-strong);
      overflow-wrap: anywhere;
    }
    .warn {
      color: var(--ct-color-danger);
    }
    p {
      margin: 0;
      font: var(--ct-font-body);
      overflow-wrap: anywhere;
    }
    .derived {
      display: inline-flex;
      gap: var(--ct-space-1);
      align-items: center;
      justify-self: start;
      padding: var(--ct-space-1) var(--ct-space-2);
      border-radius: var(--ct-radius-pill);
      background: var(--ct-color-warning-soft);
      color: var(--ct-color-warning);
      font: var(--ct-font-meta);
    }
    mat-icon {
      flex: none;
      font-size: 18px;
      inline-size: 18px;
      block-size: 18px;
    }
    .changes {
      display: grid;
      gap: var(--ct-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .changes li {
      display: grid;
      min-inline-size: 0;
    }
    .label,
    .meta {
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
    .values {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ct-space-1);
      align-items: center;
      font: var(--ct-font-body);
      overflow-wrap: anywhere;
    }
    .before {
      color: var(--ct-color-text-secondary);
      text-decoration: line-through;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ct-space-1);
      align-items: center;
    }
    .ok {
      color: var(--ct-color-success);
    }
    .warn-text {
      color: var(--ct-color-warning);
    }
    .error {
      color: var(--ct-color-danger);
    }
    .file {
      display: grid;
      gap: var(--ct-space-1);
      font: var(--ct-font-meta);
    }
    .file input {
      max-inline-size: 100%;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ct-space-2);
      justify-content: flex-end;
    }
    .go.danger {
      --mat-button-filled-container-color: var(--ct-color-danger);
      --mat-button-filled-label-text-color: var(--ct-color-on-danger);
    }
  `,
})
export class AssistantConfirmCard {
  readonly block = input.required<ConfirmBlock>();
  /** The store's view of the action; null when none is known (a card kept without its view). */
  readonly action = input<ActionState | null>(null);
  /** The confirm timeout from `/ai/status` (§17.11). */
  readonly timeoutMs = input(DEFAULT_TIMEOUT_MS);

  readonly confirmAction = output<ConfirmOptions>();
  readonly cancelAction = output<void>();

  protected readonly titleId = `assistant-confirm-${++ids}`;
  protected readonly fileId = `${this.titleId}-file`;
  protected readonly file = signal<File | null>(null);
  private readonly now = injectNow();

  /** The flags fail closed (§17.10): anything but an explicit `false` counts as set. */
  protected readonly destructive = computed(
    () => this.action()?.destructive ?? this.block().destructive !== false,
  );
  protected readonly needsFile = computed(
    () => this.action()?.needsFile ?? this.block().needsFile !== false,
  );
  protected readonly derived = computed(
    () =>
      (this.action()?.origin ?? (this.block().origin === 'user' ? 'user' : 'derived')) !== 'user',
  );

  /**
   * A reduced card: its target is hidden from the reader now. It has no title, changes or expiry,
   * and offers neither Confirm nor Cancel. Checked before anything else is read.
   */
  protected readonly gone = computed(
    () => this.block().unavailable === true || this.action()?.unavailable === true,
  );
  protected readonly heading = computed(() =>
    this.gone() ? 'This item is no longer available' : (this.block().title ?? 'Suggested change'),
  );
  protected readonly changes = computed(() => (this.gone() ? [] : (this.block().changes ?? [])));

  readonly state = computed<CardState>(() => {
    if (this.gone()) return 'gone';
    const action = this.action();
    if (!action) return 'unavailable';
    const now = this.now();
    switch (action.status) {
      case 'pending':
        return isExpired(action, now) ? 'expired' : 'pending';
      case 'executing':
        return action.outcomeUnknown ||
          executingTooLong(action.status, action.executingSince, this.timeoutMs(), now)
          ? 'unknown'
          : 'executing';
      default:
        return action.status;
    }
  });

  /** From the server's `confirmLabel` (§17.13); the title is never parsed for it. */
  protected readonly confirmLabel = computed(() => confirmButtonText(this.block().confirmLabel));

  protected readonly expiresIn = computed(() => {
    if (this.gone()) return '';
    const expiresAt = this.action()?.expiresAt ?? this.block().expiresAt;
    return expiresAt ? timeUntil(expiresAt, new Date(this.now())) : '';
  });

  protected readonly errorText = computed(() => {
    const error = this.action()?.error;
    if (!error) return '';
    return error.message || `Refused (${error.code})`;
  });

  protected readonly resource = computed<ActionResourceResult | null>(() => {
    const result = this.action()?.result;
    return result && !('count' in result) ? result : null;
  });

  protected readonly bulk = computed<ActionBulkResult | null>(() => {
    const result = this.action()?.result;
    return result && 'count' in result ? result : null;
  });

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.file.set(input.files?.[0] ?? null);
  }

  protected confirm(): void {
    if (this.state() !== 'pending') return;
    const file = this.file();
    if (this.needsFile() && !file) return;
    const options: ConfirmOptions = {};
    if (file) options.file = file;
    // §15.8: a destructive confirm carries the acknowledgement; the server refuses one without it.
    if (this.destructive()) options.acknowledgeDestructive = true;
    this.confirmAction.emit(options);
  }
}
