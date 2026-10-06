import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { firstValueFrom, Observable, throwError, timeout } from 'rxjs';

export type QueryParams = Record<string, string | number | boolean | undefined | null>;

const BASE = '/api/v1';

export const API_TIMEOUT_MS = new InjectionToken<number>('API_TIMEOUT_MS', {
  providedIn: 'root',
  factory: () => 30_000,
});

export class RequestTimeoutError extends Error {
  constructor(readonly afterMs: number) {
    super('The server took too long to respond');
    this.name = 'RequestTimeoutError';
  }
}

export function withTimeout<T>(source: Observable<T>, ms: number): Observable<T> {
  return source.pipe(
    timeout({ first: ms, with: () => throwError(() => new RequestTimeoutError(ms)) }),
  );
}

function toParams(query?: QueryParams): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '')
      params = params.set(key, String(value));
  }
  return params;
}

export interface RequestOptions {
  withCredentials?: boolean;
}

function credentials(options: RequestOptions): { withCredentials?: true } {
  return options.withCredentials ? { withCredentials: true } : {};
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly timeoutMs = inject(API_TIMEOUT_MS);

  get<T>(path: string, query?: QueryParams, options: RequestOptions = {}): Promise<T> {
    return this.call(
      this.http.get<T>(`${BASE}${path}`, { params: toParams(query), ...credentials(options) }),
    );
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.call(this.http.post<T>(`${BASE}${path}`, body ?? {}));
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return this.call(this.http.patch<T>(`${BASE}${path}`, body));
  }

  put<T>(path: string, body: unknown): Promise<T> {
    return this.call(this.http.put<T>(`${BASE}${path}`, body));
  }

  delete<T = void>(path: string, options: RequestOptions = {}): Promise<T> {
    return this.call(this.http.delete<T>(`${BASE}${path}`, credentials(options)));
  }

  postForm<T>(path: string, form: FormData): Promise<T> {
    return firstValueFrom(this.http.post<T>(`${BASE}${path}`, form));
  }

  download(path: string, query?: QueryParams): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${BASE}${path}`, { params: toParams(query), responseType: 'blob' }),
    );
  }

  private call<T>(request: Observable<T>): Promise<T> {
    return firstValueFrom(withTimeout(request, this.timeoutMs));
  }
}
