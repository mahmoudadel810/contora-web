import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { toolName, toolStateText } from './assistant-copy';
import type { ChatMessage } from './assistant.store';
import { AssistantBlockView } from './blocks/block-view';
import { AssistantErrorNote } from './blocks/error-note';
import { renderAnswer } from './markdown';

@Component({
  selector: 'app-assistant-message',
  imports: [MatButtonModule, MatIconModule, AssistantBlockView, AssistantErrorNote],
  host: { '[class.user]': "message().role === 'user'" },
  template: `
    @let m = message();
    @if (m.role === 'user') {
      <p class="bubble"><span class="cdk-visually-hidden">You: </span>{{ m.text }}</p>
    } @else {
      <div class="answer" [attr.aria-busy]="m.status === 'streaming'">
        <span class="cdk-visually-hidden">Assistant: </span>
        @if (m.tools.length) {
          <details class="work">
            <summary>
              Work done ({{ m.tools.length }} {{ m.tools.length === 1 ? 'step' : 'steps' }})
            </summary>
            <ul>
              @for (tool of m.tools; track tool.callId) {
                <li [class.failed]="tool.state === 'error'">
                  <mat-icon aria-hidden="true">{{ toolIcon(tool.state) }}</mat-icon>
                  <span class="tool">{{ toolLabel(tool.tool) }}</span>
                  <span class="meta">{{ toolState(tool.state, tool.code) }}</span>
                </li>
              }
            </ul>
          </details>
        }
        @if (html()) {
          <div class="text" [innerHTML]="html()"></div>
        }
        @if (m.status === 'streaming') {
          <p class="working">
            <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
            {{ m.label ?? 'Thinking…' }}
          </p>
        }
        @for (block of m.blocks; track block.id) {
          <app-assistant-block [block]="block" />
        }
        @if (m.status === 'stopped') {
          <p class="meta">Stopped</p>
        }
        @if (m.status === 'error' && m.error) {
          <app-assistant-error-note [error]="m.error" (retry)="retry.emit()" />
        }
        @if (canRegenerate() && (m.status === 'done' || m.status === 'stopped')) {
          <button mat-button type="button" class="again" (click)="regenerate.emit()">
            <mat-icon aria-hidden="true">refresh</mat-icon>Regenerate
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      min-inline-size: 0;
    }
    :host(.user) {
      justify-content: flex-end;
    }
    .bubble {
      margin: 0;
      max-inline-size: 85%;
      padding: var(--ct-space-2) var(--ct-space-3);
      border-radius: var(--ct-radius-lg);
      border-end-end-radius: var(--ct-radius-sm);
      background: var(--ct-color-primary-soft);
      color: var(--ct-color-on-primary-soft);
      font: var(--ct-font-body);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .answer {
      display: grid;
      gap: var(--ct-space-2);
      inline-size: 100%;
      min-inline-size: 0;
      font: var(--ct-font-body);
    }
    .text {
      min-inline-size: 0;
      overflow-wrap: anywhere;
      overflow-x: auto;
    }
    .work summary {
      cursor: pointer;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
    .work ul {
      display: grid;
      gap: var(--ct-space-1);
      margin: var(--ct-space-1) 0 0;
      padding: 0;
      list-style: none;
    }
    .work li {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ct-space-1) var(--ct-space-2);
      align-items: center;
      font: var(--ct-font-meta);
    }
    .work mat-icon {
      font-size: 16px;
      inline-size: 16px;
      block-size: 16px;
      color: var(--ct-color-success);
    }
    .work li.failed mat-icon {
      color: var(--ct-color-danger);
    }
    .meta {
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
    .working {
      display: flex;
      gap: var(--ct-space-2);
      align-items: center;
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
    .dots {
      display: inline-flex;
      gap: 3px;
    }
    .dots i {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: var(--ct-color-primary);
      animation: pulse 1s var(--ct-ease) infinite alternate;
    }
    .dots i:nth-child(2) {
      animation-delay: 0.2s;
    }
    .dots i:nth-child(3) {
      animation-delay: 0.4s;
    }
    @keyframes pulse {
      from {
        opacity: 0.25;
      }
      to {
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .dots i {
        animation: none;
      }
    }
    .again {
      justify-self: start;
    }
  `,
})
export class AssistantMessageView {
  readonly message = input.required<ChatMessage>();
  readonly canRegenerate = input(false);

  readonly retry = output<void>();
  readonly regenerate = output<void>();

  protected readonly html = computed(() => {
    const m = this.message();
    return m.role === 'assistant' && m.text ? renderAnswer(m.text) : '';
  });

  protected readonly toolLabel = toolName;
  protected readonly toolState = toolStateText;

  protected toolIcon(state: string): string {
    return state === 'running' ? 'pending' : state === 'ok' ? 'check_circle' : 'error';
  }
}
