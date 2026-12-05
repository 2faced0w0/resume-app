import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { listAudit, recordAudit } from './audit.ts';

const db = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => db.$disconnect());

describe('audit log', () => {
  test('records who did what to which target', async () => {
    await recordAudit(db, { actorId: null, action: 'staff.registered', target: 'user:1' });

    const events = await listAudit(db, 10);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'staff.registered', target: 'user:1' });
  });

  test('returns the newest events first and respects the limit', async () => {
    await recordAudit(db, { actorId: null, action: 'first', target: 'x' });
    await recordAudit(db, { actorId: null, action: 'second', target: 'x' });

    const events = await listAudit(db, 1);

    expect(events.map((event) => event.action)).toEqual(['second']);
  });

  test('cannot be changed or deleted', async () => {
    await recordAudit(db, { actorId: null, action: 'first', target: 'x' });

    await expect(db.auditEvent.updateMany({ data: { action: 'edited' } })).rejects.toThrow(/append only/);
    await expect(db.auditEvent.deleteMany()).rejects.toThrow(/append only/);
  });
});
