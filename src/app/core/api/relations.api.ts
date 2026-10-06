import { inject, Injectable } from '@angular/core';
import type { RelationDirection, RelationKind, RelationList } from '../models';
import { ApiService } from './api.service';

export interface NewRelation {
  kind: RelationKind;
  otherId: string;
  direction?: RelationDirection;
}

@Injectable({ providedIn: 'root' })
export class RelationsApi {
  private readonly api = inject(ApiService);

  list(recordId: string): Promise<RelationList> {
    return this.api.get<RelationList>(`/records/${recordId}/relations`);
  }

  async add(recordId: string, relation: NewRelation): Promise<void> {
    await this.api.post<unknown>(`/records/${recordId}/relations`, relation);
  }

  remove(recordId: string, relationId: string): Promise<void> {
    return this.api.delete(`/records/${recordId}/relations/${relationId}`);
  }
}
