import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { PeopleStore } from '../../core/api/people.store';
import { RecordsApi } from '../../core/api/records.api';
import { SavedSearchesApi } from '../../core/api/saved-searches.api';
import type { ContentType } from '../../core/models';
import { Dialogs } from '../../core/ui/dialogs';
import { NotifyService } from '../../core/ui/notify.service';
import { FolderPicker } from '../repository/folder-picker';
import { SearchPage } from './search-page';

const invoice = {
  id: 't1',
  name: 'Invoice',
  description: '',
  fields: [
    { key: 'amount', label: 'Amount', type: 'number', required: false },
    { key: 'price', label: 'Price', type: 'currency', required: false, currency: 'EUR' },
  ],
  schemaVersion: 1,
  status: 'active',
  createdAt: '2026-09-28T10:00:00.000Z',
  updatedAt: '2026-09-28T10:00:00.000Z',
} as ContentType;

interface FilterBar {
  form: { patchValue(value: Record<string, unknown>): void };
  onTypeChange(): void;
}

describe('SearchPage metadata filter', () => {
  let fixture: ComponentFixture<SearchPage>;
  const list = vi.fn<RecordsApi['list']>();
  const create = vi.fn<SavedSearchesApi['create']>();
  const host = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const click = async (text: string) => {
    [...host().querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.trim().endsWith(text))!
      .click();
    await settle();
  };
  const filterBy = async (metaKey: string, metaValue: unknown) => {
    const bar = fixture.componentInstance as unknown as FilterBar;
    bar.form.patchValue({ contentTypeId: 't1' });
    bar.onTypeChange();
    bar.form.patchValue({ metaKey, metaValue });
    await settle();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 25 });
    create.mockImplementation(async (name, criteria) => ({
      id: 's1',
      name,
      criteria,
      createdAt: '2026-09-30T10:00:00.000Z',
      updatedAt: '2026-09-30T10:00:00.000Z',
    }));
    TestBed.configureTestingModule({
      imports: [SearchPage],
      providers: [
        provideRouter([]),
        { provide: RecordsApi, useValue: { list, tagCloud: vi.fn().mockResolvedValue([]) } },
        { provide: ContentTypesApi, useValue: { list: vi.fn().mockResolvedValue([invoice]) } },
        {
          provide: SavedSearchesApi,
          useValue: { list: vi.fn().mockResolvedValue([]), create, remove: vi.fn() },
        },
        { provide: Dialogs, useValue: { prompt: vi.fn().mockResolvedValue('Zero amounts') } },
        { provide: FolderPicker, useValue: { pick: vi.fn() } },
        {
          provide: PeopleStore,
          useValue: { active: signal([]), names: signal(new Map()), load: vi.fn() },
        },
        { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(SearchPage);
    fixture.detectChanges();
    await settle();
  });

  it.each([
    ['a number', 'amount'],
    ['a currency', 'price'],
  ])('searches %s field for 0 and saves that filter', async (_kind, key) => {
    await filterBy(key, 0);
    await click('Search');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ metadata: { [key]: '0' } }));
    await click('Save search');
    expect(create).toHaveBeenCalledWith(
      'Zero amounts',
      expect.objectContaining({ metaKey: key, metaValue: '0' }),
    );
  });

  it('leaves an empty value out of the search and the saved filter', async () => {
    await filterBy('amount', '');
    await click('Search');
    expect(list.mock.lastCall![0].metadata).toBeUndefined();
    await click('Save search');
    expect(create.mock.lastCall![1].metaKey).toBeUndefined();
    expect(create.mock.lastCall![1].metaValue).toBeUndefined();
  });
});
