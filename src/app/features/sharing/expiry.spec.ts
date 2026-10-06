import {
  expiryFor,
  MAX_EXPIRY_DAYS,
  MAX_SHARE_PASSWORD_BYTES,
  PRESET_DAYS,
  validateCustomExpiry,
  validateSharePassword,
} from './expiry';

const NOW = new Date('2026-09-30T12:00:00.000Z');
const MINUTE = 60_000;

describe('expiry presets', () => {
  it('offers 1, 7 and 30 days, and caps a custom date at 90 days', () => {
    expect(PRESET_DAYS).toEqual([1, 7, 30]);
    expect(MAX_EXPIRY_DAYS).toBe(90);
  });

  it('turns one day into exactly 24 hours from now', () => {
    expect(expiryFor(1, NOW)).toBe('2026-10-01T12:00:00.000Z');
  });

  it('counts days as 24-hour periods', () => {
    expect(expiryFor(7, NOW)).toBe('2026-10-07T12:00:00.000Z');
    expect(expiryFor(30, NOW)).toBe('2026-10-30T12:00:00.000Z');
  });
});

describe('validateCustomExpiry', () => {
  it('accepts a date one minute ahead', () => {
    expect(validateCustomExpiry(new Date(NOW.getTime() + MINUTE), NOW)).toBeNull();
  });

  it('accepts exactly 90 days ahead', () => {
    expect(validateCustomExpiry(new Date('2026-12-29T12:00:00.000Z'), NOW)).toBeNull();
  });

  it('refuses 90 days and one minute ahead', () => {
    expect(validateCustomExpiry(new Date('2026-12-29T12:01:00.000Z'), NOW)).toBe('too-far');
  });

  it('refuses now and any moment before it', () => {
    expect(validateCustomExpiry(NOW, NOW)).toBe('past');
    expect(validateCustomExpiry(new Date('2026-09-29T12:00:00.000Z'), NOW)).toBe('past');
  });

  it('refuses a date that is not a date', () => {
    expect(validateCustomExpiry(new Date(''), NOW)).toBe('invalid');
    expect(validateCustomExpiry(new Date(Number.NaN), NOW)).toBe('invalid');
  });
});

describe('validateSharePassword', () => {
  it('treats no password as valid: the link is simply not protected', () => {
    expect(validateSharePassword(undefined)).toBeNull();
    expect(validateSharePassword('')).toBeNull();
  });

  it('refuses 7 characters and accepts 8', () => {
    expect(validateSharePassword('a'.repeat(7))).toBe('too-short');
    expect(validateSharePassword('a'.repeat(8))).toBeNull();
  });

  it('accepts 72 plain characters and refuses 73', () => {
    expect(MAX_SHARE_PASSWORD_BYTES).toBe(72);
    expect(validateSharePassword('a'.repeat(72))).toBeNull();
    expect(validateSharePassword('a'.repeat(73))).toBe('too-long');
  });

  it('counts bytes, not characters: 24 euro signs (72 bytes) pass, 25 do not', () => {
    expect(validateSharePassword('€'.repeat(24))).toBeNull();
    expect(validateSharePassword('€'.repeat(25))).toBe('too-long');
  });

  it('counts an emoji as its 4 bytes', () => {
    expect(validateSharePassword('😀'.repeat(18))).toBeNull();
    expect(validateSharePassword(`${'😀'.repeat(18)}a`)).toBe('too-long');
  });

  it('still refuses more than 128 characters', () => {
    expect(validateSharePassword('a'.repeat(129))).toBe('too-long');
  });
});
