import { inject, Injectable } from '@angular/core';
import type { MentionCandidate, RecordCommentItem } from '../models';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class CommentsApi {
  private readonly api = inject(ApiService);

  list(recordId: string): Promise<RecordCommentItem[]> {
    return this.api.get<RecordCommentItem[]>(`/records/${recordId}/comments`);
  }

  async add(recordId: string, body: string): Promise<void> {
    await this.api.post<unknown>(`/records/${recordId}/comments`, { body });
  }

  mentionable(recordId: string, q: string): Promise<{ items: MentionCandidate[] }> {
    return this.api.get<{ items: MentionCandidate[] }>(`/records/${recordId}/mentionable-users`, {
      q,
    });
  }

  remove(recordId: string, commentId: string): Promise<void> {
    return this.api.delete(`/records/${recordId}/comments/${commentId}`);
  }
}
