import { timingSafeEqual } from 'node:crypto';
import cookie from '@fastify/cookie';
import type { PrismaClient } from '@prisma/client';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { hasAcceptedCurrentDocuments } from '../modules/onboarding/legal.ts';
import type { AppConfig } from './config.ts';
import { AppError, fail, ok } from './errors.ts';
import { type Action, type Actor, can, type ResourceRef } from './policy.ts';
import { resolveSession, revokeSession, SESSION_TTL_MS } from './sessions.ts';

export const SESSION_COOKIE = 'sid';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export type Access = 'public' | 'signed-in' | { action: Action; resource?: (request: FastifyRequest) => ResourceRef };

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: Access;
  }
  interface FastifyRequest {
    actor: Actor | null;
    csrfToken: string | null;
  }
}

export interface AppDeps {
  config: AppConfig;
  db: PrismaClient;
  routes?: (app: FastifyInstance) => void;
  logger?: boolean;
}

export function setSessionCookie(reply: FastifyReply, token: string, secure: boolean, lifetimeMs = SESSION_TTL_MS): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: lifetimeMs / 1000,
  });
}

async function loadActor(db: PrismaClient, userId: string): Promise<Actor> {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    include: { roles: true, coordinates: true, enrolment: true },
  });
  if (user.type === 'staff') {
    return {
      userId,
      type: 'staff',
      roles: user.roles.map((entry) => entry.role),
      batchIds: user.coordinates.map((entry) => entry.batchId),
    };
  }
  return {
    userId,
    type: 'candidate',
    onboardingState: user.enrolment?.state ?? 'invited',
    acceptedCurrentDocuments: await hasAcceptedCurrentDocuments(db, userId),
  };
}

const sameToken = (expected: string, given: unknown): boolean =>
  typeof given === 'string' &&
  given.length === expected.length &&
  timingSafeEqual(Buffer.from(given), Buffer.from(expected));

function authorise(request: FastifyRequest, webOrigin: string): void {
  const access = request.routeOptions.config.access;
  if (!access) throw new AppError(403, 'forbidden', 'Access denied');
  if (!SAFE_METHODS.has(request.method)) {
    if (request.headers.origin !== webOrigin) throw new AppError(403, 'bad_origin', 'Request origin refused');
    if (request.csrfToken && !sameToken(request.csrfToken, request.headers['x-csrf-token'])) {
      throw new AppError(403, 'bad_csrf_token', 'Request could not be verified');
    }
  }
  if (access === 'public') return;
  if (!request.actor) throw new AppError(401, 'sign_in_required', 'Please sign in');
  if (access === 'signed-in') return;
  if (!can(request.actor, access.action, access.resource?.(request) ?? {})) {
    throw new AppError(403, 'forbidden', 'Access denied');
  }
}

export function buildApp({ config, db, routes, logger = false }: AppDeps): FastifyInstance {
  const app = Fastify({
    trustProxy: config.trustedProxy ?? false,
    logger: logger ? { redact: ['req.headers.cookie', 'req.headers.authorization'] } : false,
  });
  app.register(cookie);
  app.decorateRequest('actor', null);
  app.decorateRequest('csrfToken', null);

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.status).send(fail(error.code, error.message, error.fields));
    }
    if (error instanceof ZodError) return reply.status(400).send(fail('invalid_input', 'Check the values sent'));
    if (error.statusCode && error.statusCode < 500) {
      return reply.status(error.statusCode).send(fail('bad_request', 'The request could not be processed'));
    }
    request.log.error(error);
    return reply.status(500).send(fail('internal_error', 'Something went wrong'));
  });
  // Responses carry personal data and tokens, so nothing may keep or reinterpret them.
  app.addHook('onSend', async (_request, reply) => {
    reply.header('cache-control', 'no-store').header('x-content-type-options', 'nosniff');
  });

  app.setNotFoundHandler((_request, reply) => reply.status(404).send(fail('not_found', 'Not found')));

  app.register(async (scope) => {
    scope.addHook('preHandler', async (request) => {
      const token = request.cookies[SESSION_COOKIE];
      const session = token ? await resolveSession(db, token) : null;
      if (session) {
        request.actor = await loadActor(db, session.userId);
        request.csrfToken = session.csrfToken;
      }
      authorise(request, config.webOrigin);
    });

    scope.get('/api/health', { config: { access: 'public' } }, async () => ok({ status: 'ok' }));
    scope.get('/api/me', { config: { access: 'signed-in' } }, async (request) =>
      ok({ ...request.actor, csrfToken: request.csrfToken }),
    );
    scope.post('/api/sign-out', { config: { access: 'signed-in' } }, async (request, reply) => {
      await revokeSession(db, request.cookies[SESSION_COOKIE] ?? '');
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return ok({ signedOut: true });
    });
    routes?.(scope);
  });

  return app;
}
