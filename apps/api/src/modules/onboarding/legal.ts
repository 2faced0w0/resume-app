import type { Decision, DocumentKind, LegalDocument, PrismaClient } from '@prisma/client';
import { recordAudit } from '../audit/audit.ts';

const REQUIRED_KINDS = 2;

/** The latest version of each kind, consent first. */
export const currentDocuments = (db: PrismaClient): Promise<LegalDocument[]> =>
  db.legalDocument.findMany({ distinct: ['kind'], orderBy: [{ kind: 'asc' }, { version: 'desc' }] });

export async function publishDocument(
  db: PrismaClient,
  actorId: string | null,
  input: { kind: DocumentKind; body: string },
): Promise<LegalDocument> {
  const latest = await db.legalDocument.findFirst({ where: { kind: input.kind }, orderBy: { version: 'desc' } });
  const document = await db.legalDocument.create({ data: { ...input, version: (latest?.version ?? 0) + 1 } });
  await recordAudit(db, { actorId, action: 'legal.published', target: `document:${document.id}` });
  return document;
}

/** Local setup only: lets onboarding run before Hexaware supplies the real text. */
export async function publishPlaceholders(db: PrismaClient): Promise<void> {
  const existing = new Set((await currentDocuments(db)).map((document) => document.kind));
  for (const kind of ['consent', 'nda'] as const) {
    if (existing.has(kind)) continue;
    const body = `PLACEHOLDER ${kind} text for local testing. Not approved wording; replace before any real candidate use.`;
    await publishDocument(db, null, { kind, body });
  }
}

export async function recordDecision(
  db: PrismaClient,
  userId: string,
  documents: LegalDocument[],
  decision: Decision,
): Promise<void> {
  await db.acceptance.createMany({
    data: documents.map((document) => ({ userId, documentId: document.id, decision })),
  });
  await recordAudit(db, { actorId: userId, action: `legal.${decision}`, target: `user:${userId}` });
}

export async function hasAcceptedCurrentDocuments(db: PrismaClient, userId: string): Promise<boolean> {
  const documents = await currentDocuments(db);
  if (documents.length < REQUIRED_KINDS) return false;
  const latest = await Promise.all(
    documents.map((document) =>
      db.acceptance.findFirst({
        where: { userId, documentId: document.id },
        // On an identical timestamp "declined" sorts first, so a tie refuses.
        orderBy: [{ decidedAt: 'desc' }, { decision: 'desc' }],
      }),
    ),
  );
  return latest.every((acceptance) => acceptance?.decision === 'accepted');
}
