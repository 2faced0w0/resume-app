import type { StaffRole } from '@mavericks/shared';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { buildApp, SESSION_COOKIE } from '../../platform/app.ts';
import { loadConfig } from '../../platform/config.ts';
import { createSession } from '../../platform/sessions.ts';
import { registerStaff } from '../users/register-staff.ts';
import { adminRoutes } from './admin-routes.ts';

const db = createTestDb();
const ORIGIN = 'http://localhost:5180';
const config = loadConfig({
  APP_MODE: 'local',
  API_PORT: '3100',
  WEB_ORIGIN: ORIGIN,
  DATABASE_URL: 'postgresql://unused',
  SMTP_URL: 'smtp://localhost:1035',
  MAIL_FROM: 'app@mavericks.test',
  STAFF_IDENTITY: 'clerk',
});
const app = buildApp({ config, db, routes: adminRoutes(db) });

beforeEach(() => resetDb(db));
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

async function signedIn(role: StaffRole, email = `${role}@mavericks.test`) {
  const user = await registerStaff(db, { email, name: role, role, actorId: null });
  const session = await createSession(db, user.id);
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload ? { payload } : {}),
      cookies: { [SESSION_COOKIE]: session.token },
      headers: { origin: ORIGIN, 'x-csrf-token': session.csrfToken },
    });
  return { user, call };
}

describe('admin routes', () => {
  test('registers staff and lists them with their roles', async () => {
    const admin = await signedIn('admin');

    const created = await admin.call('POST', '/api/admin/staff', {
      email: 'new@mavericks.test',
      name: 'New Person',
      role: 'coordinator',
    });
    const list = await admin.call('GET', '/api/admin/staff');

    expect(created.statusCode).toBe(200);
    expect(list.json().data).toHaveLength(2);
    expect(list.body).not.toContain('passwordHash');
  });

  test('refuses every admin route to coordinators', async () => {
    const other = await signedIn('coordinator');

    expect((await other.call('GET', '/api/admin/staff')).statusCode).toBe(403);
    expect((await other.call('GET', '/api/admin/audit')).statusCode).toBe(403);
    expect((await other.call('POST', '/api/admin/batches', { code: 'B1', name: 'One' })).statusCode).toBe(403);
    expect((await other.call('POST', `/api/admin/users/${other.user.id}/disable`)).statusCode).toBe(403);
  });

  test('never lets a coordinator widen their own rights', async () => {
    const coordinator = await signedIn('coordinator');
    const batch = await db.batch.create({ data: { code: 'B1', name: 'One' } });
    const assignment = `/api/admin/batches/${batch.id}/coordinators/${coordinator.user.id}`;

    const attempts = [
      await coordinator.call('PUT', assignment),
      await coordinator.call('DELETE', assignment),
      await coordinator.call('GET', '/api/admin/batches'),
      await coordinator.call('POST', '/api/admin/staff', { email: coordinator.user.email, name: 'C', role: 'admin' }),
      await coordinator.call('DELETE', `/api/admin/staff/${coordinator.user.id}/roles/coordinator`),
      await coordinator.call('POST', `/api/admin/users/${coordinator.user.id}/enable`),
    ];

    expect(attempts.map((response) => response.statusCode)).toEqual([403, 403, 403, 403, 403, 403]);
    expect(await db.batchCoordinator.count()).toBe(0);
    expect(await db.roleAssignment.count()).toBe(1);
  });

  test('leaves no batch assignment behind when the role is removed at the same moment', async () => {
    const admin = await signedIn('admin');
    const coordinator = await signedIn('coordinator');
    const batch = await db.batch.create({ data: { code: 'B1', name: 'One' } });
    const role = { userId: coordinator.user.id, role: 'coordinator' as const };

    for (let attempt = 0; attempt < 25; attempt += 1) {
      await db.roleAssignment.createMany({ data: role, skipDuplicates: true });
      await Promise.all([
        admin.call('PUT', `/api/admin/batches/${batch.id}/coordinators/${coordinator.user.id}`),
        admin.call('DELETE', `/api/admin/staff/${coordinator.user.id}/roles/coordinator`),
      ]);
      const stillCoordinator = await db.roleAssignment.count({ where: role });
      if (!stillCoordinator) expect(await db.batchCoordinator.count()).toBe(0);
    }
  }, 60_000);

  test('no longer accepts a separate execution role', async () => {
    const admin = await signedIn('admin');

    const created = await admin.call('POST', '/api/admin/staff', {
      email: 'new@mavericks.test',
      name: 'New Person',
      role: 'execution',
    });

    expect(created.statusCode).toBe(400);
    expect(await db.user.count()).toBe(1);
  });

  test('creates a batch once and assigns only coordinators to it', async () => {
    const admin = await signedIn('admin');
    const coordinator = await signedIn('coordinator');
    const manager = await signedIn('admin', 'second@mavericks.test');

    const batch = (await admin.call('POST', '/api/admin/batches', { code: 'B1', name: 'One' })).json().data;
    const again = await admin.call('POST', '/api/admin/batches', { code: 'B1', name: 'Two' });
    const good = await admin.call('PUT', `/api/admin/batches/${batch.id}/coordinators/${coordinator.user.id}`);
    const bad = await admin.call('PUT', `/api/admin/batches/${batch.id}/coordinators/${manager.user.id}`);

    expect(again.statusCode).toBe(409);
    expect(good.statusCode).toBe(200);
    expect(bad.statusCode).toBe(409);
    expect((await coordinator.call('GET', '/api/me')).json().data.batchIds).toEqual([batch.id]);

    await admin.call('DELETE', `/api/admin/staff/${coordinator.user.id}/roles/coordinator`);
    expect(await db.batchCoordinator.count()).toBe(0);
  });

  test('disabling a user ends access on the next request, and enabling needs a new sign-in', async () => {
    const admin = await signedIn('admin');
    const coordinator = await signedIn('coordinator');

    await admin.call('POST', `/api/admin/users/${coordinator.user.id}/disable`);
    expect((await coordinator.call('GET', '/api/me')).statusCode).toBe(401);

    await admin.call('POST', `/api/admin/users/${coordinator.user.id}/enable`);
    expect((await coordinator.call('GET', '/api/me')).statusCode).toBe(401);
    expect((await db.user.findUniqueOrThrow({ where: { id: coordinator.user.id } })).status).toBe('active');
  });

  test('never leaves the system without an active admin', async () => {
    const admin = await signedIn('admin');

    const disable = await admin.call('POST', `/api/admin/users/${admin.user.id}/disable`);
    const demote = await admin.call('DELETE', `/api/admin/staff/${admin.user.id}/roles/admin`);

    expect(disable.statusCode).toBe(409);
    expect(demote.statusCode).toBe(409);
  });

  test('records administrative changes and shows them to an admin', async () => {
    const admin = await signedIn('admin');
    await admin.call('POST', '/api/admin/batches', { code: 'B1', name: 'One' });

    const audit = await admin.call('GET', '/api/admin/audit?limit=5');

    expect(audit.statusCode).toBe(200);
    expect(audit.json().data[0]).toMatchObject({ action: 'batch.created', actorId: admin.user.id });
  });

  test('rejects malformed identifiers and unknown users', async () => {
    const admin = await signedIn('admin');

    expect((await admin.call('POST', '/api/admin/users/nope/disable')).statusCode).toBe(400);
    expect(
      (await admin.call('POST', '/api/admin/users/00000000-0000-4000-8000-000000000000/disable')).statusCode,
    ).toBe(404);
  });
});
