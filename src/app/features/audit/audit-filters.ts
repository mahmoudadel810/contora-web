import { SIGN_IN_ACTIONS } from '../../core/models';

export function signInExclusion(includeSignIns: boolean, action: string): string | undefined {
  if (includeSignIns || (SIGN_IN_ACTIONS as readonly string[]).includes(action)) return undefined;
  return SIGN_IN_ACTIONS.join(',');
}

export function isWarningAction(action: string): boolean {
  return /DENIED|FAILED|REUSE|PURGED|REMOVED|SUSPENDED|SESSION_REVOKED/.test(action);
}
