import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { returnUrlOf } from './return-url';
import { SessionStore } from './session.store';

export const signedInGuard: CanActivateFn = (_route, state) => {
  const session = inject(SessionStore);
  if (session.isSignedIn()) return true;
  const returnUrl = returnUrlOf(state.url);
  return inject(Router).createUrlTree(['/sign-in'], {
    queryParams: returnUrl ? { returnUrl } : {},
  });
};

export const adminGuard: CanActivateFn = (route, state) => {
  const signedIn = signedInGuard(route, state);
  if (signedIn !== true) return signedIn;
  return inject(SessionStore).isAdmin() ? true : inject(Router).createUrlTree(['/dashboard']);
};

export const guestGuard: CanActivateFn = () => {
  return inject(SessionStore).isSignedIn() ? inject(Router).createUrlTree(['/dashboard']) : true;
};
