import { z } from 'zod';

/**
 * Environment variable schema and validation.
 *
 * This is the single source of truth for what environment variables the
 * application requires. It is imported once (see `env` export below) and
 * validated eagerly at process startup — if a required variable is missing
 * or malformed, the process fails fast with a readable error instead of
 * surfacing a confusing runtime error deep in application code.
 */
const isSecureProductionUrl = (value: string) => {
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === 'https:' || ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
};

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

    APP_URL: z.string().url().default('http://localhost:3000'),
    APP_NAME: z.string().min(1).default('Prinesha Lifestyle'),

    // Supabase Transaction Pooler connection, used by Prisma Client at
    // runtime (pgbouncer-compatible, safe for serverless/edge connection
    // volume).
    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL is required')
      .refine((url) => url.startsWith('postgresql://') || url.startsWith('postgres://'), {
        message: 'DATABASE_URL must be a PostgreSQL connection string',
      }),

    // Supabase direct (non-pooled) connection. Not read by application
    // code — the Prisma CLI reads it straight from the environment (see
    // `directUrl` in prisma/schema.prisma) for `prisma migrate`/`db push`,
    // which require a session-mode connection the transaction pooler
    // doesn't support. Optional at the app-runtime schema level for the
    // same reason RAZORPAY_WEBHOOK_SECRET is: it's required for its own
    // workflow (migrations), not for the server process to boot.
    DIRECT_URL: z
      .string()
      .min(1, 'DIRECT_URL must not be empty when set')
      .refine((url) => url.startsWith('postgresql://') || url.startsWith('postgres://'), {
        message: 'DIRECT_URL must be a PostgreSQL connection string',
      })
      .optional(),

    AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
    AUTH_URL: z.string().url().optional(),
    AUTH_TRUST_HOST: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    // Optional at the schema level (like RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET,
    // read directly in services/payment.service.ts) — payments work in
    // environments that don't configure Razorpay at all, so this can't be a
    // hard startup requirement. The webhook route itself refuses to process
    // events when it's unset, rather than crashing process boot.
    RAZORPAY_WEBHOOK_SECRET: z
      .string()
      .min(1, 'RAZORPAY_WEBHOOK_SECRET must not be empty when set')
      .optional(),

    // Upstash Redis (REST API) — shared, cross-instance store for
    // lib/rate-limit.ts, replacing the old in-memory Map that couldn't work
    // correctly across Vercel serverless instances. Optional at the schema
    // level for the same reason RAZORPAY_WEBHOOK_SECRET is: local
    // development can run without it. Unlike a missing webhook secret
    // though, rate-limited endpoints fail closed (503) when these are unset
    // or Redis is unreachable, rather than silently allowing unlimited
    // requests — see lib/rate-limit.ts.
    UPSTASH_REDIS_REST_URL: z
      .string()
      .url('UPSTASH_REDIS_REST_URL must be a valid URL')
      .optional(),
    UPSTASH_REDIS_REST_TOKEN: z
      .string()
      .min(1, 'UPSTASH_REDIS_REST_TOKEN must not be empty when set')
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production') {
      if (!value.AUTH_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AUTH_URL'],
          message: 'AUTH_URL is required in production',
        });
      }

      if (!isSecureProductionUrl(value.APP_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['APP_URL'],
          message: 'APP_URL must use https:// in production unless it targets localhost',
        });
      }

      if (value.AUTH_URL && !isSecureProductionUrl(value.AUTH_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AUTH_URL'],
          message: 'AUTH_URL must use https:// in production unless it targets localhost',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | undefined;

/**
 * Validates and returns the process environment. Throws with an aggregated,
 * human-readable message on failure. Cached after the first successful
 * validation so repeated imports don't re-parse `process.env`.
 */
function loadEnv(): Env {
  if (cachedEnv) return cachedEnv;

  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  • ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    throw new Error(
      `Invalid environment variables:\n${formatted}\n\nCheck your .env file against .env.example.`
    );
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export const env = loadEnv();
