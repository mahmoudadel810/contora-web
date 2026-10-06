import type { FieldDefinition } from '../../core/models';
import { localInputToUtc } from '../../core/ui/datetime-local';

export type FilterKind =
  'options' | 'people' | 'number' | 'datetime' | 'time' | 'tel' | 'boolean' | 'text';

export function filterKind(field: FieldDefinition): FilterKind {
  switch (field.type) {
    case 'select':
    case 'multiselect':
    case 'radio':
    case 'checkboxes':
      return 'options';
    case 'user':
      return 'people';
    case 'number':
    case 'currency':
    case 'percentage':
      return 'number';
    case 'datetime':
      return 'datetime';
    case 'time':
      return 'time';
    case 'phone':
      return 'tel';
    case 'boolean':
      return 'boolean';
    default:
      return 'text';
  }
}

export function filterOptions(field: FieldDefinition): { value: string; label: string }[] {
  if (field.type === 'boolean') {
    return [
      { value: 'true', label: 'Yes' },
      { value: 'false', label: 'No' },
    ];
  }
  if (filterKind(field) !== 'options') return [];
  return (field.options ?? []).map((option) => ({ value: option, label: option }));
}

export function toQueryValue(field: FieldDefinition | undefined, raw: unknown): string {
  const text = String(raw);
  if (field?.type === 'datetime') return localInputToUtc(text) ?? text;
  return text;
}
