import { inject, Injectable } from '@angular/core';
import type {
  ActivityReport,
  AdminOverview,
  AuditPage,
  Invitation,
  InvitationPreview,
  Role,
  Session,
  Trash,
  User,
} from '../models';
import { ApiService } from './api.service';

export interface PurgeResult {
  records: number;
  versions: number;
  blobsReleased: number;
}

export interface AuditQuery {
  action?: string;
  actions?: string;
  excludeActions?: string;
  actorId?: string;
  resourceType?: string;
  resourceId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

@Injectable({ providedIn: 'root' })
export class TrashApi {
  private readonly api = inject(ApiService);

  list(): Promise<Trash> {
    return this.api.get<Trash>('/trash');
  }

  restoreRecord(id: string): Promise<unknown> {
    return this.api.post(`/trash/records/${id}/restore`);
  }

  restoreFolder(id: string): Promise<unknown> {
    return this.api.post(`/trash/folders/${id}/restore`);
  }

  purgeRecord(id: string): Promise<PurgeResult> {
    return this.api.delete<PurgeResult>(`/trash/records/${id}`);
  }

  purgeFolder(id: string): Promise<PurgeResult> {
    return this.api.delete<PurgeResult>(`/trash/folders/${id}`);
  }

  empty(): Promise<PurgeResult> {
    return this.api.delete<PurgeResult>('/trash');
  }
}

@Injectable({ providedIn: 'root' })
export class MembersApi {
  private readonly api = inject(ApiService);

  list(): Promise<User[]> {
    return this.api.get<User[]>('/members');
  }

  changeRole(id: string, role: Role): Promise<User> {
    return this.api.patch<User>(`/members/${id}`, { role });
  }

  suspend(id: string): Promise<User> {
    return this.api.post<User>(`/members/${id}/suspend`);
  }

  reactivate(id: string): Promise<User> {
    return this.api.post<User>(`/members/${id}/reactivate`);
  }

  remove(id: string): Promise<void> {
    return this.api.delete(`/members/${id}`);
  }

  invitations(): Promise<Invitation[]> {
    return this.api.get<Invitation[]>('/invitations');
  }

  invite(email: string, role: Role): Promise<Invitation> {
    return this.api.post<Invitation>('/invitations', { email, role });
  }

  revoke(id: string): Promise<void> {
    return this.api.delete(`/invitations/${id}`);
  }

  preview(token: string): Promise<InvitationPreview> {
    return this.api.get<InvitationPreview>('/invitations/preview', { token });
  }

  accept(token: string, displayName: string, password: string): Promise<Session> {
    return this.api.post<Session>('/invitations/accept', { token, displayName, password });
  }
}

@Injectable({ providedIn: 'root' })
export class AuditApi {
  private readonly api = inject(ApiService);

  list(query: AuditQuery): Promise<AuditPage> {
    return this.api.get<AuditPage>('/audit', { ...query });
  }

  actions(): Promise<string[]> {
    return this.api.get<string[]>('/audit/actions');
  }

  report(range: { from?: string; to?: string }): Promise<ActivityReport> {
    return this.api.get<ActivityReport>('/audit/report', { from: range.from, to: range.to });
  }
}

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly api = inject(ApiService);

  overview(): Promise<AdminOverview> {
    return this.api.get<AdminOverview>('/admin/overview');
  }
}
