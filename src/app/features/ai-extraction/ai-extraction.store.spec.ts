import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AiExtractionApi, type ExtractionJobView } from '../../core/api/ai-extraction.api';
import { SessionStore } from '../../core/auth/session.store';
import type { RecordItem, Session } from '../../core/models';
import { AiExtractionStore } from './ai-extraction.store';

const session = (id: string): Session =>
  ({
    user: { id, email: `${id}@x.test`, displayName: id, role: 'member' },
    tenant: { id: 't', name: 'Acme' },
    accessToken: 'token',
    expiresIn: 900,
  }) as Session;

const job = (overrides: Partial<ExtractionJobView> = {}): ExtractionJobView => ({
  id: 'j1',
  status: 'queued',
  stage: null,
  contentTypeId: 't1',
  schemaVersion: 1,
  file: { fileName: 'a.txt', kind: 'text', size: 3 },
  text: { source: null, truncated: false },
  fields: null,
  errorCode: null,
  errorReason: null,
  retryable: false,
  recordId: null,
  expiresAt: '2026-10-01T12:00:00.000Z',
  ...overrides,
});

const httpError = (status: number, body: unknown = { code: 'X', message: 'x' }) =>
  new HttpErrorResponse({ status, error: body });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('AiExtractionStore', () => {
  const api = {
    status: vi.fn<AiExtractionApi['status']>(),
    start: vi.fn<AiExtractionApi['start']>(),
    get: vi.fn<AiExtractionApi['get']>(),
    confirm: vi.fn<AiExtractionApi['confirm']>(),
    discard: vi.fn<AiExtractionApi['discard']>(),
  };
  let store: AiExtractionStore;
  let sessions: SessionStore;
  const file = new File(['abc'], 'a.txt', { type: 'text/plain' });
  const body = { name: 'n', contentTypeId: 't1', folderId: 'f1', metadata: {} };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [{ provide: AiExtractionApi, useValue: api }] });
    store = TestBed.inject(AiExtractionStore);
    sessions = TestBed.inject(SessionStore);
    sessions.start(session('a'));
    api.start.mockResolvedValue(job());
    api.get.mockResolvedValue(job({ status: 'processing', stage: 'text' }));
    api.discard.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('polling', () => {
    it('polls every second for the first ten seconds, then every two seconds', async () => {
      await store.start(file, 't1', 'f1');
      expect(api.get).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(api.get).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(9_000);
      expect(api.get).toHaveBeenCalledTimes(10);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(api.get).toHaveBeenCalledTimes(10);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(api.get).toHaveBeenCalledTimes(11);
      await vi.advanceTimersByTimeAsync(4_000);
      expect(api.get).toHaveBeenCalledTimes(13);
      expect(api.get).toHaveBeenCalledWith('j1');
    });

    it('keeps the latest answer and stops once the job is no longer running', async () => {
      await store.start(file, 't1', 'f1');
      expect(store.job('j1')?.status).toBe('queued');
      api.get.mockResolvedValueOnce(job({ status: 'processing', stage: 'fields' }));
      await vi.advanceTimersByTimeAsync(1_000);
      expect(store.job('j1')?.stage).toBe('fields');
      api.get.mockResolvedValueOnce(job({ status: 'ready', fields: [] }));
      await vi.advanceTimersByTimeAsync(1_000);
      expect(store.job('j1')?.status).toBe('ready');
      await vi.advanceTimersByTimeAsync(20_000);
      expect(api.get).toHaveBeenCalledTimes(2);
    });

    it('stops on a failed job too, which stays confirmable', async () => {
      await store.start(file, 't1', 'f1');
      api.get.mockResolvedValueOnce(job({ status: 'failed', errorCode: 'AI_UNAVAILABLE' }));
      await vi.advanceTimersByTimeAsync(1_000);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(api.get).toHaveBeenCalledTimes(1);
      expect(store.job('j1')?.status).toBe('failed');
    });

    it('stops on 404 and reports the job gone', async () => {
      await store.start(file, 't1', 'f1');
      api.get.mockRejectedValueOnce(httpError(404, { code: 'NOT_FOUND', message: 'Not found' }));
      await vi.advanceTimersByTimeAsync(1_000);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(api.get).toHaveBeenCalledTimes(1);
      expect(store.gone('j1')).toBe(true);
      expect(store.job('j1')).toBeNull();
    });

    it('keeps polling through a network error', async () => {
      await store.start(file, 't1', 'f1');
      api.get.mockRejectedValueOnce(httpError(0));
      await vi.advanceTimersByTimeAsync(1_000);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(api.get).toHaveBeenCalledTimes(2);
      expect(store.job('j1')?.status).toBe('processing');
    });

    it('stops when the component stops it', async () => {
      await store.start(file, 't1', 'f1');
      await vi.advanceTimersByTimeAsync(1_000);
      store.stop('j1');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(api.get).toHaveBeenCalledTimes(1);
    });

    it('pauses while the tab is hidden and reads at once when it is shown again', async () => {
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
      await store.start(file, 't1', 'f1');
      await vi.advanceTimersByTimeAsync(1_000);
      expect(api.get).toHaveBeenCalledTimes(1);
      hidden.mockReturnValue(true);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(api.get).toHaveBeenCalledTimes(1);
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
      expect(api.get).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(api.get).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(api.get).toHaveBeenCalledTimes(3);
    });
  });

  describe('stale answers', () => {
    it('ignores a poll answer that arrives after a confirm started', async () => {
      const late = deferred<ExtractionJobView>();
      api.get.mockReturnValueOnce(late.promise);
      api.confirm.mockResolvedValue({ id: 'r1' } as RecordItem);
      await store.start(file, 't1', 'f1');
      await vi.advanceTimersByTimeAsync(1_000);
      await store.confirm('j1', body);
      late.resolve(job({ status: 'processing', stage: 'fields' }));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(store.job('j1')).toMatchObject({ status: 'confirmed', recordId: 'r1' });
      expect(api.get).toHaveBeenCalledTimes(1);
    });

    it('ignores an answer for another job id', async () => {
      await store.start(file, 't1', 'f1');
      api.get.mockResolvedValueOnce(job({ id: 'j2', status: 'ready' }));
      await vi.advanceTimersByTimeAsync(1_000);
      expect(store.job('j1')?.status).toBe('queued');
      expect(store.job('j2')).toBeNull();
    });

    it('ignores the answer of a stopped poll', async () => {
      const late = deferred<ExtractionJobView>();
      api.get.mockReturnValueOnce(late.promise);
      await store.start(file, 't1', 'f1');
      await vi.advanceTimersByTimeAsync(1_000);
      store.stop('j1');
      late.resolve(job({ status: 'ready', fields: [] }));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.job('j1')?.status).toBe('queued');
    });
  });

  describe('per user', () => {
    it('shows a job only to the user who started it and stops polling on sign-out', async () => {
      await store.start(file, 't1', 'f1');
      expect(store.job('j1')).not.toBeNull();
      sessions.clear();
      expect(store.job('j1')).toBeNull();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(api.get).not.toHaveBeenCalled();
      sessions.start(session('b'));
      expect(store.job('j1')).toBeNull();
    });

    it('drops a late poll answer for the previous user', async () => {
      const late = deferred<ExtractionJobView>();
      api.get.mockReturnValueOnce(late.promise);
      await store.start(file, 't1', 'f1');
      await vi.advanceTimersByTimeAsync(1_000);
      sessions.start(session('b'));
      late.resolve(job({ status: 'ready', fields: [] }));
      await vi.advanceTimersByTimeAsync(0);
      expect(store.job('j1')).toBeNull();
      sessions.start(session('a'));
      TestBed.tick();
      expect(store.job('j1')).toBeNull();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(api.get).toHaveBeenCalledTimes(1);
    });

    it('forgets the jobs at sign-out itself, before any further call into the store', async () => {
      await store.start(file, 't1', 'f1');
      expect(store.job('j1')?.status).toBe('queued');
      sessions.clear();
      TestBed.tick();
      sessions.start(session('a'));
      expect(store.job('j1')).toBeNull();
      expect(store.gone('j1')).toBe(false);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(api.get).not.toHaveBeenCalled();
    });

    it('does not keep a job whose start answered after a sign-out', async () => {
      const late = deferred<ExtractionJobView>();
      api.start.mockReturnValueOnce(late.promise);
      const starting = store.start(file, 't1', 'f1');
      sessions.clear();
      sessions.start(session('b'));
      late.resolve(job());
      await starting;
      expect(store.job('j1')).toBeNull();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(api.get).not.toHaveBeenCalled();
    });

    it('asks for the AI status once per user and fails soft', async () => {
      api.status.mockResolvedValue({ enabled: true, reason: null });
      expect(await store.aiStatus()).toEqual({ enabled: true, reason: null });
      await store.aiStatus();
      expect(api.status).toHaveBeenCalledTimes(1);
      sessions.start(session('b'));
      api.status.mockRejectedValueOnce(httpError(404));
      expect((await store.aiStatus()).enabled).toBe(false);
      await store.aiStatus();
      expect(api.status).toHaveBeenCalledTimes(3);
    });
  });

  describe('confirm and discard', () => {
    it('never discards while a confirm is in flight, nor after it succeeded', async () => {
      const confirming = deferred<RecordItem>();
      api.confirm.mockReturnValueOnce(confirming.promise);
      await store.start(file, 't1', 'f1');
      const saving = store.confirm('j1', body);
      expect(store.isConfirming('j1')).toBe(true);
      await store.discard('j1');
      expect(api.discard).not.toHaveBeenCalled();
      confirming.resolve({ id: 'r1' } as RecordItem);
      await saving;
      await store.discard('j1');
      expect(api.discard).not.toHaveBeenCalled();
    });

    it('treats a 409 that names the record as confirmed and still reports it', async () => {
      api.confirm.mockRejectedValueOnce(
        httpError(409, {
          code: 'EXTRACTION_NOT_CONFIRMABLE',
          message: 'Already confirmed',
          details: { status: 'confirmed', recordId: 'r7' },
        }),
      );
      await store.start(file, 't1', 'f1');
      await expect(store.confirm('j1', body)).rejects.toMatchObject({
        code: 'EXTRACTION_NOT_CONFIRMABLE',
        job: { recordId: 'r7' },
      });
      expect(store.job('j1')).toMatchObject({ status: 'confirmed', recordId: 'r7' });
      await store.discard('j1');
      expect(api.discard).not.toHaveBeenCalled();
    });

    it('reads the job again after a refused confirm, and allows a discard then', async () => {
      api.confirm.mockRejectedValueOnce(
        httpError(400, { code: 'VALIDATION_FAILED', message: 'Invalid', details: [] }),
      );
      api.get.mockResolvedValueOnce(
        job({ status: 'failed', errorCode: 'EXTRACTION_INTERRUPTED', errorReason: 'confirm' }),
      );
      await store.start(file, 't1', 'f1');
      await expect(store.confirm('j1', body)).rejects.toMatchObject({ status: 400 });
      await vi.advanceTimersByTimeAsync(0);
      expect(store.job('j1')).toMatchObject({ status: 'failed', errorReason: 'confirm' });
      await store.discard('j1');
      expect(api.discard).toHaveBeenCalledWith('j1');
    });

    it('stops polling and forgets the job on discard', async () => {
      await store.start(file, 't1', 'f1');
      await store.discard('j1');
      expect(api.discard).toHaveBeenCalledWith('j1');
      expect(store.job('j1')).toBeNull();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(api.get).not.toHaveBeenCalled();
    });
  });
});
