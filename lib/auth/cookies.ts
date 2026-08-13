import type { NextResponse } from 'next/server';
import { appConfig } from '@/config/app.config';

const securePrefix = appConfig.auth.useSecureCookies ? '__Secure-' : '';
const hostPrefix = appConfig.auth.useSecureCookies ? '__Host-' : '';

/**
 * Single source of truth for Auth.js's own cookie names, matching the
 * `cookies` block in `lib/auth/auth.ts` exactly. Needed outside that file
 * so `POST /api/auth/logout` can clear them directly — Auth.js's `signOut()`
 * is designed to be invoked as a Server Action (it returns a redirect), not
 * to compose into this backend's JSON `ApiResponse` envelope, so logout
 * clears the cookies itself rather than calling into NextAuth internals.
 */
export const AUTH_COOKIE_NAMES = {
  sessionToken: `${securePrefix}authjs.session-token`,
  callbackUrl: `${securePrefix}authjs.callback-url`,
  csrfToken: `${hostPrefix}authjs.csrf-token`,
} as const;

/**
 * httpOnly cookie carrying the raw refresh token (see
 * `services/session.service.ts`). Scoped to `/api/auth` — the only paths
 * that ever need to read it — rather than `/`, so it isn't sent on every
 * request across the whole app.
 */
export const REFRESH_TOKEN_COOKIE_NAME = `${securePrefix}prinesha.refresh_token`;
export const REFRESH_TOKEN_COOKIE_PATH = '/api/auth';

/** Clears Auth.js's session/callback/CSRF cookies plus the refresh-token
 * cookie, for logout and logout-all. `maxAge: 0` deletes immediately. */
export function clearAuthCookies(response: NextResponse): void {
  const expired = { value: '', maxAge: 0 } as const;
  response.cookies.set({ name: AUTH_COOKIE_NAMES.sessionToken, path: '/', ...expired });
  response.cookies.set({ name: AUTH_COOKIE_NAMES.callbackUrl, path: '/', ...expired });
  response.cookies.set({ name: AUTH_COOKIE_NAMES.csrfToken, path: '/', ...expired });
  response.cookies.set({
    name: REFRESH_TOKEN_COOKIE_NAME,
    path: REFRESH_TOKEN_COOKIE_PATH,
    ...expired,
  });
}
