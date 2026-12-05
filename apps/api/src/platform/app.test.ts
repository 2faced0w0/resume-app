import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../test/db.ts';
import { buildApp, SESSION_COOKIE } from './app.ts';
import { loadConfig } from './config.ts';
import { createSession } from './sessions.ts';

const db = createTestDb();
const ORIGIN = 'http://localhost:5180';
const config = loadConfig({
  APP_MODE: 'local',
  API_PORT: '3100',
  WEB_ORIGIN: ORIGIN,
  DATABASE_URL: 'postgresql://unused',
  SMTP_URL: 'smtp://localhost:1035',
  MAIL_FROM: 'app@mavericks.test',
  STAFF_IDENTITY: 'clerk',
});

const app = buildApp({
  config,
  db,
  routes: (server) => {
    server.get('/test/undeclared', async () => ({ leaked: true }));
    server.get('/test/audit', { config: { access: { action: 'audit.view' } } }, async () => ({ ok: true }));
    server.get('/test/crash', { config: { access: 'public' } }, async () => {
      throw new Error('secret internal detail');
    });
  },
});

beforeEach(() => resetDb(db));
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

async function signIn(role: 'admin' | 'coordinator') {
  const user = await db.user.create({
    data: { email: `${role}@mavericks.test`, name: role, type: 'staff', roles: { create: { role } } },
  });
  const session = await createSession(db, user.id);
  return { user, session, cookies: { [SESSION_COOKIE]: session.token } };
}

describe('api access', () => {
  test('serves the public health route', async () => {
    const response = await app.inject({ url: '/api/health' });

    expect(response.statusCode).toBe(200);
  });

  test('refuses a route that declares no access rule, even for an admin', async () => {
    const { cookies } = await signIn('admin');

    const response = await app.inject({ url: '/test/undeclared', cookies });

    expect(response.statusCode).toBe(403);
    expect(response.body).not.toContain('leaked');
  });

  test('requires sign-in, then the right role', async () => {
    const coordinator = await signIn('coordinator');
    const admin = await signIn('admin');

    expect((await app.inject({ url: '/test/audit' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/test/audit', cookies: coordinator.cookies })).statusCode).toBe(403);
    expect((await app.inject({ url: '/test/audit', cookies: admin.cookies })).statusCode).toBe(200);
  });

  test('returns the signed-in user', async () => {
    const { user, cookies } = await signIn('admin');

    const response = await app.inject({ url: '/api/me', cookies });

    expect(response.json().data).toMatchObject({ userId: user.id, type: 'staff', roles: ['admin'] });
  });

  test('rejects a state change without the right origin and CSRF token', async () => {
    const { session, cookies } = await signIn('admin');
    const post = (headers: Record<string, string>) =>
      app.inject({ method: 'POST', url: '/api/sign-out', cookies, headers });

    expect((await post({ 'x-csrf-token': session.csrfToken })).statusCode).toBe(403);
    expect((await post({ origin: ORIGIN })).statusCode).toBe(403);
    expect((await post({ origin: ORIGIN, 'x-csrf-token': 'wrong' })).statusCode).toBe(403);
    expect((await post({ origin: ORIGIN, 'x-csrf-token': session.csrfToken })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/me', cookies })).statusCode).toBe(401);
  });

  test('treats a candidate who has not accepted the documents as signed in but not allowed', async () => {
    const user = await db.user.create({ data: { email: 'c@mavericks.test', name: 'C', type: 'candidate' } });
    const session = await createSession(db, user.id);

    const response = await app.inject({ url: '/test/audit', cookies: { [SESSION_COOKIE]: session.token } });

    expect(response.statusCode).toBe(403);
  });

  test('tells browsers not to store or sniff API responses, signed in or refused', async () => {
    const { cookies } = await signIn('admin');

    for (const response of [await app.inject({ url: '/api/me', cookies }), await app.inject({ url: '/api/me' })]) {
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
    }
  });

  test.each([
    ['127.0.0.1', '203.0.113.7'],
    ['198.51.100.9', '198.51.100.9'],
  ])('believes a forwarded address only from the trusted proxy (connection from %s)', async (from, seen) => {
    const proxied = buildApp({
      config: { ...config, trustedProxy: ['127.0.0.1'] },
      db,
      routes: (server) => {
        server.get('/test/ip', { config: { access: 'public' } }, async (request) => ({ ip: request.ip }));
      },
    });

    const response = await proxied.inject({
      url: '/test/ip',
      remoteAddress: from,
      headers: { 'x-forwarded-for': '203.0.113.7' },
    });

    expect(response.json()).toEqual({ ip: seen });
    await proxied.close();
  });

  test('hides internal error details', async () => {
    const response = await app.inject({ url: '/test/crash' });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('secret internal detail');
    expect(response.json()).toMatchObject({ success: false, error: { code: 'internal_error' } });
  });
});
