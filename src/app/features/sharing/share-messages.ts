import { toApiError } from '../../core/api/api-error';
import { HttpErrorResponse } from '@angular/common/http';
import { MAX_EXPIRY_DAYS, type CustomExpiryError, type SharePasswordError } from './expiry';

export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

function serverMessage(body: unknown): string {
  if (typeof body !== 'object' || body === null || !('message' in body)) return '';
  const message = (body as { message?: unknown }).message;
  return typeof message === 'string' ? message.trim() : '';
}

export function shareErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status !== 0) {
    return serverMessage(error.error) || GENERIC_ERROR_MESSAGE;
  }
  return toApiError(error).message.trim() || GENERIC_ERROR_MESSAGE;
}

export function customExpiryMessage(
  error: CustomExpiryError,
  maxDays: number = MAX_EXPIRY_DAYS,
): string {
  switch (error) {
    case 'invalid':
      return 'Enter a valid date.';
    case 'past':
      return 'Choose a date in the future.';
    case 'too-far':
      return `Choose a date no more than ${maxDays === 1 ? '1 day' : `${maxDays} days`} ahead.`;
  }
}

export function sharePasswordMessage(error: SharePasswordError): string {
  switch (error) {
    case 'too-short':
      return 'Use at least 8 characters.';
    case 'too-long':
      return 'Use at most 72 bytes: 72 plain letters, fewer with accents or emoji.';
  }
}
