import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';

/**
 * Sends the HttpOnly sign-in cookie with every sharp-api call (the token itself is never readable by scripts).
 * A 401 on one of them means the session is gone, so sign out.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiBaseUrl)) return next(req);
  const auth = inject(AuthService);
  const authed = req.clone({ withCredentials: true, setHeaders: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' } });
  return next(authed).pipe(
    catchError((e: unknown) => {
      if (e instanceof HttpErrorResponse && e.status === 401 && auth.hasSession()) auth.logout();
      return throwError(() => e);
    }),
  );
};

/** The API's error message (`{ ok: false, error }`), or a fallback when the server could not be reached. */
export function apiErrorMessage(e: unknown): string {
  if (e instanceof HttpErrorResponse) return e.error?.error ?? (e.status === 0 ? 'Could not reach the server. Please try again.' : 'Something went wrong.');
  return e instanceof Error ? e.message : 'Something went wrong.';
}
