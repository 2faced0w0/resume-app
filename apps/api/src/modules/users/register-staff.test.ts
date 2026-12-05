import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { registerStaff } from './register-staff.ts';

const db = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => db.$disconnect());

const input = { email: 'Admin@Mavericks.test', name: 'Test Admin', role: 'admin' as const, actorId: null };

describe('registerStaff', () => {
  test('creates a staff user with a lower-case email, the role and an audit entry', async () => {
    const user = await registerStaff(db, input);

    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id }, include: { roles: true } });
    expect(stored).toMatchObject({ email: 'admin@mavericks.test', type: 'staff', passwordHash: null });
    expect(stored.roles.map((entry) => entry.role)).toEqual(['admin']);
    expect(await db.auditEvent.count({ where: { action: 'staff.role_assigned' } })).toBe(1);
  });

  test('adds a second role without duplicating the user', async () => {
    await registerStaff(db, input);
    await registerStaff(db, { ...input, role: 'coordinator' });

    expect(await db.user.count()).toBe(1);
    expect(await db.roleAssignment.count()).toBe(2);
  });

  test('refuses to turn a candidate into staff', async () => {
    await db.user.create({ data: { email: 'admin@mavericks.test', name: 'C', type: 'candidate' } });

    await expect(registerStaff(db, input)).rejects.toThrow(/candidate/i);
    expect(await db.roleAssignment.count()).toBe(0);
  });

  test('rejects an invalid email address', async () => {
    await expect(registerStaff(db, { ...input, email: 'not-an-email' })).rejects.toThrow();
    expect(await db.user.count()).toBe(0);
  });
});
