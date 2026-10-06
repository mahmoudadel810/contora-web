import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { SessionStore } from '../auth/session.store';
import type { Session } from '../models';
import {
  NOTIFICATION_STREAM_URL,
  NotificationsStore,
  reconnectDelay,
  STREAM_FETCH,
  type AppNotification,
} from './notifications.api';

const sessionFor = (id: string, accessToken = `token-${id}`): Session => ({
  user: {
    id,
    email: `${id}@x.io`,
    displayName: id,
    role: 'member',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'T', slug: 't' },
  accessToken,
  expiresIn: 900,
});

const item = (
  id: string,
  kind: AppNotification['kind'] = 'COMMENT_ON_RECORD',
): AppNotification => ({
  id,
  kind,
  title: kind === 'MENTION' ? 'Alice Admin mentioned you on "Invoice"' : `Note ${id}`,
  body: '',
  recordId: 'r1',
  commentId: 'c1',
  actor: { id: 'alice', displayName: 'Alice Admin' },
  read: false,
  createdAt: '2026-01-01T00:00:00.000Z',
});

class FakeStream {
  private readonly queue: ReadableStreamReadResult<Uint8Array>[] = [];
  private pending: {
    resolve: (result: ReadableStreamReadResult<Uint8Array>) => void;
    reject: (error: unknown) => void;
  } | null = null;
  private error: unknown = null;
  readonly response = {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: () => this.read(),
        cancel: () => Promise.resolve(),
      }),
    },
  } as unknown as Response;

  constructor(readonly init: RequestInit | undefined) {
    init?.signal?.addEventListener('abort', () =>
      this.fail(new DOMException('The operation was aborted', 'AbortError')),
    );
  }

  get aborted(): boolean {
    return this.init?.signal?.aborted === true;
  }

  send(text: string): void {
    this.push({ done: false, value: new TextEncoder().encode(text) });
  }

  end(): void {
    this.push({ done: true, value: undefined });
  }

  private read(): Promise<ReadableStreamReadResult<Uint8Array>> {
    if (this.error) return Promise.reject(this.error);
    const next = this.queue.shift();
    if (next) return Promise.resolve(next);
    return new Promise((resolve, reject) => (this.pending = { resolve, reject }));
  }

  private push(result: ReadableStreamReadResult<Uint8Array>): void {
    const pending = this.pending;
    this.pending = null;
    if (pending) pending.resolve(result);
    else this.queue.push(result);
  }

  private fail(error: unknown): void {
    this.error = error;
    const pending = this.pending;
    this.pending = null;
    pending?.reject(error);
  }
}

describe('NotificationsStore live stream', () => {
  let store: NotificationsStore;
  let session: SessionStore;
  let backend: HttpTestingController;
  let streams: FakeStream[];
  const fetchMock = vi.fn();
  const refresh = vi.fn();
  const snackActions = new Subject<void>();
  const snackBar = { open: vi.fn() };
  const snackDismiss = vi.fn();
  const router = { navigate: vi.fn() };

  const flush = () => vi.advanceTimersByTimeAsync(0);
  const last = () => streams[streams.length - 1]!;
  const authOf = (call: number) =>
    (fetchMock.mock.calls[call]![1] as RequestInit).headers as Record<string, string>;

  async function connectAs(id: string): Promise<void> {
    session.start(sessionFor(id));
    store.startLive();
    TestBed.tick();
    await flush();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    streams = [];
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      const stream = new FakeStream(init);
      streams.push(stream);
      return Promise.resolve(stream.response);
    });
    snackBar.open.mockImplementation(() => ({
      onAction: () => snackActions,
      afterDismissed: () => new Subject<void>(),
      dismiss: snackDismiss,
    }));
    router.navigate.mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: STREAM_FETCH, useValue: fetchMock },
        { provide: AuthService, useValue: { refresh } },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: Router, useValue: router },
      ],
    });
    store = TestBed.inject(NotificationsStore);
    session = TestBed.inject(SessionStore);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    store.stopLive();
    TestBed.tick();
    backend.verify();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('reconnectDelay', () => {
    it('doubles from 1 s up to 30 s', () => {
      const mid = () => 0.5;
      expect([0, 1, 2, 3, 4, 5, 6, 10].map((n) => reconnectDelay(n, mid))).toEqual([
        1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000,
      ]);
    });

    it('spreads each wait by a quarter either way, never below 1 s or above 30 s', () => {
      expect(reconnectDelay(0, () => 0)).toBe(1000);
      expect(reconnectDelay(3, () => 0)).toBe(6000);
      expect(reconnectDelay(3, () => 0.999)).toBe(9996);
      expect(reconnectDelay(5, () => 0.999)).toBe(30000);
    });
  });

  it('opens nothing until the app asks, and nothing while signed out', async () => {
    session.start(sessionFor('u1'));
    TestBed.tick();
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    session.clear();
    store.startLive();
    TestBed.tick();
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('opens the stream with the Bearer token once signed in', async () => {
    await connectAs('u1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe(NOTIFICATION_STREAM_URL);
    expect(authOf(0)['Authorization']).toBe('Bearer token-u1');
    expect(store.connected()).toBe(true);
  });

  it('does not reopen the stream when the token is refreshed for the same user', async () => {
    await connectAs('u1');
    session.start(sessionFor('u1', 'token-u1-new'));
    TestBed.tick();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(last().aborted).toBe(false);
  });

  it('sets the unread count from ready and unread, across split chunks', async () => {
    await connectAs('u1');
    last().send('event: ready\ndata: {"unr');
    last().send('ead":4}\n\n');
    await flush();
    expect(store.unread()).toBe(4);
    last().send(': ping\n\nevent: unread\ndata: {"unread":1}\n\n');
    await flush();
    expect(store.unread()).toBe(1);
  });

  it('prepends a new notification once and takes the count from the frame', async () => {
    await connectAs('u1');
    const loading = store.refresh();
    backend.expectOne('/api/v1/notifications').flush({ items: [item('old')], unread: 1 });
    await loading;
    const frame = `event: notification\ndata: ${JSON.stringify({ item: item('new'), unread: 2 })}\n\n`;
    last().send(frame);
    await flush();
    expect(store.items().map((n) => n.id)).toEqual(['new', 'old']);
    expect(store.unread()).toBe(2);
    last().send(frame);
    await flush();
    expect(store.items().map((n) => n.id)).toEqual(['new', 'old']);
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('toasts a mention only, and Open marks it read and goes to the comment', async () => {
    await connectAs('u1');
    last().send(
      `event: notification\ndata: ${JSON.stringify({ item: item('m1', 'MENTION'), unread: 1 })}\n\n`,
    );
    await flush();
    expect(snackBar.open).toHaveBeenCalledWith(
      'Alice Admin mentioned you on "Invoice"',
      'Open',
      expect.objectContaining({ duration: expect.any(Number) }),
    );
    snackActions.next();
    await flush();
    backend.expectOne({ method: 'POST', url: '/api/v1/notifications/m1/read' }).flush(null);
    await flush();
    expect(router.navigate).toHaveBeenCalledWith(['/records', 'r1'], {
      queryParams: { comment: 'c1' },
    });
    expect(store.unread()).toBe(0);
  });

  it('hands every event, known or not, to its named subscribers', async () => {
    const seen: unknown[] = [];
    const unread: unknown[] = [];
    store.events('ai-extraction.status').subscribe((data) => seen.push(data));
    store.events('unread').subscribe((data) => unread.push(data));
    await connectAs('u1');
    last().send('event: ai-extraction.status\ndata: {"recordId":"r1","state":"done"}\n\n');
    last().send('event: unread\ndata: {"unread":3}\n\n');
    await flush();
    expect(seen).toEqual([{ recordId: 'r1', state: 'done' }]);
    expect(unread).toEqual([{ unread: 3 }]);
  });

  it('reconnects with backoff after the stream ends or fails, and resets it after an open', async () => {
    await connectAs('u1');
    last().end();
    await flush();
    expect(store.connected()).toBe(false);
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('network down')));
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(4000);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      const stream = new FakeStream(init);
      streams.push(stream);
      return Promise.resolve(stream.response);
    });
    await vi.advanceTimersByTimeAsync(8000);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(store.connected()).toBe(true);
    last().send(': ping\n\n');
    await vi.advanceTimersByTimeAsync(30_000);
    last().end();
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('counts a stream that closes right after opening as a failure, so the waits keep growing', async () => {
    await connectAs('u1');
    last().end();
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    last().end();
    await flush();
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    last().end();
    await flush();
    await vi.advanceTimersByTimeAsync(3999);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('backs off when the server refuses opens with 429', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve({ ok: false, status: 429, body: null } as unknown as Response),
    );
    await connectAs('u1');
    expect(store.connected()).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('gives up a connection that stays silent for 60 s and reconnects', async () => {
    await connectAs('u1');
    const silent = last();
    silent.send('event: ready\ndata: {"unread":0}\n\n');
    await flush();
    await vi.advanceTimersByTimeAsync(59_999);
    expect(silent.aborted).toBe(false);
    expect(store.connected()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(silent.aborted).toBe(true);
    expect(store.connected()).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.connected()).toBe(true);
  });

  it('keeps a connection that receives a ping within 60 s', async () => {
    await connectAs('u1');
    await vi.advanceTimersByTimeAsync(50_000);
    last().send(': ping\n\n');
    await vi.advanceTimersByTimeAsync(50_000);
    expect(last().aborted).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops live mode on replaced, until the next startLive', async () => {
    const replaced: unknown[] = [];
    store.events('replaced').subscribe((data) => replaced.push(data));
    await connectAs('u1');
    const first = last();
    first.send('event: replaced\ndata: {}\n\n');
    await flush();
    TestBed.tick();
    await flush();
    expect(first.aborted).toBe(true);
    expect(store.connected()).toBe(false);
    expect(replaced).toEqual([{}]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    store.startLive();
    TestBed.tick();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('empties the excerpt of notifications about a cleared comment', async () => {
    await connectAs('u1');
    const loading = store.refresh();
    backend.expectOne('/api/v1/notifications').flush({
      items: [
        { ...item('a', 'MENTION'), body: 'Please check', commentId: 'c1' },
        { ...item('b'), body: 'Other text', commentId: 'c2' },
      ],
      unread: 2,
    });
    await loading;
    last().send('event: cleared\ndata: {"commentId":"c1"}\n\n');
    await flush();
    expect(store.items().map((n) => n.body)).toEqual(['', 'Other text']);
    expect(store.unread()).toBe(2);
  });

  it('does not count a read twice when the stream’s unread frame beats the POST', async () => {
    await connectAs('u1');
    const loading = store.refresh();
    backend.expectOne('/api/v1/notifications').flush({
      items: [item('a'), { ...item('b'), commentId: 'c2' }],
      unread: 2,
    });
    await loading;
    const marking = store.markRead(store.items()[0]!);
    const post = backend.expectOne({ method: 'POST', url: '/api/v1/notifications/a/read' });
    last().send('event: unread\ndata: {"unread":1}\n\n');
    await flush();
    expect(store.unread()).toBe(1);
    post.flush(null);
    await marking;
    expect(store.unread()).toBe(1);
    expect(store.items()[0]!.read).toBe(true);
  });

  it('still counts a read down when no server count arrived meanwhile', async () => {
    await connectAs('u1');
    const loading = store.refresh();
    backend.expectOne('/api/v1/notifications').flush({ items: [item('a')], unread: 1 });
    await loading;
    const marking = store.markRead(store.items()[0]!);
    backend.expectOne({ method: 'POST', url: '/api/v1/notifications/a/read' }).flush(null);
    await marking;
    expect(store.unread()).toBe(0);
  });

  it('restarts the stream when the user signs out and back in, even within one tick', async () => {
    await connectAs('u1');
    const first = last();
    session.clear();
    session.start(sessionFor('u1'));
    TestBed.tick();
    await flush();
    expect(first.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('dismisses an open mention toast when the stream stops', async () => {
    await connectAs('u1');
    last().send(
      `event: notification\ndata: ${JSON.stringify({ item: item('m1', 'MENTION'), unread: 1 })}\n\n`,
    );
    await flush();
    expect(snackBar.open).toHaveBeenCalledTimes(1);
    session.clear();
    TestBed.tick();
    await flush();
    expect(snackDismiss).toHaveBeenCalled();
  });

  it('refreshes the token on a 401 and reconnects at once with the fresh one', async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve({ ok: false, status: 401, body: null } as unknown as Response),
    );
    refresh.mockImplementation(async () => {
      const fresh = sessionFor('u1', 'token-fresh');
      session.start(fresh);
      return fresh;
    });
    await connectAs('u1');
    await flush();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(authOf(1)['Authorization']).toBe('Bearer token-fresh');
    expect(store.connected()).toBe(true);
  });

  it('stops for good when the refresh fails', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve({ ok: false, status: 401, body: null } as unknown as Response),
    );
    refresh.mockResolvedValue(null);
    await connectAs('u1');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.connected()).toBe(false);
  });

  it('aborts on sign-out and does not reconnect', async () => {
    await connectAs('u1');
    const stream = last();
    session.clear();
    TestBed.tick();
    await flush();
    expect(stream.aborted).toBe(true);
    expect(store.connected()).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never applies one user’s stream to the next user, and opens a new one for them', async () => {
    await connectAs('u1');
    const first = last();
    session.clear();
    session.start(sessionFor('u2'));
    first.send('event: unread\ndata: {"unread":9}\n\n');
    await flush();
    expect(store.unread()).toBe(0);
    TestBed.tick();
    await flush();
    expect(first.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(authOf(1)['Authorization']).toBe('Bearer token-u2');
    last().send('event: unread\ndata: {"unread":2}\n\n');
    await flush();
    expect(store.unread()).toBe(2);
  });

  it('starts over when the session generation changes for the same user', async () => {
    await connectAs('u1');
    session.clear();
    session.start(sessionFor('u1'));
    last().send('event: unread\ndata: {"unread":7}\n\n');
    await flush();
    expect(store.unread()).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('closes on stopLive', async () => {
    await connectAs('u1');
    const stream = last();
    store.stopLive();
    TestBed.tick();
    await flush();
    expect(stream.aborted).toBe(true);
    expect(store.connected()).toBe(false);
  });
});
