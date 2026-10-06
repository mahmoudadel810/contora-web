import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { toApiError } from './api-error';
import { API_TIMEOUT_MS, ApiService, RequestTimeoutError, withTimeout } from './api.service';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('withTimeout', () => {
  it('fails with a RequestTimeoutError when nothing arrives in time', async () => {
    const never = new Subject<number>();
    const result = new Promise((resolve, reject) =>
      withTimeout(never, 5).subscribe({ next: resolve, error: reject }),
    );
    await expect(result).rejects.toBeInstanceOf(RequestTimeoutError);
  });

  it('passes an answer that arrives in time', async () => {
    const source = new Subject<number>();
    const result = new Promise((resolve, reject) =>
      withTimeout(source, 1000).subscribe({ next: resolve, error: reject }),
    );
    source.next(42);
    await expect(result).resolves.toBe(42);
  });
});

describe('ApiService timeout', () => {
  let api: ApiService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_TIMEOUT_MS, useValue: 10 },
      ],
    });
    api = TestBed.inject(ApiService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('turns a request without an answer into a TIMEOUT error and cancels it', async () => {
    const pending = api.get('/folders/root');
    const request = backend.expectOne('/api/v1/folders/root');
    const error = await pending.catch((e: unknown) => e);
    expect(toApiError(error)).toEqual({
      status: 0,
      code: 'TIMEOUT',
      message: 'The server took too long to respond',
      details: [],
    });
    expect(request.cancelled).toBe(true);
  });

  it('applies to writes as well', async () => {
    const pending = api.post('/folders', { name: 'x' });
    backend.expectOne('/api/v1/folders');
    expect(toApiError(await pending.catch((e: unknown) => e)).code).toBe('TIMEOUT');
  });

  it('does not time out uploads or downloads', async () => {
    const upload = api.postForm<{ ok: boolean }>('/records', new FormData());
    const download = api.download('/records/1/versions/current/file');
    await wait(30);
    backend.expectOne('/api/v1/records').flush({ ok: true });
    backend
      .expectOne('/api/v1/records/1/versions/current/file')
      .flush(new Blob(['data']), { status: 200, statusText: 'OK' });
    await expect(upload).resolves.toEqual({ ok: true });
    expect(await download).toBeInstanceOf(Blob);
  });

  it('answers normally within the limit', async () => {
    const pending = api.get<{ id: string }>('/folders/root');
    backend.expectOne('/api/v1/folders/root').flush({ id: 'root' });
    await expect(pending).resolves.toEqual({ id: 'root' });
  });
});
