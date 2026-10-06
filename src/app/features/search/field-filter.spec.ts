import type { FieldDefinition, FieldType } from '../../core/models';
import { filterKind, filterOptions, toQueryValue, type FilterKind } from './field-filter';

const field = (type: FieldType, overrides: Partial<FieldDefinition> = {}): FieldDefinition => ({
  key: 'f',
  label: 'F',
  type,
  required: false,
  ...overrides,
});

describe('filterKind', () => {
  it.each<[FieldType, FilterKind]>([
    ['select', 'options'],
    ['multiselect', 'options'],
    ['radio', 'options'],
    ['checkboxes', 'options'],
    ['user', 'people'],
    ['number', 'number'],
    ['currency', 'number'],
    ['percentage', 'number'],
    ['datetime', 'datetime'],
    ['time', 'time'],
    ['phone', 'tel'],
    ['boolean', 'boolean'],
    ['text', 'text'],
    ['textarea', 'text'],
    ['email', 'text'],
    ['url', 'text'],
    ['date', 'text'],
  ])('filters a %s field with a %s widget', (type, kind) => {
    expect(filterKind(field(type))).toBe(kind);
  });
});

describe('filterOptions', () => {
  it('offers the options of a choice field', () => {
    expect(filterOptions(field('checkboxes', { options: ['Mail', 'Web'] }))).toEqual([
      { value: 'Mail', label: 'Mail' },
      { value: 'Web', label: 'Web' },
    ]);
    expect(filterOptions(field('radio'))).toEqual([]);
  });

  it('offers Yes and No for a yes/no field, as the API reads them', () => {
    expect(filterOptions(field('boolean'))).toEqual([
      { value: 'true', label: 'Yes' },
      { value: 'false', label: 'No' },
    ]);
  });

  it('offers nothing for fields without fixed choices', () => {
    expect(filterOptions(field('text'))).toEqual([]);
  });
});

describe('toQueryValue', () => {
  it('sends a local date-time as the UTC instant', () => {
    const value = toQueryValue(field('datetime'), '2026-03-05T10:30');
    expect(value).toMatch(/Z$/);
    expect(new Date(value).getTime()).toBe(new Date('2026-03-05T10:30').getTime());
  });

  it('sends everything else as text', () => {
    expect(toQueryValue(field('currency'), 12.5)).toBe('12.5');
    expect(toQueryValue(field('time'), '09:30')).toBe('09:30');
    expect(toQueryValue(field('boolean'), 'true')).toBe('true');
    expect(toQueryValue(undefined, 'Acme')).toBe('Acme');
    expect(toQueryValue(field('datetime'), 'soon')).toBe('soon');
  });
});
