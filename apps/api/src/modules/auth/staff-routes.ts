import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { setSessionCookie } from '../../platform/app.ts';
import type { AppConfig } from '../../platform/config.ts';
import { createThrottle } from '../../platform/credentials.ts';
import { AppError, ok } from '../../platform/errors.ts';
import { entraChecksSchema, type EntraProvider } from '../../platform/identity/entra.ts';
import { createStaffSession, STAFF_SESSION_TTL_MS } from '../../platform/sessions.ts';
import { signInStaff, type StaffIdentity } from './staff-sign-in.ts';

const CHECKS_COOKIE = 'oidc';
const CHECKS_PATH = '/api/staff';
const CHECKS_TTL_SECONDS = 600;
const SIGN_IN_ATTEMPTS = 60;
const SIGN_IN_WINDOW_MS = 15 * 60 * 1000;

export interface StaffRouteDeps {
  config: AppConfig;
  db: PrismaClient;
  clerk: ((token: string) => Promise<StaffIdentity>) | null;
  entra: EntraProvider | null;
}

const unavailable = () => new AppError(503, 'sign_in_unavailable', 'This sign-in method is not available.');
const failed = () => new AppError(401, 'sign_in_failed', 'Sign-in could not be verified. Please try again.');

function parseChecks(raw: string | undefined) {
  try {
    return entraChecksSchema.parse(JSON.parse(raw ?? ''));
  } catch {
    throw failed();
  }
}

export function staffRoutes({ config, db, clerk, entra }: StaffRouteDeps) {
  const cookieBase = { httpOnly: true, sameSite: 'lax', secure: config.secureCookies } as const;

  async function startSession(reply: FastifyReply, identity: StaffIdentity) {
    const user = await signInStaff(db, identity);
    // Only failures count, so colleagues behind one address do not use up each other's attempts.
    addresses.release(reply.request.ip);
    const session = await createStaffSession(db, user.id);
    setSessionCookie(reply, session.token, config.secureCookies, STAFF_SESSION_TTL_MS);
    return session;
  }

  const backToSignIn = (reply: FastifyReply, error: unknown) => {
    if (!(error instanceof AppError)) throw error;
    return reply.redirect(`${config.webOrigin}/staff/sign-in?error=${error.code}`);
  };

  const addresses = createThrottle({ limit: SIGN_IN_ATTEMPTS, windowMs: SIGN_IN_WINDOW_MS });
  const limit = (address: string) => {
    if (!addresses.take(address)) throw new AppError(429, 'too_many_attempts', 'Too many attempts. Please wait.');
  };

  return (app: FastifyInstance): void => {
    const open = { config: { access: 'public' } } as const;

    app.get('/api/staff/sign-in/options', open, async () =>
      ok({ provider: config.staffIdentity, clerkPublishableKey: config.clerk?.publishableKey ?? null }),
    );

    app.post('/api/staff/sign-in/clerk', open, async (request, reply) => {
      if (!clerk) throw unavailable();
      limit(request.ip);
      const token = request.headers.authorization?.replace(/^Bearer /, '');
      if (!token) throw failed();
      const session = await startSession(reply, await clerk(token));
      return ok({ csrfToken: session.csrfToken });
    });

    app.get('/api/staff/sign-in/entra', open, async (_request, reply) => {
      if (!entra) throw unavailable();
      try {
        const { url, checks } = await entra.start();
        reply.setCookie(CHECKS_COOKIE, JSON.stringify(checks), {
          ...cookieBase,
          path: CHECKS_PATH,
          maxAge: CHECKS_TTL_SECONDS,
        });
        return reply.redirect(url.href);
      } catch (error) {
        return backToSignIn(reply, error);
      }
    });

    app.get('/api/staff/entra/callback', open, async (request, reply) => {
      if (!entra) throw unavailable();
      let checks: ReturnType<typeof parseChecks>;
      try {
        // Checked before anything is counted or cleared: another website can make a browser call
        // this address, but cannot know the state of a sign-in the browser started.
        checks = parseChecks(request.cookies[CHECKS_COOKIE]);
        if ((request.query as { state?: unknown }).state !== checks.state) throw failed();
      } catch (error) {
        return backToSignIn(reply, error);
      }
      limit(request.ip);
      reply.clearCookie(CHECKS_COOKIE, { path: CHECKS_PATH });
      try {
        await startSession(reply, await entra.complete(new URL(request.url, config.webOrigin), checks));
        return reply.redirect(`${config.webOrigin}/staff`);
      } catch (error) {
        return backToSignIn(reply, error);
      }
    });
  };
}
