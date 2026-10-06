import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  type OnDestroy,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { toAssistantError } from '../../core/api/assistant.api';
import { UNAUTHENTICATED } from '../../core/api/assistant.types';
import { SessionStore } from '../../core/auth/session.store';
import { AssistantComposer, DEFAULT_MAX_CHARS } from './assistant-composer';
import { AssistantContextService } from './assistant-context.service';
import { announcementOf, isOpenPrompt, suggestedPrompts } from './assistant-copy';
import { AssistantLinks } from './assistant-links';
import { AssistantMessageView } from './assistant-message';
import { AssistantSessions } from './assistant-sessions';
import { AssistantStore } from './assistant.store';
import { AssistantErrorNote } from './blocks/error-note';

export const DISCLOSURE =
  'Your questions and the content the assistant reads are sent to Azure OpenAI.';

@Component({
  selector: 'app-assistant-panel',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    AssistantComposer,
    AssistantErrorNote,
    AssistantLinks,
    AssistantMessageView,
    AssistantSessions,
  ],
  host: {
    role: 'region',
    'aria-labelledby': 'assistant-panel-title',
    '(keydown.escape)': 'onEscape($event)',
  },
  template: `
    <header class="head">
      <h2 id="assistant-panel-title" #heading tabindex="-1">
        <mat-icon aria-hidden="true">smart_toy</mat-icon>Assistant
      </h2>
      <button
        mat-icon-button
        type="button"
        aria-label="Conversations"
        matTooltip="Conversations"
        [attr.aria-pressed]="view() === 'sessions'"
        (click)="toggleSessions()"
      >
        <mat-icon>history</mat-icon>
      </button>
      <button
        mat-icon-button
        type="button"
        aria-label="New chat"
        matTooltip="New chat"
        (click)="newChat()"
      >
        <mat-icon>add</mat-icon>
      </button>
      <button
        mat-icon-button
        type="button"
        aria-label="Close assistant"
        matTooltip="Close assistant"
        (click)="closePanel()"
      >
        <mat-icon>close</mat-icon>
      </button>
    </header>

    <div class="cdk-visually-hidden" aria-live="polite" aria-atomic="true">
      {{ announcement() }}
    </div>

    @if (view() === 'sessions') {
      <app-assistant-sessions class="scroll" (done)="backToChat()" />
    } @else if (statusFailure()) {
      <div class="state">
        <p role="alert">{{ statusFailure() }}</p>
        <button mat-stroked-button type="button" (click)="loadStatus()">Try again</button>
      </div>
    } @else if (!store.status()) {
      <p class="state meta" role="status">Loading…</p>
    } @else if (notConfigured()) {
      <div class="state">
        <mat-icon class="big" aria-hidden="true">smart_toy</mat-icon>
        <p class="lead">AI isn't set up yet</p>
        <p class="meta">An admin can set it up. Everything else works as usual.</p>
      </div>
    } @else {
      <div class="scroll messages" #list appAssistantLinks (navigated)="navigated.emit($event)">
        @if (!store.messages().length) {
          <div class="empty">
            <p class="lead">How can I help?</p>
            @if (prompts().length) {
              <ul class="prompts" aria-label="Suggestions">
                @for (prompt of prompts(); track prompt) {
                  <li>
                    <button mat-stroked-button type="button" (click)="usePrompt(prompt)">
                      {{ prompt }}
                    </button>
                  </li>
                }
              </ul>
            }
            <p class="meta disclosure">
              <mat-icon aria-hidden="true">info</mat-icon>{{ disclosure }}
            </p>
          </div>
        }
        @for (m of store.messages(); track m.key; let i = $index) {
          <app-assistant-message
            [message]="m"
            [canRegenerate]="i === lastIndex() && canRegenerate()"
            (retry)="retry()"
            (regenerate)="regenerate()"
          />
        }
      </div>
      <div class="foot">
        @if (store.refusal(); as refusal) {
          <app-assistant-error-note [error]="refusal" (retry)="retry()" />
        }
        <app-assistant-composer
          [maxChars]="maxChars()"
          [streaming]="store.streaming()"
          (send)="send($event)"
          (stop)="store.stop()"
        />
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      inline-size: 100%;
      block-size: 100%;
      min-inline-size: 0;
      background: var(--ct-color-surface);
      color: var(--ct-color-text);
      font: var(--ct-font-body);
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--ct-space-1);
      padding: var(--ct-space-2) var(--ct-space-2) var(--ct-space-2) var(--ct-space-4);
      border-block-end: 1px solid var(--ct-color-border);
    }
    h2 {
      display: flex;
      flex: 1;
      gap: var(--ct-space-2);
      align-items: center;
      margin: 0;
      min-inline-size: 0;
      font: var(--ct-font-section);
    }
    h2:focus-visible {
      outline: var(--ct-focus-width) solid var(--ct-color-focus);
      outline-offset: var(--ct-focus-offset);
      border-radius: var(--ct-radius-sm);
    }
    h2 mat-icon {
      color: var(--ct-color-primary);
    }
    .scroll {
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      overflow-x: hidden;
      padding: var(--ct-space-4);
    }
    .messages {
      display: flex;
      flex-direction: column;
      gap: var(--ct-space-4);
      overscroll-behavior: contain;
    }
    .state {
      display: grid;
      gap: var(--ct-space-2);
      justify-items: center;
      margin: 0;
      padding: var(--ct-space-8) var(--ct-space-4);
      text-align: center;
    }
    .big {
      font-size: 40px;
      inline-size: 40px;
      block-size: 40px;
      color: var(--ct-color-primary);
    }
    .lead {
      margin: 0;
      font: var(--ct-font-section);
    }
    .meta {
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
    .empty {
      display: grid;
      gap: var(--ct-space-3);
    }
    .prompts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ct-space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .prompts button {
      max-inline-size: 100%;
      white-space: normal;
      text-align: start;
      block-size: auto;
      min-block-size: 36px;
    }
    .disclosure {
      display: flex;
      gap: var(--ct-space-1);
      align-items: flex-start;
    }
    .disclosure mat-icon {
      flex: none;
      font-size: 16px;
      inline-size: 16px;
      block-size: 16px;
    }
    .foot {
      display: grid;
      gap: var(--ct-space-2);
      padding: var(--ct-space-2) var(--ct-space-4) var(--ct-space-4);
      border-block-start: 1px solid var(--ct-color-border);
    }
  `,
})
export class AssistantPanel implements OnDestroy {
  readonly closed = output<void>();
  readonly navigated = output<string>();

  protected readonly store = inject(AssistantStore);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly context = inject(AssistantContextService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly opener: HTMLElement | null = openerOf(document.activeElement);

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly composer = viewChild(AssistantComposer);
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly disclosure = DISCLOSURE;
  protected readonly view = signal<'chat' | 'sessions'>('chat');
  protected readonly statusFailure = signal<string | null>(null);
  protected readonly announcement = signal('');

  protected readonly notConfigured = computed(() => this.store.status()?.enabled === false);
  protected readonly maxChars = computed(
    () => this.store.status()?.maxMessageChars ?? DEFAULT_MAX_CHARS,
  );
  protected readonly prompts = computed(() =>
    suggestedPrompts(this.context.context().page, this.session.isAdmin()),
  );
  protected readonly lastIndex = computed(() => this.store.messages().length - 1);
  protected readonly canRegenerate = computed(
    () => !this.store.streaming() && this.store.sessionId() !== null,
  );

  private readonly unauthenticated = computed(() => {
    const messages = this.store.messages();
    const last = messages[messages.length - 1];
    return last?.error?.code === UNAUTHENTICATED || this.store.refusal()?.code === UNAUTHENTICATED;
  });

  private readonly streamed = new Set<string>();
  private leaving = false;
  private destroyed = false;

  constructor() {
    void this.loadStatus();
    afterNextRender(() => this.focusStart());

    effect(() => {
      const messages = this.store.messages();
      for (const m of messages) {
        if (m.role === 'assistant' && m.status === 'streaming') this.streamed.add(m.key);
      }
      const last = messages[messages.length - 1];
      if (
        last?.role === 'assistant' &&
        last.status !== 'streaming' &&
        this.streamed.has(last.key)
      ) {
        this.streamed.delete(last.key);
        const text = announcementOf(last);
        untracked(() => this.announcement.set(text));
      }
    });

    effect(() => {
      this.store.messages();
      const list = untracked(() => this.list())?.nativeElement;
      if (!list) return;
      const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
      if (nearBottom) {
        afterNextRender(() => (list.scrollTop = list.scrollHeight), { injector: this.injector });
      }
    });

    effect(() => {
      const signedIn = this.session.isSignedIn();
      const ended = this.unauthenticated();
      if (!signedIn || ended) untracked(() => this.toSignIn());
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    const active = document.activeElement;
    if (!active || active === document.body || this.host.nativeElement.contains(active)) {
      this.restoreFocus();
    }
  }

  async loadStatus(): Promise<void> {
    this.statusFailure.set(null);
    try {
      await this.store.loadStatus();
      if (this.destroyed) return;
      afterNextRender(
        () => {
          if (document.activeElement === this.heading().nativeElement) this.focusStart();
        },
        { injector: this.injector },
      );
    } catch (error) {
      if (!this.destroyed && !this.store.status()) {
        this.statusFailure.set(toAssistantError(error).message);
      }
    }
  }

  closePanel(): void {
    this.restoreFocus();
    this.closed.emit();
  }

  protected onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    event.preventDefault();
    this.closePanel();
  }

  protected toggleSessions(): void {
    this.view.update((v) => (v === 'sessions' ? 'chat' : 'sessions'));
  }

  protected backToChat(): void {
    this.view.set('chat');
    if (this.destroyed) return;
    afterNextRender(() => this.focusStart(), { injector: this.injector });
  }

  protected newChat(): void {
    this.store.newChat();
    this.backToChat();
  }

  protected send(text: string): void {
    void this.store.send(text);
  }

  protected retry(): void {
    void this.store.retry();
  }

  protected regenerate(): void {
    void this.store.regenerate();
  }

  protected usePrompt(prompt: string): void {
    if (isOpenPrompt(prompt)) this.composer()?.fill(prompt.replace(/…$/, ''));
    else this.send(prompt);
  }

  private focusStart(): void {
    const composer = this.composer();
    if (composer) composer.focus();
    else this.heading().nativeElement.focus();
  }

  private restoreFocus(): void {
    if (this.opener?.isConnected) this.opener.focus();
  }

  private toSignIn(): void {
    if (this.leaving) return;
    this.leaving = true;
    const url = this.router.url.split('#')[0];
    if (!url.startsWith('/sign-in') && !this.router.currentNavigation()) {
      const returnUrl = url && url !== '/' ? url : undefined;
      void this.router.navigate(['/sign-in'], { queryParams: returnUrl ? { returnUrl } : {} });
    }
    this.closed.emit();
  }
}

function openerOf(element: Element | null): HTMLElement | null {
  return element instanceof HTMLElement && element !== document.body ? element : null;
}
