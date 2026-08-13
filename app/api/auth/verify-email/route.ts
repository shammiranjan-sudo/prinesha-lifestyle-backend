import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { validateBody } from '@/validators/validate';
import * as z from 'zod';
import { prisma } from '@/lib/db/prisma';
import bcrypt from 'bcryptjs';
import { enforceRateLimit } from '@/lib/rate-limit';
import { ERROR_CODES } from '@/constants/error-codes.constants';

const schema = z.object({ email: z.string().email(), token: z.string().min(1) });

export const POST = withErrorHandling(async (request: NextRequest) => {
  const body = await validateBody(schema, request);
  const normalizedEmail = body.email.trim().toLowerCase();

  // In-memory, per-instance only — see lib/rate-limit.ts. Guards this
  // token-redemption endpoint the same way reset-password's is guarded.
  const ip =
    request.headers.get('x-forwarded-for') ?? request.headers.get('x-real-ip') ?? 'unknown';
  const rl = enforceRateLimit(`verify-email:${ip}:${normalizedEmail}`, 10, 1000 * 60 * 60);
  if (!rl.ok) {
    return ApiResponse.error({
      status: 429,
      code: ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests',
    });
  }

  const candidates = await prisma.verificationToken.findMany({
    where: { identifier: normalizedEmail },
  });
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
    return ApiResponse.error({
      status: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Invalid or expired token',
    });
  }

  await prisma.user.update({
    where: { email: normalizedEmail },
    data: { emailVerified: new Date() },
  });
  await prisma.verificationToken.delete({ where: { id: matched.id } });

  return ApiResponse.success({});
});
