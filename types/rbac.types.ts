import type { Role } from "@/constants";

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
}
