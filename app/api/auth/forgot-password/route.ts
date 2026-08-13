import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { validateBody } from "@/validators/validate";
import * as z from "zod";
import { prisma } from "@/lib/db/prisma";
import { appConfig } from "@/config/app.config";
import { sendEmail } from "@/emails/mailer";
import bcrypt from "bcryptjs";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ERROR_CODES } from "@/constants/error-codes.constants";

const schema = z.object({ email: z.string().email() });

export const POST = withErrorHandling(async (request: NextRequest) => {
  const body = await validateBody(schema, request);
  const normalizedEmail = body.email.trim().toLowerCase();

  const ip = request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? "unknown";
  const rl = enforceRateLimit(`forgot:${ip}:${normalizedEmail}`, 5, 1000 * 60 * 60);
  if (!rl.ok) return ApiResponse.error({ status: 429, code: ERROR_CODES.RATE_LIMITED, message: "Too many requests" });

  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!user) {
    // Do not reveal whether email exists
    return ApiResponse.success({});
  }

  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + 1000 * 60 * 60); // 1 hour
  const tokenHash = await bcrypt.hash(token, 10);
  await prisma.verificationToken.create({ data: { identifier: normalizedEmail, tokenHash, expires } });

  const link = `${appConfig.app.url}/reset-password?token=${encodeURIComponent(token)}&email=${encodeURIComponent(normalizedEmail)}`;

  await sendEmail({
    to: normalizedEmail,
    subject: "Reset your password",
    html: `<p>Click to reset your password:</p><p><a href="${link}">Reset password</a></p>`,
  });

  return ApiResponse.success({});
});
