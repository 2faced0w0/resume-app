import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
// Shorter for staff: disabling their corporate account does not reach a session already open here.
export const STAFF_SESSION_TTL_MS = 4 * 60 * 60 * 1000;
export const STAFF_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
/** Use is recorded at most this often, so that reading does not turn into writing. */
const TOUCH_INTERVAL_MS = 60 * 1000;
const TOKEN_BYTES = 32;

export interface NewSession {
  token: string;
  csrfToken: string;
  expiresAt: Date;
}

export const newToken = (): string => randomBytes(TOKEN_BYTES).toString('base64url');
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export async function createSession(
  db: Pick<PrismaClient, 'session'>,
  userId: string,
  now = new Date(),
  lifetimeMs = SESSION_TTL_MS,
): Promise<NewSession> {
  const session = { token: newToken(), csrfToken: newToken(), expiresAt: new Date(now.getTime() + lifetimeMs) };
  await db.session.create({
    data: {
      tokenHash: hashToken(session.token),
      userId,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      lastSeenAt: now,
    },
  });
  return session;
}

export const createStaffSession = (db: Pick<PrismaClient, 'session'>, userId: string, now = new Date()) =>
  createSession(db, userId, now, STAFF_SESSION_TTL_MS);

export async function resolveSession(
  db: PrismaClient,
  token: string,
  now = new Date(),
): Promise<{ userId: string; csrfToken: string } | null> {
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { status: true, type: true } } },
  });
  if (!session || session.expiresAt <= now || session.user.status !== 'active') return null;
  const quietMs = now.getTime() - session.lastSeenAt.getTime();
  if (session.user.type === 'staff' && quietMs >= STAFF_IDLE_TIMEOUT_MS) return null;
  if (quietMs >= TOUCH_INTERVAL_MS) {
    await db.session.updateMany({ where: { tokenHash: session.tokenHash }, data: { lastSeenAt: now } });
  }
  return { userId: session.userId, csrfToken: session.csrfToken };
}

export async function revokeSession(db: PrismaClient, token: string): Promise<void> {
  await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function revokeUserSessions(db: Pick<PrismaClient, 'session'>, userId: string): Promise<void> {
  await db.session.deleteMany({ where: { userId } });
}
