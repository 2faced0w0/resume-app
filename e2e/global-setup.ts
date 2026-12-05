import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { publishPlaceholders } from '../apps/api/src/modules/onboarding/legal.ts';
import { E2E_DATABASE_URL } from './environment.ts';

/** Creates the journey database if needed, empties it and adds the placeholder documents. */
export default async function setup(): Promise<void> {
  if (!new URL(E2E_DATABASE_URL).pathname.endsWith('_test')) {
    throw new Error('Refusing to empty a database whose name does not end in _test');
  }
  execFileSync(
    process.execPath,
    [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--schema', 'apps/api/prisma/schema.prisma'],
    { env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: 'pipe' },
  );
  const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  try {
    await db.$executeRawUnsafe(
      'TRUNCATE "User", "Batch", "LegalDocument", "Acceptance", "AuditEvent" RESTART IDENTITY CASCADE',
    );
    await publishPlaceholders(db);
  } finally {
    await db.$disconnect();
  }
}
