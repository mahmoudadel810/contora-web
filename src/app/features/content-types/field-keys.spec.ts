import { generateFieldKey } from './field-keys';

const KEY = /^[a-z][a-zA-Z0-9]{0,39}$/;

interface FieldKeyCase {
  label: string;
  taken: string[];
  expected: string;
}

const SIXTY = 'Supplier reference number for the quarterly procurement plan';

const FIELD_KEY_CASES: readonly FieldKeyCase[] = [
  { label: 'Invoice date', taken: [], expected: 'invoiceDate' },
  { label: 'Invoice date', taken: ['invoiceDate'], expected: 'invoiceDate2' },
  { label: 'Invoice date', taken: ['invoiceDate', 'invoiceDate2'], expected: 'invoiceDate3' },
  { label: 'تاريخ', taken: [], expected: 'field1' },
  { label: 'تاريخ', taken: ['field1'], expected: 'field2' },
  { label: 'تاريخ', taken: ['field2'], expected: 'field1' },
  { label: '', taken: [], expected: 'field1' },
  { label: '   ', taken: [], expected: 'field1' },
  { label: 'Field', taken: [], expected: 'field1' },
  { label: '2024 Budget', taken: [], expected: 'budget' },
  { label: '2024', taken: [], expected: 'field1' },
  { label: 'Café Owner', taken: [], expected: 'cafeOwner' },
  { label: 'HTML page', taken: [], expected: 'htmlPage' },
  { label: '  due   DATE ', taken: [], expected: 'dueDate' },
  { label: 'E-mail', taken: [], expected: 'email' },
  { label: 'Due/paid date', taken: [], expected: 'duepaidDate' },
  { label: 'Line 2 total', taken: [], expected: 'line2Total' },
  { label: 'Invoice\tdate', taken: [], expected: 'invoiceDate' },
  { label: 'Invoice\ndate', taken: [], expected: 'invoiceDate' },
  { label: 'Constructor', taken: [], expected: 'constructor2' },
  { label: 'Value of', taken: [], expected: 'valueOf2' },
  { label: 'Status', taken: ['invoiceDate'], expected: 'status' },
  { label: 'Status', taken: ['status'], expected: 'status2' },
  { label: SIXTY, taken: [], expected: 'supplierReferenceNumberForTheQuarterlyPr' },
  {
    label: SIXTY,
    taken: ['supplierReferenceNumberForTheQuarterlyPr'],
    expected: 'supplierReferenceNumberForTheQuarterlyP2',
  },
];

describe('generateFieldKey', () => {
  it('uses the whole shared table', () => {
    expect(FIELD_KEY_CASES.length).toBe(25);
  });

  it.each(FIELD_KEY_CASES)('"$label" with taken $taken gives $expected', (c) => {
    expect(generateFieldKey(c.label, new Set(c.taken))).toBe(c.expected);
  });

  it('always gives a valid key that is not taken', () => {
    for (const c of FIELD_KEY_CASES) {
      const key = generateFieldKey(c.label, new Set(c.taken));
      expect(key).toMatch(KEY);
      expect(c.taken).not.toContain(key);
    }
  });

  it('keeps a suffixed 60-character key within 40 characters', () => {
    const label = 'x'.repeat(60);
    const taken = new Set(['x'.repeat(40)]);
    for (let n = 2; n <= 11; n++) {
      const key = generateFieldKey(label, taken);
      expect(key.length).toBeLessThanOrEqual(40);
      expect(key).toMatch(KEY);
      taken.add(key);
    }
    expect(taken.has(`${'x'.repeat(38)}10`)).toBe(true);
  });

  it.each([
    ['Constructor', 'constructor2'],
    ['Value of', 'valueOf2'],
    ['to string', 'toString2'],
    ['Has own property', 'hasOwnProperty2'],
    ['Is prototype of', 'isPrototypeOf2'],
    ['Property is enumerable', 'propertyIsEnumerable2'],
    ['To locale string', 'toLocaleString2'],
  ])('treats the Object.prototype member behind "%s" as taken → %s', (label, expected) => {
    expect(generateFieldKey(label, new Set())).toBe(expected);
  });

  it.each([
    ['Invoice\tdate', 'invoiceDate'],
    ['Invoice\ndate', 'invoiceDate'],
    ['Invoice\r\n date', 'invoiceDate'],
    ['Invoice date', 'invoiceDate'],
  ])('treats any whitespace in %j as a word break', (label, expected) => {
    expect(generateFieldKey(label, new Set())).toBe(expected);
  });
});
