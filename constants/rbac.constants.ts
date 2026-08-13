/**
 * Roles and permissions foundation for RBAC.
 *
 * This enumerates the *shape* of the authorization system, not business
 * policy — no ecommerce-domain permissions (e.g. "manage:products") are
 * defined here yet. Concrete permission sets are added alongside the
 * business modules that need them.
 */
export const ROLES = {
  SUPER_ADMIN: "SUPER_ADMIN",
  ADMIN: "ADMIN",
  STAFF: "STAFF",
  CUSTOMER: "CUSTOMER",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

/**
 * Simple role hierarchy — higher index implies every permission of the
 * roles before it. Used by `hasMinimumRole` in utils/rbac.utils.ts.
 */
export const ROLE_HIERARCHY: readonly Role[] = [
  ROLES.CUSTOMER,
  ROLES.STAFF,
  ROLES.ADMIN,
  ROLES.SUPER_ADMIN,
];
