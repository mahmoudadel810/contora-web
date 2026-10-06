import { Component, inject, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { toAssistantError } from '../../core/api/assistant.api';
import type { SessionSummary } from '../../core/api/assistant.types';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import { RelativeTimePipe } from '../../core/ui/pipes';
import { AssistantStore } from './assistant.store';

const MAX_TITLE = 80;

@Component({
  selector: 'app-assistant-sessions',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, RelativeTimePipe],
  template: `
    <div class="top">
      <h3>Conversations</h3>
      <button mat-stroked-button type="button" (click)="startNew()">
        <mat-icon aria-hidden="true">add</mat-icon>New chat
      </button>
    </div>
    @if (loading()) {
      <p class="meta" role="status">Loading conversations…</p>
    } @else if (failure()) {
      <p class="meta" role="alert">{{ failure() }}</p>
      <button mat-button type="button" (click)="load()">Try again</button>
    } @else if (!store.sessions().length) {
      <p class="meta">No conversations yet.</p>
    } @else {
      <ul aria-label="Conversations">
        @for (s of store.sessions(); track s.id) {
          <li [class.current]="s.id === store.sessionId()">
            <button
              type="button"
              class="open"
              [attr.aria-current]="s.id === store.sessionId() ? 'true' : null"
              (click)="open(s)"
            >
              <span class="name">{{ s.title }}</span>
              <span class="meta">
                {{ s.messageCount }} {{ s.messageCount === 1 ? 'message' : 'messages' }}
                @if (s.lastMessageAt) {
                  · {{ s.lastMessageAt | relativeTime }}
                }
              </span>
            </button>
            <button
              mat-icon-button
              type="button"
              [attr.aria-label]="'Rename ' + s.title"
              matTooltip="Rename"
              (click)="rename(s)"
            >
              <mat-icon>edit</mat-icon>
            </button>
            <button
              mat-icon-button
              type="button"
              [attr.aria-label]="'Delete ' + s.title"
              matTooltip="Delete"
              (click)="remove(s)"
            >
              <mat-icon>delete</mat-icon>
            </button>
          </li>
        }
      </ul>
      @if (store.sessionsTotal() > store.sessions().length) {
        <p class="meta">Showing the {{ store.sessions().length }} most recent.</p>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--ct-space-3);
      align-content: start;
      min-inline-size: 0;
    }
    .top {
      display: flex;
      gap: var(--ct-space-2);
      align-items: center;
      justify-content: space-between;
    }
    h3 {
      margin: 0;
      font: var(--ct-font-section);
    }
    ul {
      display: grid;
      gap: var(--ct-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      border-radius: var(--ct-radius-md);
      min-inline-size: 0;
    }
    li:hover {
      background: var(--ct-color-surface-hover);
    }
    li.current {
      background: var(--ct-color-surface-selected);
    }
    .open {
      display: grid;
      flex: 1;
      min-inline-size: 0;
      padding: var(--ct-space-2) var(--ct-space-3);
      border: 0;
      border-radius: var(--ct-radius-md);
      background: transparent;
      color: inherit;
      text-align: start;
      cursor: pointer;
    }
    .open:focus-visible {
      outline: var(--ct-focus-width) solid var(--ct-color-focus);
      outline-offset: calc(-1 * var(--ct-focus-width));
    }
    .name {
      font: var(--ct-font-body-strong);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .meta {
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
  `,
})
export class AssistantSessions {
  protected readonly store = inject(AssistantStore);
  private readonly dialogs = inject(Dialogs);
  private readonly notify = inject(NotifyService);

  readonly done = output<void>();

  protected readonly loading = signal(true);
  protected readonly failure = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failure.set(null);
    try {
      await this.store.loadSessions();
    } catch (error) {
      this.failure.set(toAssistantError(error).message);
    } finally {
      this.loading.set(false);
    }
  }

  protected startNew(): void {
    this.store.newChat();
    this.done.emit();
  }

  protected async open(session: SessionSummary): Promise<void> {
    this.done.emit();
    try {
      await this.store.open(session.id);
    } catch (error) {
      this.notify.error(toAssistantError(error).message);
    }
  }

  protected async rename(session: SessionSummary): Promise<void> {
    const title = await this.dialogs.prompt({
      title: 'Rename conversation',
      label: 'Title',
      value: session.title,
      confirmLabel: 'Rename',
      maxLength: MAX_TITLE,
    });
    if (!title || title === session.title) return;
    try {
      await this.store.rename(session.id, title);
    } catch (error) {
      this.notify.error(toAssistantError(error).message);
    }
  }

  protected async remove(session: SessionSummary): Promise<void> {
    const sure = await this.dialogs.confirm({
      title: 'Delete this conversation?',
      message: `"${session.title}" and its messages are deleted. Suggestions in it that are still waiting are cancelled.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!sure) return;
    try {
      await this.store.remove(session.id);
      this.notify.success('Conversation deleted');
    } catch (error) {
      this.notify.error(toAssistantError(error).message);
    }
  }
}
