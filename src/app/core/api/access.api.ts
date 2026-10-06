import { inject, Injectable } from '@angular/core';
import type {
  GrantTargetType,
  GrantView,
  MyAccess,
  Person,
  PutGrantInput,
  PutGrantResult,
  RevokeGrantResult,
  TargetGrants,
} from './access.models';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class AccessApi {
  private readonly api = inject(ApiService);

  forTarget(targetType: GrantTargetType, targetId: string): Promise<TargetGrants> {
    return this.api.get<TargetGrants>('/access/grants', { targetType, targetId });
  }

  forUser(userId: string): Promise<GrantView[]> {
    return this.api.get<GrantView[]>('/access/grants', { userId });
  }

  put(input: PutGrantInput): Promise<PutGrantResult> {
    return this.api.put<PutGrantResult>('/access/grants', input);
  }

  revoke(grantId: string): Promise<RevokeGrantResult> {
    return this.api.delete<RevokeGrantResult>(`/access/grants/${grantId}`);
  }

  mine(): Promise<MyAccess> {
    return this.api.get<MyAccess>('/me/access');
  }

  people(): Promise<Person[]> {
    return this.api.get<Person[]>('/people');
  }
}
