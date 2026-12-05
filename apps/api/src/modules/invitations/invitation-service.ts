import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { AppConfig } from '../../platform/config.ts';
import type { Mailer } from '../../platform/email.ts';
import { AppError } from '../../platform/errors.ts';
import { type Actor, can } from '../../platform/policy.ts';
import { hashToken, newToken } from '../../platform/sessions.ts';
import { recordAudit } from '../audit/audit.ts';

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const candidateSchema = z.object({
  candidateId: z.string().trim().min(1, 'Candidate ID is required').max(40),
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().toLowerCase().pipe(z.email('Email is not valid')),
});
export type CandidateInput = z.input<typeof candidateSchema>;

export interface InvitationDeps {
  db: PrismaClient;
  config: AppConfig;
  mailer: Mailer;
}

const notFound = () => new AppError(404, 'not_found', 'Not found');
const duplicate = () =>
  new AppError(409, 'candidate_exists', 'This email or candidate ID is already registered');

async function issueLink({ db, config, mailer }: InvitationDeps, actorId: string, userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const token = newToken();
  const now = new Date();
  const invitation = await db.invitation.create({
    data: { userId, tokenHash: hashToken(token), createdAt: now, expiresAt: new Date(now.getTime() + INVITATION_TTL_MS) },
  });
  const deliveryStatus = await mailer
    .send({
      to: user.email,
      subject: 'Your invitation to Mavericks Resume Management',
      text: `Hello ${user.name},\n\nSet up your account here within 7 days:\n${config.webOrigin}/onboarding#token=${token}\n\nDo not forward this message.`,
    })
    .then(() => 'sent' as const)
    .catch(() => 'failed' as const);
  await db.invitation.update({ where: { id: invitation.id }, data: { deliveryStatus } });
  await recordAudit(db, { actorId, action: `invitation.${deliveryStatus}`, target: `user:${userId}` });
  return { userId, deliveryStatus };
}

export async function inviteCandidate(deps: InvitationDeps, actorId: string, batchId: string, input: CandidateInput) {
  const { candidateId, name, email } = candidateSchema.parse(input);
  const { db } = deps;
  if (!(await db.batch.findUnique({ where: { id: batchId } }))) throw notFound();
  try {
    const user = await db.user.create({
      data: { email, name, type: 'candidate', enrolment: { create: { batchId, candidateId } } },
    });
    return await issueLink(deps, actorId, user.id);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw duplicate();
    throw error;
  }
}

/** A candidate is only reachable through their own batch, which is what access was checked against. */
async function findPending(db: PrismaClient, batchId: string, userId: string) {
  const enrolment = await db.candidateEnrolment.findFirst({ where: { userId, batchId }, include: { user: true } });
  if (!enrolment) throw notFound();
  if (enrolment.user.passwordHash) {
    throw new AppError(409, 'already_activated', 'This candidate has already activated their account');
  }
  return enrolment;
}

const voidOpenLinks = (db: PrismaClient, userId: string) =>
  db.invitation.updateMany({ where: { userId, consumedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });

export async function resendInvitation(deps: InvitationDeps, actorId: string, batchId: string, userId: string) {
  await findPending(deps.db, batchId, userId);
  await voidOpenLinks(deps.db, userId);
  await deps.db.candidateEnrolment.update({ where: { userId }, data: { state: 'invited' } });
  return issueLink(deps, actorId, userId);
}

export async function revokeInvitation(db: PrismaClient, actorId: string, batchId: string, userId: string) {
  await findPending(db, batchId, userId);
  await voidOpenLinks(db, userId);
  await recordAudit(db, { actorId, action: 'invitation.revoked', target: `user:${userId}` });
}

/** Only batches whose candidates this person is allowed to view. */
export async function listVisibleBatches(db: PrismaClient, actor: Actor) {
  const batches = await db.batch.findMany({ orderBy: { code: 'asc' }, select: { id: true, code: true, name: true } });
  return batches.filter((batch) => can(actor, 'candidates.view', { batchId: batch.id }));
}

export async function listCandidates(db: PrismaClient, batchId: string, now = new Date()) {
  const enrolments = await db.candidateEnrolment.findMany({
    where: { batchId },
    orderBy: { candidateId: 'asc' },
    include: { user: { include: { invitations: { orderBy: { createdAt: 'desc' }, take: 1 } } } },
  });
  return enrolments.map(({ user, candidateId, state }) => {
    const latest = user.invitations[0];
    const waiting = state === 'invited' || state === 'consented';
    const expired = waiting && latest !== undefined && !latest.consumedAt && latest.expiresAt <= now;
    return {
      userId: user.id,
      candidateId,
      name: user.name,
      email: user.email,
      state: user.status === 'disabled' ? 'disabled' : expired ? 'expired' : state,
      deliveryStatus: latest?.deliveryStatus ?? null,
      revoked: Boolean(latest?.revokedAt),
      expiresAt: latest?.expiresAt ?? null,
    };
  });
}
