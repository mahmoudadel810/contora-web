import { Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

export const DEFAULT_MAX_CHARS = 4000;

@Component({
  selector: 'app-assistant-composer',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="box">
      <textarea
        #box
        rows="2"
        aria-label="Message the assistant"
        placeholder="Ask about your records…"
        [attr.maxlength]="maxChars()"
        [attr.aria-describedby]="nearLimit() ? counterId : null"
        [disabled]="disabled()"
        [value]="text()"
        (input)="text.set(box.value)"
        (keydown.enter)="onEnter($event)"
      ></textarea>
      @if (streaming()) {
        <button
          mat-icon-button
          type="button"
          aria-label="Stop answering"
          matTooltip="Stop answering"
          (click)="stop.emit()"
        >
          <mat-icon>stop</mat-icon>
        </button>
      } @else {
        <button
          mat-icon-button
          type="button"
          aria-label="Send"
          matTooltip="Send"
          [disabled]="!canSend()"
          (click)="submit()"
        >
          <mat-icon>send</mat-icon>
        </button>
      }
    </div>
    @if (nearLimit()) {
      <p class="count" [id]="counterId">{{ text().length }} / {{ maxChars() }} characters</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--ct-space-1);
    }
    .box {
      display: flex;
      gap: var(--ct-space-1);
      align-items: flex-end;
      padding: var(--ct-space-1) var(--ct-space-1) var(--ct-space-1) var(--ct-space-3);
      border: 1px solid var(--ct-color-control-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface);
    }
    .box:focus-within {
      outline: var(--ct-focus-width) solid var(--ct-color-focus);
      outline-offset: var(--ct-focus-offset);
    }
    textarea {
      flex: 1;
      min-inline-size: 0;
      max-block-size: 160px;
      padding-block: var(--ct-space-2);
      border: 0;
      outline: 0;
      resize: none;
      background: transparent;
      color: var(--ct-color-text);
      font: var(--ct-font-body);
    }
    .count {
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
      text-align: end;
    }
  `,
})
export class AssistantComposer {
  readonly maxChars = input(DEFAULT_MAX_CHARS);
  readonly streaming = input(false);
  readonly disabled = input(false);

  readonly send = output<string>();
  readonly stop = output<void>();

  protected readonly text = signal('');
  protected readonly counterId = 'assistant-composer-count';
  private readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');

  protected readonly canSend = computed(() => {
    const text = this.text().trim();
    return !this.disabled() && text.length > 0 && text.length <= this.maxChars();
  });
  protected readonly nearLimit = computed(() => this.text().length >= this.maxChars() * 0.8);

  focus(): void {
    this.box().nativeElement.focus();
  }

  fill(text: string): void {
    this.text.set(text);
    const box = this.box().nativeElement;
    box.value = text;
    box.focus();
    box.setSelectionRange(text.length, text.length);
  }

  protected onEnter(event: Event): void {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    event.preventDefault();
    if (!this.streaming()) this.submit();
  }

  protected submit(): void {
    if (!this.canSend() || this.streaming()) return;
    this.send.emit(this.text().trim());
    this.text.set('');
  }
}
