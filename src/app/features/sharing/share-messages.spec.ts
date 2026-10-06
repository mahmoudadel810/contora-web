import { HttpErrorResponse } from '@angular/common/http';
import { RequestTimeoutError } from '../../core/api/api.service';
import {
  customExpiryMessage,
  GENERIC_ERROR_MESSAGE,
  shareErrorMessage,
  sharePasswordMessage,
} from './share-messages';

const httpError = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

describe('shareErrorMessage', () => {
  it('shows the server message unchanged, for share codes too', () => {
    for (const [status, code, message] of [
      [409, 'TOO_MANY_SHARE_LINKS', 'This record already has 20 active share links'],
      [400, 'SHARE_LINK_EXPIRY_INVALID', 'Expiry must be within 90 days'],
      [429, 'SHARE_LINK_LOCKED', 'Share link locked'],
      [404, 'NOT_FOUND', 'Share link not found'],
    ] as const) {
      expect(shareErrorMessage(httpError(status, { statusCode: status, code, message }))).toBe(
        message,
      );
    }
  });

  it('falls back to a generic message when the server sends none', () => {
    expect(shareErrorMessage(httpError(500, { statusCode: 500, code: 'X' }))).toBe(
      GENERIC_ERROR_MESSAGE,
    );
    expect(shareErrorMessage(httpError(502, '<html>Bad gateway</html>'))).toBe(
      GENERIC_ERROR_MESSAGE,
    );
    expect(shareErrorMessage(httpError(403, { message: '   ' }))).toBe(GENERIC_ERROR_MESSAGE);
    expect(shareErrorMessage(httpError(404, new Blob(['not json'])))).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('says so when the server cannot be reached or is too slow', () => {
    expect(shareErrorMessage(new HttpErrorResponse({ status: 0 }))).toBe('Cannot reach the server');
    expect(shareErrorMessage(new RequestTimeoutError(30_000))).toBe(
      'The server took too long to respond',
    );
  });

  it('never returns an empty message', () => {
    expect(shareErrorMessage(new Error(''))).toBe(GENERIC_ERROR_MESSAGE);
    expect(shareErrorMessage(undefined)).toBe('Something went wrong');
  });
});

describe('form messages', () => {
  it('explains each refused custom expiry, including a date that is not a date', () => {
    expect(customExpiryMessage('invalid')).toBe('Enter a valid date.');
    expect(customExpiryMessage('past')).toBe('Choose a date in the future.');
    expect(customExpiryMessage('too-far')).toBe('Choose a date no more than 90 days ahead.');
    expect(customExpiryMessage('too-far', 30)).toBe('Choose a date no more than 30 days ahead.');
    expect(customExpiryMessage('too-far', 1)).toBe('Choose a date no more than 1 day ahead.');
  });

  it('explains each refused password', () => {
    expect(sharePasswordMessage('too-short')).toBe('Use at least 8 characters.');
    expect(sharePasswordMessage('too-long')).toContain('72 bytes');
  });
});
