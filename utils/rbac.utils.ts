import { ROLE_HIERARCHY, type Role } from "@/constants";

/**
 * Returns true if `role` grants at least the privilege level of `minimum`,
 * per the linear hierarchy defined in `constants/rbac.constants.ts`.
 * Sufficient for the foundation; a full permission-matrix system can layer
 * on top once concrete business permissions exist.
 */
export function hasMinimumRole(role: Role, minimum: Role): boolean {
  const roleIndex = ROLE_HIERARCHY.indexOf(role);
  const minimumIndex = ROLE_HIERARCHY.indexOf(minimum);
  if (roleIndex === -1 || minimumIndex === -1) return false;
  return roleIndex >= minimumIndex;
}

export function hasAnyRole(role: Role, allowed: readonly Role[]): boolean {
  return allowed.includes(role);
}
