import { auth } from "@/lib/auth/auth";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { hasMinimumRole } from "@/utils/rbac.utils";
import type { Role } from "@/constants";
import type { AuthenticatedUser } from "@/types";

/**
 * RBAC guard foundation used by route handlers / server actions once
 * business modules need protected endpoints. Kept provider-agnostic from
 * the Prisma schema — depends only on the session shape defined in
 * `types/next-auth.d.ts`.
 */
export async function requireAuth(): Promise<AuthenticatedUser> {
  const session = await auth();
  if (!session?.user) {
    throw new UnauthorizedError();
  }
  return {
    id: session.user.id,
    role: session.user.role,
    email: session.user.email ?? "",
  };
}

export async function requireRole(minimum: Role): Promise<AuthenticatedUser> {
  const user = await requireAuth();
  if (!hasMinimumRole(user.role, minimum)) {
    throw new ForbiddenError();
  }
  return user;
}
