import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../test/db.ts';
import {
  createSession,
  createStaffSession,
  resolveSession,
  revokeSession,
  revokeUserSessions,
  SESSION_TTL_MS,
  STAFF_IDLE_TIMEOUT_MS,
  STAFF_SESSION_TTL_MS,
} from './sessions.ts';

const db = createTestDb();
const now = new Date('2026-12-04T10:00:00Z');

beforeEach(() => resetDb(db));
afterAll(() => db.$disconnect());

const createUser = () => db.user.create({ data: { email: 'a@mavericks.test', name: 'A', type: 'staff' } });

const minutesLater = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

// Disabling a corporate account does not reach us, so a staff session must not last long on its own.
describe('staff sessions', () => {
  test('last at most four hours and thirty minutes without activity', () => {
    expect(STAFF_SESSION_TTL_MS).toBe(4 * 60 * 60 * 1000);
    expect(STAFF_IDLE_TIMEOUT_MS).toBe(30 * 60 * 1000);
  });

  test('end after thirty minutes without activity', async () => {
    const session = await createStaffSession(db, (await createUser()).id, now);

    expect(await resolveSession(db, session.token, minutesLater(30))).toBeNull();
  });

  test('stay open while in use, but never beyond their lifetime', async () => {
    const session = await createStaffSession(db, (await createUser()).id, now);

    for (let minute = 20; minute < 240; minute += 20) {
      expect(await resolveSession(db, session.token, minutesLater(minute))).not.toBeNull();
    }
    expect(await resolveSession(db, session.token, minutesLater(240))).toBeNull();
  });

  test('leave candidate sessions without an idle limit', async () => {
    const candidate = await db.user.create({ data: { email: 'c@mavericks.test', name: 'C', type: 'candidate' } });
    const session = await createSession(db, candidate.id, now);

    expect(await resolveSession(db, session.token, minutesLater(120))).not.toBeNull();
  });
});

describe('sessions', () => {
  test('resolves a new session and stores only a hash of the token', async () => {
    const user = await createUser();

    const session = await createSession(db, user.id, now);

    expect(await resolveSession(db, session.token, now)).toEqual({ userId: user.id, csrfToken: session.csrfToken });
    expect(await db.session.count({ where: { tokenHash: session.token } })).toBe(0);
  });

  test('rejects an unknown or expired token', async () => {
    const user = await createUser();
    const session = await createSession(db, user.id, now);

    expect(await resolveSession(db, 'unknown', now)).toBeNull();
    expect(await resolveSession(db, session.token, new Date(now.getTime() + SESSION_TTL_MS))).toBeNull();
  });

  test('rejects a disabled user at once', async () => {
    const user = await createUser();
    const session = await createSession(db, user.id, now);

    await db.user.update({ where: { id: user.id }, data: { status: 'disabled' } });

    expect(await resolveSession(db, session.token, now)).toBeNull();
  });

  test('revokes one session or all of a user sessions', async () => {
    const user = await createUser();
    const first = await createSession(db, user.id, now);
    const second = await createSession(db, user.id, now);

    await revokeSession(db, first.token);
    expect(await resolveSession(db, first.token, now)).toBeNull();
    expect(await resolveSession(db, second.token, now)).not.toBeNull();

    await revokeUserSessions(db, user.id);
    expect(await resolveSession(db, second.token, now)).toBeNull();
  });
});
