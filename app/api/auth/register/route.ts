import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { validateBody } from "@/validators/validate";
import * as z from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { sendEmail } from "@/emails/mailer";
import { appConfig } from "@/config/app.config";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ERROR_CODES } from "@/constants/error-codes.constants";

const schema = z.object({ name: z.string().min(1), email: z.string().email(), password: z.string().min(8) });

export const POST = withErrorHandling(async (request: NextRequest) => {
  const body = await validateBody(schema, request);

  const normalizedEmail = body.email.trim().toLowerCase();
  const ip = request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? "unknown";
  const rl = enforceRateLimit(`register:${ip}`);
  if (!rl.ok) return ApiResponse.error({ status: 429, code: ERROR_CODES.RATE_LIMITED, message: "Too many requests" });
  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    return ApiResponse.error({ status: 409, code: ERROR_CODES.CONFLICT, message: "Email already registered" });
  }

  const passwordHash = await bcrypt.hash(body.password, 10);

  const user = await prisma.user.create({
    data: { email: normalizedEmail, name: body.name, passwordHash },
  });

  // create customer record
  await prisma.customer.create({ data: { userId: user.id, email: normalizedEmail, fullName: body.name ?? undefined } });

  // create verification token (store hash only)
  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 24); // 24h
  const tokenHash = await bcrypt.hash(token, 10);
  await prisma.verificationToken.create({ data: { identifier: normalizedEmail, tokenHash, expires } });

  const link = `${appConfig.app.url}/verify-email?token=${encodeURIComponent(token)}&email=${encodeURIComponent(normalizedEmail)}`;

  await sendEmail({
    to: normalizedEmail,
    subject: "Verify your email",
    html: `<p>Welcome to Prinesha — confirm your email:</p><p><a href="${link}">Verify email</a></p>`,
  });

  return ApiResponse.created({ id: user.id, email: user.email });
});
