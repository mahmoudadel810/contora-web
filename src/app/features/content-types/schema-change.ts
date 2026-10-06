import type { FieldDefinition } from '../../core/models';

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(object)
        .filter((key) => object[key] !== undefined)
        .sort()
        .map((key) => [key, canonical(object[key])]),
    );
  }
  return value;
}

export function fieldsChanged(
  saved: readonly FieldDefinition[],
  edited: readonly FieldDefinition[],
): boolean {
  return JSON.stringify(canonical(saved)) !== JSON.stringify(canonical(edited));
}
