import { PrismaAdapter } from '@auth/prisma-adapter';
import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { appConfig } from '@/config/app.config';
import { ROLES, type Role } from '@/constants';
import { credentialsSchema, verifyCredentials } from '@/lib/auth/verify-credentials';
import { prisma } from '@/lib/db/prisma';
import { enforceRateLimit, getClientIp } from '@/lib/rate-limit';
import { ServiceUnavailableError } from '@/lib/errors';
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
        const ip = getClientIp(request);

        // Two tiers: a per-account limit (credential stuffing / brute force
        // against one email) and a broader per-IP limit (spraying many
        // emails from one source). Backed by shared Redis — see
        // lib/rate-limit.ts.
        //
        // NextAuth's authorize() can only signal failure by returning null
        // (it doesn't route through our ApiResponse/handleApiError
        // envelope), so a Redis outage is treated the same way an
        // exceeded limit already was: deny this login attempt rather than
        // let it through. This fails closed without inventing a new
        // error-propagation path through a system that doesn't support
        // our AppError envelope.
        try {
          const perAccount = await enforceRateLimit(
            `login:${ip}:${normalizedEmail}`,
            10,
            15 * 60 * 1000
          );
          const perIp = await enforceRateLimit(`login-ip:${ip}`, 30, 15 * 60 * 1000);
          if (!perAccount.ok || !perIp.ok) {
            log.warn({ ip }, 'Login rate limit exceeded');
            return null;
          }
        } catch (error) {
          if (error instanceof ServiceUnavailableError) {
            log.error({ ip }, 'Rate limiter unavailable; denying login attempt');
            return null;
          }
          throw error;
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
