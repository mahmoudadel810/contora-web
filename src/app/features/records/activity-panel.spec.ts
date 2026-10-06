import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { AuditActivityPage, AuditEntry } from '../../core/models';
import { ACTIVITY_PAGE_SIZE, ActivityPanel, appendActivity } from './activity-panel';

const entry = (id: string, action = 'VERSION_CREATED', context = {}): AuditEntry => ({
  id,
  action,
  actor: { id: 'u1', email: 'ada@example.test', displayName: 'Ada Admin' },
  resource: { type: 'record', id: 'a', label: 'Invoice' },
  context,
  createdAt: '2026-09-28T10:00:00.000Z',
});

const pageOf = (items: AuditEntry[], total: number, page = 1): AuditActivityPage => ({
  items,
  total,
  page,
  pageSize: ACTIVITY_PAGE_SIZE,
});

describe('appendActivity', () => {
  it('appends the next page and drops entries already shown', () => {
    const shown = [entry('1'), entry('2')];
    expect(appendActivity(shown, [entry('2'), entry('3')]).map((e) => e.id)).toEqual([
      '1',
      '2',
      '3',
    ]);
  });
});

describe('ActivityPanel', () => {
  let fixture: ComponentFixture<ActivityPanel>;
  let backend: HttpTestingController;

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const url = (id: string, page: number) =>
    `/api/v1/records/${id}/activity?page=${page}&pageSize=${ACTIVITY_PAGE_SIZE}`;
  const button = (name: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) =>
      b.textContent?.includes(name),
    );

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ActivityPanel],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ActivityPanel);
    fixture.componentRef.setInput('recordId', 'a');
    await settle();
  });

  afterEach(() => backend.verify());

  it('lists the entries with actor, readable action and context, and says what is left out', async () => {
    backend
      .expectOne(url('a', 1))
      .flush(pageOf([entry('1', 'VERSION_CREATED', { version: 3, comment: 'Marked paid' })], 1));
    await settle();
    expect(text()).toContain('Version created');
    expect(text()).toContain('Ada Admin');
    expect(text()).toContain('v3 · Marked paid');
    expect(text()).toContain('Folder-level actions');
    expect(text()).toContain('relations added from the other record are not listed');
    expect(button('Load more')).toBeUndefined();
  });

  it('says so when the record has no activity', async () => {
    backend.expectOne(url('a', 1)).flush(pageOf([], 0));
    await settle();
    expect(text()).toContain('No activity recorded for this record yet.');
  });

  it('loads the next page on Load more and appends it without duplicates', async () => {
    backend.expectOne(url('a', 1)).flush(pageOf([entry('1'), entry('2')], 3));
    await settle();
    expect(text()).toContain('Showing 2 of 3');
    button('Load more')?.click();
    await settle();
    backend.expectOne(url('a', 2)).flush(pageOf([entry('2'), entry('3')], 3, 2));
    await settle();
    expect(fixture.nativeElement.querySelectorAll('li').length).toBe(3);
    expect(button('Load more')).toBeUndefined();
  });

  it('shows a failure with Retry, and Retry asks for the same page again', async () => {
    backend
      .expectOne(url('a', 1))
      .flush({ code: 'INTERNAL', message: 'Boom' }, { status: 500, statusText: 'Error' });
    await settle();
    expect(text()).toContain('Could not load the activity');
    expect(text()).not.toContain('No activity recorded');
    button('Retry')?.click();
    await settle();
    backend.expectOne(url('a', 1)).flush(pageOf([entry('1')], 1));
    await settle();
    expect(text()).toContain('Version created');
  });

  it('drops the previous record at once and ignores its late answer', async () => {
    const first = backend.expectOne(url('a', 1));
    fixture.componentRef.setInput('recordId', 'b');
    await settle();
    first.flush(pageOf([entry('old', 'RECORD_TRASHED')], 1));
    backend.expectOne(url('b', 1)).flush(pageOf([entry('new', 'RECORD_CREATED')], 1));
    await settle();
    expect(text()).toContain('Record created');
    expect(text()).not.toContain('Record trashed');
  });

  it('reloads the first page when the record changes', async () => {
    backend.expectOne(url('a', 1)).flush(pageOf([entry('1')], 1));
    await settle();
    fixture.componentRef.setInput('changedAt', '2026-09-28T11:00:00.000Z');
    await settle();
    backend.expectOne(url('a', 1)).flush(pageOf([entry('2', 'RECORD_CHECKED_IN'), entry('1')], 2));
    await settle();
    expect(text()).toContain('Record checked in');
    expect(fixture.nativeElement.querySelectorAll('li').length).toBe(2);
  });
});
