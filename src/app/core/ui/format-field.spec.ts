import type { FieldDefinition } from '../models';
import { formatMetadataValue } from './format-field';

const field = (overrides: Partial<FieldDefinition>): FieldDefinition => ({
  key: 'f',
  label: 'F',
  type: 'text',
  required: false,
  ...overrides,
});
const US = { locale: 'en-US', timeZone: 'UTC' };
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('formatMetadataValue', () => {
  it('keeps the existing formats', () => {
    expect(formatMetadataValue(field({}), '')).toBe('—');
    expect(formatMetadataValue(field({}), undefined)).toBe('—');
    expect(formatMetadataValue(field({ type: 'boolean' }), true)).toBe('Yes');
    expect(formatMetadataValue(field({ type: 'boolean' }), false)).toBe('No');
    expect(formatMetadataValue(field({ type: 'number' }), 12.5)).toBe('12.5');
    expect(formatMetadataValue(field({ type: 'multiselect' }), ['A', 'B'])).toBe('A, B');
    expect(formatMetadataValue(field({ type: 'multiselect' }), [])).toBe('—');
    const people = new Map([['u1', 'Ada Admin']]);
    expect(formatMetadataValue(field({ type: 'user' }), 'u1', people)).toBe('Ada Admin');
    expect(formatMetadataValue(field({ type: 'user' }), 'gone', people)).toBe('Unknown user');
  });

  it('shows a date-time in local time, medium date and short time', () => {
    const meeting = field({ type: 'datetime' });
    expect(plain(formatMetadataValue(meeting, '2026-03-05T10:30:00.000Z', undefined, US))).toBe(
      'Mar 5, 2026, 10:30 AM',
    );
    expect(
      plain(
        formatMetadataValue(meeting, '2026-03-05T10:30:00.000Z', undefined, {
          locale: 'en-US',
          timeZone: 'Europe/Berlin',
        }),
      ),
    ).toBe('Mar 5, 2026, 11:30 AM');
    expect(formatMetadataValue(meeting, 'not a date', undefined, US)).toBe('not a date');
  });

  it('shows a currency amount with its code', () => {
    expect(
      plain(formatMetadataValue(field({ type: 'currency', currency: 'EUR' }), 12.5, undefined, US)),
    ).toBe('€12.50');
    expect(
      plain(
        formatMetadataValue(field({ type: 'currency', currency: 'USD' }), 1234.5, undefined, US),
      ),
    ).toBe('$1,234.50');
    expect(
      plain(formatMetadataValue(field({ type: 'currency', currency: 'X1' }), 3, undefined, US)),
    ).toBe('3 X1');
  });

  it('keeps the two decimals of a currency without minor units', () => {
    const yen = field({ type: 'currency', currency: 'JPY' });
    expect(plain(formatMetadataValue(yen, 12.34, undefined, US))).toBe('¥12.34');
    expect(plain(formatMetadataValue(yen, 1200, undefined, US))).toBe('¥1,200');
  });

  it('shows a percentage as "n %"', () => {
    const share = field({ type: 'percentage' });
    expect(plain(formatMetadataValue(share, 33.33, undefined, US))).toBe('33.33 %');
    expect(plain(formatMetadataValue(share, 1250.5, undefined, US))).toBe('1,250.5 %');
  });

  it('shows times as they are, radio like select and checkboxes joined', () => {
    expect(formatMetadataValue(field({ type: 'time' }), '09:05')).toBe('09:05');
    expect(formatMetadataValue(field({ type: 'radio' }), 'High')).toBe('High');
    expect(formatMetadataValue(field({ type: 'checkboxes' }), ['Mail', 'Web'])).toBe('Mail, Web');
    expect(formatMetadataValue(field({ type: 'checkboxes' }), [])).toBe('—');
  });

  it('reads the text values of a search filter: true/false as Yes/No, numbers as numbers', () => {
    const paid = field({ type: 'boolean' });
    expect(formatMetadataValue(paid, 'true')).toBe('Yes');
    expect(formatMetadataValue(paid, 'false')).toBe('No');
    expect(
      plain(
        formatMetadataValue(field({ type: 'currency', currency: 'EUR' }), '12.5', undefined, US),
      ),
    ).toBe('€12.50');
    expect(plain(formatMetadataValue(field({ type: 'percentage' }), '40', undefined, US))).toBe(
      '40 %',
    );
  });
});
