import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AUTH_BASE, AuthService } from './auth.service';
import { returnUrlOf } from './return-url';
import { SessionStore } from './session.store';

const NO_RETRY = [
  `${AUTH_BASE}/sign-in`,
  `${AUTH_BASE}/sign-up`,
  `${AUTH_BASE}/refresh`,
  `${AUTH_BASE}/sign-out`,
];

function withToken(request: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;
}

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionStore);
  const auth = inject(AuthService);
  const router = inject(Router);
  const userId = session.user()?.id;
  const toSignIn = (): void => {
    const returnUrl = returnUrlOf(router.url);
    void router.navigate(['/sign-in'], { queryParams: returnUrl ? { returnUrl } : {} });
  };

  return next(withToken(request, session.accessToken())).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 403 &&
        !request.url.startsWith(`${AUTH_BASE}/`) &&
        session.isSignedIn()
      ) {
        auth.me().catch(() => undefined);
        return throwError(() => error);
      }
      const retriable =
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !NO_RETRY.includes(request.url) &&
        session.isSignedIn() &&
        session.user()?.id === userId;
      if (!retriable) return throwError(() => error);
      return from(auth.refresh()).pipe(
        switchMap((refreshed) => {
          if (!refreshed) {
            toSignIn();
            return throwError(() => error);
          }
          if (refreshed.user.id !== userId) {
            session.clear();
            toSignIn();
            return throwError(() => error);
          }
          return next(withToken(request, refreshed.accessToken));
        }),
      );
    }),
  );
};
