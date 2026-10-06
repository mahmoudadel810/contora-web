import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AssistantContextService, contextFromUrl } from './assistant-context.service';

const R = '0123456789abcdef01234567';
const F = 'fedcba9876543210fedcba98';

const empty = {
  recordId: null,
  folderId: null,
  contentTypeId: null,
  search: null,
  selectedRecordIds: [],
};

describe('contextFromUrl', () => {
  it.each([
    ['/dashboard', { page: 'dashboard' }],
    ['/', { page: 'dashboard' }],
    ['/repository', { page: 'repository' }],
    [`/repository/${F}?sort=name&order=asc`, { page: 'repository', folderId: F }],
    [`/records/${R}`, { page: 'record', recordId: R }],
    [`/records/${R}#versions`, { page: 'record', recordId: R }],
    [`/records/new?folderId=${F}`, { page: 'repository', folderId: F }],
    ['/records/new', { page: 'repository' }],
    ['/my-records', { page: 'my-records' }],
    ['/trash', { page: 'trash' }],
    ['/content-types', { page: 'content-types' }],
    ['/content-types/new', { page: 'content-types' }],
    [`/content-types/${R}`, { page: 'content-type', contentTypeId: R }],
    ['/audit?action=RECORD_CREATED', { page: 'audit' }],
    ['/admin', { page: 'admin' }],
    ['/admin/security', { page: 'admin' }],
    ['/reports/activity', { page: 'admin' }],
    ['/members', { page: 'members' }],
    ['/notifications', { page: 'other' }],
    ['/account', { page: 'other' }],
    ['/sign-in?returnUrl=%2Frecords', { page: 'other' }],
  ])('%s', (url, expected) => {
    expect(contextFromUrl(url)).toEqual({ ...empty, ...expected });
  });

  it('reads the query and the tag of a search', () => {
    expect(contextFromUrl('/search?q=unpaid%20invoice&tag=finance,2026&sort=name')).toEqual({
      ...empty,
      page: 'search',
      search: { q: 'unpaid invoice', tag: 'finance,2026' },
    });
    expect(contextFromUrl('/search?saved=abc')).toEqual({
      ...empty,
      page: 'search',
      search: { q: null, tag: null },
    });
  });

  it('never passes on an id that is not an object id', () => {
    expect(contextFromUrl('/records/not-an-id').recordId).toBeNull();
    expect(contextFromUrl(`/records/${R.toUpperCase()}`).recordId).toBeNull();
    expect(contextFromUrl('/repository/..%2Fx').folderId).toBeNull();
    expect(contextFromUrl('/records/new?folderId=x').folderId).toBeNull();
    expect(contextFromUrl(`/records/${R}/extra`)).toEqual({ ...empty, page: 'other' });
  });
});

@Component({ template: '' })
class Blank {}

@Component({ template: 'selecting' })
class SelectingPage {
  constructor() {
    inject(AssistantContextService).set({ selectedRecordIds: [R] });
  }
}

describe('AssistantContextService', () => {
  let router: Router;
  let context: AssistantContextService;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'search', component: SelectingPage },
          { path: '**', component: Blank },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    context = TestBed.inject(AssistantContextService);
    await router.navigateByUrl('/dashboard');
  });

  it('follows the route', async () => {
    expect(context.context().page).toBe('dashboard');
    await router.navigateByUrl(`/records/${R}`);
    expect(context.context()).toEqual({ ...empty, page: 'record', recordId: R });
  });

  it('lets a page set its search and selection, capped at 20 records', async () => {
    await router.navigateByUrl('/search?q=x');
    const ids = Array.from({ length: 25 }, (_, i) => i.toString(16).padStart(24, '0'));
    context.set({ search: { q: 'x', tag: 'a' }, selectedRecordIds: ids });
    expect(context.context().search).toEqual({ q: 'x', tag: 'a' });
    expect(context.context().selectedRecordIds).toEqual(ids.slice(0, 20));
    expect(context.context().page).toBe('search');
  });

  it('keeps what a page set while it was created by the navigation that shows it', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/search?q=x');
    expect(context.context()).toMatchObject({ page: 'search', selectedRecordIds: [R] });
  });

  it('keeps what a page set when only the query changes', async () => {
    await router.navigateByUrl('/search?q=x');
    context.set({ selectedRecordIds: [R] });
    await router.navigateByUrl('/search?q=y');
    expect(context.context().selectedRecordIds).toEqual([R]);
    expect(context.context().search).toEqual({ q: 'y', tag: null });
  });

  it('passes on only object ids as the selection, then caps it', async () => {
    await router.navigateByUrl('/search');
    const ids = Array.from({ length: 22 }, (_, i) => i.toString(16).padStart(24, '0'));
    context.set({ selectedRecordIds: ['not-an-id', R.toUpperCase(), ...ids, `${R}x`] });
    expect(context.context().selectedRecordIds).toEqual(ids.slice(0, 20));
  });

  it('drops what a page set when the user navigates away', async () => {
    await router.navigateByUrl('/search?q=x');
    context.set({ selectedRecordIds: [R] });
    await router.navigateByUrl(`/repository/${F}`);
    expect(context.context()).toEqual({ ...empty, page: 'repository', folderId: F });
  });

  it('returns a copy that later changes do not reach', async () => {
    await router.navigateByUrl('/search');
    context.set({ selectedRecordIds: [R] });
    const sent = context.snapshot();
    context.set({ selectedRecordIds: [] });
    expect(sent.selectedRecordIds).toEqual([R]);
  });
});
