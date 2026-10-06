import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { SessionStore } from '../auth/session.store';
import { ApiService } from './api.service';
import { toApiError } from './api-error';
import {
  UNAUTHENTICATED,
  type ActionView,
  type AssistantError,
  type AssistantStatus,
  type ChatRequest,
  type Frame,
  type SessionDetail,
  type SessionPage,
  type SessionView,
} from './assistant.types';
import { NdjsonDecoder } from './ndjson';

export const ASSISTANT_FETCH = new InjectionToken<typeof fetch>('ASSISTANT_FETCH', {
  providedIn: 'root',
  factory: () => globalThis.fetch.bind(globalThis),
});

const CHAT_URL = '/api/v1/ai/chat';

type Body = Record<string, unknown>;

const isBody = (value: unknown): value is Body =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function retryAfterOf(body: unknown, header: string | null): number | null {
  const details = isBody(body) ? body['details'] : null;
  const fromBody = isBody(details) ? details['retryAfterSeconds'] : undefined;
  if (typeof fromBody === 'number' && Number.isFinite(fromBody)) return fromBody;
  const fromHeader = header === null ? NaN : Number(header);
  return Number.isFinite(fromHeader) && header !== '' ? fromHeader : null;
}

const asAction = (value: unknown): ActionView | null =>
  isBody(value) && typeof value['id'] === 'string' ? (value as unknown as ActionView) : null;

function actionOf(body: unknown): ActionView | null {
  if (!isBody(body)) return null;
  const details = body['details'];
  return (isBody(details) ? asAction(details['action']) : null) ?? asAction(body['action']);
}

export function toAssistantError(error: unknown): AssistantError {
  const base = toApiError(error);
  if (error instanceof HttpErrorResponse) {
    return {
      ...base,
      retryAfterSeconds: retryAfterOf(error.error, error.headers?.get('retry-after') ?? null),
      action: actionOf(error.error),
    };
  }
  const extras = error as Partial<AssistantError> | null;
  return {
    ...base,
    retryAfterSeconds: extras?.retryAfterSeconds ?? null,
    action: extras?.action ?? null,
  };
}

async function errorOfResponse(response: Response): Promise<AssistantError> {
  const body: unknown = await response.json().catch(() => null);
  const code = isBody(body) && typeof body['code'] === 'string' ? body['code'] : null;
  const message = isBody(body) && typeof body['message'] === 'string' ? body['message'] : null;
  const details = isBody(body) && Array.isArray(body['details']) ? body['details'] : [];
  return {
    status: response.status,
    code: code ?? `HTTP_${response.status}`,
    message: message ?? (response.statusText || 'Something went wrong'),
    details,
    retryAfterSeconds: retryAfterOf(body, response.headers.get('retry-after')),
    action: actionOf(body),
  };
}

const networkError = (): AssistantError => ({
  status: 0,
  code: 'NETWORK',
  message: 'Cannot reach the server',
  details: [],
  retryAfterSeconds: null,
  action: null,
});

const signedOut = (): AssistantError => ({
  status: 401,
  code: UNAUTHENTICATED,
  message: 'Your session has ended. Sign in again.',
  details: [],
  retryAfterSeconds: null,
  action: null,
});

export const BAD_RESPONSE = 'AI_BAD_RESPONSE';

const badResponse = (status: number): AssistantError => ({
  status,
  code: BAD_RESPONSE,
  message: 'The assistant answered in a format this page cannot read.',
  details: [],
  retryAfterSeconds: null,
  action: null,
});

const isNdjson = (response: Response): boolean =>
  (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() ===
  'application/x-ndjson';

async function release(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

const isAbort = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

async function* framesOf(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): AsyncGenerator<Frame> {
  const reader = body.getReader();
  const decoder = new NdjsonDecoder();
  const cancel = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (error) {
        if (signal.aborted) return;
        throw error;
      }
      if (signal.aborted) return;
      if (chunk.done) break;
      yield* decoder.push(chunk.value);
    }
    yield* decoder.end();
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

export interface ConfirmOptions {
  file?: File | null;
  acknowledgeDestructive?: boolean;
}

@Injectable({ providedIn: 'root' })
export class AssistantApi {
  private readonly api = inject(ApiService);
  private readonly signedIn = inject(SessionStore);
  private readonly auth = inject(AuthService);
  private readonly fetch = inject(ASSISTANT_FETCH);

  status(): Promise<AssistantStatus> {
    return this.wrap(this.api.get<AssistantStatus>('/ai/status'));
  }

  sessions(page = 1, pageSize = 20): Promise<SessionPage> {
    return this.wrap(this.api.get<SessionPage>('/ai/sessions', { page, pageSize }));
  }

  session(id: string): Promise<SessionDetail> {
    return this.wrap(this.api.get<SessionDetail>(`/ai/sessions/${encodeURIComponent(id)}`));
  }

  renameSession(id: string, title: string): Promise<SessionView> {
    return this.wrap(
      this.api.patch<SessionView>(`/ai/sessions/${encodeURIComponent(id)}`, { title }),
    );
  }

  deleteSession(id: string): Promise<void> {
    return this.wrap(this.api.delete<void>(`/ai/sessions/${encodeURIComponent(id)}`));
  }

  async confirm(id: string, options: ConfirmOptions = {}): Promise<ActionView> {
    const path = `/ai/actions/${encodeURIComponent(id)}/confirm`;
    const acknowledge = options.acknowledgeDestructive === true;
    let answer: Promise<{ action: ActionView }>;
    if (options.file) {
      const form = new FormData();
      form.append('file', options.file);
      if (acknowledge) form.append('acknowledgeDestructive', 'true');
      answer = this.api.postForm(path, form);
    } else {
      answer = this.api.post(path, acknowledge ? { acknowledgeDestructive: true } : {});
    }
    return (await this.wrap(answer)).action;
  }

  async cancel(id: string): Promise<ActionView> {
    const path = `/ai/actions/${encodeURIComponent(id)}/cancel`;
    return (await this.wrap(this.api.post<{ action: ActionView }>(path))).action;
  }

  async chat(request: ChatRequest, signal: AbortSignal): Promise<AsyncIterable<Frame>> {
    const sender = this.signedIn.user()?.id ?? null;
    let response = await this.post(request, signal, this.signedIn.accessToken());
    if (response.status === 401) {
      await release(response);
      if (!this.signedIn.isSignedIn() || sender === null) throw signedOut();
      const refreshed = await this.auth.refresh();
      if (!refreshed || refreshed.user.id !== sender) throw signedOut();
      response = await this.post(request, signal, refreshed.accessToken);
    }
    if (!response.ok) throw await errorOfResponse(response);
    if (!response.body) throw networkError();
    if (!isNdjson(response)) {
      await release(response);
      throw badResponse(response.status);
    }
    return framesOf(response.body, signal);
  }

  private async post(
    request: ChatRequest,
    signal: AbortSignal,
    token: string | null,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/x-ndjson',
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    try {
      return await this.fetch(CHAT_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(request),
        signal,
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      });
    } catch (error) {
      if (isAbort(error) || signal.aborted) throw error;
      throw networkError();
    }
  }

  private async wrap<T>(call: Promise<T>): Promise<T> {
    try {
      return await call;
    } catch (error) {
      throw toAssistantError(error);
    }
  }
}
