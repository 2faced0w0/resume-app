import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { hashPassword, passwordSchema } from '../../platform/credentials.ts';
import { AppError, ok } from '../../platform/errors.ts';
import { hashToken } from '../../platform/sessions.ts';
import { recordAudit } from '../audit/audit.ts';
import type { InvitationDeps } from '../invitations/invitation-service.ts';
import { currentDocuments, hasAcceptedCurrentDocuments, publishDocument, recordDecision } from './legal.ts';

const token = z.string().min(1).max(200);
const stateBody = z.object({ token });
const decisionBody = z.object({ token, decision: z.enum(['accepted', 'declined']), documentIds: z.array(z.uuid()) });
const passwordBody = z.object({ token, password: passwordSchema });
const documentBody = z.object({ kind: z.enum(['consent', 'nda']), body: z.string().trim().min(1).max(50_000) });

const linkInvalid = () =>
  new AppError(410, 'link_invalid', 'This link is no longer valid. Ask your coordinator for a new invitation.');

const usable = (value: string, now = new Date()) => ({
  tokenHash: hashToken(value),
  consumedAt: null,
  revokedAt: null,
  expiresAt: { gt: now },
});

/** Reading a link never consumes it, so mail scanners cannot use it up. */
async function openLink(db: PrismaClient, value: string) {
  const invitation = await db.invitation.findFirst({
    where: { ...usable(value), user: { status: 'active', passwordHash: null } },
    include: { user: { include: { enrolment: true } } },
  });
  if (!invitation) throw linkInvalid();
  return invitation;
}

async function requireDocuments(db: PrismaClient) {
  const documents = await currentDocuments(db);
  if (documents.length < 2) {
    throw new AppError(503, 'documents_unavailable', 'Onboarding is not available yet. Please try again later.');
  }
  return documents;
}

async function notifyDecline({ db, mailer }: InvitationDeps, batchId: string, candidateName: string) {
  const coordinators = await db.batchCoordinator.findMany({
    where: { batchId, user: { status: 'active', roles: { some: { role: 'coordinator' } } } },
    include: { user: true },
  });
  // A mail failure must not undo the candidate's decision, which is already recorded and listed.
  await Promise.allSettled(
    coordinators.map(({ user }) =>
      mailer.send({
        to: user.email,
        subject: 'A candidate declined onboarding',
        text: `${candidateName} declined the consent form and NDA. You can resend the invitation if needed.`,
      }),
    ),
  );
}

async function decide(deps: InvitationDeps, input: z.infer<typeof decisionBody>) {
  const { db } = deps;
  const { userId, user } = await openLink(db, input.token);
  const documents = await requireDocuments(db);
  if (input.decision === 'accepted') {
    const seen = new Set(input.documentIds);
    if (!documents.every((document) => seen.has(document.id))) {
      throw new AppError(409, 'documents_changed', 'The documents were updated. Please read them again.');
    }
    await recordDecision(db, userId, documents, 'accepted');
    await db.candidateEnrolment.update({ where: { userId }, data: { state: 'consented' } });
    return;
  }
  await recordDecision(db, userId, documents, 'declined');
  await db.invitation.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  const enrolment = await db.candidateEnrolment.update({ where: { userId }, data: { state: 'declined' } });
  await notifyDecline(deps, enrolment.batchId, user.name);
}

async function activate(db: PrismaClient, input: z.infer<typeof passwordBody>) {
  const { userId } = await openLink(db, input.token);
  if (!(await hasAcceptedCurrentDocuments(db, userId))) {
    throw new AppError(403, 'acceptance_required', 'Accept the consent form and NDA first.');
  }
  const passwordHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    const consumed = await tx.invitation.updateMany({ where: usable(input.token), data: { consumedAt: new Date() } });
    if (consumed.count !== 1) throw linkInvalid();
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    await tx.candidateEnrolment.update({ where: { userId }, data: { state: 'activated' } });
    await recordAudit(tx, { actorId: userId, action: 'candidate.activated', target: `user:${userId}` });
  });
}

export function onboardingRoutes(deps: InvitationDeps) {
  const { db } = deps;
  return (app: FastifyInstance): void => {
    const open = { config: { access: 'public' } } as const;
    const legal = { config: { access: { action: 'legal.manage' } } } as const;

    app.post('/api/onboarding/state', open, async (request) => {
      const { user, userId } = await openLink(db, stateBody.parse(request.body).token);
      const documents = await requireDocuments(db);
      const accepted = await hasAcceptedCurrentDocuments(db, userId);
      return ok({
        name: user.name,
        step: accepted ? 'password' : 'consent',
        documents: documents.map(({ id, kind, version, body }) => ({ id, kind, version, body })),
      });
    });
    app.post('/api/onboarding/decision', open, async (request) => {
      await decide(deps, decisionBody.parse(request.body));
      return ok({ recorded: true });
    });
    // No session is created here: the candidate goes on to the login page.
    app.post('/api/onboarding/password', open, async (request) => {
      await activate(db, passwordBody.parse(request.body));
      return ok({ next: 'sign-in' });
    });

    app.get('/api/admin/legal-documents', legal, async () => ok(await currentDocuments(db)));
    app.post('/api/admin/legal-documents', legal, async (request) => {
      const document = await publishDocument(db, request.actor?.userId ?? null, documentBody.parse(request.body));
      return ok({ id: document.id, version: document.version });
    });
  };
}
