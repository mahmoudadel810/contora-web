import { inject, Injectable } from '@angular/core';
import { ApiService } from './api.service';

export interface SearchCriteria {
  q?: string;
  contentTypeId?: string;
  metaKey?: string;
  metaValue?: string;
  folder?: { id: string; path: string };
  includeSubfolders?: boolean;
  dateField?: 'createdAt' | 'updatedAt';
  from?: string;
  to?: string;
  tags?: string[];
}

export interface SavedSearch {
  id: string;
  name: string;
  criteria: SearchCriteria;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class SavedSearchesApi {
  private readonly api = inject(ApiService);

  list(): Promise<SavedSearch[]> {
    return this.api.get<SavedSearch[]>('/saved-searches');
  }

  create(name: string, criteria: SearchCriteria): Promise<SavedSearch> {
    return this.api.post<SavedSearch>('/saved-searches', { name, criteria });
  }

  remove(id: string): Promise<void> {
    return this.api.delete(`/saved-searches/${id}`);
  }
}
