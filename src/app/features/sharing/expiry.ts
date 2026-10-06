export const PRESET_DAYS = [1, 7, 30] as const;

export const MAX_EXPIRY_DAYS = 90;

export const MIN_SHARE_PASSWORD = 8;
export const MAX_SHARE_PASSWORD = 128;
export const MAX_SHARE_PASSWORD_BYTES = 72;

const DAY_MS = 24 * 60 * 60 * 1000;

export type CustomExpiryError = 'invalid' | 'past' | 'too-far';
export type SharePasswordError = 'too-short' | 'too-long';

export function expiryFor(days: number, now: Date): string {
  return new Date(now.getTime() + days * DAY_MS).toISOString();
}

export function validateCustomExpiry(date: Date, now: Date): CustomExpiryError | null {
  if (Number.isNaN(date.getTime())) return 'invalid';
  if (date.getTime() <= now.getTime()) return 'past';
  if (date.getTime() > now.getTime() + MAX_EXPIRY_DAYS * DAY_MS) return 'too-far';
  return null;
}

export function validateSharePassword(
  password: string | null | undefined,
): SharePasswordError | null {
  if (!password) return null;
  if (password.length < MIN_SHARE_PASSWORD) return 'too-short';
  if (password.length > MAX_SHARE_PASSWORD) return 'too-long';
  if (new TextEncoder().encode(password).length > MAX_SHARE_PASSWORD_BYTES) return 'too-long';
  return null;
}
