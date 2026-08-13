import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { validateBody } from "@/validators/validate";
import * as z from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { ERROR_CODES } from "@/constants/error-codes.constants";

const schema = z.object({ email: z.string().email(), token: z.string().min(1), password: z.string().min(8) });

export const POST = withErrorHandling(async (request: NextRequest) => {
  const body = await validateBody(schema, request);
  const normalizedEmail = body.email.trim().toLowerCase();

  const candidates = await prisma.verificationToken.findMany({ where: { identifier: normalizedEmail } });
  let matched = null as null | (typeof candidates)[number];
  for (const c of candidates) {
    if (c.expires < new Date()) continue;
    const ok = await bcrypt.compare(body.token, c.tokenHash);
    if (ok) {
      matched = c;
      break;
    }
  }

  if (!matched) {
    return ApiResponse.error({ status: 400, code: ERROR_CODES.VALIDATION_ERROR, message: "Invalid or expired token" });
  }

  const passwordHash = await bcrypt.hash(body.password, 10);
  await prisma.user.update({ where: { email: normalizedEmail }, data: { passwordHash } });
  await prisma.verificationToken.delete({ where: { id: matched.id } });

  return ApiResponse.success({});
});
