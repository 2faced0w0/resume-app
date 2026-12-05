import type { PrismaClient } from '@prisma/client';
import { candidateSchema } from './invitation-service.ts';
import { invalidFile, readWorkbook } from './read-workbook.ts';

/** About 512 KB of workbook once decoded. */
export const MAX_FILE_CHARS = 700_000;
const MAX_ROWS = 500;
const HEADERS = ['candidate id', 'name', 'email'];

export interface ImportRow {
  row: number;
  candidateId: string;
  name: string;
  email: string;
  errors: string[];
}

async function readRows(file: string): Promise<ImportRow[]> {
  const sheet = await readWorkbook(Buffer.from(file, 'base64'), MAX_ROWS);
  if (sheet.headers.map((header) => header.toLowerCase()).join('|') !== HEADERS.join('|')) {
    throw invalidFile('The first row must be: Candidate ID, Name, Email');
  }
  if (sheet.tooManyRows) throw invalidFile(`At most ${MAX_ROWS} candidates per file`);
  return (sheet.rows ?? []).map(({ row, cells: [candidateId = '', name = '', email = ''] }) => ({
    row,
    candidateId,
    name,
    email: email.toLowerCase(),
    errors: [],
  }));
}

export async function previewImport(db: PrismaClient, file: string): Promise<ImportRow[]> {
  const rows = await readRows(file);
  const [users, enrolments] = await Promise.all([
    db.user.findMany({ where: { email: { in: rows.map((row) => row.email) } }, select: { email: true } }),
    db.candidateEnrolment.findMany({
      where: { candidateId: { in: rows.map((row) => row.candidateId) } },
      select: { candidateId: true },
    }),
  ]);
  const takenEmails = new Set(users.map((user) => user.email));
  const takenIds = new Set(enrolments.map((entry) => entry.candidateId));
  const seenEmails = new Set<string>();
  const seenIds = new Set<string>();

  return rows.map((row) => {
    const parsed = candidateSchema.safeParse(row);
    const errors = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
    if (takenEmails.has(row.email)) errors.push('Email is already registered');
    if (takenIds.has(row.candidateId)) errors.push('Candidate ID is already registered');
    if (row.email && seenEmails.has(row.email)) errors.push('Email is repeated in this file');
    if (row.candidateId && seenIds.has(row.candidateId)) errors.push('Candidate ID is repeated in this file');
    seenEmails.add(row.email);
    seenIds.add(row.candidateId);
    return { ...row, errors };
  });
}
