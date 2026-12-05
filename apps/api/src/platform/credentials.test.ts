import { describe, expect, test } from 'vitest';
import { createThrottle, hashPassword, passwordSchema, verifyPassword } from './credentials.ts';

describe('passwords', () => {
  test('stores an Argon2id hash that verifies only the right password', async () => {
    const hash = await hashPassword('correct horse battery');

    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(hash, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(hash, 'wrong horse battery')).toBe(false);
  });

  test('spends the same work and fails when there is no account', async () => {
    expect(await verifyPassword(null, 'anything at all')).toBe(false);
  });

  test('requires 12 to 128 characters', () => {
    expect(passwordSchema.safeParse('short').success).toBe(false);
    expect(passwordSchema.safeParse('x'.repeat(129)).success).toBe(false);
    expect(passwordSchema.safeParse('twelve chars').success).toBe(true);
  });
});

describe('throttle', () => {
  test('blocks after the limit and recovers when the window passes', () => {
    let time = 0;
    const throttle = createThrottle({ limit: 2, windowMs: 1000, now: () => time });

    expect([throttle.take('a'), throttle.take('a'), throttle.take('a')]).toEqual([true, true, false]);
    expect(throttle.take('b')).toBe(true);

    time = 1000;
    expect(throttle.take('a')).toBe(true);
  });

  test('can give one attempt back', () => {
    const throttle = createThrottle({ limit: 2, windowMs: 1000 });
    throttle.take('a');
    throttle.take('a');

    throttle.release('a');

    expect([throttle.take('a'), throttle.take('a')]).toEqual([true, false]);
  });

  test('can be cleared after a success', () => {
    const throttle = createThrottle({ limit: 1, windowMs: 1000 });
    throttle.take('a');

    throttle.clear('a');

    expect(throttle.take('a')).toBe(true);
  });
});
