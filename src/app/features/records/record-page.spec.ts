import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { MyRecordsApi } from '../../core/api/my-records.api';
import { PeopleStore } from '../../core/api/people.store';
import { RecordsApi } from '../../core/api/records.api';
import { SessionStore } from '../../core/auth/session.store';
import type { ContentType, RecordDetail, Session, Version } from '../../core/models';
import { NotifyService } from '../../core/ui/notify.service';
import { RecordPage } from './record-page';

const person = { id: 'u1', displayName: 'Ada' };
const at = '2026-09-28T10:00:00.000Z';

const detail = (id: string, name: string, tags: string[]): RecordDetail => ({
  record: {
    id,
    name,
    contentTypeId: 't1',
    contentTypeName: 'Invoice',
    folderId: 'f1',
    folderName: 'Finance',
    currentVersion: 1,
    schemaVersion: 1,
    metadata: {},
    tags,
    file: null,
    checkedOut: null,
    createdBy: person,
    updatedBy: person,
    createdAt: at,
    updatedAt: at,
  },
  contentType: {
    id: 't1',
    name: 'Invoice',
    description: '',
    fields: [],
    schemaVersion: 1,
    status: 'active',
    createdAt: at,
    updatedAt: at,
  } as ContentType,
  breadcrumbs: [{ id: 'f1', name: 'Finance' }],
});

const version: Version = {
  versionNumber: 1,
  comment: '',
  restoredFrom: null,
  schemaVersion: 1,
  metadata: {},
  file: null,
  size: null,
  createdBy: person,
  createdAt: at,
  isCurrent: true,
};

describe('RecordPage', () => {
  let fixture: ComponentFixture<RecordPage>;
  const records = {
    get: vi.fn<RecordsApi['get']>(),
    versions: vi.fn<RecordsApi['versions']>(),
    activity: vi.fn<RecordsApi['activity']>(),
    setTags: vi.fn<RecordsApi['setTags']>(),
  };
  const shown: Record<string, RecordDetail> = {
    a: detail('a', 'Invoice A', ['alpha']),
    b: detail('b', 'Invoice B', ['beta']),
  };
  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent ?? '';
  const button = (label: string) =>
    [...host().querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    records.get.mockImplementation(async (id) => shown[id]);
    records.versions.mockResolvedValue([version]);
    records.activity.mockResolvedValue({ items: [], total: 0 } as never);
    records.setTags.mockResolvedValue(undefined as never);
    TestBed.configureTestingModule({
      imports: [RecordPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: RecordsApi, useValue: records },
        {
          provide: MyRecordsApi,
          useValue: { isFavorite: vi.fn(async () => false), viewed: vi.fn(async () => undefined) },
        },
        {
          provide: PeopleStore,
          useValue: { load: vi.fn(async () => undefined), names: signal(new Map()) },
        },
        { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    });
    TestBed.inject(SessionStore).start({
      user: { id: 'u1', email: 'a@x.test', displayName: 'Ada', role: 'member' },
      tenant: { id: 'x', name: 'Acme' },
      accessToken: 'token',
      expiresIn: 900,
    } as Session);
    fixture = TestBed.createComponent(RecordPage);
    fixture.componentRef.setInput('id', 'a');
    fixture.detectChanges();
    await settle();
    expect(text()).toContain('Invoice A');
  });

  it('closes the tag editor when another record opens, so its tags cannot be saved there', async () => {
    button('Edit tags')?.click();
    await settle();
    expect(button('Save tags')).toBeDefined();
    fixture.componentRef.setInput('id', 'b');
    await settle();
    expect(text()).toContain('Invoice B');
    expect(button('Save tags')).toBeUndefined();
    expect(text()).toContain('beta');
    button('Edit tags')?.click();
    await settle();
    button('Save tags')?.click();
    await settle();
    expect(records.setTags).toHaveBeenCalledTimes(1);
    expect(records.setTags).toHaveBeenCalledWith('b', ['beta']);
  });

  it("shows the record's name with the product name in the browser tab", () => {
    expect(TestBed.inject(Title).getTitle()).toBe('Invoice A · Contora');
  });

  it("puts the route's title back in the tab on leaving the record", () => {
    fixture.destroy();
    expect(TestBed.inject(Title).getTitle()).toBe('Record · Contora');
  });

  it('keeps a title another page has set by the time the record page goes away', () => {
    TestBed.inject(Title).setTitle('Search · Contora');
    fixture.destroy();
    expect(TestBed.inject(Title).getTitle()).toBe('Search · Contora');
  });
});
