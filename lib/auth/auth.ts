import { PrismaAdapter } from '@auth/prisma-adapter';
import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { appConfig } from '@/config/app.config';
import { ROLES, type Role } from '@/constants';
import { credentialsSchema, verifyCredentials } from '@/lib/auth/verify-credentials';
import { prisma } from '@/lib/db/prisma';
import { enforceRateLimit } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { AUTH_COOKIE_NAMES } from '@/lib/auth/cookies';
import { SessionService } from '@/services/session.service';

const log = createLogger('auth:login');
const sessionService = new SessionService();

/**
 * Auth.js (NextAuth v5) foundation.
 *
 * This wires up session strategy, callbacks, and the RBAC `role` claim
 * end-to-end so business modules can add real providers/authorization
 * without touching this plumbing. No sign-in UI or business authorization
 * rules live here — only the infrastructure.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: appConfig.auth.secret,
  trustHost: appConfig.auth.trustHost,
  debug: !appConfig.app.isProduction,
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: 'jwt',
    maxAge: appConfig.auth.sessionMaxAgeSeconds,
    updateAge: appConfig.auth.sessionUpdateAgeSeconds,
  },
  cookies: {
    sessionToken: {
      name: AUTH_COOKIE_NAMES.sessionToken,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: appConfig.auth.useSecureCookies,
      },
    },
    callbackUrl: {
      name: AUTH_COOKIE_NAMES.callbackUrl,
      options: {
        sameSite: 'lax',
        path: '/',
        secure: appConfig.auth.useSecureCookies,
      },
    },
    csrfToken: {
      name: AUTH_COOKIE_NAMES.csrfToken,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: appConfig.auth.useSecureCookies,
      },
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  providers: [
    Credentials({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(rawCredentials, request) {
        const parsed = credentialsSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        const normalizedEmail = parsed.data.email.trim().toLowerCase();
        const ip =
          request.headers.get('x-forwarded-for') ?? request.headers.get('x-real-ip') ?? 'unknown';

        // Two tiers: a per-account limit (credential stuffing / brute force
        // against one email) and a broader per-IP limit (spraying many
        // emails from one source). In-memory, per-instance only — see
        // lib/rate-limit.ts; not a substitute for a shared store under
        // horizontal scaling.
        const perAccount = enforceRateLimit(`login:${ip}:${normalizedEmail}`, 10, 15 * 60 * 1000);
        const perIp = enforceRateLimit(`login-ip:${ip}`, 30, 15 * 60 * 1000);
        if (!perAccount.ok || !perIp.ok) {
          log.warn({ ip }, 'Login rate limit exceeded');
          return null;
        }

        const identity = await verifyCredentials(parsed.data);
        if (!identity) return null;

        const loginSession = await sessionService.createLoginSession(identity.id, {
          ipAddress: ip !== 'unknown' ? ip : null,
          userAgent: request.headers.get('user-agent'),
        });

        return {
          id: identity.id,
          email: identity.email,
          role: identity.role as Role,
          loginSessionToken: loginSession.rawSessionToken,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user.role as Role) ?? ROLES.CUSTOMER;
        token.loginSessionToken = user.loginSessionToken;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.id) session.user.id = token.id as string;
      session.user.role = (token.role as Role) ?? ROLES.CUSTOMER;
      session.user.loginSessionToken = token.loginSessionToken as string | undefined;
      return session;
    },
  },
});
