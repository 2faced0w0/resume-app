import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { anonymous, memoryMailer, ORIGIN, testConfig, tokenFrom } from '../../../test/harness.ts';
import { buildApp, SESSION_COOKIE } from '../../platform/app.ts';
import { hashPassword } from '../../platform/credentials.ts';
import { currentDocuments, publishDocument, recordDecision } from '../onboarding/legal.ts';
import { candidateRoutes } from './candidate-routes.ts';

const db = createTestDb();
const mail = memoryMailer();
const EMAIL = 'asha@mavericks.test';
const PASSWORD = 'a long enough passphrase';
const NEW_PASSWORD = 'a different long passphrase';
let app: FastifyInstance;
let background: Promise<void>[] = [];
let userId = '';

beforeEach(async () => {
  await resetDb(db);
  mail.sent.length = 0;
  background = [];
  app = buildApp({
    config: testConfig,
    db,
    routes: candidateRoutes({ db, config: testConfig, mailer: mail.mailer, defer: (task) => background.push(task) }),
  });
  await publishDocument(db, null, { kind: 'consent', body: 'c' });
  await publishDocument(db, null, { kind: 'nda', body: 'n' });
  const batch = await db.batch.create({ data: { code: 'B1', name: 'One' } });
  const user = await db.user.create({
    data: {
      email: EMAIL,
      name: 'Asha',
      type: 'candidate',
      passwordHash: await hashPassword(PASSWORD),
      enrolment: { create: { batchId: batch.id, candidateId: 'M001', state: 'activated' } },
    },
  });
  userId = user.id;
  await recordDecision(db, userId, await currentDocuments(db), 'accepted');
});
afterEach(() => app.close());
afterAll(() => db.$disconnect());

const signIn = (email = EMAIL, password = PASSWORD) =>
  anonymous(app, '/api/candidate/sign-in', { email, password });
const sessionOf = (response: Awaited<ReturnType<typeof signIn>>) => ({
  [SESSION_COOKIE]: response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)?.value ?? '',
});
async function forgot(email: string) {
  const response = await anonymous(app, '/api/candidate/forgot-password', { email });
  await Promise.all(background);
  return response;
}

describe('candidate sign-in', () => {
  test('signs in and moves the candidate on to the profile', async () => {
    const response = await signIn('ASHA@mavericks.test');

    expect(response.json().data).toMatchObject({ needsAcceptance: false });
    const me = await app.inject({ url: '/api/me', cookies: sessionOf(response) });
    expect(me.json().data).toMatchObject({ type: 'candidate', onboardingState: 'profile_in_progress' });
  });

  test('answers wrong password, unknown email and disabled account identically', async () => {
    const wrong = await signIn(EMAIL, 'not the passphrase');
    const unknown = await signIn('nobody@mavericks.test');
    await db.user.update({ where: { id: userId }, data: { status: 'disabled' } });
    const disabled = await signIn();

    expect([wrong.statusCode, unknown.statusCode, disabled.statusCode]).toEqual([401, 401, 401]);
    expect(unknown.body).toBe(wrong.body);
    expect(disabled.body).toBe(wrong.body);
    expect(await db.session.count()).toBe(0);
  });

  test('throttles repeated failures, even when the right password follows', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) await signIn(EMAIL, 'not the passphrase');

    expect((await signIn()).statusCode).toBe(429);
  });

  test('limits failures from one address even when the email changes every time', async () => {
    for (let attempt = 0; attempt < 100; attempt += 1) await signIn(`nobody${attempt}@mavericks.test`);

    expect((await signIn()).statusCode).toBe(429);
  });

  // A whole campus cohort can share one address.
  test('does not count successful sign-ins against the address', async () => {
    for (let attempt = 0; attempt < 100; attempt += 1) await signIn();

    expect((await signIn()).statusCode).toBe(200);
  }, 60_000);

  test('keeps recovery requests from blocking sign-in', async () => {
    for (let attempt = 0; attempt < 100; attempt += 1) await forgot(`nobody${attempt}@mavericks.test`);

    expect((await forgot('one-more@mavericks.test')).statusCode).toBe(429);
    expect((await signIn()).statusCode).toBe(200);
  });

  test('asks for acceptance again after a new document version', async () => {
    await publishDocument(db, null, { kind: 'nda', body: 'n2' });
    const response = await signIn();
    expect(response.json().data.needsAcceptance).toBe(true);

    const cookies = sessionOf(response);
    const documents = (await app.inject({ url: '/api/candidate/documents', cookies })).json().data.documents;
    const accepted = await app.inject({
      method: 'POST',
      url: '/api/candidate/documents/accept',
      cookies,
      headers: { origin: ORIGIN, 'x-csrf-token': response.json().data.csrfToken },
      payload: { documentIds: documents.map((document: { id: string }) => document.id) },
    });

    expect(accepted.statusCode).toBe(200);
    expect((await app.inject({ url: '/api/me', cookies })).json().data.acceptedCurrentDocuments).toBe(true);
  });
});

const signInFrom = (remoteAddress: string, password = PASSWORD) =>
  app.inject({
    method: 'POST',
    url: '/api/candidate/sign-in',
    remoteAddress,
    headers: { origin: ORIGIN },
    payload: { email: EMAIL, password },
  });

async function failFrom(remoteAddress: string, times: number) {
  for (let attempt = 0; attempt < times; attempt += 1) await signInFrom(remoteAddress, 'not the passphrase');
}

describe('lockout', () => {
  test('a stranger guessing at an account does not lock its owner out elsewhere', async () => {
    await failFrom('203.0.113.1', 8);

    expect((await signInFrom('203.0.113.1')).statusCode).toBe(429);
    expect((await signInFrom('198.51.100.1')).statusCode).toBe(200);
  });

  test('still caps guesses against one account spread over many addresses', async () => {
    for (let host = 1; host <= 10; host += 1) await failFrom(`203.0.113.${host}`, 5);

    expect((await signInFrom('198.51.100.1')).statusCode).toBe(429);
  }, 60_000);

  test('is lifted by resetting the password', async () => {
    for (let host = 1; host <= 10; host += 1) await failFrom(`203.0.113.${host}`, 5);
    await forgot(EMAIL);
    await anonymous(app, '/api/candidate/reset-password', { token: tokenFrom(mail.sent[0]), password: NEW_PASSWORD });

    expect((await signInFrom('203.0.113.1', NEW_PASSWORD)).statusCode).toBe(200);
  }, 60_000);
});

describe('a password change during sign-in', () => {
  test('refuses a sign-in whose password was replaced while it was being checked', async () => {
    const replacement = await hashPassword(NEW_PASSWORD);
    let pending: Promise<Awaited<ReturnType<typeof signIn>>> | undefined;

    // The change is held open, so the sign-in still sees the old password when it checks it.
    await db.$transaction(
      async (tx) => {
        await tx.user.update({ where: { id: userId }, data: { passwordHash: replacement } });
        pending = Promise.resolve(signIn());
        await new Promise((resolve) => setTimeout(resolve, 1500));
      },
      { timeout: 10_000 },
    );

    expect((await pending!).statusCode).toBe(401);
    expect(await db.session.count()).toBe(0);
  });
});

describe('password recovery', () => {
  test('replies the same for known and unknown emails and mails only the known one', async () => {
    const known = await forgot(EMAIL);
    const unknown = await forgot('nobody@mavericks.test');

    expect(unknown.body).toBe(known.body);
    expect(mail.sent.map((entry) => entry.to)).toEqual([EMAIL]);
  });

  test('resets once, ends existing sessions and retires the old password', async () => {
    const before = sessionOf(await signIn());
    await forgot(EMAIL);
    const token = tokenFrom(mail.sent[0]);
    const reset = () => anonymous(app, '/api/candidate/reset-password', { token, password: NEW_PASSWORD });

    expect((await reset()).statusCode).toBe(200);
    expect((await reset()).statusCode).toBe(410);
    expect((await app.inject({ url: '/api/me', cookies: before })).statusCode).toBe(401);
    expect((await signIn()).statusCode).toBe(401);
    expect((await signIn(EMAIL, NEW_PASSWORD)).statusCode).toBe(200);
  });

  test('refuses an expired link and one replaced by a newer request', async () => {
    await forgot(EMAIL);
    await forgot(EMAIL);
    const use = (index: number) =>
      anonymous(app, '/api/candidate/reset-password', { token: tokenFrom(mail.sent[index]), password: NEW_PASSWORD });

    expect((await use(0)).statusCode).toBe(410);
    await db.passwordResetToken.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await use(1)).statusCode).toBe(410);
  });
});
