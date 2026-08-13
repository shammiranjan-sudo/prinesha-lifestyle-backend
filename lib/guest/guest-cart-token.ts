import crypto from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { appConfig } from '@/config/app.config';

/**
 * Guest cart identity.
 *
 * Unauthenticated shoppers are identified by a cryptographically random,
 * opaque token — never a predictable value like a would-be customer id —
 * held only in an httpOnly cookie (same `secure`/`sameSite` posture as
 * Auth.js's own session cookie in `lib/auth/auth.ts`). Knowing this token is
 * equivalent to owning that guest's cart, so it is never exposed to
 * JavaScript, never logged, and never accepted from any source other than
 * the cookie itself.
 */
export const GUEST_CART_COOKIE_NAME = `${appConfig.auth.useSecureCookies ? '__Secure-' : ''}prinesha.guest_cart_token`;

const GUEST_CART_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

export function generateGuestCartToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function getGuestCartToken(request: NextRequest): string | null {
  return request.cookies.get(GUEST_CART_COOKIE_NAME)?.value ?? null;
}

export function setGuestCartTokenCookie(response: NextResponse, token: string): void {
  response.cookies.set({
    name: GUEST_CART_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: appConfig.auth.useSecureCookies,
    sameSite: 'lax',
    path: '/',
    maxAge: GUEST_CART_MAX_AGE_SECONDS,
  });
}
