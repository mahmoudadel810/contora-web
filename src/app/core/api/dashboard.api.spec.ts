import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DashboardApi } from './dashboard.api';

describe('DashboardApi', () => {
  it('reads the dashboard', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const backend = TestBed.inject(HttpTestingController);
    const dashboard = TestBed.inject(DashboardApi).get();
    backend.expectOne({ method: 'GET', url: '/api/v1/dashboard' }).flush({ activityScope: 'own' });
    expect(await dashboard).toEqual({ activityScope: 'own' });
    backend.verify();
  });
});
