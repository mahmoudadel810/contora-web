import { inject, Injectable } from '@angular/core';
import type { RecordItem } from '../models';
import { ApiService } from './api.service';

export interface RecentRecord {
  record: RecordItem;
  viewedAt: string;
}

@Injectable({ providedIn: 'root' })
export class MyRecordsApi {
  private readonly api = inject(ApiService);

  favorites(): Promise<RecordItem[]> {
    return this.api.get<RecordItem[]>('/me/favorites');
  }

  recent(): Promise<RecentRecord[]> {
    return this.api.get<RecentRecord[]>('/me/recent');
  }

  async isFavorite(recordId: string): Promise<boolean> {
    return (await this.api.get<{ favorite: boolean }>(`/records/${recordId}/favorite`)).favorite;
  }

  setFavorite(recordId: string, favorite: boolean): Promise<void> {
    return favorite
      ? this.api.put<void>(`/records/${recordId}/favorite`, {})
      : this.api.delete(`/records/${recordId}/favorite`);
  }

  viewed(recordId: string): Promise<void> {
    return this.api.post<void>(`/records/${recordId}/views`);
  }
}
