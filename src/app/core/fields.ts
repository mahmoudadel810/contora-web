import type { FieldDefinition } from './models';

export function hasUserField(fields: readonly FieldDefinition[]): boolean {
  return fields.some((field) => field.type === 'user');
}
