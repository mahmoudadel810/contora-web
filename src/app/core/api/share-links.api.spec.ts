import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Page } from '../models';
import { ShareLinksApi } from './share-links.api';
import type { AdminShareLinkView, ShareLinkCreated, ShareLinkView } from './share-links.models';

const view: ShareLinkView = {
  id: 'l1',
  recordId: 'r1',
  status: 'active',
  expiresAt: '2026-10-07T12:00:00.000Z',
  hasPassword: false,
  sharedBy: { id: 'u1', displayName: 'Ann' },
  createdAt: '2026-09-30T12:00:00.000Z',
  accessCount: 0,
  lastAccessedAt: null,
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
};

const page = <T>(items: T[]): Page<T> => ({ items, total: items.length, page: 1, pageSize: 20 });

describe('ShareLinksApi', () => {
  let api: ShareLinksApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ShareLinksApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('creates a link on a record and returns it with its url', async () => {
    const created: ShareLinkCreated = { ...view, url: 'https://ecm.example/s#abc' };
    const creating = api.create('r1', { expiresAt: view.expiresAt, password: 'longenough' });
    const request = backend.expectOne({ method: 'POST', url: '/api/v1/records/r1/share-links' });
    expect(request.request.body).toEqual({ expiresAt: view.expiresAt, password: 'longenough' });
    request.flush(created);
    expect(await creating).toEqual(created);
  });

  it('sends no password field for an unprotected link', async () => {
    const creating = api.create('r1', { expiresAt: view.expiresAt });
    const request = backend.expectOne('/api/v1/records/r1/share-links');
    expect(request.request.body).toEqual({ expiresAt: view.expiresAt });
    request.flush({ ...view, url: 'u' });
    await creating;
  });

  it('lists a record’s links, with an optional page', async () => {
    const listing = api.listForRecord('r1', { page: 2, pageSize: 50 });
    const request = backend.expectOne(
      (r) => r.method === 'GET' && r.url === '/api/v1/records/r1/share-links',
    );
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('pageSize')).toBe('50');
    request.flush(page([view]));
    expect((await listing).items).toEqual([view]);
  });

  it('lists a record’s first page without a page parameter', async () => {
    const listing = api.listForRecord('r1');
    const request = backend.expectOne((r) => r.url === '/api/v1/records/r1/share-links');
    expect(request.request.params.keys()).toEqual([]);
    request.flush(page([]));
    await listing;
  });

  it('lists every link in the workspace for the admin, by status', async () => {
    const admin: AdminShareLinkView = {
      ...view,
      record: { id: 'r1', name: 'Plan', trashed: false },
    };
    const listing = api.listAll({ status: 'all', page: 3 });
    const request = backend.expectOne((r) => r.method === 'GET' && r.url === '/api/v1/share-links');
    expect(request.request.params.get('status')).toBe('all');
    expect(request.request.params.get('page')).toBe('3');
    request.flush(page([admin]));
    expect((await listing).items).toEqual([admin]);
  });

  it('lists every link with the server’s defaults when no filter is given', async () => {
    const listing = api.listAll();
    const request = backend.expectOne((r) => r.method === 'GET' && r.url === '/api/v1/share-links');
    expect(request.request.params.keys()).toEqual([]);
    request.flush(page([]));
    await listing;
  });

  it('revokes a link', async () => {
    const revoking = api.revoke('l1');
    backend.expectOne({ method: 'DELETE', url: '/api/v1/share-links/l1' }).flush(null);
    await revoking;
  });

  it('encodes ids so they cannot change the path', async () => {
    const creating = api.create('a/b?c', { expiresAt: view.expiresAt });
    backend.expectOne('/api/v1/records/a%2Fb%3Fc/share-links').flush({ ...view, url: 'u' });
    await creating;
    const listing = api.listForRecord('../x');
    backend.expectOne((r) => r.url === '/api/v1/records/..%2Fx/share-links').flush(page([]));
    await listing;
    const revoking = api.revoke('l/1');
    backend.expectOne({ method: 'DELETE', url: '/api/v1/share-links/l%2F1' }).flush(null);
    await revoking;
  });
});
