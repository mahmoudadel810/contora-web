import type { Params } from '@angular/router';

export const RECORD_SORT_KEYS = ['name', 'createdAt', 'updatedAt'] as const;
export type RecordSortKey = (typeof RECORD_SORT_KEYS)[number];
export type SortOrder = 'asc' | 'desc';

export interface RecordSort {
  active: RecordSortKey;
  direction: SortOrder;
}

export const FOLDER_SORT: RecordSort = { active: 'name', direction: 'asc' };
export const SEARCH_SORT: RecordSort = { active: 'updatedAt', direction: 'desc' };

function isKey(value: unknown): value is RecordSortKey {
  return typeof value === 'string' && (RECORD_SORT_KEYS as readonly string[]).includes(value);
}

export function parseSort(
  sort: string | null | undefined,
  order: string | null | undefined,
  fallback: RecordSort,
): RecordSort {
  if (!isKey(sort)) return fallback;
  return {
    active: sort,
    direction: order === 'asc' || order === 'desc' ? order : fallback.direction,
  };
}

export function sortParams(sort: RecordSort, fallback: RecordSort): Params {
  const isDefault = sort.active === fallback.active && sort.direction === fallback.direction;
  return isDefault ? { sort: null, order: null } : { sort: sort.active, order: sort.direction };
}

export function sameSort(a: RecordSort, b: RecordSort): boolean {
  return a.active === b.active && a.direction === b.direction;
}
