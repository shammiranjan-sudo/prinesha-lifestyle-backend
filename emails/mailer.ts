import { createLogger } from "@/lib/logger";
import { appConfig } from "@/config/app.config";

const log = createLogger("emails:mailer");

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
}

async function sendViaResend(to: string, subject: string, html: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM ?? `no-reply@${new URL(appConfig.app.url).hostname}`;
  if (!key) throw new Error("RESEND_API_KEY not configured");

  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      subject,
      html,
    }),
  });
}

export async function sendEmail(input: SendEmailInput): Promise<void> {
  const html = input.html;

  if (process.env.RESEND_API_KEY) {
    try {
      await sendViaResend(input.to, input.subject, html);
      log.info({ to: input.to, subject: input.subject }, "sendEmail via Resend");
      return;
    } catch (err) {
      log.error({ err, to: input.to }, "Resend send failed — falling back to log");
    }
  }

  log.info({ to: input.to, subject: input.subject, html }, "sendEmail (logged — provider not configured)");
}
