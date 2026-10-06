import { SECURITY_ACTIONS } from '../../core/models';
import { securityActionsParam } from './security-events-page';

describe('securityActionsParam', () => {
  it('asks for every security action when none is chosen', () => {
    expect(securityActionsParam('')).toBe(SECURITY_ACTIONS.join(','));
    expect(securityActionsParam('')).toContain('SIGN_IN_FAILED');
    expect(securityActionsParam('')).toContain('ACCESS_DENIED');
  });

  it('asks for the one chosen security action', () => {
    expect(securityActionsParam('ACCESS_DENIED')).toBe('ACCESS_DENIED');
  });

  it('never widens the filter to a non-security action', () => {
    expect(securityActionsParam('RECORD_CREATED')).toBe(SECURITY_ACTIONS.join(','));
  });

  it('lists only the actions the backend knows today', () => {
    expect([...SECURITY_ACTIONS]).toEqual([
      'SIGN_IN_FAILED',
      'TOKEN_REUSE_DETECTED',
      'ACCESS_DENIED',
      'ACCESS_GRANTED',
      'ACCESS_REVOKED',
      'PASSWORD_CHANGED',
      'MEMBER_ROLE_CHANGED',
      'MEMBER_REMOVED',
      'MEMBER_SUSPENDED',
      'MEMBER_REACTIVATED',
      'SESSION_REVOKED',
    ]);
  });
});
