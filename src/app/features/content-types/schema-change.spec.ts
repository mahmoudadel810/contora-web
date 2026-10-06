import type { FieldDefinition } from '../../core/models';
import { fieldsChanged } from './schema-change';

const status: FieldDefinition = {
  key: 'status',
  label: 'Status',
  type: 'select',
  required: false,
  options: ['Open', 'Paid'],
  defaultValue: 'Open',
};
const amount: FieldDefinition = { key: 'amount', label: 'Amount', type: 'number', required: true };

describe('fieldsChanged', () => {
  it('is false for the same fields written in another key order', () => {
    const reordered = {
      defaultValue: 'Open',
      options: ['Open', 'Paid'],
      required: false,
      type: 'select',
      label: 'Status',
      key: 'status',
    } as FieldDefinition;
    expect(fieldsChanged([status, amount], [reordered, { ...amount }])).toBe(false);
  });

  it('ignores properties that are undefined', () => {
    expect(fieldsChanged([amount], [{ ...amount, min: undefined }])).toBe(false);
  });

  it('is true for a changed label, flag, option order or default', () => {
    expect(fieldsChanged([status], [{ ...status, label: 'State' }])).toBe(true);
    expect(fieldsChanged([status], [{ ...status, required: true }])).toBe(true);
    expect(fieldsChanged([status], [{ ...status, options: ['Paid', 'Open'] }])).toBe(true);
    expect(fieldsChanged([status], [{ ...status, defaultValue: 'Paid' }])).toBe(true);
  });

  it('is true when fields are reordered, added or removed', () => {
    expect(fieldsChanged([status, amount], [amount, status])).toBe(true);
    expect(fieldsChanged([status], [status, amount])).toBe(true);
    expect(fieldsChanged([status, amount], [status])).toBe(true);
  });
});
