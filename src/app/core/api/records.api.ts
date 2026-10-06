import { inject, Injectable } from '@angular/core';
import type {
  AuditActivityPage,
  Page,
  RecordDetail,
  RecordItem,
  TagCount,
  Version,
} from '../models';
import { ApiService, type QueryParams } from './api.service';

export interface RecordQuery {
  q?: string;
  contentTypeId?: string;
  folderId?: string;
  tags?: string[];
  includeSubfolders?: boolean;
  dateField?: 'createdAt' | 'updatedAt';
  from?: string;
  to?: string;
  sort?: 'name' | 'createdAt' | 'updatedAt';
  order?: 'asc' | 'desc';
  metadata?: Record<string, string>;
  page?: number;
  pageSize?: number;
}

export interface NewRecord {
  name: string;
  contentTypeId: string;
  folderId: string;
  metadata: Record<string, unknown>;
  comment?: string;
  tags?: string[];
  file?: File | null;
}

export interface NewVersion {
  metadata?: Record<string, unknown>;
  comment?: string;
  file?: File | null;
}

@Injectable({ providedIn: 'root' })
export class RecordsApi {
  private readonly api = inject(ApiService);

  list(query: RecordQuery): Promise<Page<RecordItem>> {
    return this.api.get<Page<RecordItem>>('/records', this.params(query));
  }

  exportCsv(query: RecordQuery): Promise<Blob> {
    return this.api.download('/records/export', this.params(query));
  }

  activity(id: string, page: number, pageSize: number): Promise<AuditActivityPage> {
    return this.api.get<AuditActivityPage>(`/records/${id}/activity`, { page, pageSize });
  }

  private params(query: RecordQuery): QueryParams {
    const params: QueryParams = {
      q: query.q,
      contentTypeId: query.contentTypeId,
      folderId: query.folderId,
      tag: query.tags && query.tags.length > 0 ? query.tags.join(',') : undefined,
      includeSubfolders:
        query.includeSubfolders === undefined ? undefined : String(query.includeSubfolders),
      dateField: query.dateField,
      from: query.from,
      to: query.to,
      sort: query.sort,
      order: query.order,
      page: query.page,
      pageSize: query.pageSize,
    };
    for (const [key, value] of Object.entries(query.metadata ?? {})) {
      if (value.trim() !== '') params[`meta.${key}`] = value.trim();
    }
    return params;
  }

  get(id: string): Promise<RecordDetail> {
    return this.api.get<RecordDetail>(`/records/${id}`);
  }

  create(input: NewRecord): Promise<RecordItem> {
    const form = new FormData();
    form.append('name', input.name);
    form.append('contentTypeId', input.contentTypeId);
    form.append('folderId', input.folderId);
    form.append('metadata', JSON.stringify(input.metadata));
    if (input.comment) form.append('comment', input.comment);
    if (input.tags && input.tags.length > 0) form.append('tags', JSON.stringify(input.tags));
    if (input.file) form.append('file', input.file, input.file.name);
    return this.api.postForm<RecordItem>('/records', form);
  }

  rename(id: string, name: string): Promise<RecordItem> {
    return this.api.patch<RecordItem>(`/records/${id}`, { name });
  }

  setTags(id: string, tags: string[]): Promise<RecordItem> {
    return this.api.put<RecordItem>(`/records/${id}/tags`, { tags });
  }

  tagCloud(): Promise<TagCount[]> {
    return this.api.get<TagCount[]>('/tags');
  }

  move(id: string, folderId: string): Promise<RecordItem> {
    return this.api.post<RecordItem>(`/records/${id}/move`, { folderId });
  }

  versions(id: string): Promise<Version[]> {
    return this.api.get<Version[]>(`/records/${id}/versions`);
  }

  addVersion(id: string, input: NewVersion): Promise<Version> {
    const form = new FormData();
    if (input.metadata) form.append('metadata', JSON.stringify(input.metadata));
    if (input.comment) form.append('comment', input.comment);
    if (input.file) form.append('file', input.file, input.file.name);
    return this.api.postForm<Version>(`/records/${id}/versions`, form);
  }

  restore(id: string, versionNumber: number, comment?: string): Promise<Version> {
    return this.api.post<Version>(
      `/records/${id}/versions/${versionNumber}/restore`,
      comment ? { comment } : {},
    );
  }

  download(id: string, versionNumber: number | 'current'): Promise<Blob> {
    return this.api.download(
      versionNumber === 'current'
        ? `/records/${id}/content`
        : `/records/${id}/versions/${versionNumber}/content`,
    );
  }

  checkOut(id: string): Promise<RecordItem> {
    return this.api.post<RecordItem>(`/records/${id}/checkout`);
  }

  checkIn(id: string): Promise<RecordItem> {
    return this.api.post<RecordItem>(`/records/${id}/checkin`);
  }

  forceRelease(id: string): Promise<RecordItem> {
    return this.api.post<RecordItem>(`/records/${id}/force-release`);
  }

  trash(id: string): Promise<void> {
    return this.api.delete(`/records/${id}`);
  }
}

export interface BulkResult {
  succeeded: number;
  failed: number;
  results: { id: string; ok: boolean; code?: string; message?: string }[];
}

@Injectable({ providedIn: 'root' })
export class BulkApi {
  private readonly api = inject(ApiService);

  move(ids: string[], folderId: string): Promise<BulkResult> {
    return this.api.post<BulkResult>('/bulk/records/move', { ids, folderId });
  }

  trash(ids: string[]): Promise<BulkResult> {
    return this.api.post<BulkResult>('/bulk/records/trash', { ids });
  }

  tags(ids: string[], add: string[], remove: string[]): Promise<BulkResult> {
    return this.api.post<BulkResult>('/bulk/records/tags', { ids, add, remove });
  }
}
