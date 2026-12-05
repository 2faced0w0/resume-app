import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { TEST_DATABASE_URL } from '../../../test/db.ts';

const MERGE = '20261205120000_merge_execution_role';
const PRISMA_CLI = fileURLToPath(new URL('../../../../../node_modules/prisma/build/index.js', import.meta.url));
const PRISMA_DIR = fileURLToPath(new URL('../../../prisma', import.meta.url));
const SCHEMA = 'role_merge';
const url = `${TEST_DATABASE_URL}?schema=${SCHEMA}`;

const db = new PrismaClient({ datasourceUrl: url });
const workspace = mkdtempSync(join(tmpdir(), 'role-merge-'));

const copy = (name: string) => cpSync(join(PRISMA_DIR, name), join(workspace, name), { recursive: true });
const deploy = () =>
  execFileSync(process.execPath, [PRISMA_CLI, 'migrate', 'deploy', '--schema', join(workspace, 'schema.prisma')], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
const dropSchema = () => db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);

const EXECUTION_ONLY = '00000000-0000-4000-8000-000000000001';
const BOTH = '00000000-0000-4000-8000-000000000002';
const MANAGER = '00000000-0000-4000-8000-000000000003';

async function addStaff(id: string, roles: string[]) {
  await db.$executeRawUnsafe(
    `INSERT INTO "${SCHEMA}"."User" ("id", "email", "name", "type") VALUES ('${id}', '${id}@mavericks.test', 'S', 'staff')`,
  );
  for (const role of roles) {
    await db.$executeRawUnsafe(`INSERT INTO "${SCHEMA}"."RoleAssignment" ("userId", "role") VALUES ('${id}', '${role}')`);
  }
}

const BATCH = '00000000-0000-4000-8000-0000000000b1';
const assign = (userId: string) =>
  db.$executeRawUnsafe(`INSERT INTO "${SCHEMA}"."BatchCoordinator" ("batchId", "userId") VALUES ('${BATCH}', '${userId}')`);

/** Builds the database as it was before the merge, adds people, then applies the merge. */
beforeAll(async () => {
  await dropSchema();
  copy('schema.prisma');
  copy(join('migrations', 'migration_lock.toml'));
  const earlier = readdirSync(join(PRISMA_DIR, 'migrations')).filter((name) => /^\d/.test(name) && name < MERGE);
  for (const name of earlier) copy(join('migrations', name));
  deploy();
  await addStaff(EXECUTION_ONLY, ['execution']);
  await addStaff(BOTH, ['execution', 'coordinator']);
  await addStaff(MANAGER, ['admin']);
  await db.$executeRawUnsafe(`INSERT INTO "${SCHEMA}"."Batch" ("id", "code", "name") VALUES ('${BATCH}', 'B1', 'One')`);
  // A real assignment, and a stale one left on someone who never had the coordinator role.
  await assign(BOTH);
  await assign(EXECUTION_ONLY);
  copy(join('migrations', MERGE));
  deploy();
}, 120_000);

afterAll(async () => {
  await dropSchema();
  await db.$disconnect();
  rmSync(workspace, { recursive: true, force: true });
});

describe('merging the execution role into coordinator', () => {
  test('turns every execution assignment into exactly one coordinator assignment', async () => {
    const assignments = await db.$queryRawUnsafe(
      `SELECT "userId"::text AS "userId", "role"::text AS "role" FROM "${SCHEMA}"."RoleAssignment" ORDER BY 1, 2`,
    );

    expect(assignments).toEqual([
      { userId: EXECUTION_ONLY, role: 'coordinator' },
      { userId: BOTH, role: 'coordinator' },
      { userId: MANAGER, role: 'admin' },
    ]);
  });

  test('leaves only two roles', async () => {
    const roles = await db.$queryRawUnsafe(`SELECT unnest(enum_range(NULL::"${SCHEMA}"."Role"))::text AS "role"`);

    expect(roles).toEqual([{ role: 'admin' }, { role: 'coordinator' }]);
  });

  test('keeps real batch assignments, and never turns a stale one into invitation rights', async () => {
    const assigned = await db.$queryRawUnsafe(`SELECT "userId"::text AS "userId" FROM "${SCHEMA}"."BatchCoordinator"`);

    expect(assigned).toEqual([{ userId: BOTH }]);
  });

  test('records each changed person in the audit log', async () => {
    const events = await db.$queryRawUnsafe(
      `SELECT "target" FROM "${SCHEMA}"."AuditEvent" WHERE "action" = 'staff.role_merged' ORDER BY 1`,
    );

    expect(events).toEqual([{ target: `user:${EXECUTION_ONLY}` }, { target: `user:${BOTH}` }]);
  });
});
