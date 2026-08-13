import pino from "pino";
import { appConfig } from "@/config/app.config";

/**
 * Centralized structured logger.
 *
 * Pretty-printed in development for readability, structured JSON in
 * production for ingestion by log aggregators (Datadog, CloudWatch, etc.).
 * Nothing in the codebase should call `console.log` directly — see the
 * `no-console` ESLint rule.
 */
export const logger = pino({
  level: appConfig.logging.level,
  base: {
    app: appConfig.app.name,
    env: appConfig.app.env,
  },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.password",
      "*.token",
      "*.secret",
    ],
    censor: "[REDACTED]",
  },
  transport: appConfig.app.isDevelopment
    ? {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "HH:MM:ss",
          ignore: "pid,hostname",
        },
      }
    : undefined,
});

/**
 * Creates a namespaced child logger. Prefer this over the root `logger` in
 * modules so log lines are attributable at a glance, e.g.:
 *   const log = createLogger("repositories:base");
 */
export function createLogger(namespace: string) {
  return logger.child({ namespace });
}

export type Logger = typeof logger;
