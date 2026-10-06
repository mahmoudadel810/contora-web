import type { FieldDefinition } from '../../core/models';

function shownDefault(value: FieldDefinition['defaultValue']): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

export function fieldRules(field: FieldDefinition): string {
  const parts: string[] = [];
  if (field.currency) parts.push(`Currency ${field.currency}`);
  if (field.options && field.options.length > 0) parts.push(`Options: ${field.options.join(', ')}`);
  if (field.min !== undefined && field.min !== null) parts.push(`Min ${field.min}`);
  if (field.max !== undefined && field.max !== null) parts.push(`Max ${field.max}`);
  if (field.maxLength !== undefined && field.maxLength !== null) {
    parts.push(`Max length ${field.maxLength}`);
  }
  const fallback = shownDefault(field.defaultValue);
  if (fallback !== null) parts.push(`Default: ${fallback}`);
  return parts.length > 0 ? parts.join(' · ') : '—';
}
