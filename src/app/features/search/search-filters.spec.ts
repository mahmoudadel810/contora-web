import type { SearchCriteria } from '../../core/api/saved-searches.api';
import type { ContentType } from '../../core/models';
import {
  activeFilters,
  dateQueryParams,
  datesFromQuery,
  describeCriteria,
  secondaryFilterCount,
  withoutFilter,
} from './search-filters';

const invoice: ContentType = {
  id: 'ct1',
  name: 'Invoice',
  description: '',
  status: 'active',
  schemaVersion: 2,
  fields: [
    { key: 'status', label: 'Status', type: 'select', required: false, options: ['Open', 'Paid'] },
    { key: 'owner', label: 'Owner', type: 'user', required: false },
  ],
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
};

describe('describeCriteria', () => {
  it('has no lines when nothing is filtered (the date field alone is not a filter)', () => {
    expect(describeCriteria({ dateField: 'updatedAt' }, [invoice])).toEqual([]);
  });

  it('names every active filter in a readable way', () => {
    expect(
      describeCriteria(
        {
          q: 'acme',
          contentTypeId: 'ct1',
          metaKey: 'status',
          metaValue: 'Paid',
          folder: { id: 'f1', path: 'Repository / Finance' },
          includeSubfolders: true,
          dateField: 'createdAt',
          from: '2026-01-01',
          to: '2026-01-31',
          tags: ['urgent', 'q3'],
        },
        [invoice],
      ),
    ).toEqual([
      'Text "acme"',
      'Content type Invoice',
      'Status = Paid',
      'Folder Repository / Finance and subfolders',
      'Created: 1 Jan – 31 Jan 2026',
      'Tags urgent, q3',
    ]);
  });

  it('shows people by name, one-sided date ranges and a folder without subfolders', () => {
    const people = new Map([['u1', 'Max Member']]);
    expect(
      describeCriteria(
        {
          contentTypeId: 'ct1',
          metaKey: 'owner',
          metaValue: 'u1',
          folder: { id: 'f1', path: 'Repository' },
          includeSubfolders: false,
          from: '2026-02-01',
          tags: ['urgent'],
        },
        [invoice],
        people,
      ),
    ).toEqual([
      'Content type Invoice',
      'Owner = Max Member',
      'Folder Repository only',
      'Updated: From 1 Feb 2026',
      'Tag urgent',
    ]);
    expect(describeCriteria({ to: '2026-03-01' }, [])).toEqual(['Updated: Until 1 Mar 2026']);
  });

  it('names a date range in the words of its field, a preset included', () => {
    const now = new Date(2026, 8, 30, 10, 0, 0);
    const lastWeek: SearchCriteria = { from: '2026-09-24', to: '2026-09-30' };
    expect(describeCriteria(lastWeek, [], new Map(), now)).toEqual(['Updated: Last 7 days']);
    expect(
      describeCriteria(
        { dateField: 'createdAt', from: '2026-09-12', to: '2026-09-30' },
        [],
        new Map(),
        now,
      ),
    ).toEqual(['Created: 12 Sep – 30 Sep 2026']);
  });

  it('falls back to the raw key and "unknown" when the type is gone', () => {
    expect(
      describeCriteria({ contentTypeId: 'gone', metaKey: 'status', metaValue: 'Paid' }, []),
    ).toEqual(['Content type unknown', 'status = Paid']);
  });
});

describe('activeFilters', () => {
  it('keys every filter by what its chip removes', () => {
    expect(
      activeFilters(
        {
          q: 'acme',
          contentTypeId: 'ct1',
          metaKey: 'status',
          metaValue: 'Paid',
          folder: { id: 'f1', path: 'Repository' },
          from: '2026-01-01',
          tags: ['urgent'],
        },
        [invoice],
      ).map((filter) => filter.key),
    ).toEqual(['q', 'type', 'meta', 'folder', 'date', 'tags']);
  });

  it('has the same labels as describeCriteria', () => {
    const criteria = { q: 'acme', to: '2026-03-01', tags: ['a', 'b'] };
    expect(activeFilters(criteria, []).map((filter) => filter.label)).toEqual(
      describeCriteria(criteria, []),
    );
  });
});

describe('withoutFilter', () => {
  const all: SearchCriteria = {
    q: 'acme',
    contentTypeId: 'ct1',
    metaKey: 'status',
    metaValue: 'Paid',
    folder: { id: 'f1', path: 'Repository' },
    includeSubfolders: false,
    dateField: 'createdAt',
    from: '2026-01-01',
    to: '2026-01-31',
    tags: ['urgent'],
  };

  it('removing the content type also removes its metadata filter', () => {
    const next = withoutFilter(all, 'type');
    expect(next.contentTypeId).toBeUndefined();
    expect(next.metaKey).toBeUndefined();
    expect(next.metaValue).toBeUndefined();
    expect(next.q).toBe('acme');
  });

  it('removes only the chosen filter and keeps the date field choice', () => {
    expect(withoutFilter(all, 'meta')).toEqual({
      ...all,
      metaKey: undefined,
      metaValue: undefined,
    });
    const noDates = withoutFilter(all, 'date');
    expect(noDates.from).toBeUndefined();
    expect(noDates.to).toBeUndefined();
    expect(noDates.dateField).toBe('createdAt');
    const noFolder = withoutFilter(all, 'folder');
    expect(noFolder.folder).toBeUndefined();
    expect(noFolder.includeSubfolders).toBeUndefined();
    expect(withoutFilter(all, 'tags').tags).toBeUndefined();
    expect(withoutFilter(all, 'q').q).toBeUndefined();
  });

  it('does not change the criteria it was given', () => {
    withoutFilter(all, 'q');
    expect(all.q).toBe('acme');
  });

  it('leaves no filters once each chip is removed', () => {
    const keys = activeFilters(all, [invoice]).map((filter) => filter.key);
    const empty = keys.reduce((criteria, key) => withoutFilter(criteria, key), all);
    expect(activeFilters(empty, [invoice])).toEqual([]);
  });
});

describe('secondaryFilterCount', () => {
  it('counts metadata, dates and tags, not text, type or folder', () => {
    expect(
      secondaryFilterCount({ q: 'a', contentTypeId: 'ct1', folder: { id: 'f', path: 'R' } }),
    ).toBe(0);
    expect(secondaryFilterCount({ metaKey: 'status', metaValue: '' })).toBe(0);
    expect(
      secondaryFilterCount({ metaKey: 'status', metaValue: 'Paid', to: '2026-01-01', tags: ['a'] }),
    ).toBe(3);
    expect(secondaryFilterCount({ tags: [] })).toBe(0);
  });
});

describe('dates in the search URL', () => {
  const query = (params: Record<string, string>) => ({
    get: (name: string) => params[name] ?? null,
  });

  it('keeps a range as from and to, and the creation date only when it is chosen', () => {
    const lastWeek: SearchCriteria = {
      dateField: 'updatedAt',
      from: '2026-09-24',
      to: '2026-09-30',
    };
    expect(dateQueryParams(lastWeek)).toEqual({
      from: '2026-09-24',
      to: '2026-09-30',
      dateField: null,
    });
    expect(dateQueryParams({ dateField: 'createdAt', to: '2026-09-30' })).toEqual({
      from: null,
      to: '2026-09-30',
      dateField: 'createdAt',
    });
  });

  it('leaves the dates out of the URL without a range, whatever the date field', () => {
    expect(dateQueryParams({ dateField: 'createdAt' })).toEqual({
      from: null,
      to: null,
      dateField: null,
    });
  });

  it('reads the dates back, which round-trips', () => {
    const criteria: SearchCriteria = {
      dateField: 'createdAt',
      from: '2026-09-12',
      to: '2026-09-30',
    };
    const params = Object.fromEntries(
      Object.entries(dateQueryParams(criteria)).filter(([, value]) => value !== null),
    ) as Record<string, string>;
    expect(datesFromQuery(query(params))).toEqual(criteria);
    expect(datesFromQuery(query({ from: '2026-09-12' }))).toEqual({
      from: '2026-09-12',
      dateField: 'updatedAt',
    });
  });

  it('drops days that are not yyyy-mm-dd, and a date field without dates', () => {
    expect(datesFromQuery(query({ from: 'last-week', to: '2026-13-01' }))).toEqual({});
    expect(datesFromQuery(query({ dateField: 'createdAt' }))).toEqual({});
  });
});
