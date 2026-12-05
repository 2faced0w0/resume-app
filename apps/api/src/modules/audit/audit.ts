import type { AuditEvent, PrismaClient } from '@prisma/client';

const MAX_PAGE_SIZE = 200;

export interface AuditEntry {
  actorId: string | null;
  action: string;
  /** Record identifiers only. Never names, email addresses or tokens. */
  target: string;
}

export async function recordAudit(db: Pick<PrismaClient, 'auditEvent'>, entry: AuditEntry): Promise<void> {
  await db.auditEvent.create({ data: { ...entry } });
}

export function listAudit(db: Pick<PrismaClient, 'auditEvent'>, limit: number): Promise<AuditEvent[]> {
  const take = Math.min(Math.max(1, limit), MAX_PAGE_SIZE);
  return db.auditEvent.findMany({ orderBy: { id: 'desc' }, take });
}
