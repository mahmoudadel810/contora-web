import { inject, Injectable } from '@angular/core';
import type { Page } from '../models';
import { ApiService } from './api.service';
import type {
  AdminShareLinkView,
  CreateShareLinkInput,
  ShareLinkCreated,
  ShareLinkListStatus,
  ShareLinkView,
} from './share-links.models';

export interface PageQuery {
  page?: number;
  pageSize?: number;
}

export interface ShareLinkListQuery extends PageQuery {
  status?: ShareLinkListStatus;
}

@Injectable({ providedIn: 'root' })
export class ShareLinksApi {
  private readonly api = inject(ApiService);

  create(recordId: string, input: CreateShareLinkInput): Promise<ShareLinkCreated> {
    return this.api.post<ShareLinkCreated>(
      `/records/${encodeURIComponent(recordId)}/share-links`,
      input,
    );
  }

  listForRecord(recordId: string, query: PageQuery = {}): Promise<Page<ShareLinkView>> {
    return this.api.get<Page<ShareLinkView>>(
      `/records/${encodeURIComponent(recordId)}/share-links`,
      { page: query.page, pageSize: query.pageSize },
    );
  }

  listAll(query: ShareLinkListQuery = {}): Promise<Page<AdminShareLinkView>> {
    return this.api.get<Page<AdminShareLinkView>>('/share-links', {
      status: query.status,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  revoke(id: string): Promise<void> {
    return this.api.delete<void>(`/share-links/${encodeURIComponent(id)}`);
  }
}
