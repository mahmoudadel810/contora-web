import { inject, Injectable } from '@angular/core';
import type { SessionList } from '../models';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class SessionsApi {
  private readonly api = inject(ApiService);

  listOwn(): Promise<SessionList> {
    return this.api.get<SessionList>('/auth/sessions', undefined, { withCredentials: true });
  }

  revokeOwn(sessionId: string): Promise<void> {
    return this.api.delete(`/auth/sessions/${encodeURIComponent(sessionId)}`, {
      withCredentials: true,
    });
  }

  revokeOthers(): Promise<{ revoked: number }> {
    return this.api.delete<{ revoked: number }>('/auth/sessions', { withCredentials: true });
  }

  listFor(userId: string): Promise<SessionList> {
    return this.api.get<SessionList>(`/members/${encodeURIComponent(userId)}/sessions`);
  }

  revokeFor(userId: string, sessionId: string): Promise<void> {
    return this.api.delete(
      `/members/${encodeURIComponent(userId)}/sessions/${encodeURIComponent(sessionId)}`,
    );
  }

  revokeAllFor(userId: string): Promise<{ revoked: number }> {
    return this.api.delete<{ revoked: number }>(`/members/${encodeURIComponent(userId)}/sessions`);
  }
}
