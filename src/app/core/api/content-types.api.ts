import { inject, Injectable } from '@angular/core';
import type { ContentType, ContentTypeBody, ContentTypeStatus } from '../models';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class ContentTypesApi {
  private readonly api = inject(ApiService);

  list(status: ContentTypeStatus | 'all' = 'all'): Promise<ContentType[]> {
    return this.api.get<ContentType[]>('/content-types', { status });
  }

  get(id: string): Promise<ContentType> {
    return this.api.get<ContentType>(`/content-types/${id}`);
  }

  create(body: ContentTypeBody): Promise<ContentType> {
    return this.api.post<ContentType>('/content-types', body);
  }

  update(id: string, body: ContentTypeBody): Promise<ContentType> {
    return this.api.patch<ContentType>(`/content-types/${id}`, body);
  }

  setArchived(id: string, archived: boolean): Promise<ContentType> {
    return this.api.post<ContentType>(`/content-types/${id}/${archived ? 'archive' : 'unarchive'}`);
  }

  remove(id: string): Promise<void> {
    return this.api.delete(`/content-types/${id}`);
  }
}
