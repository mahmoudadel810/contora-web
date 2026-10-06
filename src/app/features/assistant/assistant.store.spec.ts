import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AssistantApi } from '../../core/api/assistant.api';
import type {
  ActionView,
  AssistantError,
  ChatRequest,
  ConfirmBlock,
  Frame,
  PlanBlock,
} from '../../core/api/assistant.types';
import { SessionStore } from '../../core/auth/session.store';
import type { Session } from '../../core/models';
import { AssistantStore, executingTooLong } from './assistant.store';

const R = '0123456789abcdef01234567';

const sessionFor = (id: string): Session => ({
  user: {
    id,
    email: `${id}@x.io`,
    displayName: id,
    role: 'member',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'T', slug: 't' },
  accessToken: `tok-${id}`,
  expiresIn: 900,
});

function channel() {
  const queue: Frame[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  let failure: { error: unknown } | null = null;
  const iterable: AsyncIterable<Frame> = {
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (queue.length) yield queue.shift() as Frame;
        if (failure) throw failure.error;
        if (closed) return;
        await new Promise<void>((resolve) => (wake = resolve));
        wake = null;
      }
    },
  };
  return {
    iterable,
    push(...frames: Frame[]) {
      queue.push(...frames);
      wake?.();
    },
    close() {
      closed = true;
      wake?.();
    },
    fail(error: unknown) {
      failure = { error };
      wake?.();
    },
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const sessionFrame = (sessionId = 's1'): Extract<Frame, { type: 'session' }> => ({
  type: 'session',
  sessionId,
  userMessageId: 'mu',
  assistantMessageId: 'ma',
});
const delta = (text: string): Frame => ({ type: 'delta', origin: 'main', text });
const finish = (stopped = false): Frame => ({
  type: 'finish',
  usage: { inputTokens: 1, outputTokens: 2 },
  stopped,
});

const apiError = (over: Partial<AssistantError>): AssistantError => ({
  status: 409,
  code: 'CONFLICT',
  message: 'Refused',
  details: [],
  retryAfterSeconds: null,
  action: null,
  ...over,
});

function confirmBlock(actionId: string, over: Partial<ConfirmBlock> = {}): ConfirmBlock {
  return {
    kind: 'confirm',
    id: `b-${actionId}`,
    actionId,
    title: `Step ${actionId}`,
    summary: '',
    changes: [],
    destructive: false,
    needsFile: false,
    reviewEach: false,
    origin: 'user',
    expiresAt: '2099-01-01T00:00:00.000Z',
    ...over,
  };
}

function planBlock(actionIds: string[]): PlanBlock {
  return {
    kind: 'plan',
    id: 'plan-block',
    planId: 'p1',
    title: 'Plan',
    steps: actionIds.map((actionId, i) => ({
      actionId,
      step: i + 1,
      title: actionId,
      status: 'pending',
    })),
  };
}

function view(id: string, over: Partial<ActionView> = {}): ActionView {
  return {
    id,
    tool: 'records_propose_rename',
    domain: 'records',
    status: 'done',
    preview: confirmBlock(id),
    planId: 'p1',
    step: 1,
    dependsOn: null,
    needsFile: false,
    destructive: false,
    reviewEach: false,
    origin: 'user',
    result: { resourceType: 'record', id: R, name: 'Invoice', link: `/records/${R}` },
    errorCode: null,
    executingSince: null,
    expiresAt: '2099-01-01T00:00:00.000Z',
    ...over,
  };
}

@Component({ template: '' })
class Blank {}

describe('AssistantStore', () => {
  let store: AssistantStore;
  let session: SessionStore;
  let api: {
    chat: ReturnType<typeof vi.fn>;
    confirm: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    session: ReturnType<typeof vi.fn>;
    sessions: ReturnType<typeof vi.fn>;
    renameSession: ReturnType<typeof vi.fn>;
    deleteSession: ReturnType<typeof vi.fn>;
    status: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    api = {
      chat: vi.fn(),
      confirm: vi.fn(),
      cancel: vi.fn(),
      session: vi.fn(),
      sessions: vi.fn(),
      renameSession: vi.fn(),
      deleteSession: vi.fn(),
      status: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: AssistantApi, useValue: api },
      ],
    });
    session = TestBed.inject(SessionStore);
    session.start(sessionFor('u1'));
    store = TestBed.inject(AssistantStore);
    await TestBed.inject(Router).navigateByUrl(`/records/${R}`);
  });

  function start(text = 'Find invoices') {
    const stream = channel();
    api.chat.mockResolvedValueOnce(stream.iterable);
    const done = store.send(text);
    return { stream, done };
  }

  const request = (call = 0) => api.chat.mock.calls[call][0] as ChatRequest;
  const signal = (call = 0) => api.chat.mock.calls[call][1] as AbortSignal;
  const last = () => store.messages()[store.messages().length - 1];

  describe('a turn', () => {
    it('sends the message with the page context and streams the answer into it', async () => {
      const { stream, done } = start('What is this?');
      await settle();
      expect(request()).toEqual({
        sessionId: null,
        message: 'What is this?',
        mode: 'send',
        context: expect.objectContaining({ page: 'record', recordId: R }),
      });
      expect(store.streaming()).toBe(true);
      expect(store.messages().map((m) => [m.role, m.status])).toEqual([
        ['user', 'done'],
        ['assistant', 'streaming'],
      ]);

      stream.push(sessionFrame(), delta('An '), delta('invoice.'));
      await settle();
      expect(last().text).toBe('An invoice.');
      expect(store.sessionId()).toBe('s1');

      stream.push(finish());
      stream.close();
      await done;
      expect(last()).toMatchObject({ id: 'ma', status: 'done', text: 'An invoice.' });
      expect(store.messages()[0].id).toBe('mu');
      expect(store.streaming()).toBe(false);
    });

    it('sends the session id of the conversation with the next message', async () => {
      const first = start();
      first.stream.push(sessionFrame('s9'), finish());
      first.stream.close();
      await first.done;
      const second = start('And the next?');
      second.stream.close();
      await second.done;
      expect(request(1).sessionId).toBe('s9');
    });

    it('ignores empty messages and a second send while one is answering', async () => {
      await store.send('   ');
      expect(api.chat).not.toHaveBeenCalled();
      const { stream } = start();
      await settle();
      await store.send('again');
      expect(api.chat).toHaveBeenCalledTimes(1);
      stream.close();
    });

    it('shows work: a status label, one row per tool call and the blocks', async () => {
      const { stream, done } = start();
      stream.push(
        sessionFrame(),
        { type: 'status', origin: 'search', label: 'Searching records…' },
        {
          type: 'tool',
          origin: 'search',
          callId: 'c1',
          tool: 'search_search_records',
          state: 'running',
          code: null,
        },
      );
      await settle();
      expect(last().label).toBe('Searching records…');
      expect(last().tools).toEqual([
        {
          callId: 'c1',
          origin: 'search',
          tool: 'search_search_records',
          state: 'running',
          code: null,
        },
      ]);

      stream.push(
        {
          type: 'tool',
          origin: 'search',
          callId: 'c1',
          tool: 'search_search_records',
          state: 'ok',
          code: null,
        },
        {
          type: 'block',
          block: { kind: 'notice', id: 'n1', tone: 'info', text: 'Nothing matched' },
        },
        { type: 'delta', origin: 'search', text: 'subagent prose is not the answer' },
        finish(),
      );
      stream.close();
      await done;
      expect(last().tools.map((t) => t.state)).toEqual(['ok']);
      expect(last().blocks).toEqual([
        { kind: 'notice', id: 'n1', tone: 'info', text: 'Nothing matched' },
      ]);
      expect(last().text).toBe('');
      expect(last().label).toBeNull();
    });

    it('ends with the error of an error frame and ignores anything after it', async () => {
      const { stream, done } = start();
      stream.push(sessionFrame(), delta('Partial'), {
        type: 'error',
        code: 'AI_UNAVAILABLE',
        message: 'The assistant is unavailable',
        retryable: true,
      });
      stream.push(delta(' more'));
      stream.close();
      await done;
      expect(last()).toMatchObject({
        status: 'error',
        text: 'Partial',
        error: { code: 'AI_UNAVAILABLE', message: 'The assistant is unavailable', retryable: true },
      });
    });

    it('keeps the server message of a TURN_ABORTED error frame as it is', async () => {
      const { stream, done } = start();
      stream.push(sessionFrame(), {
        type: 'error',
        code: 'TURN_ABORTED',
        message: 'This answer was stopped on the server.',
        retryable: true,
      });
      stream.close();
      await done;
      expect(last().error).toMatchObject({
        code: 'TURN_ABORTED',
        message: 'This answer was stopped on the server.',
      });
    });

    it('marks a stream that ends without a terminal frame as failed, not as answering', async () => {
      const { stream, done } = start();
      stream.push(sessionFrame(), delta('Half'));
      stream.close();
      await done;
      expect(last()).toMatchObject({
        status: 'error',
        error: { code: 'AI_STREAM_ENDED', retryable: true },
      });
      expect(store.streaming()).toBe(false);
    });

    it('marks a stream that throws after its frames arrived as cut off, and retries by regenerating', async () => {
      const { stream, done } = start('Hello');
      stream.push(sessionFrame(), delta('Half'));
      stream.fail(new TypeError('network error'));
      await done;
      expect(store.messages().map((m) => [m.role, m.text, m.status])).toEqual([
        ['user', 'Hello', 'done'],
        ['assistant', 'Half', 'error'],
      ]);
      expect(last().error).toMatchObject({
        code: 'AI_STREAM_ENDED',
        retryable: true,
        beforeStream: false,
      });

      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const retrying = store.retry();
      again.close();
      await retrying;
      expect(request(1)).toMatchObject({ mode: 'regenerate', message: 'Hello' });
    });

    it('keeps the server message of a refusal before the stream, with the wait of a 429', async () => {
      api.chat.mockRejectedValueOnce(
        apiError({
          status: 429,
          code: 'AI_RATE_LIMITED',
          message: 'Too many messages',
          retryAfterSeconds: 30,
        }),
      );
      await store.send('Hello');
      expect(last()).toMatchObject({
        role: 'assistant',
        status: 'error',
        error: {
          code: 'AI_RATE_LIMITED',
          message: 'Too many messages',
          retryAfterSeconds: 30,
          beforeStream: true,
        },
      });
    });

    it('retries a refused message by sending it again', async () => {
      api.chat.mockRejectedValueOnce(apiError({ status: 503, code: 'AI_DISABLED' }));
      await store.send('Hello');
      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const retrying = store.retry();
      again.push(sessionFrame(), delta('Hi'), finish());
      again.close();
      await retrying;
      expect(request(1)).toMatchObject({ message: 'Hello', mode: 'send' });
      expect(store.messages().map((m) => [m.role, m.text, m.status])).toEqual([
        ['user', 'Hello', 'done'],
        ['assistant', 'Hi', 'done'],
      ]);
    });

    it('retries an answer that failed in the stream by regenerating it', async () => {
      const { stream, done } = start('Hello');
      stream.push(sessionFrame(), {
        type: 'error',
        code: 'AI_TIMEOUT',
        message: 'Timed out',
        retryable: true,
      });
      stream.close();
      await done;
      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const retrying = store.retry();
      again.close();
      await retrying;
      expect(request(1)).toMatchObject({ message: 'Hello', mode: 'regenerate', sessionId: 's1' });
    });
  });

  describe('stop and late frames', () => {
    it('stops: keeps the text, labels it stopped and ignores frames that still arrive', async () => {
      const { stream, done } = start();
      stream.push(sessionFrame(), delta('So far'));
      await settle();
      store.stop();
      expect(signal().aborted).toBe(true);
      expect(last()).toMatchObject({ status: 'stopped', text: 'So far' });
      expect(store.streaming()).toBe(false);
      stream.push(delta(' late'), finish(true));
      stream.close();
      await done;
      expect(last()).toMatchObject({ status: 'stopped', text: 'So far' });
    });

    it('takes a server finish with stopped:true as stopped', async () => {
      const { stream, done } = start();
      stream.push(sessionFrame(), delta('x'), finish(true));
      stream.close();
      await done;
      expect(last().status).toBe('stopped');
    });

    it('never lets a late frame of an old turn reach a new chat', async () => {
      const old = start();
      old.stream.push(sessionFrame(), delta('old'));
      await settle();
      store.newChat();
      expect(signal().aborted).toBe(true);
      expect(store.messages()).toEqual([]);
      const next = start('new question');
      old.stream.push(sessionFrame('s-old'), delta(' late'), finish());
      old.stream.close();
      await old.done;
      expect(store.sessionId()).toBeNull();
      next.stream.push(sessionFrame('s2'), delta('fresh'), finish());
      next.stream.close();
      await next.done;
      expect(store.messages().map((m) => m.text)).toEqual(['new question', 'fresh']);
      expect(store.sessionId()).toBe('s2');
    });
  });

  describe('per user', () => {
    it('clears the conversation on sign-out and aborts the turn in flight', async () => {
      const { stream, done } = start();
      stream.push(sessionFrame(), delta('secret answer'));
      await settle();
      session.clear();
      TestBed.tick();
      expect(signal().aborted).toBe(true);
      expect(store.messages()).toEqual([]);
      session.start(sessionFor('u2'));
      stream.push(delta(' more'), finish());
      stream.close();
      await done;
      expect(store.messages()).toEqual([]);
      expect(store.sessionId()).toBeNull();
    });

    it('never shows one user’s sessions to the next user, even after a late answer', async () => {
      let answer: (value: unknown) => void = () => undefined;
      api.sessions.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const loading = store.loadSessions();
      session.clear();
      session.start(sessionFor('u2'));
      answer({
        items: [{ id: 's1', title: 'Mine', messageCount: 2, lastMessageAt: null }],
        total: 1,
      });
      await loading;
      expect(store.sessions()).toEqual([]);
    });

    it('keeps the status per user', async () => {
      api.status.mockResolvedValueOnce({ enabled: true, reason: null });
      await store.loadStatus();
      expect(store.status()).toMatchObject({ enabled: true });
      session.clear();
      expect(store.status()).toBeNull();
    });
  });

  describe('sessions', () => {
    it('lists, renames and deletes sessions; deleting the open one starts a new chat', async () => {
      api.sessions.mockResolvedValueOnce({
        items: [
          { id: 's1', title: 'One', messageCount: 2, lastMessageAt: null },
          { id: 's2', title: 'Two', messageCount: 4, lastMessageAt: null },
        ],
        total: 2,
        page: 1,
        pageSize: 20,
      });
      await store.loadSessions();
      expect(store.sessions().map((s) => s.title)).toEqual(['One', 'Two']);
      expect(store.sessionsTotal()).toBe(2);

      api.renameSession.mockResolvedValueOnce({
        id: 's1',
        title: 'Invoices',
        messageCount: 2,
        lastMessageAt: null,
      });
      await store.rename('s1', 'Invoices');
      expect(store.sessions()[0].title).toBe('Invoices');

      const turn = start();
      turn.stream.push(sessionFrame('s2'), finish());
      turn.stream.close();
      await turn.done;
      api.deleteSession.mockResolvedValueOnce(undefined);
      await store.remove('s2');
      expect(store.sessions().map((s) => s.id)).toEqual(['s1']);
      expect(store.sessionId()).toBeNull();
      expect(store.messages()).toEqual([]);
    });

    it('shows an action executing longer than the timeout as outcome unknown', async () => {
      api.status.mockResolvedValueOnce({ enabled: true, reason: null, actionTimeoutMs: 60_000 });
      await store.loadStatus();
      const longAgo = new Date(Date.now() - 61_000).toISOString();
      const justNow = new Date(Date.now() - 1_000).toISOString();
      api.session.mockResolvedValueOnce({
        session: { id: 's7', title: 'Old', messageCount: 0, lastMessageAt: null },
        messages: [],
        actions: [
          view('a1', { status: 'executing', result: null, executingSince: longAgo }),
          view('a2', { status: 'executing', result: null, executingSince: justNow }),
          view('a3', { status: 'done', executingSince: longAgo }),
        ],
      });
      await store.open('s7');
      expect(store.action('a1')).toMatchObject({ status: 'executing', outcomeUnknown: true });
      expect(store.action('a2')).toMatchObject({ status: 'executing', outcomeUnknown: false });
      expect(store.action('a3')?.outcomeUnknown).toBe(false);
      expect(await store.confirm('a1')).toBe(false);
      expect(api.confirm).not.toHaveBeenCalled();
    });

    it('uses the default timeout until the status names one', async () => {
      api.session.mockResolvedValueOnce({
        session: { id: 's7', title: 'Old', messageCount: 0, lastMessageAt: null },
        messages: [],
        actions: [
          view('a1', {
            status: 'executing',
            result: null,
            executingSince: new Date(Date.now() - 121_000).toISOString(),
          }),
          view('a2', {
            status: 'executing',
            result: null,
            executingSince: new Date(Date.now() - 60_000).toISOString(),
          }),
        ],
      });
      await store.open('s7');
      expect(store.action('a1')?.outcomeUnknown).toBe(true);
      expect(store.action('a2')?.outcomeUnknown).toBe(false);
    });

    it('opens a session with every action in its real status', async () => {
      api.session.mockResolvedValueOnce({
        session: { id: 's7', title: 'Old', messageCount: 2, lastMessageAt: null },
        messages: [
          {
            id: 'm2',
            role: 'assistant',
            text: 'Done before',
            blocks: [confirmBlock('a1'), confirmBlock('a2'), confirmBlock('a3')],
            toolTrace: [],
            status: 'complete',
            createdAt: 'y',
          },
        ],
        actions: [
          view('a1'),
          view('a2', { status: 'pending', result: null }),
          view('a3', { status: 'failed', result: null, errorCode: 'RECORD_CHECKED_OUT' }),
        ],
      });
      await store.open('s7');
      expect(store.action('a1')).toMatchObject({
        status: 'done',
        result: { id: R, link: `/records/${R}` },
      });
      expect(store.action('a2')?.status).toBe('pending');
      expect(store.action('a3')).toMatchObject({
        status: 'failed',
        error: { code: 'RECORD_CHECKED_OUT' },
      });
    });

    it('drops a stored block that fails the streamed-block shape check', async () => {
      api.session.mockResolvedValueOnce({
        session: { id: 's8', title: 'Old', messageCount: 1, lastMessageAt: null },
        messages: [
          {
            id: 'm3',
            role: 'assistant',
            text: 'Stored',
            blocks: [
              confirmBlock('a1'),
              { ...confirmBlock('a2'), destructive: 'no' },
              { kind: 'unknown', id: 'u1' },
              { kind: 'notice', id: 'n1', tone: 'info', text: 'Kept' },
            ],
            toolTrace: [],
            status: 'complete',
            createdAt: 'y',
          },
        ],
        actions: [],
      });
      await store.open('s8');
      expect(last().blocks.map((b) => b.id)).toEqual(['b-a1', 'n1']);
    });

    it('fails closed on a reopened card without a view: it cannot be confirmed in bulk', async () => {
      api.session.mockResolvedValueOnce({
        session: { id: 's7', title: 'Old', messageCount: 1, lastMessageAt: null },
        messages: [
          {
            id: 'm2',
            role: 'assistant',
            text: '',
            blocks: [confirmBlock('a9')],
            toolTrace: [],
            status: 'complete',
            createdAt: 'y',
          },
        ],
        actions: [],
      });
      await store.open('s7');
      expect(store.action('a9')).toBeNull();
    });

    it('shows a stored failed answer with the server code', async () => {
      api.session.mockResolvedValueOnce({
        session: { id: 's7', title: 'Old', messageCount: 1, lastMessageAt: null },
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            text: 'Half',
            blocks: [],
            toolTrace: [],
            status: 'error',
            errorCode: 'AI_TIMEOUT',
            createdAt: 'y',
          },
        ],
        actions: [],
      });
      await store.open('s7');
      expect(store.messages()[0]).toMatchObject({
        status: 'error',
        error: { code: 'AI_TIMEOUT', retryable: true },
      });
    });

    it('opens a session with its messages and pending actions', async () => {
      api.session.mockResolvedValueOnce({
        session: { id: 's7', title: 'Old', messageCount: 2, lastMessageAt: null },
        messages: [
          {
            id: 'm1',
            role: 'user',
            text: 'Rename it',
            blocks: [],
            toolTrace: [],
            status: 'complete',
            createdAt: 'x',
          },
          {
            id: 'm2',
            role: 'assistant',
            text: 'Here is the change',
            blocks: [confirmBlock('a1'), confirmBlock('a2')],
            toolTrace: [
              { domain: 'records', tool: 'records_propose_rename', ok: true, code: null },
            ],
            status: 'stopped',
            createdAt: 'y',
          },
        ],
        actions: [
          view('a1', { status: 'pending', result: null }),
          view('a2', { status: 'cancelled', result: null }),
        ],
      });
      await store.open('s7');
      expect(store.sessionId()).toBe('s7');
      expect(store.messages().map((m) => [m.id, m.role, m.status])).toEqual([
        ['m1', 'user', 'done'],
        ['m2', 'assistant', 'stopped'],
      ]);
      expect(store.messages()[1].tools).toEqual([
        expect.objectContaining({ origin: 'records', tool: 'records_propose_rename', state: 'ok' }),
      ]);
      expect(store.action('a1')?.status).toBe('pending');

      expect(store.action('a2')?.status).toBe('cancelled');
    });

    it('ignores the answer of a session opened before the last one', async () => {
      let first: (value: unknown) => void = () => undefined;
      api.session.mockReturnValueOnce(new Promise((resolve) => (first = resolve)));
      api.session.mockResolvedValueOnce({
        session: { id: 's2', title: 'Two', messageCount: 0, lastMessageAt: null },
        messages: [],
        actions: [],
      });
      const opening = store.open('s1');
      await store.open('s2');
      first({
        session: { id: 's1', title: 'One', messageCount: 1, lastMessageAt: null },
        messages: [
          {
            id: 'm1',
            role: 'user',
            text: 'old',
            blocks: [],
            toolTrace: [],
            status: 'complete',
            createdAt: 'x',
          },
        ],
        actions: [],
      });
      await opening;
      expect(store.sessionId()).toBe('s2');
      expect(store.messages()).toEqual([]);
    });
  });

  describe('regenerate', () => {
    it('replaces the last answer and cancels the actions it proposed', async () => {
      const { stream, done } = start('Rename it');
      stream.push(
        sessionFrame(),
        delta('Proposed'),
        { type: 'block', block: confirmBlock('a1') },
        finish(),
      );
      stream.close();
      await done;
      expect(store.action('a1')?.status).toBe('pending');

      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const regenerating = store.regenerate();
      await settle();
      expect(store.action('a1')?.status).toBe('cancelled');
      expect(store.messages().map((m) => [m.role, m.text])).toEqual([
        ['user', 'Rename it'],
        ['assistant', ''],
      ]);
      again.push(sessionFrame(), delta('Second try'), finish());
      again.close();
      await regenerating;
      expect(request(1)).toEqual(
        expect.objectContaining({ sessionId: 's1', message: 'Rename it', mode: 'regenerate' }),
      );
      expect(store.messages().map((m) => m.text)).toEqual(['Rename it', 'Second try']);
    });

    it('does nothing without a user message', async () => {
      await store.regenerate();
      expect(api.chat).not.toHaveBeenCalled();
    });

    it('does nothing before the server has kept the conversation', async () => {
      api.chat.mockRejectedValueOnce(apiError({ status: 503, code: 'AI_DISABLED' }));
      await store.send('Hello');
      await store.regenerate();
      expect(api.chat).toHaveBeenCalledTimes(1);
    });

    it('keeps the old answer and its actions when a regenerate is refused before the stream', async () => {
      const { stream, done } = start('Rename it');
      stream.push(
        sessionFrame(),
        delta('First'),
        { type: 'block', block: confirmBlock('a1') },
        finish(),
      );
      stream.close();
      await done;
      api.chat.mockRejectedValueOnce(
        apiError({
          status: 429,
          code: 'AI_RATE_LIMITED',
          message: 'Too many messages',
          retryAfterSeconds: 30,
        }),
      );
      await store.regenerate();
      expect(store.messages().map((m) => [m.role, m.text, m.status])).toEqual([
        ['user', 'Rename it', 'done'],
        ['assistant', 'First', 'done'],
      ]);
      expect(last().blocks).toHaveLength(1);
      expect(store.action('a1')?.status).toBe('pending');
      expect(store.refusal()).toMatchObject({
        code: 'AI_RATE_LIMITED',
        message: 'Too many messages',
        retryAfterSeconds: 30,
        retryable: true,
      });
    });

    it('treats a regenerate that breaks after its frames arrived as cut off, not as refused', async () => {
      const first = start('Rename it');
      first.stream.push(
        sessionFrame(),
        delta('First'),
        { type: 'block', block: confirmBlock('a1') },
        finish(),
      );
      first.stream.close();
      await first.done;

      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const regenerating = store.regenerate();
      again.push(sessionFrame(), delta('New'));
      again.fail(new TypeError('network error'));
      await regenerating;
      expect(store.messages().map((m) => [m.role, m.text, m.status])).toEqual([
        ['user', 'Rename it', 'done'],
        ['assistant', 'New', 'error'],
      ]);
      expect(last().error).toMatchObject({ code: 'AI_STREAM_ENDED', beforeStream: false });
      expect(store.refusal()).toBeNull();
      expect(store.action('a1')?.status).toBe('cancelled');
    });

    function kept(text: string, a1: ActionView['status']) {
      return {
        session: { id: 's1', title: 'Rename it', messageCount: 2, lastMessageAt: null },
        messages: [
          {
            id: 'mu',
            role: 'user' as const,
            text: 'Rename it',
            blocks: [],
            toolTrace: [],
            status: 'complete' as const,
            createdAt: 'x',
          },
          {
            id: 'ma',
            role: 'assistant' as const,
            text,
            blocks: [confirmBlock('a1')],
            toolTrace: [],
            status: 'complete' as const,
            createdAt: 'y',
          },
        ],
        actions: [view('a1', { status: a1, result: null })],
      };
    }

    async function answered() {
      const first = start('Rename it');
      first.stream.push(
        sessionFrame(),
        delta('First'),
        { type: 'block', block: confirmBlock('a1') },
        finish(),
      );
      first.stream.close();
      await first.done;
    }

    it('re-reads the session, never guesses, when a regenerate breaks before any frame arrived', async () => {
      await answered();
      let answer: (detail: ReturnType<typeof kept>) => void = () => undefined;
      api.session.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const regenerating = store.regenerate();
      again.fail(new TypeError('network error'));
      await regenerating;
      expect(last()).toMatchObject({ status: 'error', error: { beforeStream: false } });
      expect(store.action('a1')?.status).toBe('cancelled');
      answer(kept('First', 'pending'));
      await settle();
      expect(api.session).toHaveBeenCalledWith('s1');
      expect(store.messages().map((m) => m.text)).toEqual(['Rename it', 'First']);
      expect(store.action('a1')?.status).toBe('pending');
      expect(store.refusal()).toMatchObject({ retryable: true });
    });

    it('re-reads the session after the abort when a regenerate is stopped before chat() settles', async () => {
      await answered();
      api.session.mockResolvedValueOnce(kept('First', 'pending'));
      api.chat.mockImplementationOnce(
        (_request: ChatRequest, abort: AbortSignal) =>
          new Promise((_resolve, reject) =>
            abort.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            ),
          ),
      );
      const regenerating = store.regenerate();
      expect(store.action('a1')?.status).toBe('cancelled');
      store.stop();
      expect(signal(1).aborted).toBe(true);
      expect(store.action('a1')?.status).toBe('cancelled');
      expect(store.streaming()).toBe(false);
      await regenerating;
      await settle();
      expect(api.session).toHaveBeenCalledWith('s1');
      expect(store.messages().map((m) => m.text)).toEqual(['Rename it', 'First']);
      expect(store.action('a1')?.status).toBe('pending');
      expect(store.refusal()).toBeNull();
    });

    it('re-reads the session when a regenerate is stopped after the request but before a frame', async () => {
      await answered();
      api.session.mockResolvedValueOnce(kept('', 'cancelled'));
      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const regenerating = store.regenerate();
      await settle();
      store.stop();
      again.close();
      await regenerating;
      await settle();
      expect(api.session).toHaveBeenCalledWith('s1');
      expect(store.action('a1')?.status).toBe('cancelled');
      expect(store.messages().map((m) => m.text)).toEqual(['Rename it', '']);
    });

    it('keeps the actions cancelled, never restored, when a stream with no frames is stopped', async () => {
      await answered();
      let answer: (detail: ReturnType<typeof kept>) => void = () => undefined;
      api.session.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const empty = channel();
      const chat = vi.spyOn(api, 'chat').mockResolvedValueOnce(empty.iterable);
      const regenerating = store.regenerate();
      await settle();
      expect(chat).toHaveBeenCalledTimes(2);
      store.stop();
      empty.close();
      await regenerating;
      await settle();
      expect(api.session).toHaveBeenCalledWith('s1');
      expect(store.action('a1')?.status).toBe('cancelled');
      answer(kept('', 'cancelled'));
      await settle();
      expect(store.action('a1')?.status).toBe('cancelled');
    });

    it('keeps a regenerate stopped after its frames arrived as stopped: the server replaced it', async () => {
      const first = start('Rename it');
      first.stream.push(
        sessionFrame(),
        delta('First'),
        { type: 'block', block: confirmBlock('a1') },
        finish(),
      );
      first.stream.close();
      await first.done;
      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const regenerating = store.regenerate();
      again.push(sessionFrame(), delta('New'));
      await settle();
      store.stop();
      again.close();
      await regenerating;
      expect(store.messages().map((m) => [m.role, m.text, m.status])).toEqual([
        ['user', 'Rename it', 'done'],
        ['assistant', 'New', 'stopped'],
      ]);
      expect(store.action('a1')?.status).toBe('cancelled');
    });

    it('puts back only the actions the refused regenerate cancelled', async () => {
      const first = start('First question');
      first.stream.push(sessionFrame(), { type: 'block', block: confirmBlock('a3') }, finish());
      first.stream.close();
      await first.done;
      const second = start('Second question');
      second.stream.push(
        { ...sessionFrame(), userMessageId: 'mu2', assistantMessageId: 'ma2' },
        { type: 'block', block: confirmBlock('a1') },
        finish(),
      );
      second.stream.close();
      await second.done;

      let refuse: (error: unknown) => void = () => undefined;
      api.chat.mockReturnValueOnce(new Promise((_resolve, reject) => (refuse = reject)));
      const regenerating = store.regenerate();
      expect(store.action('a1')?.status).toBe('cancelled');
      expect(store.action('a3')?.status).toBe('pending');
      api.confirm.mockResolvedValueOnce(view('a3'));
      await store.confirm('a3');
      refuse(apiError({ status: 429, code: 'AI_RATE_LIMITED', message: 'Too many messages' }));
      await regenerating;
      expect(store.action('a1')?.status).toBe('pending');
      expect(store.action('a3')).toMatchObject({ status: 'done', result: { id: R } });
    });

    it('retries a refused regenerate by regenerating again, never by sending a second copy', async () => {
      const { stream, done } = start('Rename it');
      stream.push(sessionFrame(), delta('First'), finish());
      stream.close();
      await done;
      api.chat.mockRejectedValueOnce(
        apiError({ status: 429, code: 'AI_RATE_LIMITED', message: 'Too many messages' }),
      );
      await store.regenerate();
      expect(store.refusal()).toMatchObject({ code: 'AI_RATE_LIMITED' });

      const again = channel();
      api.chat.mockResolvedValueOnce(again.iterable);
      const retrying = store.retry();
      again.push(sessionFrame(), delta('Second'), finish());
      again.close();
      await retrying;
      expect(api.chat).toHaveBeenCalledTimes(3);
      expect(store.refusal()).toBeNull();
      expect(request(2)).toMatchObject({ mode: 'regenerate', message: 'Rename it' });
      expect(store.messages().map((m) => [m.role, m.text])).toEqual([
        ['user', 'Rename it'],
        ['assistant', 'Second'],
      ]);
    });
  });

  describe('actions', () => {
    async function propose(...blocks: (ConfirmBlock | PlanBlock)[]) {
      const { stream, done } = start('Do it');
      stream.push(
        sessionFrame(),
        ...blocks.map((block): Frame => ({ type: 'block', block })),
        finish(),
      );
      stream.close();
      await done;
    }

    it('confirms an action and keeps its result', async () => {
      await propose(confirmBlock('a1'));
      api.confirm.mockResolvedValueOnce(view('a1'));
      expect(await store.confirm('a1')).toBe(true);
      expect(api.confirm).toHaveBeenCalledWith('a1', {});
      expect(store.action('a1')).toMatchObject({
        status: 'done',
        result: { link: `/records/${R}` },
        error: null,
      });
    });

    it('passes the file and the destructive acknowledgement on', async () => {
      await propose(confirmBlock('a1', { destructive: true, needsFile: true }));
      const file = new File(['x'], 'x.pdf');
      api.confirm.mockResolvedValueOnce(view('a1'));
      await store.confirm('a1', { file, acknowledgeDestructive: true });
      expect(api.confirm).toHaveBeenCalledWith('a1', { file, acknowledgeDestructive: true });
    });

    it('takes an action another tab confirmed first as done (409 with details.action)', async () => {
      await propose(confirmBlock('a1'));
      api.confirm.mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 409,
          error: {
            code: 'ACTION_NOT_PENDING',
            message: 'Already done',
            details: { action: view('a1') },
          },
        }),
      );
      expect(await store.confirm('a1')).toBe(true);
      expect(store.action('a1')).toMatchObject({
        status: 'done',
        result: { id: R },
        error: null,
      });
    });

    it('shows a lifted action that is not done with the refusal', async () => {
      await propose(confirmBlock('a1'));
      api.confirm.mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 409,
          error: {
            code: 'ACTION_NOT_PENDING',
            message: 'It was cancelled',
            details: { action: view('a1', { status: 'cancelled', result: null }) },
          },
        }),
      );
      expect(await store.confirm('a1')).toBe(false);
      expect(store.action('a1')).toMatchObject({
        status: 'cancelled',
        error: { code: 'ACTION_NOT_PENDING', message: 'It was cancelled' },
      });
    });

    it('does not know the outcome when the connection fails during a confirm', async () => {
      await propose(confirmBlock('a1'));
      api.confirm.mockRejectedValueOnce(apiError({ status: 0, code: 'NETWORK' }));
      expect(await store.confirm('a1')).toBe(false);
      expect(store.action('a1')).toMatchObject({
        status: 'executing',
        outcomeUnknown: true,
        error: { code: 'NETWORK' },
      });
      api.confirm.mockRejectedValueOnce(apiError({ status: 0, code: 'TIMEOUT' }));
      await propose(confirmBlock('a2'));
      await store.confirm('a2');
      expect(store.action('a2')).toMatchObject({ status: 'executing', outcomeUnknown: true });
    });

    it('does not know the outcome after a gateway 502, 504, or 503 without an application code', async () => {
      for (const [id, status, code] of [
        ['g1', 502, 'HTTP_502'],
        ['g2', 503, 'HTTP_503'],
        ['g3', 504, 'HTTP_504'],
        ['g5', 502, 'BAD_GATEWAY'],
      ] as const) {
        await propose(confirmBlock(id));
        api.confirm.mockRejectedValueOnce(apiError({ status, code }));
        expect(await store.confirm(id)).toBe(false);
        expect(store.action(id)).toMatchObject({ status: 'executing', outcomeUnknown: true });
      }
    });

    it('shows a 503 with an application code as failed: the API handled the action', async () => {
      for (const [id, code, message] of [
        ['g6', 'SEARCH_TIMEOUT', 'The search took too long — narrow it'],
        ['g7', 'AI_DISABLED', 'AI is off'],
      ] as const) {
        await propose(confirmBlock(id));
        api.confirm.mockRejectedValueOnce(apiError({ status: 503, code, message }));
        expect(await store.confirm(id)).toBe(false);
        expect(store.action(id)).toMatchObject({
          status: 'failed',
          outcomeUnknown: false,
          error: { code, message },
        });
      }
    });

    it('takes a 503 that carries the action as that action, not as unknown', async () => {
      await propose(confirmBlock('g4'));
      api.confirm.mockRejectedValueOnce(
        apiError({
          status: 503,
          code: 'X',
          action: view('g4', { status: 'failed', result: null }),
        }),
      );
      await store.confirm('g4');
      expect(store.action('g4')).toMatchObject({ status: 'failed', outcomeUnknown: false });
    });

    it('treats a card with a missing or non-boolean flag as needing its own click', async () => {
      await propose(
        { ...confirmBlock('a1'), reviewEach: undefined } as unknown as ConfirmBlock,
        { ...confirmBlock('a2'), destructive: 'false' } as unknown as ConfirmBlock,
      );
      expect(store.action('a1')).toMatchObject({ reviewEach: true });
      expect(store.action('a2')).toMatchObject({ destructive: true });
    });

    it('never confirms a reduced card for a hidden target, alone or in a plan', async () => {
      const reduced = {
        kind: 'confirm',
        id: 'b-h1',
        actionId: 'h1',
        unavailable: true,
        status: 'pending',
        confirmLabel: 'confirm',
        destructive: false,
        needsFile: false,
        reviewEach: false,
        origin: 'user',
      } as ConfirmBlock;
      await propose(reduced, planBlock(['h1']));
      expect(store.action('h1')).toMatchObject({ unavailable: true, status: 'pending' });
      expect(await store.confirm('h1')).toBe(false);
      const outcome = await store.confirmAll('p1');
      expect(outcome).toEqual({ confirmed: [], skipped: ['h1'], failed: null });
      expect(api.confirm).not.toHaveBeenCalled();
    });

    it('takes a reopened action whose preview is reduced as unavailable', async () => {
      api.session.mockResolvedValueOnce({
        session: { id: 's9', title: 'Old', messageCount: 1, lastMessageAt: null },
        messages: [],
        actions: [
          view('h2', {
            status: 'pending',
            result: null,
            preview: {
              kind: 'confirm',
              id: 'b-h2',
              actionId: 'h2',
              unavailable: true,
              status: 'pending',
              destructive: false,
              needsFile: false,
              reviewEach: false,
              origin: 'user',
            },
          }),
        ],
      });
      await store.open('s9');
      expect(store.action('h2')?.unavailable).toBe(true);
      expect(await store.confirm('h2')).toBe(false);
      expect(api.confirm).not.toHaveBeenCalled();
    });

    it('shows the server message as it is for COMMENT_NOT_OWN and RESTORE_WITH_FOLDER', async () => {
      for (const [id, status, code, message] of [
        ['e1', 403, 'COMMENT_NOT_OWN', 'You can only delete your own comments'],
        ['e2', 400, 'RESTORE_WITH_FOLDER', 'Restore its folder first'],
      ] as const) {
        await propose(confirmBlock(id));
        api.confirm.mockRejectedValueOnce(apiError({ status, code, message }));
        await store.confirm(id);
        expect(store.action(id)).toMatchObject({ status: 'failed', error: { code, message } });
      }
    });

    it('records a service error as failed, with the server message', async () => {
      await propose(confirmBlock('a1'));
      api.confirm.mockRejectedValueOnce(
        apiError({ code: 'RECORD_CHECKED_OUT', message: 'Checked out by Bob' }),
      );
      expect(await store.confirm('a1')).toBe(false);
      expect(store.action('a1')).toMatchObject({
        status: 'failed',
        error: { code: 'RECORD_CHECKED_OUT', message: 'Checked out by Bob' },
      });
    });

    it('keeps an action pending when the refusal came before the server claimed it', async () => {
      await propose(confirmBlock('a1', { destructive: true }));
      api.confirm.mockRejectedValueOnce(
        apiError({ code: 'CONFIRMATION_REQUIRED', message: 'Confirm the deletion' }),
      );
      await store.confirm('a1');
      expect(store.action('a1')).toMatchObject({
        status: 'pending',
        error: { code: 'CONFIRMATION_REQUIRED' },
      });
      api.confirm.mockRejectedValueOnce(apiError({ code: 'ACTION_EXPIRED', message: 'Expired' }));
      await store.confirm('a1');
      expect(store.action('a1')?.status).toBe('expired');
    });

    it('does not confirm an action twice while it is executing', async () => {
      await propose(confirmBlock('a1'));
      let answer: (value: ActionView) => void = () => undefined;
      api.confirm.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const first = store.confirm('a1');
      expect(store.action('a1')?.status).toBe('executing');
      expect(await store.confirm('a1')).toBe(false);
      answer(view('a1'));
      await first;
      expect(api.confirm).toHaveBeenCalledTimes(1);
    });

    it('cancels an action', async () => {
      await propose(confirmBlock('a1'));
      api.cancel.mockResolvedValueOnce(view('a1', { status: 'cancelled', result: null }));
      await store.cancel('a1');
      expect(store.action('a1')?.status).toBe('cancelled');
    });

    it('ignores the answer of a confirm that lands for another user', async () => {
      await propose(confirmBlock('a1'));
      let answer: (value: ActionView) => void = () => undefined;
      api.confirm.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const confirming = store.confirm('a1');
      session.clear();
      session.start(sessionFor('u2'));
      answer(view('a1'));
      await confirming;
      expect(store.action('a1')).toBeNull();
    });
  });

  describe('plans', () => {
    async function proposePlan(blocks: ConfirmBlock[]) {
      const { stream, done } = start('Set it all up');
      stream.push(
        sessionFrame(),
        ...blocks.map((block): Frame => ({ type: 'block', block })),
        { type: 'block', block: planBlock(blocks.map((b) => b.actionId)) },
        finish(),
      );
      stream.close();
      await done;
    }

    it('confirms all steps one after another, in step order', async () => {
      await proposePlan([confirmBlock('a1'), confirmBlock('a2'), confirmBlock('a3')]);
      const order: string[] = [];
      api.confirm.mockImplementation(async (id: string) => {
        order.push(`start ${id}`);
        await settle();
        order.push(`end ${id}`);
        return view(id);
      });
      const outcome = await store.confirmAll('p1');
      expect(order).toEqual(['start a1', 'end a1', 'start a2', 'end a2', 'start a3', 'end a3']);
      expect(outcome).toEqual({ confirmed: ['a1', 'a2', 'a3'], skipped: [], failed: null });
      expect(store.planProgress('p1')).toEqual({
        total: 3,
        done: 3,
        failed: 0,
        pending: 0,
        running: false,
      });
    });

    it('skips steps that need their own review, a file or a destructive confirmation', async () => {
      await proposePlan([
        confirmBlock('a1'),
        confirmBlock('a2', { reviewEach: true }),
        confirmBlock('a3', { destructive: true }),
        confirmBlock('a4', { needsFile: true }),
        confirmBlock('a5'),
      ]);
      api.confirm.mockImplementation(async (id: string) => view(id));
      const outcome = await store.confirmAll('p1');
      expect(api.confirm.mock.calls.map((call) => call[0])).toEqual(['a1', 'a5']);
      expect(api.confirm.mock.calls.every((call) => !call[1]?.acknowledgeDestructive)).toBe(true);
      expect(outcome).toEqual({
        confirmed: ['a1', 'a5'],
        skipped: ['a2', 'a3', 'a4'],
        failed: null,
      });
      expect(store.action('a3')?.status).toBe('pending');
    });

    it('stops at the first failure and leaves the later steps pending', async () => {
      await proposePlan([confirmBlock('a1'), confirmBlock('a2'), confirmBlock('a3')]);
      api.confirm
        .mockResolvedValueOnce(view('a1'))
        .mockRejectedValueOnce(apiError({ code: 'FORBIDDEN', message: 'No access' }));
      const outcome = await store.confirmAll('p1');
      expect(outcome).toEqual({ confirmed: ['a1'], skipped: [], failed: 'a2' });
      expect(api.confirm).toHaveBeenCalledTimes(2);
      expect(store.action('a3')?.status).toBe('pending');
      expect(store.planProgress('p1')).toMatchObject({ done: 1, failed: 1, pending: 1 });
    });

    it('never auto-confirms a step it has not seen the confirm card of', async () => {
      await proposePlan([confirmBlock('a1')]);
      const { stream, done } = start('More');
      stream.push(
        sessionFrame(),
        { type: 'block', block: { ...planBlock(['a1', 'ghost']), id: 'pb2' } },
        finish(),
      );
      stream.close();
      await done;
      api.confirm.mockImplementation(async (id: string) => view(id));
      const outcome = await store.confirmAll('p1');
      expect(outcome.skipped).toEqual(['ghost']);
    });

    it('never confirms a step whose card lacks reviewEach', async () => {
      await proposePlan([
        { ...confirmBlock('a1'), reviewEach: undefined } as unknown as ConfirmBlock,
      ]);
      const outcome = await store.confirmAll('p1');
      expect(api.confirm).not.toHaveBeenCalled();
      expect(outcome).toEqual({ confirmed: [], skipped: ['a1'], failed: null });
    });

    it('skips a step suggested from document content (origin derived)', async () => {
      await proposePlan([confirmBlock('a1', { origin: 'derived' }), confirmBlock('a2')]);
      api.confirm.mockImplementation(async (id: string) => view(id));
      const outcome = await store.confirmAll('p1');
      expect(api.confirm.mock.calls.map((call) => call[0])).toEqual(['a2']);
      expect(outcome).toEqual({ confirmed: ['a2'], skipped: ['a1'], failed: null });
    });

    it('counts a step that waits for a skipped one as skipped, not failed', async () => {
      await proposePlan([
        confirmBlock('a1', { reviewEach: true }),
        confirmBlock('a2'),
        confirmBlock('a3'),
      ]);
      api.confirm
        .mockRejectedValueOnce(
          apiError({ code: 'ACTION_DEPENDENCY_PENDING', message: 'Confirm step 1 first' }),
        )
        .mockResolvedValueOnce(view('a3'));
      const outcome = await store.confirmAll('p1');
      expect(outcome).toEqual({ confirmed: ['a3'], skipped: ['a1', 'a2'], failed: null });
      expect(store.action('a2')?.status).toBe('pending');
    });

    it('goes on after a step another tab confirmed first', async () => {
      await proposePlan([confirmBlock('a1'), confirmBlock('a2')]);
      api.confirm
        .mockRejectedValueOnce(
          apiError({ code: 'ACTION_NOT_PENDING', message: 'Already done', action: view('a1') }),
        )
        .mockResolvedValueOnce(view('a2'));
      const outcome = await store.confirmAll('p1');
      expect(outcome).toEqual({ confirmed: ['a1', 'a2'], skipped: [], failed: null });
    });

    it('skips an expired step instead of stopping the plan on it', async () => {
      await proposePlan([
        confirmBlock('a1', { expiresAt: '2000-01-01T00:00:00.000Z' }),
        confirmBlock('a2'),
      ]);
      api.confirm.mockImplementation(async (id: string) => view(id));
      const outcome = await store.confirmAll('p1');
      expect(outcome).toEqual({ confirmed: ['a2'], skipped: ['a1'], failed: null });
      expect(api.confirm.mock.calls.map((call) => call[0])).toEqual(['a2']);
    });

    it('runs one "Confirm all" per plan at a time', async () => {
      await proposePlan([confirmBlock('a1')]);
      let answer: (value: ActionView) => void = () => undefined;
      api.confirm.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const first = store.confirmAll('p1');
      expect(store.planProgress('p1').running).toBe(true);
      expect(await store.confirmAll('p1')).toEqual({ confirmed: [], skipped: [], failed: null });
      answer(view('a1'));
      await first;
      expect(store.planProgress('p1').running).toBe(false);
    });
  });
});

describe('executingTooLong', () => {
  const now = Date.parse('2026-09-30T12:00:00.000Z');

  it('is true only for an executing action past the timeout', () => {
    expect(executingTooLong('executing', '2026-09-30T11:58:59.000Z', 60_000, now)).toBe(true);
    expect(executingTooLong('executing', '2026-09-30T11:59:00.000Z', 60_000, now)).toBe(false);
    expect(executingTooLong('executing', '2026-09-30T11:59:30.000Z', 60_000, now)).toBe(false);
  });

  it('is false for any other status, without a start time, or with a bad one', () => {
    expect(executingTooLong('done', '2026-09-30T10:00:00.000Z', 60_000, now)).toBe(false);
    expect(executingTooLong('pending', '2026-09-30T10:00:00.000Z', 60_000, now)).toBe(false);
    expect(executingTooLong('executing', null, 60_000, now)).toBe(false);
    expect(executingTooLong('executing', 'not a date', 60_000, now)).toBe(false);
  });
});
