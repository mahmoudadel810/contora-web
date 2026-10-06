import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { SessionStore } from '../auth/session.store';
import type { Session } from '../models';
import { ASSISTANT_FETCH, AssistantApi } from './assistant.api';
import type { AssistantError, ChatRequest, Frame } from './assistant.types';

const session = (token: string, userId = 'u1'): Session => ({
  user: {
    id: userId,
    email: 'u1@x.io',
    displayName: 'U',
    role: 'member',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tenant: { id: 't1', name: 'T', slug: 't' },
  accessToken: token,
  expiresIn: 900,
});

const request: ChatRequest = {
  sessionId: null,
  message: 'Find invoices',
  mode: 'send',
  context: {
    page: 'dashboard',
    recordId: null,
    folderId: null,
    contentTypeId: null,
    search: null,
    selectedRecordIds: [],
  },
};

function streamed(chunks: string[], open = false): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      if (!open) controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

async function collect(frames: AsyncIterable<Frame>): Promise<Frame[]> {
  const out: Frame[] = [];
  for await (const frame of frames) out.push(frame);
  return out;
}

async function rejection(promise: Promise<unknown>): Promise<AssistantError> {
  try {
    await promise;
  } catch (error) {
    return error as AssistantError;
  }
  throw new Error('expected a rejection');
}

describe('AssistantApi', () => {
  let api: AssistantApi;
  let fetchMock: ReturnType<typeof vi.fn>;
  let refresh: ReturnType<typeof vi.fn>;
  let backend: HttpTestingController;

  beforeEach(() => {
    fetchMock = vi.fn();
    refresh = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ASSISTANT_FETCH, useValue: fetchMock },
        { provide: AuthService, useValue: { refresh } },
      ],
    });
    TestBed.inject(SessionStore).start(session('tok-1'));
    api = TestBed.inject(AssistantApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  describe('chat', () => {
    it('posts the request with the bearer token and yields the frames of the stream', async () => {
      fetchMock.mockResolvedValue(
        streamed([
          '{"type":"session","sessionId":"s1","userMessageId":"m1","assistantMessageId":"m2"}\n{"type":"del',
          'ta","origin":"main","text":"Hi"}\n',
          '{"type":"finish","usage":{"inputTokens":null,"outputTokens":null},"stopped":false}',
        ]),
      );
      const frames = await collect(await api.chat(request, new AbortController().signal));
      expect(frames.map((f) => f.type)).toEqual(['session', 'delta', 'finish']);

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('/api/v1/ai/chat');
      expect(init.method).toBe('POST');
      const headers = new Headers(init.headers);
      expect(headers.get('authorization')).toBe('Bearer tok-1');
      expect(headers.get('content-type')).toBe('application/json');
      expect(headers.get('accept')).toBe('application/x-ndjson');
      expect(JSON.parse(init.body as string)).toEqual(request);
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(init.redirect).toBe('error');
    });

    it('refuses a 200 that is not an NDJSON stream', async () => {
      fetchMock.mockResolvedValue(
        new Response('<html>Sign in</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
      );
      expect(await rejection(api.chat(request, new AbortController().signal))).toMatchObject({
        status: 200,
        code: 'AI_BAD_RESPONSE',
        message: 'The assistant answered in a format this page cannot read.',
      });
    });

    it('accepts an NDJSON content type with parameters', async () => {
      fetchMock.mockResolvedValue(
        new Response('{"type":"delta","origin":"main","text":"ok"}\n', {
          status: 200,
          headers: { 'content-type': 'application/x-ndjson; charset=utf-8' },
        }),
      );
      expect(await collect(await api.chat(request, new AbortController().signal))).toHaveLength(1);
    });

    it('never retries for another user than the one who sent the message', async () => {
      refresh.mockResolvedValue(session('tok-other', 'u2'));
      fetchMock.mockResolvedValue(json(401, { code: 'UNAUTHENTICATED', message: 'Expired' }));
      const error = await rejection(api.chat(request, new AbortController().signal));
      expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('does not refresh when nobody is signed in', async () => {
      TestBed.inject(SessionStore).clear();
      fetchMock.mockResolvedValue(json(401, { code: 'UNAUTHENTICATED', message: 'Expired' }));
      const error = await rejection(api.chat(request, new AbortController().signal));
      expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
      expect(refresh).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('releases the body of the refused request before it retries', async () => {
      refresh.mockResolvedValue(session('tok-2'));
      const refused = json(401, { code: 'UNAUTHENTICATED', message: 'Expired' });
      const released = vi.spyOn(refused.body as ReadableStream, 'cancel');
      fetchMock
        .mockResolvedValueOnce(refused)
        .mockResolvedValueOnce(streamed(['{"type":"delta","origin":"main","text":"ok"}\n']));
      await collect(await api.chat(request, new AbortController().signal));
      expect(released).toHaveBeenCalled();
    });

    it('lifts the action out of the details of a 409 on the stream path too', async () => {
      fetchMock.mockResolvedValue(
        json(409, {
          code: 'ACTION_NOT_PENDING',
          message: 'Already done',
          details: { action: { id: 'a1', status: 'done' } },
        }),
      );
      expect(
        (await rejection(api.chat(request, new AbortController().signal))).action,
      ).toMatchObject({ id: 'a1', status: 'done' });
    });

    it('refreshes the session once on a 401 before the stream and retries with the new token', async () => {
      refresh.mockResolvedValue(session('tok-2'));
      fetchMock
        .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED', message: 'Expired' }))
        .mockResolvedValueOnce(streamed(['{"type":"delta","origin":"main","text":"ok"}\n']));
      const frames = await collect(await api.chat(request, new AbortController().signal));
      expect(frames).toEqual([{ type: 'delta', origin: 'main', text: 'ok' }]);
      expect(refresh).toHaveBeenCalledTimes(1);
      const retried = new Headers((fetchMock.mock.calls[1] as [string, RequestInit])[1].headers);
      expect(retried.get('authorization')).toBe('Bearer tok-2');
    });

    it('does not retry a second time when the retry is refused too', async () => {
      refresh.mockResolvedValue(session('tok-2'));
      fetchMock.mockResolvedValue(json(401, { code: 'UNAUTHENTICATED', message: 'Expired' }));
      const error = await rejection(api.chat(request, new AbortController().signal));
      expect(error.status).toBe(401);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('fails with UNAUTHENTICATED when the refresh fails', async () => {
      refresh.mockResolvedValue(null);
      fetchMock.mockResolvedValue(json(401, { code: 'UNAUTHENTICATED', message: 'Expired' }));
      const error = await rejection(api.chat(request, new AbortController().signal));
      expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('maps a 503 AI_DISABLED before the stream to a typed error with the server message', async () => {
      fetchMock.mockResolvedValue(
        json(503, { code: 'AI_DISABLED', message: 'The assistant is not set up' }),
      );
      const error = await rejection(api.chat(request, new AbortController().signal));
      expect(error).toEqual({
        status: 503,
        code: 'AI_DISABLED',
        message: 'The assistant is not set up',
        details: [],
        retryAfterSeconds: null,
        action: null,
      });
    });

    it('reads the wait of a 429 from the details, or else from Retry-After', async () => {
      fetchMock.mockResolvedValueOnce(
        json(429, {
          code: 'AI_RATE_LIMITED',
          message: 'Too many messages',
          details: { retryAfterSeconds: 42 },
        }),
      );
      expect(await rejection(api.chat(request, new AbortController().signal))).toMatchObject({
        status: 429,
        code: 'AI_RATE_LIMITED',
        retryAfterSeconds: 42,
        details: [],
      });
      fetchMock.mockResolvedValueOnce(
        json(429, { code: 'AI_TENANT_LIMIT', message: 'Daily limit' }, { 'retry-after': '3600' }),
      );
      expect(await rejection(api.chat(request, new AbortController().signal))).toMatchObject({
        code: 'AI_TENANT_LIMIT',
        retryAfterSeconds: 3600,
      });
    });

    it('maps a 409 and a body that is not JSON', async () => {
      fetchMock.mockResolvedValueOnce(
        json(409, { code: 'AI_TURN_IN_PROGRESS', message: 'Still answering' }),
      );
      expect(await rejection(api.chat(request, new AbortController().signal))).toMatchObject({
        status: 409,
        code: 'AI_TURN_IN_PROGRESS',
        message: 'Still answering',
      });
      fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }));
      expect(await rejection(api.chat(request, new AbortController().signal))).toMatchObject({
        status: 502,
        code: 'HTTP_502',
      });
    });

    it('maps a network failure to NETWORK', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      expect(await rejection(api.chat(request, new AbortController().signal))).toMatchObject({
        status: 0,
        code: 'NETWORK',
        message: 'Cannot reach the server',
      });
    });

    it('ends the frames quietly when the caller aborts mid-stream', async () => {
      fetchMock.mockResolvedValue(
        streamed(['{"type":"delta","origin":"main","text":"one"}\n'], true),
      );
      const stop = new AbortController();
      const frames: Frame[] = [];
      for await (const frame of await api.chat(request, stop.signal)) {
        frames.push(frame);
        stop.abort();
      }
      expect(frames).toEqual([{ type: 'delta', origin: 'main', text: 'one' }]);
    });
  });

  describe('sessions and actions', () => {
    it('reads the status', async () => {
      const reading = api.status();
      backend.expectOne('/api/v1/ai/status').flush({ enabled: false, reason: 'NOT_CONFIGURED' });
      expect(await reading).toMatchObject({ enabled: false });
    });

    it('lists, opens, renames and deletes sessions', async () => {
      const listing = api.sessions(2, 10);
      backend
        .expectOne('/api/v1/ai/sessions?page=2&pageSize=10')
        .flush({ items: [], total: 0, page: 2, pageSize: 10 });
      await listing;

      const opening = api.session('s1');
      backend.expectOne('/api/v1/ai/sessions/s1').flush({ session: {}, messages: [] });
      await opening;

      const renaming = api.renameSession('s1', 'Invoices');
      const rename = backend.expectOne({ method: 'PATCH', url: '/api/v1/ai/sessions/s1' });
      expect(rename.request.body).toEqual({ title: 'Invoices' });
      rename.flush({ id: 's1', title: 'Invoices' });
      await renaming;

      const deleting = api.deleteSession('s1');
      backend.expectOne({ method: 'DELETE', url: '/api/v1/ai/sessions/s1' }).flush(null);
      await deleting;
    });

    it('confirms with an empty JSON body, or with the destructive acknowledgement', async () => {
      const plain = api.confirm('a1');
      const first = backend.expectOne({ method: 'POST', url: '/api/v1/ai/actions/a1/confirm' });
      expect(first.request.body).toEqual({});
      first.flush({ action: { id: 'a1', status: 'done' } });
      expect(await plain).toMatchObject({ id: 'a1', status: 'done' });

      const destructive = api.confirm('a2', { acknowledgeDestructive: true });
      const second = backend.expectOne({ method: 'POST', url: '/api/v1/ai/actions/a2/confirm' });
      expect(second.request.body).toEqual({ acknowledgeDestructive: true });
      second.flush({ action: { id: 'a2', status: 'done' } });
      await destructive;
    });

    it('confirms with a multipart file', async () => {
      const file = new File(['%PDF'], 'invoice.pdf', { type: 'application/pdf' });
      const confirming = api.confirm('a1', { file, acknowledgeDestructive: true });
      const call = backend.expectOne({ method: 'POST', url: '/api/v1/ai/actions/a1/confirm' });
      const form = call.request.body as FormData;
      expect(form).toBeInstanceOf(FormData);
      expect((form.get('file') as File).name).toBe('invoice.pdf');
      expect(form.get('acknowledgeDestructive')).toBe('true');
      call.flush({ action: { id: 'a1', status: 'done' } });
      await confirming;
    });

    it('lifts the current action out of the details of a 409 ACTION_NOT_PENDING', async () => {
      const confirming = api.confirm('a1');
      backend.expectOne('/api/v1/ai/actions/a1/confirm').flush(
        {
          code: 'ACTION_NOT_PENDING',
          message: 'Already done',
          details: { action: { id: 'a1', status: 'done' } },
        },
        { status: 409, statusText: 'Conflict' },
      );
      expect(await rejection(confirming)).toMatchObject({
        status: 409,
        code: 'ACTION_NOT_PENDING',
        message: 'Already done',
        action: { id: 'a1', status: 'done' },
      });
    });

    it('falls back to a top-level action on a 409', async () => {
      const confirming = api.confirm('a1');
      backend
        .expectOne('/api/v1/ai/actions/a1/confirm')
        .flush(
          { code: 'ACTION_NOT_PENDING', message: 'Done', action: { id: 'a1', status: 'done' } },
          { status: 409, statusText: 'Conflict' },
        );
      expect((await rejection(confirming)).action).toMatchObject({ id: 'a1' });
    });

    it('passes a service error through unchanged', async () => {
      const confirming = api.confirm('a1');
      backend
        .expectOne('/api/v1/ai/actions/a1/confirm')
        .flush(
          { code: 'RECORD_CHECKED_OUT', message: 'Checked out by Bob' },
          { status: 409, statusText: 'Conflict' },
        );
      expect(await rejection(confirming)).toMatchObject({
        code: 'RECORD_CHECKED_OUT',
        message: 'Checked out by Bob',
        action: null,
      });
    });

    it('cancels an action', async () => {
      const cancelling = api.cancel('a1');
      backend
        .expectOne({ method: 'POST', url: '/api/v1/ai/actions/a1/cancel' })
        .flush({ action: { id: 'a1', status: 'cancelled' } });
      expect(await cancelling).toMatchObject({ status: 'cancelled' });
    });
  });
});
