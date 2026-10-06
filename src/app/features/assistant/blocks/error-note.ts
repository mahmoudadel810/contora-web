import { Component, computed, effect, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { injectNow } from '../assistant-clock';
import { isLimit, retryDeadline, waitText } from '../assistant-copy';
import type { TurnError } from '../assistant.store';

/**
 * A failed or refused answer: the server's message as it is (never rewritten), the wait of a
 * limit (§17.6) and Retry. Retry stays disabled until the wait is over; it is offered only for
 * retryable errors (§17.7).
 */
@Component({
  selector: 'app-assistant-error-note',
  imports: [MatButtonModule, MatIconModule],
  host: { role: 'alert', '[class.limit]': 'limited()' },
  template: `
    <mat-icon aria-hidden="true">{{ limited() ? 'schedule' : 'error' }}</mat-icon>
    <div class="body">
      <p>{{ error().message }}</p>
      @if (wait()) {
        <p class="meta">{{ wait() }}</p>
      }
      @if (error().retryable) {
        <button mat-stroked-button type="button" [disabled]="waiting()" (click)="retry.emit()">
          Retry
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      gap: var(--ct-space-2);
      align-items: flex-start;
      padding: var(--ct-space-2) var(--ct-space-3);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-danger-soft);
      color: var(--ct-color-text);
      min-inline-size: 0;
    }
    :host(.limit) {
      background: var(--ct-color-warning-soft);
    }
    mat-icon {
      flex: none;
      color: var(--ct-color-danger);
    }
    :host(.limit) mat-icon {
      color: var(--ct-color-warning);
    }
    .body {
      display: grid;
      gap: var(--ct-space-1);
      justify-items: start;
      min-inline-size: 0;
    }
    p {
      margin: 0;
      font: var(--ct-font-body);
      overflow-wrap: anywhere;
    }
    .meta {
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
  `,
})
export class AssistantErrorNote {
  readonly error = input.required<TurnError>();
  readonly retry = output<void>();

  private readonly now = injectNow();

  protected readonly limited = computed(() => isLimit(this.error()));
  // Counted from the note's own clock, so the first text says exactly the server's wait.
  private readonly deadline = computed(() => retryDeadline(this.error(), this.now()));
  protected readonly waiting = computed(() => {
    const deadline = this.deadline();
    return deadline !== null && deadline > this.now();
  });
  protected readonly wait = computed(() => {
    const deadline = this.deadline();
    return deadline === null ? '' : waitText(deadline, this.now());
  });

  constructor() {
    // Wake exactly when the wait ends, so Retry comes back without waiting for the next tick.
    effect((onCleanup) => {
      const deadline = this.deadline();
      if (deadline === null) return;
      const left = deadline - Date.now();
      if (left <= 0) return;
      const id = setTimeout(() => this.now.set(Date.now()), left + 50);
      onCleanup(() => clearTimeout(id));
    });
  }
}
