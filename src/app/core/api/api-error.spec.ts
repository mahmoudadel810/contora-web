import { HttpErrorResponse } from '@angular/common/http';
import { fieldErrors, toApiError } from './api-error';

describe('toApiError', () => {
  it('reads the backend error shape', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: { statusCode: 409, code: 'EMAIL_TAKEN', message: 'Taken' },
    });
    expect(toApiError(err)).toEqual({
      status: 409,
      code: 'EMAIL_TAKEN',
      message: 'Taken',
      details: [],
    });
  });

  it('falls back for network failures and non-JSON bodies', () => {
    const offline = new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') });
    expect(toApiError(offline)).toEqual({
      status: 0,
      code: 'NETWORK',
      message: 'Cannot reach the server',
      details: [],
    });
    const html = new HttpErrorResponse({ status: 502, error: '<html>bad gateway</html>' });
    expect(toApiError(html).code).toBe('HTTP_502');
    expect(toApiError(new Error('boom')).message).toBe('boom');
  });

  it('maps validation details to a field lookup', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: 'Bad',
        details: [
          { path: 'email', message: 'Invalid email' },
          { path: 'metadata.amount', message: 'Too small' },
        ],
      },
    });
    const errors = fieldErrors(toApiError(err));
    expect(errors.get('email')).toBe('Invalid email');
    expect(errors.get('metadata.amount')).toBe('Too small');
    expect(errors.get('other')).toBeUndefined();
  });
});

describe('relation error codes', () => {
  it.each([
    ['RELATION_EXISTS', 409, 'These records are already related this way'],
    ['RELATION_LIMIT', 409, '"Contract W-1" already has the maximum of 50 relations'],
    ['SELF_RELATION', 400, 'A record cannot be related to itself'],
  ])('shows the server message for %s, which names the right record', (code, status, message) => {
    const err = new HttpErrorResponse({
      status,
      error: { statusCode: status, code, message },
    });
    expect(toApiError(err)).toMatchObject({ status, code, message });
  });
});

describe('an already converted error', () => {
  it('passes through unchanged, so a notification shows the server message', () => {
    const converted = toApiError(
      new HttpErrorResponse({
        status: 409,
        error: { statusCode: 409, code: 'EMAIL_TAKEN', message: 'This email is already in use' },
      }),
    );
    expect(toApiError(converted)).toBe(converted);
    expect(toApiError(converted).message).toBe('This email is already in use');
  });
});
