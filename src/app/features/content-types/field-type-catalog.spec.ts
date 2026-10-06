import { FIELD_TYPES } from '../../core/models';
import { addFieldName, FIELD_TYPE_CATALOG, fieldTypeInfo, isFieldType } from './field-type-catalog';

describe('field type catalog', () => {
  it('lists every field type exactly once', () => {
    const types = FIELD_TYPE_CATALOG.map((info) => info.type);
    expect([...types].sort()).toEqual([...FIELD_TYPES].sort());
  });

  it('gives each type a distinct sentence-case name and an icon', () => {
    const names = FIELD_TYPE_CATALOG.map((info) => info.name);
    expect(new Set(names).size).toBe(names.length);
    for (const info of FIELD_TYPE_CATALOG) {
      expect(info.name[0]).toBe(info.name[0].toUpperCase());
      expect(info.name.slice(1)).toBe(info.name.slice(1).toLowerCase());
      expect(info.icon).toMatch(/^[a-z_]+$/);
    }
  });

  it('names the palette entries "Add <name> field"', () => {
    expect(addFieldName(fieldTypeInfo('text'))).toBe('Add Text field');
    expect(addFieldName(fieldTypeInfo('datetime'))).toBe('Add Date and time field');
    expect(addFieldName(fieldTypeInfo('checkboxes'))).toBe('Add Checkboxes field');
  });

  it('recognises field types', () => {
    expect(isFieldType('currency')).toBe(true);
    expect(isFieldType('nonsense')).toBe(false);
    expect(isFieldType(3)).toBe(false);
  });
});
