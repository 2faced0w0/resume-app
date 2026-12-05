import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { anonymous, memoryMailer, staffCaller, testConfig, tokenFrom } from '../../../test/harness.ts';
import { buildApp } from '../../platform/app.ts';
import { inviteCandidate } from '../invitations/invitation-service.ts';
import { publishDocument } from './legal.ts';
import { onboardingRoutes } from './onboarding-routes.ts';

const db = createTestDb();
const mail = memoryMailer();
const deps = { db, config: testConfig, mailer: mail.mailer };
const app = buildApp({ config: testConfig, db, routes: onboardingRoutes(deps) });
const PASSWORD = 'a long enough passphrase';

beforeEach(async () => {
  await resetDb(db);
  mail.sent.length = 0;
});
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

async function invited() {
  await publishDocument(db, null, { kind: 'consent', body: 'consent text' });
  await publishDocument(db, null, { kind: 'nda', body: 'nda text' });
  const coordinator = await staffCaller(app, db, 'coordinator');
  const batch = await db.batch.create({
    data: { code: 'B1', name: 'One', coordinators: { create: { userId: coordinator.user.id } } },
  });
  const { userId } = await inviteCandidate(deps, coordinator.user.id, batch.id, {
    candidateId: 'M001',
    name: 'Asha',
    email: 'asha@mavericks.test',
  });
  return { userId, token: tokenFrom(mail.sent[0]) };
}

const post = (path: string, body: object) => anonymous(app, `/api/onboarding/${path}`, body);
const state = async (token: string) => (await post('state', { token })).json().data;
const accept = async (token: string) =>
  post('decision', {
    token,
    decision: 'accepted',
    documentIds: (await state(token)).documents.map((document: { id: string }) => document.id),
  });
const enrolmentState = async (userId: string) =>
  (await db.candidateEnrolment.findUniqueOrThrow({ where: { userId } })).state;

describe('onboarding', () => {
  test('goes from invited to consented to activated, and the link then stops working', async () => {
    const { userId, token } = await invited();
    expect((await state(token)).step).toBe('consent');

    await accept(token);
    expect(await enrolmentState(userId)).toBe('consented');
    expect((await state(token)).step).toBe('password');

    const done = await post('password', { token, password: PASSWORD });

    expect(done.statusCode).toBe(200);
    expect(done.cookies).toHaveLength(0);
    expect(await enrolmentState(userId)).toBe('activated');
    expect((await post('state', { token })).statusCode).toBe(410);
    expect((await post('password', { token, password: PASSWORD })).statusCode).toBe(410);
  });

  test('will not set a password before both documents are accepted', async () => {
    const { userId, token } = await invited();

    const response = await post('password', { token, password: PASSWORD });

    expect(response.statusCode).toBe(403);
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).passwordHash).toBeNull();
  });

  test('refuses acceptance of documents that have since changed', async () => {
    const { token } = await invited();
    const old = (await state(token)).documents.map((document: { id: string }) => document.id);
    await publishDocument(db, null, { kind: 'nda', body: 'new nda' });

    const response = await post('decision', { token, decision: 'accepted', documentIds: old });

    expect(response.statusCode).toBe(409);
    expect(await db.acceptance.count()).toBe(0);
  });

  test('on decline creates no active account, closes the link and tells the coordinator', async () => {
    const { userId, token } = await invited();

    await post('decision', { token, decision: 'declined', documentIds: [] });

    expect(await enrolmentState(userId)).toBe('declined');
    expect((await post('state', { token })).statusCode).toBe(410);
    expect(mail.sent[1]).toMatchObject({ to: 'coordinator@mavericks.test' });
    expect(await db.acceptance.count({ where: { decision: 'declined' } })).toBe(2);
  });

  test('tells nobody about a decline who no longer holds the coordinator role', async () => {
    const { token } = await invited();
    await db.roleAssignment.deleteMany({ where: { role: 'coordinator' } });

    await post('decision', { token, decision: 'declined', documentIds: [] });

    expect(mail.sent).toHaveLength(1);
  });

  test('refuses expired, revoked, unknown links and a short password', async () => {
    const { token } = await invited();
    await accept(token);
    expect((await post('password', { token, password: 'short' })).statusCode).toBe(400);
    expect((await post('state', { token: 'unknown' })).statusCode).toBe(410);

    await db.invitation.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await post('state', { token })).statusCode).toBe(410);

    await db.invitation.updateMany({ data: { expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() } });
    expect((await post('password', { token, password: PASSWORD })).statusCode).toBe(410);
  });

  test('lets only an admin publish legal documents', async () => {
    const admin = await staffCaller(app, db, 'admin');
    const coordinator = await staffCaller(app, db, 'coordinator');
    const body = { kind: 'consent', body: 'text' };

    expect((await coordinator.call('POST', '/api/admin/legal-documents', body)).statusCode).toBe(403);
    expect((await admin.call('POST', '/api/admin/legal-documents', body)).statusCode).toBe(200);
    expect((await admin.call('GET', '/api/admin/legal-documents')).json().data).toHaveLength(1);
  });
});
