import { PrismaClient } from '@prisma/client';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://mavericks:local-dev-only@localhost:5442/mavericks_test';

export function createTestDb(): PrismaClient {
  return new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
}

/** TRUNCATE is used because the audit table rejects UPDATE and DELETE. */
export async function resetDb(db: PrismaClient): Promise<void> {
  if (!new URL(TEST_DATABASE_URL).pathname.endsWith('_test')) {
    throw new Error('Refusing to empty a database whose name does not end in _test');
  }
  await db.$executeRawUnsafe(
    'TRUNCATE "User", "Batch", "LegalDocument", "Acceptance", "AuditEvent" RESTART IDENTITY CASCADE',
  );
}
