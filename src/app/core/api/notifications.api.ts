import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import {
  MatSnackBar,
  type MatSnackBarRef,
  type TextOnlySnackBar,
} from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { filter, map, Subject, type Observable } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { SessionStore } from '../auth/session.store';
import { ApiService } from './api.service';
import { SseParser, type SseFrame } from './sse-parser';

export type NotificationKind =
  | 'COMMENT_ON_RECORD'
  | 'NEW_VERSION_OF_FAVORITE'
  | 'CHECKOUT_FORCE_RELEASED'
  | 'ROLE_CHANGED'
  | 'MENTION';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  recordId: string | null;
  commentId?: string | null;
  actor: { id: string; displayName: string };
  read: boolean;
  createdAt: string;
}

export function notificationLink(
  n: AppNotification,
): { commands: string[]; queryParams?: { comment: string } } | null {
  if (!n.recordId) return null;
  return n.commentId
    ? { commands: ['/records', n.recordId], queryParams: { comment: n.commentId } }
    : { commands: ['/records', n.recordId] };
}

export const NOTIFICATION_STREAM_URL = '/api/v1/notifications/stream';

export const STREAM_FETCH = new InjectionToken<typeof fetch>('STREAM_FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => fetch(input, init),
});

export const STREAM_MIN_DELAY_MS = 1_000;
export const STREAM_MAX_DELAY_MS = 30_000;
export const STREAM_STABLE_MS = 30_000;
export const STREAM_IDLE_MS = 60_000;

export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(STREAM_MAX_DELAY_MS, STREAM_MIN_DELAY_MS * 2 ** Math.max(0, attempt));
  const spread = base * (0.75 + random() * 0.5);
  return Math.round(Math.min(STREAM_MAX_DELAY_MS, Math.max(STREAM_MIN_DELAY_MS, spread)));
}

export interface StreamEvent {
  event: string;
  data: unknown;
}

type Attempt = 'closed' | 'unauthorized' | 'failed';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function unreadOf(data: unknown): number | null {
  const unread = isObject(data) ? data['unread'] : undefined;
  return typeof unread === 'number' && Number.isFinite(unread) && unread >= 0 ? unread : null;
}

function notificationOf(data: unknown): AppNotification | null {
  const item = isObject(data) ? data['item'] : undefined;
  return isObject(item) &&
    typeof item['id'] === 'string' &&
    typeof item['kind'] === 'string' &&
    typeof item['title'] === 'string'
    ? (item as unknown as AppNotification)
    : null;
}

function parseData(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

export interface NotificationList {
  items: AppNotification[];
  unread: number;
}

interface Inbox extends NotificationList {
  owner: string;
}

@Injectable({ providedIn: 'root' })
export class NotificationsStore {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionStore);
  private readonly inbox = signal<Inbox | null>(null);
  private readonly mine = computed(() => {
    const inbox = this.inbox();
    return inbox && inbox.owner === this.owner() ? inbox : null;
  });
  readonly items = computed(() => this.mine()?.items ?? []);
  readonly unread = computed(() => this.mine()?.unread ?? 0);

  private readonly injector = inject(Injector);
  private readonly fetchStream = inject(STREAM_FETCH);
  private readonly live = signal(false);
  private readonly userId = computed(() => this.session.user()?.id ?? null);
  private readonly open = signal(false);
  readonly connected = this.open.asReadonly();
  private readonly bus = new Subject<StreamEvent>();
  private stream: AbortController | null = null;
  private streamFor: string | null = null;
  private readonly generation = computed(() => {
    this.session.user();
    return this.session.generation;
  });
  private countVersion = 0;
  private toastRef: MatSnackBarRef<TextOnlySnackBar> | null = null;

  constructor() {
    effect(() => {
      const userId = this.userId();
      const live = this.live();
      this.generation();
      untracked(() => this.follow(live ? userId : null));
    });
  }

  startLive(): void {
    this.live.set(true);
  }

  stopLive(): void {
    this.live.set(false);
  }

  events(name: string): Observable<unknown> {
    return this.bus.pipe(
      filter((event) => event.event === name),
      map((event) => event.data),
    );
  }

  async refresh(unreadOnly = false): Promise<void> {
    const owner = this.owner();
    const list = await this.api.get<NotificationList>(
      '/notifications',
      unreadOnly ? { unread: 'true' } : undefined,
    );
    this.countVersion++;
    this.inbox.set({ owner, items: list.items, unread: list.unread });
  }

  async refreshCount(): Promise<void> {
    const owner = this.owner();
    const { unread } = await this.api.get<{ unread: number }>('/notifications/unread-count');
    this.countVersion++;
    this.inbox.update((inbox) =>
      inbox?.owner === owner ? { ...inbox, unread } : { owner, items: [], unread },
    );
  }

  async markRead(item: AppNotification): Promise<void> {
    if (item.read) return;
    const version = this.countVersion;
    await this.api.post<void>(`/notifications/${item.id}/read`);
    const counted = this.countVersion !== version;
    this.change((inbox) => {
      const alreadyRead = inbox.items.some((n) => n.id === item.id && n.read);
      return {
        ...inbox,
        items: inbox.items.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
        unread: counted || alreadyRead ? inbox.unread : Math.max(0, inbox.unread - 1),
      };
    });
  }

  async markAllRead(): Promise<void> {
    await this.api.post<void>('/notifications/read-all');
    this.change((inbox) => ({
      ...inbox,
      items: inbox.items.map((n) => ({ ...n, read: true })),
      unread: 0,
    }));
  }

  private owner(): string {
    return this.session.user()?.id ?? '';
  }

  private follow(owner: string | null): void {
    if (owner && this.stream && this.streamFor === `${owner}:${this.session.generation}`) return;
    this.restart(owner);
  }

  private restart(owner: string | null): void {
    this.stream?.abort();
    this.stream = null;
    this.streamFor = null;
    this.open.set(false);
    this.toastRef?.dismiss();
    this.toastRef = null;
    if (!owner) return;
    const controller = new AbortController();
    const generation = this.session.generation;
    this.stream = controller;
    this.streamFor = `${owner}:${generation}`;
    void this.run(owner, generation, controller);
  }

  private async run(owner: string, generation: number, controller: AbortController): Promise<void> {
    const current = () => !controller.signal.aborted && this.session.generation === generation;
    let attempt = 0;
    let refreshed = false;
    try {
      while (current()) {
        let openedAt = null as number | null;
        const outcome = await this.connect(owner, current, controller.signal, () => {
          openedAt = Date.now();
          refreshed = false;
        }).catch((): Attempt => 'failed');
        if (this.stream === controller) this.open.set(false);
        if (!current()) break;
        if (openedAt !== null && Date.now() - openedAt >= STREAM_STABLE_MS) attempt = 0;
        if (outcome === 'unauthorized' && !refreshed) {
          refreshed = true;
          if (!(await this.injector.get(AuthService).refresh())) return;
          continue;
        }
        await pause(reconnectDelay(attempt++), controller.signal);
      }
    } finally {
      if (this.stream === controller) this.open.set(false);
    }
    if (!controller.signal.aborted && this.stream === controller) {
      this.restart(this.live() ? this.userId() : null);
    }
  }

  private async connect(
    owner: string,
    current: () => boolean,
    signal: AbortSignal,
    opened: () => void,
  ): Promise<Attempt> {
    const token = this.session.accessToken();
    if (!token) return 'unauthorized';
    const attempt = new AbortController();
    const stop = () => attempt.abort();
    signal.addEventListener('abort', stop, { once: true });
    let idle = setTimeout(stop, STREAM_IDLE_MS);
    const alive = () => {
      clearTimeout(idle);
      idle = setTimeout(stop, STREAM_IDLE_MS);
    };
    try {
      const response = await this.fetchStream(NOTIFICATION_STREAM_URL, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        cache: 'no-store',
        signal: attempt.signal,
      });
      if (response.status === 401) return 'unauthorized';
      if (!response.ok || !response.body) return 'failed';
      opened();
      alive();
      if (current()) this.open.set(true);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = new SseParser();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done || !current()) break;
          alive();
          for (const frame of parser.push(decoder.decode(value, { stream: true }))) {
            if (!current()) break;
            this.dispatch(frame, owner);
          }
        }
      } finally {
        reader.cancel().catch(() => undefined);
      }
      return 'closed';
    } finally {
      clearTimeout(idle);
      signal.removeEventListener('abort', stop);
      attempt.abort();
    }
  }

  private dispatch(frame: SseFrame, owner: string): void {
    if (owner !== this.owner()) return;
    const data = parseData(frame.data);
    if (frame.event === 'replaced') {
      this.bus.next({ event: frame.event, data });
      this.live.set(false);
      this.restart(null);
      return;
    }
    if (frame.event === 'cleared') {
      const commentId = isObject(data) ? data['commentId'] : undefined;
      if (typeof commentId === 'string') {
        this.change((inbox) => ({
          ...inbox,
          items: inbox.items.map((n) => (n.commentId === commentId ? { ...n, body: '' } : n)),
        }));
      }
    } else if (frame.event === 'ready' || frame.event === 'unread') {
      const unread = unreadOf(data);
      if (unread !== null) {
        this.countVersion++;
        this.inbox.update((inbox) =>
          inbox?.owner === owner ? { ...inbox, unread } : { owner, items: [], unread },
        );
      }
    } else if (frame.event === 'notification') {
      const item = notificationOf(data);
      if (item) {
        const unread = unreadOf(data);
        if (unread !== null) this.countVersion++;
        this.inbox.update((inbox) => {
          const mine = inbox?.owner === owner ? inbox : { owner, items: [], unread: 0 };
          const known = mine.items.some((n) => n.id === item.id);
          return {
            ...mine,
            items: known ? mine.items : [item, ...mine.items],
            unread: unread ?? (known ? mine.unread : mine.unread + 1),
          };
        });
        if (item.kind === 'MENTION') this.toast(item, owner);
      }
    }
    this.bus.next({ event: frame.event, data });
  }

  private toast(item: AppNotification, owner: string): void {
    const ref = this.injector
      .get(MatSnackBar)
      .open(item.title, 'Open', { duration: 8000, politeness: 'polite' });
    this.toastRef = ref;
    ref.afterDismissed().subscribe(() => {
      if (this.toastRef === ref) this.toastRef = null;
    });
    ref.onAction().subscribe(() => {
      if (this.owner() !== owner) return;
      const latest = this.items().find((n) => n.id === item.id) ?? item;
      void this.markRead(latest).catch(() => undefined);
      const link = notificationLink(item);
      void this.injector
        .get(Router)
        .navigate(link?.commands ?? ['/notifications'], { queryParams: link?.queryParams });
    });
  }

  private change(apply: (inbox: Inbox) => Inbox): void {
    this.inbox.update((inbox) => (inbox && inbox.owner === this.owner() ? apply(inbox) : inbox));
  }
}
