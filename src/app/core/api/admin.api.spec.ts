import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuditApi } from './admin.api';

describe('AuditApi.report', () => {
  let backend: HttpTestingController;
  let api: AuditApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    api = TestBed.inject(AuditApi);
  });

  afterEach(() => backend.verify());

  it('asks for the report of the chosen days', async () => {
    const report = api.report({ from: '2026-09-01', to: '2026-09-30' });
    const request = backend.expectOne((r) => r.url === '/api/v1/audit/report');
    expect(request.request.params.get('from')).toBe('2026-09-01');
    expect(request.request.params.get('to')).toBe('2026-09-30');
    request.flush({ total: 3 });
    expect(await report).toEqual({ total: 3 });
  });

  it('leaves out an open end of the range', async () => {
    const report = api.report({});
    const request = backend.expectOne((r) => r.url === '/api/v1/audit/report');
    expect(request.request.params.keys()).toEqual([]);
    request.flush({});
    await report;
  });
});
