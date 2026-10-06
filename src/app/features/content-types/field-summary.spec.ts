import type { FieldDefinition } from '../../core/models';
import { fieldRules } from './field-summary';

const field = (extra: Partial<FieldDefinition>): FieldDefinition => ({
  key: 'k',
  label: 'K',
  type: 'text',
  required: false,
  ...extra,
});

describe('fieldRules', () => {
  it('is a dash for a field without rules or default', () => {
    expect(fieldRules(field({}))).toBe('—');
    expect(fieldRules(field({ defaultValue: '' }))).toBe('—');
    expect(fieldRules(field({ type: 'multiselect', options: [], defaultValue: [] }))).toBe('—');
  });

  it('lists options and the default of a select', () => {
    expect(
      fieldRules(field({ type: 'select', options: ['Open', 'Paid'], defaultValue: 'Open' })),
    ).toBe('Options: Open, Paid · Default: Open');
    expect(
      fieldRules(
        field({ type: 'multiselect', options: ['Legal', 'HR'], defaultValue: ['Legal', 'HR'] }),
      ),
    ).toBe('Options: Legal, HR · Default: Legal, HR');
  });

  it('shows number bounds including zero, text length and yes/no defaults', () => {
    expect(fieldRules(field({ type: 'number', min: 0, max: 100, defaultValue: 0 }))).toBe(
      'Min 0 · Max 100 · Default: 0',
    );
    expect(fieldRules(field({ maxLength: 200 }))).toBe('Max length 200');
    expect(fieldRules(field({ type: 'boolean', defaultValue: false }))).toBe('Default: No');
    expect(fieldRules(field({ type: 'boolean', defaultValue: true }))).toBe('Default: Yes');
  });

  it('names the currency of a currency field before its bounds', () => {
    expect(
      fieldRules(field({ type: 'currency', currency: 'EUR', min: 0, max: 500, defaultValue: 10 })),
    ).toBe('Currency EUR · Min 0 · Max 500 · Default: 10');
  });

  it('lists the options of radio and checkboxes fields', () => {
    expect(fieldRules(field({ type: 'radio', options: ['Low', 'High'] }))).toBe(
      'Options: Low, High',
    );
    expect(
      fieldRules(field({ type: 'checkboxes', options: ['Mail', 'Web'], defaultValue: ['Web'] })),
    ).toBe('Options: Mail, Web · Default: Web');
  });
});
