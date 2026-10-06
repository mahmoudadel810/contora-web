import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { RecordItem } from '../models';
import {
  AI_EXTRACTION_MAX_FILE_BYTES,
  AiExtractionApi,
  type AiExtractionError,
  type ExtractionJobView,
} from './ai-extraction.api';

const job: ExtractionJobView = {
  id: 'j1',
  status: 'queued',
  stage: null,
  contentTypeId: 't1',
  schemaVersion: 1,
  file: { fileName: 'invoice.txt', kind: 'text', size: 12 },
  text: { source: null, truncated: false },
  fields: null,
  errorCode: null,
  errorReason: null,
  retryable: false,
  recordId: null,
  expiresAt: '2026-10-01T12:00:00.000Z',
};

describe('AiExtractionApi', () => {
  let api: AiExtractionApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(AiExtractionApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('reads whether AI is configured', async () => {
    const reading = api.status();
    backend
      .expectOne({ method: 'GET', url: '/api/v1/ai/status' })
      .flush({ enabled: false, reason: 'NOT_CONFIGURED', model: null });
    expect(await reading).toMatchObject({ enabled: false, reason: 'NOT_CONFIGURED' });
  });

  it('starts a job with the file, the content type and the folder as one multipart upload', async () => {
    const file = new File(['ACME-001 total 1250'], 'invoice.txt', { type: 'text/plain' });
    const starting = api.start(file, 't1', 'f1');
    const request = backend.expectOne({ method: 'POST', url: '/api/v1/ai/extractions' });
    const body = request.request.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('contentTypeId')).toBe('t1');
    expect(body.get('folderId')).toBe('f1');
    expect((body.get('file') as File).name).toBe('invoice.txt');
    request.flush(job, { status: 202, statusText: 'Accepted' });
    expect(await starting).toEqual(job);
  });

  it('reads one job', async () => {
    const reading = api.get('j1');
    backend
      .expectOne({ method: 'GET', url: '/api/v1/ai/extractions/j1' })
      .flush({ ...job, status: 'ready' });
    expect((await reading).status).toBe('ready');
  });

  it('confirms with the record fields as JSON and no file', async () => {
    const body = {
      name: 'Invoice ACME-001',
      contentTypeId: 't1',
      folderId: 'f1',
      metadata: { supplier: 'Acme' },
      tags: ['urgent'],
      comment: 'From the scan',
    };
    const confirming = api.confirm('j1', body);
    const request = backend.expectOne({
      method: 'POST',
      url: '/api/v1/ai/extractions/j1/confirm',
    });
    expect(request.request.body).toEqual(body);
    expect(request.request.body).not.toBeInstanceOf(FormData);
    request.flush({ id: 'r1', name: 'Invoice ACME-001' } as RecordItem, {
      status: 201,
      statusText: 'Created',
    });
    expect((await confirming).id).toBe('r1');
  });

  it('discards a job', async () => {
    const discarding = api.discard('j1');
    backend
      .expectOne({ method: 'DELETE', url: '/api/v1/ai/extractions/j1' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await discarding;
  });

  it('carries the job status and the record of a refused confirm', async () => {
    const confirming = api.confirm('j1', {
      name: 'n',
      contentTypeId: 't1',
      folderId: 'f1',
      metadata: {},
    });
    backend.expectOne('/api/v1/ai/extractions/j1/confirm').flush(
      {
        statusCode: 409,
        code: 'EXTRACTION_NOT_CONFIRMABLE',
        message: 'This extraction can no longer be confirmed',
        details: { status: 'confirmed', recordId: 'r9' },
      },
      { status: 409, statusText: 'Conflict' },
    );
    const error = (await confirming.catch((e: unknown) => e)) as AiExtractionError;
    expect(error).toMatchObject({
      status: 409,
      code: 'EXTRACTION_NOT_CONFIRMABLE',
      message: 'This extraction can no longer be confirmed',
      job: { status: 'confirmed', recordId: 'r9' },
    });
  });

  it('reports a claimed confirm without a record yet', async () => {
    const confirming = api.confirm('j1', {
      name: 'n',
      contentTypeId: 't1',
      folderId: 'f1',
      metadata: {},
    });
    backend
      .expectOne('/api/v1/ai/extractions/j1/confirm')
      .flush(
        { code: 'EXTRACTION_NOT_CONFIRMABLE', message: 'Busy', details: { status: 'ready' } },
        { status: 409, statusText: 'Conflict' },
      );
    const error = (await confirming.catch((e: unknown) => e)) as AiExtractionError;
    expect(error.job).toEqual({ status: 'ready', recordId: null, saving: true });
  });

  it('keeps the field errors of a create refused at confirm', async () => {
    const confirming = api.confirm('j1', {
      name: 'n',
      contentTypeId: 't1',
      folderId: 'f1',
      metadata: {},
    });
    backend.expectOne('/api/v1/ai/extractions/j1/confirm').flush(
      {
        code: 'VALIDATION_FAILED',
        message: 'Invalid metadata',
        details: [{ path: 'metadata.supplier', message: 'Required' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    const error = (await confirming.catch((e: unknown) => e)) as AiExtractionError;
    expect(error.details).toEqual([{ path: 'metadata.supplier', message: 'Required' }]);
    expect(error.job).toBeUndefined();
  });

  it('reads the server limit of a refused upload', async () => {
    const starting = api.start(new File(['x'], 'big.txt'), 't1', 'f1');
    backend
      .expectOne('/api/v1/ai/extractions')
      .flush(
        { code: 'FILE_TOO_LARGE', message: 'File too large', details: { maxMb: 20 } },
        { status: 413, statusText: 'Payload Too Large' },
      );
    const error = (await starting.catch((e: unknown) => e)) as AiExtractionError;
    expect(error).toMatchObject({ status: 413, code: 'FILE_TOO_LARGE', maxMb: 20, details: [] });
  });

  it('checks files in the browser against 20 MiB', () => {
    expect(AI_EXTRACTION_MAX_FILE_BYTES).toBe(20_971_520);
  });
});
