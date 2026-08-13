import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { createLogger } from "@/lib/logger/logger";

const log = createLogger("auth:credentials");

/**
 * Seam between the Auth.js Credentials provider and real user data.
 *
 * The implementation validates the input, looks up a user in Prisma, and
 * compares a stored bcrypt hash when present. It fails closed (returns
 * null => auth denied) so authentication never proceeds with ambiguous state.
 */
export const credentialsSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().trim().min(8).max(128),
});

export interface VerifiedIdentity {
  id: string;
  email: string;
  role: string;
}

export async function verifyCredentials(
  input: z.infer<typeof credentialsSchema>,
): Promise<VerifiedIdentity | null> {
  try {
    const normalizedEmail = input.email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        role: true,
        passwordHash: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      return null;
    }

    if (!user.passwordHash) {
      log.warn({ email: normalizedEmail }, "Credential login attempted without a password hash");
      return null;
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      log.warn({ email: normalizedEmail }, "Credential login failed due to invalid password");
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role as string,
    };
  } catch (error) {
    log.error({ err: error }, "Credential verification failed unexpectedly");
    return null;
  }
}
