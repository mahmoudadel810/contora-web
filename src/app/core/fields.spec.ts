import { hasUserField } from './fields';
import type { FieldDefinition, FieldType } from './models';

const field = (key: string, type: FieldType): FieldDefinition => ({
  key,
  label: key,
  type,
  required: false,
});

describe('hasUserField', () => {
  it('finds a user field among the others', () => {
    expect(hasUserField([field('title', 'text'), field('owner', 'user')])).toBe(true);
  });

  it('is false without one, and for no fields at all', () => {
    expect(hasUserField([field('title', 'text'), field('due', 'date')])).toBe(false);
    expect(hasUserField([])).toBe(false);
  });
});
