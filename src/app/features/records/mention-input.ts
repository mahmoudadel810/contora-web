import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { CommentsApi } from '../../core/api/comments.api';
import { SessionStore } from '../../core/auth/session.store';
import type { MentionCandidate } from '../../core/models';
import {
  activeMention,
  MAX_COMMENT_BODY,
  presentPicks,
  sameNameAsOtherPick,
  toCommentBody,
  unlinkPick,
  type MentionPick,
  type MentionTrigger,
} from './mentions';

export const MENTION_DEBOUNCE_MS = 150;
const MAX_SUGGESTIONS = 20;
const SAME_NAME = 'Two people share this name — mention one at a time.';

type ListState = 'loading' | 'error' | 'empty' | 'results';

let nextId = 0;

@Component({
  selector: 'app-mention-input',
  imports: [MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule],
  template: `
    <mat-form-field appearance="outline" class="field">
      <mat-label>{{ label() }}</mat-label>
      <textarea
        #box
        matInput
        rows="3"
        [attr.maxlength]="maxLength"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        [attr.aria-controls]="listShown() ? listId : null"
        [attr.aria-activedescendant]="activeOptionId()"
        (input)="onInput()"
        (keydown)="onKeydown($event)"
        (keyup)="onKeyup($event)"
        (click)="sync()"
        (blur)="onBlur($event)"
      ></textarea>
    </mat-form-field>
    @if (open()) {
      <div #popup class="popup" (mousedown)="$event.preventDefault()">
        @switch (state()) {
          @case ('loading') {
            <div class="row status">Searching people…</div>
          }
          @case ('error') {
            <div class="row status">
              <span class="grow">Couldn't load people.</span>
              <button mat-button type="button" (click)="retry()">Retry</button>
            </div>
          }
          @case ('empty') {
            <div class="row status">No one with access matches</div>
          }
          @default {
            <ul role="listbox" class="options" [id]="listId" aria-label="People to mention">
              @for (person of candidates(); track person.id; let i = $index) {
                <li
                  role="option"
                  class="row"
                  tabindex="-1"
                  [id]="optionId(i)"
                  [attr.aria-selected]="i === active()"
                  (mousedown)="choose($event, person)"
                >
                  <span class="grow name">{{ person.displayName }}</span>
                  @if (person.collaborator) {
                    <span class="meta"
                      ><span class="cdk-visually-hidden">, </span>Collaborator</span
                    >
                  }
                </li>
              }
            </ul>
          }
        }
      </div>
    }
    <div class="cdk-visually-hidden" role="status">{{ announcement() }}</div>
    @if (notice()) {
      <p class="notice">{{ notice() }}</p>
    }
    @if (picks().length > 0) {
      <ul class="picks" aria-label="People who will be notified">
        @for (pick of picks(); track pick.id) {
          <li class="pick">
            <span>Will notify: {{ pick.displayName }}</span>
            <button
              type="button"
              class="remove"
              [attr.aria-label]="'Do not notify ' + pick.displayName"
              (click)="removePick(pick.id)"
            >
              <mat-icon aria-hidden="true">close</mat-icon>
            </button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .field {
      width: 100%;
    }
    .popup {
      box-sizing: border-box;
      width: 100%;
      max-height: 40vh;
      overflow-x: hidden;
      overflow-y: auto;
      margin: -12px 0 var(--ct-space-3);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface-raised);
      color: var(--ct-color-text);
      box-shadow: var(--ct-elevation-2);
    }
    .options {
      list-style: none;
      margin: 0;
      padding: var(--ct-space-1) 0;
    }
    .row {
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: var(--ct-space-2);
      min-height: 44px;
      padding: var(--ct-space-1) var(--ct-space-3);
      font: var(--ct-font-body);
      overflow-wrap: anywhere;
    }
    .status {
      color: var(--ct-color-text-secondary);
    }
    [role='option'] {
      cursor: pointer;
    }
    [role='option']:hover {
      background: var(--ct-color-surface-hover);
    }
    [role='option'][aria-selected='true'] {
      background: var(--ct-color-surface-selected);
      box-shadow: inset 3px 0 0 var(--ct-color-primary);
    }
    .grow {
      flex: 1;
      min-width: 0;
    }
    .name {
      font: var(--ct-font-body-strong);
    }
    .meta {
      flex: 0 0 auto;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
    .notice {
      margin: calc(-1 * var(--ct-space-2)) 0 var(--ct-space-2);
      font: var(--ct-font-meta);
      color: var(--ct-color-warning);
    }
    .picks {
      list-style: none;
      display: flex;
      flex-wrap: wrap;
      gap: var(--ct-space-2);
      margin: 0 0 var(--ct-space-3);
      padding: 0;
    }
    .pick {
      display: inline-flex;
      align-items: center;
      gap: var(--ct-space-1);
      max-width: 100%;
      min-width: 0;
      padding-inline-start: var(--ct-space-3);
      border-radius: var(--ct-radius-pill);
      background: var(--ct-color-primary-soft);
      color: var(--ct-color-on-primary-soft);
      font: var(--ct-font-meta);
      overflow-wrap: anywhere;
    }
    .remove {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      width: 32px;
      height: 32px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: inherit;
      cursor: pointer;
    }
    .remove:hover {
      background: var(--ct-color-surface-hover);
    }
    .remove:focus-visible {
      outline: var(--ct-focus-width) solid var(--ct-color-focus);
      outline-offset: 0;
    }
    .remove mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
  `,
})
export class MentionInput {
  readonly recordId = input.required<string>();
  readonly label = input('Add a comment');
  readonly changed = output<void>();

  private readonly api = inject(CommentsApi);
  private readonly session = inject(SessionStore);
  private readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');
  private readonly popup = viewChild<ElementRef<HTMLElement>>('popup');

  readonly text = signal('');
  readonly picks = signal<MentionPick[]>([]);
  readonly blank = computed(() => this.text().trim() === '');

  protected readonly maxLength = MAX_COMMENT_BODY;
  protected readonly listId = `mention-list-${nextId++}`;
  protected readonly open = signal(false);
  protected readonly state = signal<ListState>('loading');
  protected readonly candidates = signal<MentionCandidate[]>([]);
  protected readonly active = signal(0);
  protected readonly announcement = signal('');
  protected readonly notice = signal<string | null>(null);
  protected readonly listShown = computed(
    () => this.open() && this.state() === 'results' && this.candidates().length > 0,
  );
  protected readonly activeOptionId = computed(() =>
    this.listShown() ? this.optionId(this.active()) : null,
  );

  private readonly trigger = signal<MentionTrigger | null>(null);
  private dismissedAt: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sequence = 0;
  private readonly cache = new Map<string, MentionCandidate[]>();

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  serialize(): { body: string; mentioned: MentionPick[] } {
    return toCommentBody(this.text().trim(), this.picks());
  }

  clear(): void {
    this.box().nativeElement.value = '';
    this.text.set('');
    this.picks.set([]);
    this.notice.set(null);
    this.close();
  }

  removePick(id: string): void {
    const box = this.box().nativeElement;
    const caret = box.selectionStart ?? box.value.length;
    const { text, removed } = unlinkPick(box.value, this.picks(), id);
    if (removed.length > 0) {
      box.value = text;
      const position = caret - removed.filter((at) => at < caret).length;
      box.setSelectionRange(position, position);
      this.text.set(text);
    }
    this.picks.update((picks) => picks.filter((pick) => pick.id !== id));
    this.notice.set(null);
    this.changed.emit();
  }

  protected optionId(index: number): string {
    return `${this.listId}-option-${index}`;
  }

  protected onInput(): void {
    this.text.set(this.box().nativeElement.value);
    this.notice.set(null);
    this.prune();
    this.sync();
    this.changed.emit();
  }

  protected sync(): void {
    const box = this.box().nativeElement;
    const caret = box.selectionStart ?? box.value.length;
    const found =
      box.selectionStart === box.selectionEnd
        ? activeMention(box.value, caret, this.picks())
        : null;
    if (!found) this.dismissedAt = null;
    if (!found || found.start === this.dismissedAt) {
      this.close();
      return;
    }
    const previous = this.trigger();
    const same = this.open() && previous?.start === found.start && previous.query === found.query;
    this.trigger.set(found);
    this.open.set(true);
    if (!same) this.search(found.query.trim());
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Backspace' && this.removePickBeforeCaret()) {
      event.preventDefault();
      return;
    }
    if (!this.open()) return;
    const count = this.listShown() ? this.candidates().length : 0;
    switch (event.key) {
      case 'ArrowDown':
        if (count === 0) return;
        event.preventDefault();
        this.active.update((i) => (i + 1) % count);
        return;
      case 'ArrowUp':
        if (count === 0) return;
        event.preventDefault();
        this.active.update((i) => (i - 1 + count) % count);
        return;
      case 'Enter':
      case 'Tab': {
        if (count === 0 || event.shiftKey) return;
        const person = this.candidates()[this.active()];
        if (!person) return;
        event.preventDefault();
        this.pick(person);
        return;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.dismissedAt = this.trigger()?.start ?? null;
        this.close();
        return;
    }
  }

  protected onKeyup(event: KeyboardEvent): void {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
      this.sync();
    }
  }

  protected onBlur(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && this.popup()?.nativeElement.contains(next)) return;
    this.close();
  }

  protected choose(event: MouseEvent, person: MentionCandidate): void {
    event.preventDefault();
    this.pick(person);
  }

  protected retry(): void {
    const trigger = this.trigger();
    if (!trigger) return;
    this.search(trigger.query.trim());
    this.box().nativeElement.focus();
  }

  private pick(person: MentionCandidate): void {
    const trigger = this.trigger();
    if (!trigger) return;
    if (sameNameAsOtherPick(person, this.picks())) {
      this.close();
      this.notice.set(SAME_NAME);
      this.announcement.set(SAME_NAME);
      return;
    }
    this.notice.set(null);
    const box = this.box().nativeElement;
    const caret = box.selectionStart ?? box.value.length;
    const after = box.value.slice(caret);
    const label = `@${person.displayName}`;
    const insert = after.startsWith(' ') ? label : `${label} `;
    box.value = box.value.slice(0, trigger.start) + insert + after;
    const position = trigger.start + insert.length + (after.startsWith(' ') ? 1 : 0);
    box.setSelectionRange(position, position);
    this.text.set(box.value);
    this.picks.update((picks) =>
      picks.some((p) => p.id === person.id)
        ? picks
        : [...picks, { id: person.id, displayName: person.displayName }],
    );
    this.close();
    this.announcement.set(`${person.displayName} will be notified`);
    this.changed.emit();
  }

  private removePickBeforeCaret(): boolean {
    const box = this.box().nativeElement;
    if (box.selectionStart === null || box.selectionStart !== box.selectionEnd) return false;
    const caret = box.selectionStart;
    const pick = this.picks().find((p) => {
      const label = `@${p.displayName}`;
      return caret >= label.length && box.value.slice(caret - label.length, caret) === label;
    });
    if (!pick) return false;
    const start = caret - pick.displayName.length - 1;
    box.value = box.value.slice(0, start) + box.value.slice(caret);
    box.setSelectionRange(start, start);
    this.text.set(box.value);
    this.prune();
    this.close();
    this.changed.emit();
    return true;
  }

  private prune(): void {
    const picks = this.picks();
    if (picks.length === 0) return;
    const present = presentPicks(this.text(), picks);
    if (present.length !== picks.length) this.picks.set(present);
  }

  private search(query: string): void {
    clearTimeout(this.timer);
    const sequence = ++this.sequence;
    const key = [this.session.user()?.id ?? '', this.recordId(), query.toLowerCase()].join(
      '\u0000',
    );
    const cached = this.cache.get(key);
    if (cached) {
      this.show(cached);
      return;
    }
    this.state.set('loading');
    this.candidates.set([]);
    this.timer = setTimeout(() => void this.fetch(query, key, sequence), MENTION_DEBOUNCE_MS);
  }

  private async fetch(query: string, key: string, sequence: number): Promise<void> {
    try {
      const answer = await this.api.mentionable(this.recordId(), query);
      if (sequence !== this.sequence) return;
      const items = Array.isArray(answer?.items) ? answer.items.slice(0, MAX_SUGGESTIONS) : [];
      this.cache.set(key, items);
      this.show(items);
    } catch {
      if (sequence !== this.sequence) return;
      this.state.set('error');
      this.announcement.set("Couldn't load people");
    }
  }

  private show(items: MentionCandidate[]): void {
    this.candidates.set(items);
    this.active.set(0);
    this.state.set(items.length > 0 ? 'results' : 'empty');
    this.announcement.set(
      items.length === 0
        ? 'No one with access matches'
        : `${items.length} suggestion${items.length === 1 ? '' : 's'}`,
    );
  }

  private close(): void {
    clearTimeout(this.timer);
    this.sequence++;
    this.open.set(false);
    this.trigger.set(null);
  }
}
