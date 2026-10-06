import type { SearchCriteria } from '../../core/api/saved-searches.api';
import type { ContentType } from '../../core/models';
import { dayParam, describeRange } from '../../core/ui/date-presets';
import { formatMetadataValue } from '../records/metadata-form';

export type FilterKey = 'q' | 'type' | 'meta' | 'folder' | 'date' | 'tags';

export interface ActiveFilter {
  key: FilterKey;
  label: string;
}

export function activeFilters(
  criteria: SearchCriteria,
  types: readonly ContentType[],
  people: ReadonlyMap<string, string> = new Map(),
  now: Date = new Date(),
): ActiveFilter[] {
  const filters: ActiveFilter[] = [];
  if (criteria.q) filters.push({ key: 'q', label: `Text "${criteria.q}"` });
  const type = criteria.contentTypeId
    ? types.find((t) => t.id === criteria.contentTypeId)
    : undefined;
  if (criteria.contentTypeId) {
    filters.push({ key: 'type', label: `Content type ${type?.name ?? 'unknown'}` });
  }
  if (criteria.metaKey && criteria.metaValue) {
    const field = type?.fields.find((f) => f.key === criteria.metaKey);
    const value = field
      ? formatMetadataValue(field, criteria.metaValue, people)
      : criteria.metaValue;
    filters.push({ key: 'meta', label: `${field?.label ?? criteria.metaKey} = ${value}` });
  }
  if (criteria.folder) {
    const scope = criteria.includeSubfolders === false ? ' only' : ' and subfolders';
    filters.push({ key: 'folder', label: `Folder ${criteria.folder.path}${scope}` });
  }
  if (criteria.from || criteria.to) {
    const field = criteria.dateField === 'createdAt' ? 'Created' : 'Updated';
    const range = describeRange({ from: criteria.from ?? '', to: criteria.to ?? '' }, now);
    filters.push({ key: 'date', label: `${field}: ${range}` });
  }
  if (criteria.tags && criteria.tags.length > 0) {
    const noun = criteria.tags.length === 1 ? 'Tag' : 'Tags';
    filters.push({ key: 'tags', label: `${noun} ${criteria.tags.join(', ')}` });
  }
  return filters;
}

export function describeCriteria(
  criteria: SearchCriteria,
  types: readonly ContentType[],
  people: ReadonlyMap<string, string> = new Map(),
  now: Date = new Date(),
): string[] {
  return activeFilters(criteria, types, people, now).map((filter) => filter.label);
}

export function withoutFilter(criteria: SearchCriteria, key: FilterKey): SearchCriteria {
  const next: SearchCriteria = { ...criteria };
  switch (key) {
    case 'q':
      delete next.q;
      break;
    case 'type':
      delete next.contentTypeId;
      delete next.metaKey;
      delete next.metaValue;
      break;
    case 'meta':
      delete next.metaKey;
      delete next.metaValue;
      break;
    case 'folder':
      delete next.folder;
      delete next.includeSubfolders;
      break;
    case 'date':
      delete next.from;
      delete next.to;
      break;
    case 'tags':
      delete next.tags;
      break;
  }
  return next;
}

export function secondaryFilterCount(criteria: SearchCriteria): number {
  return [
    !!(criteria.metaKey && criteria.metaValue),
    !!(criteria.from || criteria.to),
    !!(criteria.tags && criteria.tags.length > 0),
  ].filter(Boolean).length;
}

export function dateQueryParams(criteria: SearchCriteria): {
  from: string | null;
  to: string | null;
  dateField: 'createdAt' | null;
} {
  const dated = !!(criteria.from || criteria.to);
  return {
    from: criteria.from || null,
    to: criteria.to || null,
    dateField: dated && criteria.dateField === 'createdAt' ? 'createdAt' : null,
  };
}

export function datesFromQuery(params: {
  get(name: string): string | null;
}): Pick<SearchCriteria, 'from' | 'to' | 'dateField'> {
  const from = dayParam(params.get('from'));
  const to = dayParam(params.get('to'));
  if (!from && !to) return {};
  return {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    dateField: params.get('dateField') === 'createdAt' ? 'createdAt' : 'updatedAt',
  };
}
