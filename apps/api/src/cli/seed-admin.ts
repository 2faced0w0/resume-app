import { PrismaClient } from '@prisma/client';
import { publishPlaceholders } from '../modules/onboarding/legal.ts';
import { registerStaff } from '../modules/users/register-staff.ts';
import { loadConfig } from '../platform/config.ts';

const [email, ...nameParts] = process.argv.slice(2);
if (!email || nameParts.length === 0) {
  process.stderr.write('Usage: npm run db:seed-admin -- <email> <full name>\n');
  process.exit(1);
}

const config = loadConfig(process.env);
const db = new PrismaClient({ datasourceUrl: config.databaseUrl });
try {
  const user = await registerStaff(db, { email, name: nameParts.join(' '), role: 'admin', actorId: null });
  process.stdout.write(`Training Manager role assigned to user ${user.id}\n`);
  if (config.mode === 'local') {
    await publishPlaceholders(db);
    process.stdout.write('Consent and NDA are present (placeholders are added only where missing)\n');
  }
} finally {
  await db.$disconnect();
}
