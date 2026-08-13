import type { Role } from '@/constants';

/**
 * Shape of authorization identity attached to a request once auth
 * infrastructure is wired to real user data. Business modules extend
 * `AuthenticatedUser` as needed (e.g. adding `customerId`); the foundation
 * only guarantees `id` and `role` are present.
 */
export interface AuthenticatedUser {
  id: string;
  role: Role;
  email: string;
  /** Raw session token identifying the caller's `LoginSession` — present
   * whenever `AuthenticatedUser` was resolved via `getAuthenticatedUser`,
   * which only ever returns a user once this has already been validated
   * against the DB. Used by logout/logout-all to know which session(s) to
   * revoke without a second lookup. */
  loginSessionToken: string;
}
