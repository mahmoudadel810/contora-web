import { HttpBackend, HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_TIMEOUT_MS, withTimeout } from './api.service';
import type { PublicShareResolution, UnlockResult } from './share-links.models';

const API_BASE = '/api/v1';
const BASE = `${API_BASE}/public/share-link`;

export type ShareDisposition = 'inline' | 'attachment';

@Injectable({ providedIn: 'root' })
export class PublicShareApi {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly timeoutMs = inject(API_TIMEOUT_MS);

  resolve(token: string, access?: string): Promise<PublicShareResolution> {
    return this.call(
      this.http.get<PublicShareResolution>(BASE, { headers: headersFor(token, access) }),
    );
  }

  unlock(token: string, password: string): Promise<UnlockResult> {
    return this.call(
      this.http.post<UnlockResult>(`${BASE}/unlock`, { password }, { headers: headersFor(token) }),
    );
  }

  async content(
    token: string,
    access: string | undefined,
    disposition: ShareDisposition,
  ): Promise<Blob> {
    try {
      return await firstValueFrom(
        this.http.get(`${BASE}/content`, {
          headers: headersFor(token, access),
          params: { disposition },
          responseType: 'blob',
        }),
      );
    } catch (error) {
      throw await withJsonBody(error);
    }
  }

  private call<T>(request: Observable<T>): Promise<T> {
    return firstValueFrom(withTimeout(request, this.timeoutMs));
  }
}

async function withJsonBody(error: unknown): Promise<unknown> {
  if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob)) return error;
  let body: unknown;
  try {
    body = JSON.parse(await error.error.text());
  } catch {
    return error;
  }
  return new HttpErrorResponse({
    error: body,
    headers: error.headers,
    status: error.status,
    statusText: error.statusText,
    url: error.url ?? undefined,
  });
}

function headersFor(token: string, access?: string): HttpHeaders {
  const headers = new HttpHeaders({ 'X-Share-Token': token });
  return access ? headers.set('X-Share-Access', access) : headers;
}
