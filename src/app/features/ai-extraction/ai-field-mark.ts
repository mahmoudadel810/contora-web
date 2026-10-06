import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, input, signal, TemplateRef, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { map } from 'rxjs';
import type { ConfidenceBand } from '../../core/api/ai-extraction.api';
import { bandLabel } from './ai-review';

export const AI_NARROW_QUERY = '(max-width: 599.98px)';

export interface AiFieldMark {
  band: ConfidenceBand | null;
  snippet: string | null;
  suggestion: string | null;
  rejected: string | null;
  warn: boolean;
  use?: () => void;
  clear?: () => void;
}

let nextId = 0;

@Component({
  selector: 'app-ai-field-mark',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <span class="mark" [class.warn]="mark().warn">
      @if (mark().band; as band) {
        <span class="anchor">
          <button
            type="button"
            class="chip"
            [class.low]="band === 'low'"
            [attr.aria-describedby]="mark().snippet ? snippetId : null"
            [attr.aria-haspopup]="mark().snippet && narrow() ? 'dialog' : null"
            (click)="tap()"
            (focus)="show()"
            (blur)="hide()"
            (mouseenter)="show()"
            (mouseleave)="hide()"
            (keydown.escape)="hide()"
          >
            <mat-icon aria-hidden="true">auto_awesome</mat-icon>
            AI · {{ label(band) }}<span class="sr-only"> for {{ field() }}</span>
          </button>
          @if (mark().snippet; as snippet) {
            <span class="sr-only" [id]="snippetId" dir="auto"
              >From the document: “{{ snippet }}”</span
            >
            @if (open() && !narrow()) {
              <span class="popover" aria-hidden="true" dir="auto"
                >From the document: “<bdi>{{ snippet }}</bdi
                >”</span
              >
            }
          }
        </span>
        @if (mark().clear) {
          <button
            mat-icon-button
            type="button"
            class="clear"
            [attr.aria-label]="'Clear AI value for ' + field()"
            (click)="clear()"
          >
            <mat-icon>close</mat-icon>
          </button>
        }
      }
      @if (mark().suggestion !== null) {
        <span class="suggested"
          >Suggested: <bdi dir="auto">{{ mark().suggestion }}</bdi> ·
          <button
            mat-button
            type="button"
            class="use"
            [attr.aria-label]="'Use suggested value for ' + field()"
            (click)="use()"
          >
            Use
          </button></span
        >
      }
      @if (mark().rejected; as rejected) {
        <span class="rejected">{{ rejected }}</span>
      }
    </span>
    <ng-template #sheet>
      <div class="sheet">
        <p dir="auto">
          From the document: “<bdi>{{ mark().snippet }}</bdi
          >”
        </p>
        <button mat-button type="button" (click)="closeSheet()">Close</button>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
    .mark {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ct-space-1) var(--ct-space-2);
      font: var(--mat-sys-body-small);
      min-width: 0;
    }
    .anchor {
      position: relative;
      display: inline-flex;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: var(--ct-space-1);
      min-height: 28px;
      padding: 0 var(--ct-space-2);
      border: 1px solid var(--ct-color-border-strong);
      border-radius: var(--ct-radius-pill);
      background: var(--ct-color-primary-soft);
      color: var(--ct-color-on-primary-soft);
      font: var(--mat-sys-label-medium);
      cursor: pointer;
    }
    .chip.low {
      background: var(--ct-color-warning-soft);
      color: var(--ct-color-warning);
      border-color: var(--ct-color-warning);
    }
    .chip:focus-visible {
      outline: 2px solid var(--ct-color-focus);
      outline-offset: 2px;
    }
    .chip mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    .popover {
      position: absolute;
      z-index: 10;
      top: calc(100% + 4px);
      inset-inline-start: 0;
      width: max-content;
      max-width: min(360px, 80vw);
      padding: var(--ct-space-2) var(--ct-space-3);
      border-radius: var(--ct-radius-sm);
      background: var(--ct-color-inverse-surface);
      color: var(--ct-color-on-inverse-surface);
      box-shadow: var(--ct-elevation-2);
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .suggested {
      color: var(--ct-color-text-secondary);
      overflow-wrap: anywhere;
    }
    .rejected {
      color: var(--ct-color-warning);
    }
    .sheet p {
      overflow-wrap: anywhere;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      clip-path: inset(50%);
      white-space: nowrap;
    }
    @media (max-width: 599.98px) {
      .chip,
      .use {
        min-height: 44px;
      }
      .clear {
        width: 44px;
        height: 44px;
      }
    }
  `,
})
export class AiFieldMarkChip {
  readonly mark = input.required<AiFieldMark>();
  readonly field = input.required<string>();

  protected readonly snippetId = `ai-field-mark-${nextId++}`;
  protected readonly open = signal(false);
  protected readonly narrow = toSignal(
    inject(BreakpointObserver)
      .observe(AI_NARROW_QUERY)
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );
  private readonly sheets = inject(MatBottomSheet);
  private readonly sheetTemplate = viewChild.required<TemplateRef<unknown>>('sheet');
  protected readonly label = bandLabel;
  protected readonly hasSnippet = computed(() => !!this.mark().snippet);

  protected show(): void {
    if (this.hasSnippet() && !this.narrow()) this.open.set(true);
  }

  protected hide(): void {
    this.open.set(false);
  }

  protected tap(): void {
    if (!this.hasSnippet()) return;
    if (!this.narrow()) {
      this.open.set(true);
      return;
    }
    const ariaLabel = `Source of the AI value for ${this.field()}`;
    this.sheets.open(this.sheetTemplate(), { ariaLabel });
  }

  protected closeSheet(): void {
    this.sheets.dismiss();
  }

  protected use(): void {
    this.mark().use?.();
  }

  protected clear(): void {
    this.mark().clear?.();
  }
}
