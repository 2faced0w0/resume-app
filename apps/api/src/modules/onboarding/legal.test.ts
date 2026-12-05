import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import {
  currentDocuments,
  hasAcceptedCurrentDocuments,
  publishDocument,
  publishPlaceholders,
  recordDecision,
} from './legal.ts';

const db = createTestDb();

beforeEach(() => resetDb(db));
afterAll(() => db.$disconnect());

const createUser = () => db.user.create({ data: { email: 'c@mavericks.test', name: 'C', type: 'candidate' } });

async function publishBoth() {
  await publishDocument(db, null, { kind: 'consent', body: 'consent v1' });
  await publishDocument(db, null, { kind: 'nda', body: 'nda v1' });
}

describe('legal documents', () => {
  test('numbers versions per kind and returns only the latest of each', async () => {
    await publishBoth();
    await publishDocument(db, null, { kind: 'nda', body: 'nda v2' });

    const current = await currentDocuments(db);

    expect(current.map((document) => [document.kind, document.version])).toEqual([
      ['consent', 1],
      ['nda', 2],
    ]);
  });

  test('fills only the missing kinds with clearly marked placeholders, once', async () => {
    await publishDocument(db, null, { kind: 'consent', body: 'real consent' });

    await publishPlaceholders(db);
    await publishPlaceholders(db);

    const current = await currentDocuments(db);
    expect(current.map((document) => [document.kind, document.version])).toEqual([
      ['consent', 1],
      ['nda', 1],
    ]);
    expect(current[0]?.body).toBe('real consent');
    expect(current[1]?.body).toMatch(/^PLACEHOLDER/);
  });

  test('is not accepted until both documents exist and are accepted', async () => {
    const user = await createUser();
    await publishDocument(db, null, { kind: 'consent', body: 'c' });
    expect(await hasAcceptedCurrentDocuments(db, user.id)).toBe(false);

    await publishDocument(db, null, { kind: 'nda', body: 'n' });
    await recordDecision(db, user.id, await currentDocuments(db), 'accepted');

    expect(await hasAcceptedCurrentDocuments(db, user.id)).toBe(true);
  });

  test('asks again after a new version, and the latest decision wins', async () => {
    const user = await createUser();
    await publishBoth();
    await recordDecision(db, user.id, await currentDocuments(db), 'accepted');

    await publishDocument(db, null, { kind: 'nda', body: 'nda v2' });
    expect(await hasAcceptedCurrentDocuments(db, user.id)).toBe(false);

    await recordDecision(db, user.id, await currentDocuments(db), 'accepted');
    await recordDecision(db, user.id, await currentDocuments(db), 'declined');
    expect(await hasAcceptedCurrentDocuments(db, user.id)).toBe(false);
  });
});
