import { isWarningAction, signInExclusion } from './audit-filters';

describe('signInExclusion', () => {
  it('leaves sign-ins and sign-outs out by default', () => {
    expect(signInExclusion(false, '')).toBe('SIGN_IN,SIGN_OUT');
    expect(signInExclusion(false, 'RECORD_CREATED')).toBe('SIGN_IN,SIGN_OUT');
  });

  it('excludes nothing when sign-ins are included', () => {
    expect(signInExclusion(true, '')).toBeUndefined();
  });

  it('excludes nothing when the chosen action is a sign-in or sign-out, which would empty the list', () => {
    expect(signInExclusion(false, 'SIGN_IN')).toBeUndefined();
    expect(signInExclusion(false, 'SIGN_OUT')).toBeUndefined();
  });

  it('still excludes when the chosen action only looks similar', () => {
    expect(signInExclusion(false, 'SIGN_IN_FAILED')).toBe('SIGN_IN,SIGN_OUT');
  });
});

describe('isWarningAction', () => {
  it('flags refusals, failures, reuse, destruction and the member status actions', () => {
    for (const action of [
      'ACCESS_DENIED',
      'SIGN_IN_FAILED',
      'TOKEN_REUSE_DETECTED',
      'RECORD_PURGED',
      'MEMBER_REMOVED',
      'MEMBER_SUSPENDED',
      'SESSION_REVOKED',
    ]) {
      expect(isWarningAction(action)).toBe(true);
    }
  });

  it('does not flag ordinary changes', () => {
    for (const action of ['RECORD_CREATED', 'SIGN_IN', 'PASSWORD_CHANGED', 'INVITATION_REVOKED']) {
      expect(isWarningAction(action)).toBe(false);
    }
  });
});
