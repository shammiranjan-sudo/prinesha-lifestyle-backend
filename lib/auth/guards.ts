import { requireAuthenticatedUser, requireMinimumRole } from '@/lib/auth/rbac';
import type { Role } from '@/constants';
import type { AuthenticatedUser } from '@/types';

/**
 * RBAC guard foundation used by route handlers / server actions once
 * business modules need protected endpoints. Kept provider-agnostic from
 * the Prisma schema — depends only on the session shape defined in
 * `types/next-auth.d.ts`.
 *
 * Delegates entirely to `lib/auth/rbac.ts` (`requireAuthenticatedUser`/
 * `requireMinimumRole`) rather than re-deriving `AuthenticatedUser` from the
 * session itself — this file previously had its own, separate
 * implementation that resolved a session without the server-side
 * `LoginSession` revocation check `rbac.ts` enforces, which would have made
 * this guard silently less secure than the one every real route actually
 * uses. There should be exactly one way an `AuthenticatedUser` gets
 * resolved.
 */
export async function requireAuth(): Promise<AuthenticatedUser> {
  return requireAuthenticatedUser();
}

export async function requireRole(minimum: Role): Promise<AuthenticatedUser> {
  return requireMinimumRole(minimum);
}
