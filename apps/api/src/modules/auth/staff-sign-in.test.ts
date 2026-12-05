import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { registerStaff } from '../users/register-staff.ts';
import { signInStaff } from './staff-sign-in.ts';

const db = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => db.$disconnect());

const register = () =>
  registerStaff(db, { email: 'co@mavericks.test', name: 'Co', role: 'coordinator', actorId: null });
const identity = { subject: 'clerk:user_1', email: 'CO@mavericks.test' };

describe('signInStaff', () => {
  test('binds a registered email to the identity on first sign-in', async () => {
    const registered = await register();

    const user = await signInStaff(db, identity);

    expect(user.id).toBe(registered.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).identitySubject).toBe('clerk:user_1');
    expect(await db.auditEvent.count({ where: { action: 'staff.signed_in' } })).toBe(1);
  });

  test('matches by identity afterwards, even if the email changes', async () => {
    const registered = await register();
    await signInStaff(db, identity);

    const user = await signInStaff(db, { subject: 'clerk:user_1', email: 'renamed@mavericks.test' });

    expect(user.id).toBe(registered.id);
  });

  test('refuses a different identity claiming an already bound email', async () => {
    await register();
    await signInStaff(db, identity);

    await expect(signInStaff(db, { ...identity, subject: 'clerk:intruder' })).rejects.toMatchObject({
      status: 403,
      code: 'no_access',
    });
  });

  test('refuses an unknown account, creates nothing and records the refusal', async () => {
    await expect(signInStaff(db, identity)).rejects.toThrow(/training manager/i);

    expect(await db.user.count()).toBe(0);
    expect(await db.auditEvent.count({ where: { action: 'staff.sign_in_refused' } })).toBe(1);
  });

  test('refuses staff with no role', async () => {
    await register();
    await db.roleAssignment.deleteMany();

    await expect(signInStaff(db, identity)).rejects.toMatchObject({ code: 'no_access' });
  });

  test('refuses a disabled account', async () => {
    const user = await register();
    await db.user.update({ where: { id: user.id }, data: { status: 'disabled' } });

    await expect(signInStaff(db, identity)).rejects.toMatchObject({ code: 'no_access' });
  });

  test('never signs a candidate in through staff sign-in', async () => {
    await db.user.create({ data: { email: 'co@mavericks.test', name: 'C', type: 'candidate' } });

    await expect(signInStaff(db, identity)).rejects.toMatchObject({ code: 'no_access' });
  });
});
