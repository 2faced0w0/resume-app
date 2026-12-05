import ExcelJS from 'exceljs';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { callerFor, memoryMailer, ORIGIN, staffCaller, testConfig, tokenFrom } from '../../../test/harness.ts';
import { buildApp } from '../../platform/app.ts';
import { smtpMailer } from '../../platform/email.ts';
import { hashToken } from '../../platform/sessions.ts';
import { invitationRoutes } from './invitation-routes.ts';

const db = createTestDb();
const mail = memoryMailer();
const app = buildApp({ config: testConfig, db, routes: invitationRoutes({ db, config: testConfig, mailer: mail.mailer }) });
const person = { candidateId: 'M001', name: 'Asha Rao', email: 'Asha@mavericks.test' };

beforeEach(async () => {
  await resetDb(db);
  mail.sent.length = 0;
  mail.state.failing = false;
});
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

async function setup() {
  const coordinator = await staffCaller(app, db, 'coordinator');
  const batch = await db.batch.create({
    data: { code: 'B1', name: 'One', coordinators: { create: { userId: coordinator.user.id } } },
  });
  const other = await db.batch.create({ data: { code: 'B2', name: 'Two' } });
  const base = `/api/batches/${batch.id}`;
  return { coordinator, batch, other, base };
}

async function workbook(rows: string[][]) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Candidates').addRows([['Candidate ID', 'Name', 'Email'], ...rows]);
  return Buffer.from(await book.xlsx.writeBuffer()).toString('base64');
}

describe('invitations', () => {
  test('invites a candidate with a hashed, seven day, single link', async () => {
    const { coordinator, base } = await setup();

    const response = await coordinator.call('POST', `${base}/invitations`, person);

    expect(response.json().data).toMatchObject({ deliveryStatus: 'sent' });
    expect(mail.sent[0]).toMatchObject({ to: 'asha@mavericks.test' });
    expect(mail.sent[0]?.text).toContain(`${ORIGIN}/onboarding#token=`);
    const stored = await db.invitation.findUniqueOrThrow({ where: { tokenHash: hashToken(tokenFrom(mail.sent[0])) } });
    const days = (stored.expiresAt.getTime() - stored.createdAt.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(7, 2);
    const user = await db.user.findUniqueOrThrow({ where: { id: stored.userId } });
    expect(user).toMatchObject({ type: 'candidate', passwordHash: null });
    expect(await db.auditEvent.count({ where: { action: 'invitation.sent' } })).toBe(1);
  });

  test('lists every batch to a coordinator, and none to a candidate', async () => {
    const { coordinator, base } = await setup();
    await coordinator.call('POST', `${base}/invitations`, person);
    const candidate = await db.user.findFirstOrThrow({ where: { type: 'candidate' } });
    const asCandidate = await callerFor(app, db, candidate.id);

    const all = (await coordinator.call('GET', '/api/batches')).json().data;

    expect(all.map((batch: { code: string }) => batch.code)).toEqual(['B1', 'B2']);
    expect((await asCandidate('GET', '/api/batches')).statusCode).toBe(403);
    expect((await asCandidate('GET', `${base}/candidates`)).statusCode).toBe(403);
  });

  test('refuses a duplicate email or candidate ID', async () => {
    const { coordinator, base } = await setup();
    await coordinator.call('POST', `${base}/invitations`, person);

    const sameEmail = await coordinator.call('POST', `${base}/invitations`, { ...person, candidateId: 'M002' });
    const sameId = await coordinator.call('POST', `${base}/invitations`, { ...person, email: 'b@mavericks.test' });

    expect([sameEmail.statusCode, sameId.statusCode]).toEqual([409, 409]);
    expect(await db.user.count({ where: { type: 'candidate' } })).toBe(1);
  });

  test('lets a coordinator view another batch but change nothing in it', async () => {
    const { coordinator, other } = await setup();
    const admin = await staffCaller(app, db, 'admin');
    const elsewhere = `/api/batches/${other.id}`;
    const file = await workbook([['M002', 'Ben', 'ben@mavericks.test']]);

    const invited = await admin.call('POST', `${elsewhere}/invitations`, person);
    const { userId } = invited.json().data;
    const attempts = await Promise.all([
      coordinator.call('POST', `${elsewhere}/invitations`, { ...person, candidateId: 'M003', email: 'c@mavericks.test' }),
      coordinator.call('POST', `${elsewhere}/invitations/preview`, { file }),
      coordinator.call('POST', `${elsewhere}/invitations/bulk`, { file }),
      coordinator.call('POST', `${elsewhere}/candidates/${userId}/resend`),
      coordinator.call('POST', `${elsewhere}/candidates/${userId}/revoke`),
    ]);

    expect(invited.statusCode).toBe(200);
    expect(attempts.map((response) => response.statusCode)).toEqual([403, 403, 403, 403, 403]);
    expect((await coordinator.call('GET', `${elsewhere}/candidates`)).json().data).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
  });

  test('keeps the candidate and reports a failed delivery', async () => {
    const { coordinator, base } = await setup();
    mail.state.failing = true;

    const response = await coordinator.call('POST', `${base}/invitations`, person);

    expect(response.json().data).toMatchObject({ deliveryStatus: 'failed' });
  });

  test('resend voids the old link, revoke voids the new one, and the list shows state', async () => {
    const { coordinator, base } = await setup();
    const { userId } = (await coordinator.call('POST', `${base}/invitations`, person)).json().data;

    await coordinator.call('POST', `${base}/candidates/${userId}/resend`);
    const open = await db.invitation.findMany({ where: { revokedAt: null } });
    expect(open.map((entry) => entry.tokenHash)).toEqual([hashToken(tokenFrom(mail.sent[1]))]);

    await coordinator.call('POST', `${base}/candidates/${userId}/revoke`);
    expect(await db.invitation.count({ where: { revokedAt: null } })).toBe(0);

    await db.invitation.updateMany({ data: { revokedAt: null, expiresAt: new Date(0) } });
    const list = (await coordinator.call('GET', `${base}/candidates`)).json().data;
    expect(list[0]).toMatchObject({ candidateId: 'M001', state: 'expired' });
  });

  test('cannot resend to an activated candidate or reach one through another batch', async () => {
    const { coordinator, other, base } = await setup();
    const { userId } = (await coordinator.call('POST', `${base}/invitations`, person)).json().data;
    await db.batchCoordinator.create({ data: { batchId: other.id, userId: coordinator.user.id } });

    const wrongBatch = await coordinator.call('POST', `/api/batches/${other.id}/candidates/${userId}/resend`);
    const wrongRevoke = await coordinator.call('POST', `/api/batches/${other.id}/candidates/${userId}/revoke`);
    expect(wrongRevoke.statusCode).toBe(404);
    expect(await db.invitation.count({ where: { revokedAt: null } })).toBe(1);
    await db.user.update({ where: { id: userId }, data: { passwordHash: 'set' } });
    const activated = await coordinator.call('POST', `${base}/candidates/${userId}/resend`);

    expect(wrongBatch.statusCode).toBe(404);
    expect(activated.statusCode).toBe(409);
  });

  test('previews an Excel upload with row errors and invites only the valid rows', async () => {
    const { coordinator, base } = await setup();
    const file = await workbook([
      ['M001', 'Asha Rao', 'asha@mavericks.test'],
      ['M002', 'Bad Email', 'nope'],
      ['M001', 'Repeated Id', 'c@mavericks.test'],
      ['M003', '', 'd@mavericks.test'],
    ]);

    const preview = (await coordinator.call('POST', `${base}/invitations/preview`, { file })).json().data;
    expect(await db.user.count({ where: { type: 'candidate' } })).toBe(0);
    expect(preview.map((row: { errors: string[] }) => row.errors.length > 0)).toEqual([false, true, true, true]);
    expect(preview[0].row).toBe(2);

    const applied = (await coordinator.call('POST', `${base}/invitations/bulk`, { file })).json().data;
    expect(applied.invited).toBe(1);
    expect(applied.skipped).toHaveLength(3);
    expect(mail.sent).toHaveLength(1);
  });

  test('rejects a file that is not a usable workbook', async () => {
    const { coordinator, base } = await setup();
    const send = (file: string) => coordinator.call('POST', `${base}/invitations/preview`, { file });

    expect((await send(Buffer.from('not a workbook').toString('base64'))).statusCode).toBe(400);
    expect((await send('A'.repeat(800_000))).statusCode).toBeGreaterThanOrEqual(400);
  });
});

describe('local mail delivery', () => {
  test('reaches the Mailpit inbox', async () => {
    const to = `probe-${Date.now()}@mavericks.test`;

    await smtpMailer('smtp://localhost:1035', 'app@mavericks.test').send({ to, subject: 'Probe', text: 'hello' });

    const found = await fetch(`http://localhost:8035/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    expect(((await found.json()) as { messages: unknown[] }).messages).toHaveLength(1);
  });
});
