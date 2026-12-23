import { isDeepStrictEqual } from 'node:util';
import { draftSchema, emptyProfile, pageBudget, type ProfileContent, submitIssues } from '@mavericks/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from '../../platform/errors.ts';
import { recordAudit } from '../audit/audit.ts';

/** Candidates in these states move to "ready" when they submit. */
const BECOMES_READY = ['activated', 'profile_in_progress', 'stale'] as const;

const changedElsewhere = () =>
  new AppError(409, 'profile_changed', 'This profile was changed somewhere else. Reload it to see the latest version.');

/** Stored content is read back through the same rules, so older rows gain any fields added since. */
const parse = (stored: Prisma.JsonValue): ProfileContent => draftSchema.parse(stored);
const asJson = (content: ProfileContent) => content as unknown as Prisma.InputJsonValue;

function ensureProfile(db: Pick<PrismaClient, 'profile'>, userId: string) {
  return db.profile.upsert({
    where: { userId },
    create: { userId, draft: asJson(emptyProfile()) },
    update: {},
  });
}

export async function getProfile(db: PrismaClient, userId: string) {
  const row = await ensureProfile(db, userId);
  const latest = await db.profileVersion.findFirst({ where: { userId }, orderBy: { version: 'desc' } });
  const content = parse(row.draft);
  const published = latest ? parse(latest.content) : emptyProfile();
  return {
    content,
    revision: row.revision,
    updatedAt: row.updatedAt,
    confirmedAt: row.confirmedAt,
    submittedVersion: latest?.version ?? null,
    hasUnsubmittedChanges: !isDeepStrictEqual(content, published),
  };
}

/** Saves only if nobody else has saved since `revision`, so two open tabs cannot overwrite each other unseen. */
export async function saveDraft(db: PrismaClient, userId: string, revision: number, content: ProfileContent) {
  await ensureProfile(db, userId);
  const saved = await db.profile.updateMany({
    where: { userId, revision },
    data: { draft: asJson(content), revision: { increment: 1 }, updatedAt: new Date() },
  });
  if (saved.count !== 1) throw changedElsewhere();
  return { revision: revision + 1 };
}

/**
 * Publishes the draft as the next version. Submitting an unchanged draft only confirms it again.
 * The first write locks the row, so a save made at the same moment waits and then fails its revision check.
 */
export function submitProfile(db: PrismaClient, userId: string, revision: number) {
  return db.$transaction(async (tx) => {
    await ensureProfile(tx, userId);
    const locked = await tx.profile.updateMany({ where: { userId, revision }, data: { confirmedAt: new Date() } });
    if (locked.count !== 1) throw changedElsewhere();

    const row = await tx.profile.findUniqueOrThrow({ where: { userId } });
    const content = parse(row.draft);
    const issues = submitIssues(content);
    if (issues.length > 0) {
      throw new AppError(422, 'profile_incomplete', 'Some required details are missing or not valid', issues);
    }

    if (!pageBudget(content).fits) {
      throw new AppError(422, 'profile_too_long', 'The resume no longer fits on one page. Shorten some sections.', ['page']);
    }

    const latest = await tx.profileVersion.findFirst({ where: { userId }, orderBy: { version: 'desc' } });
    const unchanged = latest !== null && isDeepStrictEqual(content, parse(latest.content));
    const version = unchanged ? latest.version : (latest?.version ?? 0) + 1;
    if (!unchanged) {
      await tx.profileVersion.create({
        data: { userId, version, content: asJson(content), authorId: userId, source: 'candidate' },
      });
    }
    await tx.candidateEnrolment.updateMany({
      where: { userId, state: { in: [...BECOMES_READY] } },
      data: { state: 'ready' },
    });
    await recordAudit(tx, {
      actorId: userId,
      action: unchanged ? 'profile.reconfirmed' : 'profile.submitted',
      target: `user:${userId}:v${version}`,
    });
    return { version };
  });
}

export function listVersions(db: PrismaClient, userId: string) {
  return db.profileVersion.findMany({
    where: { userId },
    orderBy: { version: 'desc' },
    select: { version: true, source: true, createdAt: true },
  });
}

export async function getVersion(db: PrismaClient, userId: string, version: number) {
  const row = await db.profileVersion.findUnique({ where: { userId_version: { userId, version } } });
  if (!row) throw new AppError(404, 'not_found', 'That version does not exist');
  return { version: row.version, source: row.source, createdAt: row.createdAt, content: parse(row.content) };
}
