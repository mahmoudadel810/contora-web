import { inject, Injectable } from '@angular/core';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class AccessGrantsApi {
  private readonly api = inject(ApiService);

  async grantRecordView(userId: string, recordId: string): Promise<void> {
    await this.api.put<unknown>('/access/grants', {
      userId,
      targetType: 'record',
      targetId: recordId,
      level: 'view',
    });
  }
}
