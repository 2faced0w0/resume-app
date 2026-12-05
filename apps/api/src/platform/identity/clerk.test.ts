import { describe, expect, test } from 'vitest';
import { type ClerkGateway, createClerkVerifier } from './clerk.ts';

const gateway = (status = 'verified', fails = false): ClerkGateway => ({
  verify: async (token) => {
    if (fails || token !== 'good') throw new Error('bad token');
    return { sub: 'user_1' };
  },
  getUser: async () => ({
    primaryEmailAddressId: 'e2',
    emailAddresses: [
      { id: 'e1', emailAddress: 'old@mavericks.test', verification: { status: 'verified' } },
      { id: 'e2', emailAddress: 'co@mavericks.test', verification: { status } },
    ],
  }),
});

describe('Clerk adapter', () => {
  test('returns the verified primary email and a qualified subject', async () => {
    expect(await createClerkVerifier(gateway())('good')).toEqual({
      subject: 'clerk:user_1',
      email: 'co@mavericks.test',
    });
  });

  test('rejects an invalid session token', async () => {
    await expect(createClerkVerifier(gateway())('bad')).rejects.toMatchObject({ status: 401, code: 'sign_in_failed' });
  });

  test('rejects an unverified primary email', async () => {
    await expect(createClerkVerifier(gateway('unverified'))('good')).rejects.toMatchObject({
      code: 'sign_in_failed',
    });
  });
});
