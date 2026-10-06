import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { toApiError } from '../../core/api/api-error';
import { CommentsApi } from '../../core/api/comments.api';
import { SessionStore } from '../../core/auth/session.store';
import type { RecordCommentItem } from '../../core/models';
import { NotifyService } from '../../core/ui/notify.service';
import { RelativeTimePipe } from '../../core/ui/pipes';
import { CommentBody } from './comment-body';
import {
  MentionAccessDialog,
  type MentionAccessData,
  type MentionAccessResult,
} from './mention-access-dialog';
import { MentionInput } from './mention-input';
import { MAX_COMMENT_BODY, mentionAccessProblem, type MentionPick } from './mentions';

const HIGHLIGHT_MS = 4000;
const INLINE_CODES = new Set(['MENTION_SELF', 'MENTION_LIMIT_EXCEEDED', 'RATE_LIMITED']);

@Component({
  selector: 'app-comments-panel',
  imports: [MatButtonModule, MatIconModule, RelativeTimePipe, CommentBody, MentionInput],
  template: `
    <h2>Comments ({{ comments().length }})</h2>
    @if (comments().length === 0) {
      <p class="empty">No comments yet.</p>
    }
    @if (missing()) {
      <p class="failure" role="status">Comment not found</p>
    }
    <ul class="comments">
      @for (comment of comments(); track comment.id) {
        <li
          [id]="'comment-' + comment.id"
          tabindex="-1"
          [class.highlight]="highlighted() === comment.id"
        >
          <div class="meta">
            <strong>{{ comment.author.displayName }}</strong>
            <span class="muted">{{ comment.createdAt | relativeTime }}</span>
            <span class="spacer"></span>
            @if (canDelete(comment)) {
              <button mat-icon-button (click)="remove(comment)" aria-label="Delete comment">
                <mat-icon>delete</mat-icon>
              </button>
            }
          </div>
          <app-comment-body
            class="body"
            [body]="comment.body"
            [mentions]="comment.mentions ?? []"
          />
        </li>
      }
    </ul>
    <form (submit)="submit($event)" class="stack">
      <app-mention-input #composer [recordId]="recordId()" (changed)="problem.set(null)" />
      @if (problem()) {
        <p class="failure problem" role="alert">{{ problem() }}</p>
      }
      <div>
        <button mat-stroked-button type="submit" [disabled]="composer.blank() || busy()">
          <mat-icon>send</mat-icon> Post comment
        </button>
      </div>
    </form>
  `,
  styles: `
    .comments {
      list-style: none;
      padding: 0;
      margin: 0 0 12px;
      display: grid;
      gap: 8px;
    }
    .comments li {
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      padding: 4px 12px 8px;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .body {
      margin: 0;
      white-space: pre-wrap;
    }
    .comments li {
      scroll-margin-block: var(--ct-space-12);
      transition:
        background-color var(--ct-motion-base) var(--ct-ease),
        box-shadow var(--ct-motion-base) var(--ct-ease);
    }
    .comments li:focus {
      outline: none;
    }
    .comments li.highlight {
      background: var(--ct-color-primary-soft);
      box-shadow: 0 0 0 2px var(--ct-color-primary);
    }
    .problem {
      margin: -8px 0 var(--ct-space-2);
    }
    @media (prefers-reduced-motion: reduce) {
      .comments li {
        transition: none;
      }
    }
  `,
})
export class CommentsPanel {
  readonly recordId = input.required<string>();
  private readonly api = inject(CommentsApi);
  private readonly session = inject(SessionStore);
  private readonly notify = inject(NotifyService);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly composer = viewChild.required(MentionInput);
  protected readonly comments = signal<RecordCommentItem[]>([]);
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly highlighted = signal<string | null>(null);
  protected readonly missing = signal(false);
  private readonly loadedFor = signal<string | null>(null);
  private readonly target = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('comment'))),
    { initialValue: this.route.snapshot.queryParamMap.get('comment') },
  );
  private revealed: string | null = null;
  private retried: string | null = null;
  private highlightTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const id = this.recordId();
      this.comments.set([]);
      void this.load(id);
    });
    effect(() => {
      const target = this.target();
      const recordId = this.recordId();
      const loaded = this.loadedFor() === recordId;
      const comments = this.comments();
      untracked(() => this.reveal(target, recordId, loaded, comments));
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.highlightTimer));
  }

  protected canDelete(comment: RecordCommentItem): boolean {
    return this.session.isAdmin() || comment.author.id === this.session.user()?.id;
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;
    await this.post(this.recordId());
  }

  private async post(recordId: string): Promise<void> {
    const composer = this.composer();
    const text = composer.text();
    const { body, mentioned } = composer.serialize();
    if (!body) return;
    if (body.length > MAX_COMMENT_BODY) {
      this.problem.set(
        `This comment is too long: at most ${MAX_COMMENT_BODY} characters, mentions included.`,
      );
      return;
    }
    this.busy.set(true);
    this.problem.set(null);
    let again = false;
    try {
      await this.api.add(recordId, body);
      if (composer.text() === text) composer.clear();
      await this.load(recordId);
    } catch (error) {
      again = await this.explain(error, recordId, mentioned);
    } finally {
      this.busy.set(false);
    }
    if (again && recordId === this.recordId()) await this.post(recordId);
  }

  private async explain(
    error: unknown,
    recordId: string,
    mentioned: MentionPick[],
  ): Promise<boolean> {
    const refusal = mentionAccessProblem(error);
    if (refusal && refusal.mentions.length > 0) {
      const names = new Map(mentioned.map((pick) => [pick.id, pick.displayName]));
      const data: MentionAccessData = {
        recordId,
        canGrant: refusal.canGrant,
        people: refusal.mentions.map((m) => ({ ...m, name: names.get(m.id) ?? null })),
      };
      const ref = this.dialog.open<MentionAccessDialog, MentionAccessData, MentionAccessResult>(
        MentionAccessDialog,
        { data, width: '480px', maxWidth: 'calc(100vw - 32px)' },
      );
      const result = await firstValueFrom(ref.afterClosed());
      if (!result) return false;
      for (const id of result.removed) this.composer().removePick(id);
      return true;
    }
    const apiError = toApiError(error);
    if (INLINE_CODES.has(apiError.code) || apiError.status === 429) {
      this.problem.set(apiError.message);
      return false;
    }
    this.notify.error(error);
    return false;
  }

  private reveal(
    target: string | null,
    recordId: string,
    loaded: boolean,
    comments: RecordCommentItem[],
  ): void {
    if (!target) {
      this.revealed = null;
      this.retried = null;
      this.missing.set(false);
      return;
    }
    if (!loaded) {
      this.missing.set(false);
      return;
    }
    const key = `${recordId}:${target}`;
    if (this.revealed === key) return;
    const found = comments.some((comment) => comment.id === target);
    if (!found && this.retried !== key) {
      this.retried = key;
      this.missing.set(false);
      void this.load(recordId);
      return;
    }
    this.missing.set(!found);
    if (!found) return;
    this.revealed = key;
    this.highlighted.set(target);
    clearTimeout(this.highlightTimer);
    this.highlightTimer = setTimeout(() => this.highlighted.set(null), HIGHLIGHT_MS);
    afterNextRender(
      () => {
        const item = Array.from(
          this.host.nativeElement.querySelectorAll<HTMLElement>('.comments > li'),
        ).find((li) => li.id === `comment-${target}`);
        item?.scrollIntoView?.({ block: 'center' });
        item?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected async remove(comment: RecordCommentItem): Promise<void> {
    const recordId = this.recordId();
    try {
      await this.api.remove(recordId, comment.id);
      await this.load(recordId);
    } catch (error) {
      this.notify.error(error);
    }
  }

  private async load(recordId: string): Promise<void> {
    try {
      const comments = await this.api.list(recordId);
      if (recordId !== this.recordId()) return;
      this.comments.set(comments);
      this.loadedFor.set(recordId);
    } catch (error) {
      if (recordId !== this.recordId()) return;
      this.notify.error(error);
    }
  }
}
