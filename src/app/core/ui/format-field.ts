import type { FieldDefinition } from '../models';

export interface FormatOptions {
  locale?: string;
  timeZone?: string;
}

function formatNumber(value: number, locale: string | undefined): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

function formatCurrency(value: number, code: string | undefined, locale?: string): string {
  if (!code) return formatNumber(value, locale);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${formatNumber(value, locale)} ${code}`;
  }
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatDateTime(value: string, options: FormatOptions): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(options.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: options.timeZone,
  }).format(date);
}

export function formatMetadataValue(
  field: FieldDefinition,
  value: unknown,
  people: ReadonlyMap<string, string> = new Map(),
  options: FormatOptions = {},
): string {
  if (value === undefined || value === null || value === '') return '—';
  if (field.type === 'boolean') return value === true || value === 'true' ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '—';
  if (field.type === 'user' && typeof value === 'string')
    return people.get(value) ?? 'Unknown user';
  if (field.type === 'datetime' && typeof value === 'string') {
    return formatDateTime(value, options);
  }
  const amount = asNumber(value);
  if (field.type === 'currency' && amount !== null) {
    return formatCurrency(amount, field.currency, options.locale);
  }
  if (field.type === 'percentage' && amount !== null) {
    return `${formatNumber(amount, options.locale)} %`;
  }
  return String(value);
}
