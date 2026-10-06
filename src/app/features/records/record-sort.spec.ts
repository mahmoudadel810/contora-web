import { FOLDER_SORT, parseSort, sameSort, SEARCH_SORT, sortParams } from './record-sort';

describe('parseSort', () => {
  it('reads a valid sort and order from the URL', () => {
    expect(parseSort('name', 'desc', FOLDER_SORT)).toEqual({ active: 'name', direction: 'desc' });
    expect(parseSort('createdAt', 'asc', SEARCH_SORT)).toEqual({
      active: 'createdAt',
      direction: 'asc',
    });
  });

  it('falls back to the default for a missing or unknown key', () => {
    expect(parseSort(undefined, undefined, FOLDER_SORT)).toBe(FOLDER_SORT);
    expect(parseSort(null, 'desc', SEARCH_SORT)).toBe(SEARCH_SORT);
    expect(parseSort('size', 'asc', FOLDER_SORT)).toBe(FOLDER_SORT);
    expect(parseSort('__proto__', 'asc', FOLDER_SORT)).toBe(FOLDER_SORT);
  });

  it("uses the default's order when a known key comes with an invalid order", () => {
    expect(parseSort('updatedAt', 'up', FOLDER_SORT)).toEqual({
      active: 'updatedAt',
      direction: 'asc',
    });
    expect(parseSort('name', undefined, SEARCH_SORT)).toEqual({
      active: 'name',
      direction: 'desc',
    });
  });
});

describe('sortParams', () => {
  it('writes a non-default sort to the URL', () => {
    expect(sortParams({ active: 'name', direction: 'desc' }, FOLDER_SORT)).toEqual({
      sort: 'name',
      order: 'desc',
    });
  });

  it('removes the params for the default sort', () => {
    expect(sortParams({ ...FOLDER_SORT }, FOLDER_SORT)).toEqual({ sort: null, order: null });
    expect(sortParams({ active: 'updatedAt', direction: 'desc' }, SEARCH_SORT)).toEqual({
      sort: null,
      order: null,
    });
  });

  it('round-trips through parseSort', () => {
    const sort = { active: 'updatedAt', direction: 'asc' } as const;
    const params = sortParams(sort, FOLDER_SORT);
    expect(parseSort(params['sort'], params['order'], FOLDER_SORT)).toEqual(sort);
  });
});

describe('sameSort', () => {
  it('compares key and direction', () => {
    expect(sameSort({ active: 'name', direction: 'asc' }, { ...FOLDER_SORT })).toBe(true);
    expect(sameSort({ active: 'name', direction: 'desc' }, FOLDER_SORT)).toBe(false);
  });
});
