import { inject, Injectable } from '@angular/core';
import type { Dashboard } from '../models';
import { ApiService } from './api.service';

@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly api = inject(ApiService);

  get(): Promise<Dashboard> {
    return this.api.get<Dashboard>('/dashboard');
  }
}
