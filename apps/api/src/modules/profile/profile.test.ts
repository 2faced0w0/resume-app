import { draftSchema, emptyProfile, type ProfileContent } from '@mavericks/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { callerFor, staffCaller, testConfig } from '../../../test/harness.ts';
import { buildApp } from '../../platform/app.ts';
import { currentDocuments, publishDocument, recordDecision } from '../onboarding/legal.ts';
import { profileRoutes } from './profile-routes.ts';

const db = createTestDb();
let app: FastifyInstance;
let call: Awaited<ReturnType<typeof callerFor>>;
let userId = '';

const complete = (): ProfileContent =>
  draftSchema.parse({
    header: {
      name: 'Asha Rao',
      title: 'Associate Software Engineer',
      location: 'Chennai, India',
      phone: '+91 98765 43210',
      email: 'asha@example.com',
    },
    summary: 'Graduate engineer trained in cloud and Java.',
    education: [{ degree: 'B.Tech Computer Science', institution: 'Example Institute', year: '2026' }],
    skills: { languages: ['Java', 'Python'] },
  });

async function newCandidate(email: string, candidateId: string, state: 'profile_in_progress' | 'consented' = 'profile_in_progress') {
  const batch = (await db.batch.findFirst()) ?? (await db.batch.create({ data: { code: 'B1', name: 'One' } }));
  const user = await db.user.create({
    data: {
      email,
      name: 'Asha',
      type: 'candidate',
      enrolment: { create: { batchId: batch.id, candidateId, state } },
    },
  });
  await recordDecision(db, user.id, await currentDocuments(db), 'accepted');
  return user.id;
}

beforeEach(async () => {
  await resetDb(db);
  app = buildApp({ config: testConfig, db, routes: profileRoutes(db) });
  await publishDocument(db, null, { kind: 'consent', body: 'c' });
  await publishDocument(db, null, { kind: 'nda', body: 'n' });
  userId = await newCandidate('asha@mavericks.test', 'M001');
  call = await callerFor(app, db, userId);
});
afterEach(() => app.close());
afterAll(() => db.$disconnect());

const read = async () => (await call('GET', '/api/profile')).json().data;
const save = (revision: number, content: object | undefined) =>
  call('PUT', '/api/profile/draft', { revision, ...(content ? { content } : {}) });

describe('the working draft', () => {
  test('starts empty at revision 1, with nothing submitted', async () => {
    const profile = await read();

    expect(profile).toMatchObject({ revision: 1, submittedVersion: null, hasUnsubmittedChanges: false });
    expect(profile.content).toEqual(emptyProfile());
  });

  test('saves and hands back the cleaned-up content with a new revision', async () => {
    const skills = { ...emptyProfile().skills, languages: ['Java', 'java'] };

    const response = await save(1, { ...emptyProfile(), summary: '  Hello  ', skills });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({ revision: 2 });
    const stored = await read();
    expect(stored.content.summary).toBe('Hello');
    expect(stored.content.skills.languages).toEqual(['Java']);
  });

  test('refuses a save made from an out-of-date copy and keeps the newer work', async () => {
    await save(1, { ...emptyProfile(), summary: 'newer' });

    const stale = await save(1, { ...emptyProfile(), summary: 'older' });

    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe('profile_changed');
    expect((await read()).content.summary).toBe('newer');
  });

  test('lets only one of two saves from the same revision through', async () => {
    await read();

    const responses = await Promise.all([
      save(1, { ...emptyProfile(), summary: 'one' }),
      save(1, { ...emptyProfile(), summary: 'two' }),
    ]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409]);
  });

  test.each([
    ['text over its limit', { ...emptyProfile(), summary: 'x'.repeat(451) }],
    ['a field it does not know', { ...emptyProfile(), isAdmin: true }],
    ['a line break', { ...emptyProfile(), summary: 'a\nb' }],
    ['no content at all', undefined],
  ])('refuses %s and stores nothing', async (_name, content) => {
    await read();

    const response = await save(1, content);

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('invalid_input');
    expect(await read()).toMatchObject({ revision: 1, content: emptyProfile() });
  });
});

describe('submitting', () => {
  test('lists what is missing and creates no version', async () => {
    const response = await call('POST', '/api/profile/submit', { revision: (await read()).revision });

    expect(response.statusCode).toBe(422);
    expect(response.json().error).toMatchObject({ code: 'profile_incomplete' });
    expect(response.json().error.fields).toEqual(expect.arrayContaining(['header.name', 'summary', 'education', 'skills']));
    expect(await db.profileVersion.count()).toBe(0);
  });

  test('refuses a complete profile that no longer fits on one page and creates no version', async () => {
    const long = 'word '.repeat(60).trim();
    const role = (n: number) => ({ employer: `Firm ${n}`, role: 'Engineer', start: '2024-01', end: '2024-12', bullets: [long.slice(0, 216), long.slice(0, 216), long.slice(0, 216)] });
    const crowded = {
      ...complete(),
      summary: long.slice(0, 450),
      experience: [role(1), role(2), role(3)],
      projects: [1, 2, 3, 4].map((n) => ({ name: `Project ${n}`, technologies: long.slice(0, 100), year: '2025', description: long.slice(0, 250) })),
    };
    await save(1, crowded);

    const response = await call('POST', '/api/profile/submit', { revision: 2 });

    expect(response.statusCode).toBe(422);
    expect(response.json().error).toMatchObject({ code: 'profile_too_long' });
    expect(await db.profileVersion.count()).toBe(0);
  });

  test('publishes version 1, marks the candidate ready and writes an audit entry', async () => {
    await save(1, complete());

    const response = await call('POST', '/api/profile/submit', { revision: 2 });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual({ version: 1 });
    expect(await read()).toMatchObject({ submittedVersion: 1, hasUnsubmittedChanges: false });
    const enrolment = await db.candidateEnrolment.findUniqueOrThrow({ where: { userId } });
    expect(enrolment.state).toBe('ready');
    const audit = await db.auditEvent.findFirst({ where: { action: 'profile.submitted' } });
    expect(audit).toMatchObject({ actorId: userId, target: `user:${userId}:v1` });
  });

  test('refuses a submit made from an out-of-date copy', async () => {
    await save(1, complete());

    const response = await call('POST', '/api/profile/submit', { revision: 1 });

    expect(response.statusCode).toBe(409);
    expect(await db.profileVersion.count()).toBe(0);
  });

  test('submitting again without changes confirms the profile but adds no version', async () => {
    await save(1, complete());
    await call('POST', '/api/profile/submit', { revision: 2 });
    const first = (await db.profile.findUniqueOrThrow({ where: { userId } })).confirmedAt;

    const again = await call('POST', '/api/profile/submit', { revision: 2 });

    expect(again.json().data).toEqual({ version: 1 });
    expect(await db.profileVersion.count()).toBe(1);
    const second = (await db.profile.findUniqueOrThrow({ where: { userId } })).confirmedAt;
    expect(second && first && second >= first).toBe(true);
  });
});

describe('editing after a submit', () => {
  test('keeps the published version as it was and flags unsubmitted changes', async () => {
    await save(1, complete());
    await call('POST', '/api/profile/submit', { revision: 2 });

    await save(2, { ...complete(), summary: 'A better summary.' });

    const profile = await read();
    expect(profile).toMatchObject({ submittedVersion: 1, hasUnsubmittedChanges: true });
    const published = await call('GET', '/api/profile/versions/1');
    expect(published.json().data.content.summary).toBe('Graduate engineer trained in cloud and Java.');
    expect((await db.candidateEnrolment.findUniqueOrThrow({ where: { userId } })).state).toBe('ready');
  });

  test('a second submit publishes version 2 and lists both, newest first', async () => {
    await save(1, complete());
    await call('POST', '/api/profile/submit', { revision: 2 });
    await save(2, { ...complete(), summary: 'A better summary.' });

    const response = await call('POST', '/api/profile/submit', { revision: 3 });

    expect(response.json().data).toEqual({ version: 2 });
    const list = (await call('GET', '/api/profile/versions')).json().data;
    expect(list.map((entry: { version: number }) => entry.version)).toEqual([2, 1]);
    expect(list[0]).toMatchObject({ source: 'candidate' });
  });

  test('says so when a version does not exist', async () => {
    expect((await call('GET', '/api/profile/versions/7')).statusCode).toBe(404);
    expect((await call('GET', '/api/profile/versions/zero')).statusCode).toBe(400);
  });
});

describe('who may use it', () => {
  test('keeps each candidate to their own profile', async () => {
    await save(1, { ...emptyProfile(), summary: 'Asha only' });
    const other = await newCandidate('ravi@mavericks.test', 'M002');
    const ravi = await callerFor(app, db, other);

    const profile = (await ravi('GET', '/api/profile')).json().data;

    expect(profile.content.summary).toBe('');
    expect(await db.profile.count()).toBe(2);
  });

  test('turns away people who are not signed in and staff', async () => {
    const anonymous = await app.inject({ url: '/api/profile' });
    const coordinator = await staffCaller(app, db, 'coordinator');
    const admin = await staffCaller(app, db, 'admin', 'tm@mavericks.test');

    expect(anonymous.statusCode).toBe(401);
    expect((await coordinator.call('GET', '/api/profile')).statusCode).toBe(403);
    const attempt = await admin.call('PUT', '/api/profile/draft', { revision: 1, content: emptyProfile() });
    expect(attempt.statusCode).toBe(403);
  });

  test('turns away a candidate who has not accepted the current documents', async () => {
    await publishDocument(db, null, { kind: 'nda', body: 'a newer wording' });

    expect((await call('GET', '/api/profile')).statusCode).toBe(403);
  });

  test('turns away a candidate who has not finished onboarding', async () => {
    const early = await newCandidate('early@mavericks.test', 'M003', 'consented');
    const caller = await callerFor(app, db, early);

    expect((await caller('GET', '/api/profile')).statusCode).toBe(403);
  });

  test('refuses a change that has no session', async () => {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/profile/draft',
      payload: { revision: 1, content: emptyProfile() },
      headers: { origin: testConfig.webOrigin },
    });

    expect(response.statusCode).toBe(401);
  });
});
