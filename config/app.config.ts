import { env } from '@/config/env';

/**
 * Shared application configuration.
 *
 * Centralizes cross-cutting configuration values so they are defined once
 * and imported everywhere, rather than re-derived or hard-coded across
 * services, repositories, and route handlers.
 */
export const appConfig = {
  app: {
    name: env.APP_NAME,
    url: env.APP_URL,
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    isDevelopment: env.NODE_ENV === 'development',
    isTest: env.NODE_ENV === 'test',
  },

  auth: {
    secret: env.AUTH_SECRET,
    trustHost: env.AUTH_TRUST_HOST,
    baseUrl: env.AUTH_URL ?? env.APP_URL,
    sessionMaxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
    sessionUpdateAgeSeconds: 24 * 60 * 60, // 24 hours
    useSecureCookies: env.NODE_ENV === 'production',
  },

  api: {
    defaultPageSize: 20,
    maxPageSize: 100,
    requestBodyLimitBytes: 2 * 1024 * 1024, // 2MB
  },

  razorpay: {
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
  },

  upstash: {
    redisUrl: env.UPSTASH_REDIS_REST_URL,
    redisToken: env.UPSTASH_REDIS_REST_TOKEN,
  },

  logging: {
    level: env.LOG_LEVEL,
  },
} as const;

export type AppConfig = typeof appConfig;
