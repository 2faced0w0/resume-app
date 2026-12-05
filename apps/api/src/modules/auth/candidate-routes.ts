import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { setSessionCookie } from '../../platform/app.ts';
import { createThrottle, hashPassword, passwordSchema, verifyPassword } from '../../platform/credentials.ts';
import { AppError, ok } from '../../platform/errors.ts';
import { createSession, hashToken, newToken, revokeUserSessions } from '../../platform/sessions.ts';
import { recordAudit } from '../audit/audit.ts';
import type { InvitationDeps } from '../invitations/invitation-service.ts';
import { currentDocuments, hasAcceptedCurrentDocuments, recordDecision } from '../onboarding/legal.ts';

const RESET_TTL_MS = 30 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const ACCOUNT_ATTEMPTS = 5;
// Across all addresses. Higher, so that one stranger cannot lock the owner out.
const ACCOUNT_CEILING = 50;
// Generous because a whole campus cohort may share one network address.
const ADDRESS_ATTEMPTS = 100;

const email = z.string().trim().toLowerCase().max(200);
const signInBody = z.object({ email, password: z.string().max(128) });
const forgotBody = z.object({ email });
const resetBody = z.object({ token: z.string().min(1).max(200), password: passwordSchema });
const acceptBody = z.object({ documentIds: z.array(z.uuid()) });

export interface CandidateRouteDeps extends InvitationDeps {
  /** Observes work that runs after the reply, so reply time does not reveal whether an account exists. */
  defer?: (task: Promise<void>) => void;
}

const badCredentials = () => new AppError(401, 'invalid_credentials', 'Email or password is not correct.');
const tooMany = () => new AppError(429, 'too_many_attempts', 'Too many attempts. Please wait and try again.');
const resetInvalid = () => new AppError(410, 'link_invalid', 'This link is no longer valid. Request a new one.');

async function authenticate(db: PrismaClient, address: string, password: string) {
  const user = await db.user.findFirst({ where: { email: address, type: 'candidate' } });
  const matches = await verifyPassword(user?.passwordHash ?? null, password);
  if (!user || !matches || user.status !== 'active') {
    await recordAudit(db, {
      actorId: null,
      action: 'candidate.sign_in_failed',
      target: user ? `user:${user.id}` : 'unregistered',
    });
    throw badCredentials();
  }
  return user;
}

/** Opens a session only if the password that was checked is still the account's password. */
function openSession(db: PrismaClient, { id, passwordHash }: { id: string; passwordHash: string | null }) {
  return db.$transaction(async (tx) => {
    // Writing the row back locks it, so a reset under way finishes first and is then seen here.
    const unchanged = await tx.user.updateMany({ where: { id, passwordHash, status: 'active' }, data: { passwordHash } });
    if (unchanged.count !== 1) throw badCredentials();
    await tx.candidateEnrolment.updateMany({
      where: { userId: id, state: 'activated' },
      data: { state: 'profile_in_progress' },
    });
    await recordAudit(tx, { actorId: id, action: 'candidate.signed_in', target: `user:${id}` });
    return createSession(tx, id);
  });
}

async function sendReset({ db, config, mailer }: InvitationDeps, address: string): Promise<void> {
  const user = await db.user.findFirst({
    where: { email: address, type: 'candidate', status: 'active', passwordHash: { not: null } },
  });
  if (!user) return;
  const token = newToken();
  await db.passwordResetToken.deleteMany({ where: { userId: user.id } });
  await db.passwordResetToken.create({
    data: { tokenHash: hashToken(token), userId: user.id, expiresAt: new Date(Date.now() + RESET_TTL_MS) },
  });
  const link = `${config.webOrigin}/reset-password#token=${token}`;
  await mailer.send({
    to: user.email,
    subject: 'Reset your password',
    text: `Hello ${user.name},\n\nChoose a new password within 30 minutes:\n${link}\n\nIf you did not ask for this, ignore this message.`,
  });
  await recordAudit(db, { actorId: user.id, action: 'candidate.reset_requested', target: `user:${user.id}` });
}

async function resetPassword(db: PrismaClient, input: z.infer<typeof resetBody>) {
  const where = { tokenHash: hashToken(input.token), consumedAt: null, expiresAt: { gt: new Date() } };
  const reset = await db.passwordResetToken.findFirst({
    where: { ...where, user: { status: 'active' } },
    include: { user: { select: { email: true } } },
  });
  if (!reset) throw resetInvalid();
  const passwordHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({ where, data: { consumedAt: new Date() } });
    if (consumed.count !== 1) throw resetInvalid();
    await tx.user.update({ where: { id: reset.userId }, data: { passwordHash } });
    await revokeUserSessions(tx, reset.userId);
    await recordAudit(tx, { actorId: reset.userId, action: 'candidate.password_reset', target: `user:${reset.userId}` });
  });
  return reset.user.email;
}

function candidateId(request: FastifyRequest): string {
  if (request.actor?.type !== 'candidate') throw new AppError(403, 'forbidden', 'Access denied');
  return request.actor.userId;
}

async function acceptDocuments(db: PrismaClient, userId: string, documentIds: string[]) {
  const seen = new Set(documentIds);
  const documents = await currentDocuments(db);
  if (!documents.every((document) => seen.has(document.id))) {
    throw new AppError(409, 'documents_changed', 'The documents were updated. Please read them again.');
  }
  await recordDecision(db, userId, documents, 'accepted');
}

function documentRoutes(app: FastifyInstance, db: PrismaClient): void {
  const signedIn = { config: { access: 'signed-in' } } as const;

  app.get('/api/candidate/documents', signedIn, async (request) => {
    const accepted = await hasAcceptedCurrentDocuments(db, candidateId(request));
    const documents = await currentDocuments(db);
    return ok({
      needsAcceptance: !accepted,
      documents: documents.map(({ id, kind, version, body }) => ({ id, kind, version, body })),
    });
  });

  app.post('/api/candidate/documents/accept', signedIn, async (request) => {
    await acceptDocuments(db, candidateId(request), acceptBody.parse(request.body).documentIds);
    return ok({ recorded: true });
  });
}

export function candidateRoutes(deps: CandidateRouteDeps) {
  const { db, config } = deps;
  const throttle = (limit: number) => createThrottle({ limit, windowMs: WINDOW_MS });
  const accountsByAddress = throttle(ACCOUNT_ATTEMPTS);
  const accounts = throttle(ACCOUNT_CEILING);
  const resets = throttle(ACCOUNT_ATTEMPTS);
  // Separate budgets, so that a run of recovery requests cannot stop anyone signing in.
  const signInAddresses = throttle(ADDRESS_ATTEMPTS);
  const recoveryAddresses = throttle(ADDRESS_ATTEMPTS);

  return (app: FastifyInstance): void => {
    const open = { config: { access: 'public' } } as const;

    app.post('/api/candidate/sign-in', open, async (request, reply) => {
      const input = signInBody.parse(request.body);
      const pair = `${input.email}\n${request.ip}`;
      // In this order, so that a blocked address stops adding to the account's own count.
      if (!signInAddresses.take(request.ip) || !accountsByAddress.take(pair) || !accounts.take(input.email)) {
        throw tooMany();
      }
      const user = await authenticate(db, input.email, input.password);
      // Only this attempt is given back: one valid account must not reset a password-spraying limit.
      signInAddresses.release(request.ip);
      const session = await openSession(db, user);
      accountsByAddress.clear(pair);
      accounts.clear(input.email);
      setSessionCookie(reply, session.token, config.secureCookies);
      return ok({ csrfToken: session.csrfToken, needsAcceptance: !(await hasAcceptedCurrentDocuments(db, user.id)) });
    });

    app.post('/api/candidate/forgot-password', open, async (request) => {
      const input = forgotBody.parse(request.body);
      if (!recoveryAddresses.take(request.ip) || !resets.take(input.email)) throw tooMany();
      const task = sendReset(deps, input.email).catch((error: unknown) => request.log.error(error));
      deps.defer?.(task);
      return ok({ message: 'If that account exists, a reset link has been sent.' });
    });

    app.post('/api/candidate/reset-password', open, async (request) => {
      const address = await resetPassword(db, resetBody.parse(request.body));
      accountsByAddress.clearStartingWith(`${address}\n`);
      accounts.clear(address);
      return ok({ next: 'sign-in' });
    });

    documentRoutes(app, db);
  };
}
