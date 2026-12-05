import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { MOCK_CLIENT_ID, type MockOidc, startMockOidc } from '../../../test/mock-oidc.ts';
import { buildApp, SESSION_COOKIE } from '../../platform/app.ts';
import { loadConfig } from '../../platform/config.ts';
import { createClerkVerifier } from '../../platform/identity/clerk.ts';
import { createEntraProvider } from '../../platform/identity/entra.ts';
import { registerStaff } from '../users/register-staff.ts';
import { staffRoutes } from './staff-routes.ts';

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
const clerk = createClerkVerifier({
  verify: async (token) => {
    if (token !== 'good') throw new Error('bad');
    return { sub: 'user_1' };
  },
  getUser: async () => ({
    primaryEmailAddressId: 'e1',
    emailAddresses: [{ id: 'e1', emailAddress: 'co@mavericks.test', verification: { status: 'verified' } }],
  }),
});

let mock: MockOidc;
let app: FastifyInstance;
let bare: FastifyInstance;
let newApp: () => FastifyInstance;

beforeAll(async () => {
  mock = await startMockOidc();
  const entra = createEntraProvider(
    {
      issuer: mock.issuer,
      tenantId: 't1',
      clientId: MOCK_CLIENT_ID,
      clientSecret: 'test-only',
      redirectUri: `${ORIGIN}/api/staff/entra/callback`,
    },
    { allowInsecureIssuer: true },
  );
  newApp = () => buildApp({ config, db, routes: staffRoutes({ config, db, clerk, entra }) });
  app = newApp();
  bare = buildApp({ config, db, routes: staffRoutes({ config, db, clerk: null, entra: null }) });
});
beforeEach(async () => {
  await resetDb(db);
  await registerStaff(db, { email: 'co@mavericks.test', name: 'Co', role: 'coordinator', actorId: null });
});
afterAll(async () => {
  await Promise.all([app.close(), bare.close(), mock.close()]);
  await db.$disconnect();
});

const clerkSignIn = (target: FastifyInstance, token: string, origin = ORIGIN) =>
  target.inject({
    method: 'POST',
    url: '/api/staff/sign-in/clerk',
    headers: { origin, authorization: `Bearer ${token}` },
  });

async function entraRoundTrip(email: string, tamper = false, target = app) {
  const start = await target.inject({ url: '/api/staff/sign-in/entra' });
  const location = new URL(String(start.headers.location));
  mock.grant(
    'code-1',
    { sub: 's', oid: 'o1', tid: 't1', preferred_username: email, nonce: location.searchParams.get('nonce') },
    location.searchParams.get('code_challenge') ?? '',
  );
  const state = tamper ? 'forged' : location.searchParams.get('state');
  return target.inject({
    url: `/api/staff/entra/callback?code=code-1&state=${state}`,
    cookies: Object.fromEntries(start.cookies.map((cookie) => [cookie.name, cookie.value])),
  });
}

describe('staff sign-in routes', () => {
  test('signs a registered coordinator in with Clerk and sets a protected cookie', async () => {
    const response = await clerkSignIn(app, 'good');

    const cookie = response.cookies.find((entry) => entry.name === SESSION_COOKIE);
    expect(response.statusCode).toBe(200);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 4 * 60 * 60 });
    const stored = await db.session.findFirstOrThrow();
    expect(stored.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(4 * 60 * 60 * 1000);
    const me = await app.inject({ url: '/api/me', cookies: { [SESSION_COOKIE]: cookie?.value ?? '' } });
    expect(me.json().data).toMatchObject({ type: 'staff', roles: ['coordinator'] });
  });

  test('refuses a bad token and a foreign origin without creating a session', async () => {
    expect((await clerkSignIn(app, 'bad')).statusCode).toBe(401);
    expect((await clerkSignIn(app, 'good', 'https://evil.example')).statusCode).toBe(403);
    expect(await db.session.count()).toBe(0);
  });

  test('limits repeated sign-in attempts from one address', async () => {
    const limited = buildApp({ config, db, routes: staffRoutes({ config, db, clerk, entra: null }) });
    for (let attempt = 0; attempt < 60; attempt += 1) await clerkSignIn(limited, 'bad');

    expect((await clerkSignIn(limited, 'good')).statusCode).toBe(429);
    await limited.close();
  });

  test('does not count successful sign-ins against the address', async () => {
    const fresh = newApp();
    for (let attempt = 0; attempt < 60; attempt += 1) await clerkSignIn(fresh, 'good');

    expect((await clerkSignIn(fresh, 'good')).statusCode).toBe(200);
    await fresh.close();
  });

  // Another website can make a browser request this address, but cannot know the sign-in's state value.
  test('ignores callbacks that do not belong to a sign-in this browser started', async () => {
    const fresh = newApp();
    for (let attempt = 0; attempt < 61; attempt += 1) await fresh.inject({ url: '/api/staff/entra/callback' });

    const response = await entraRoundTrip('co@mavericks.test', false, fresh);

    expect(response.headers.location).toBe(`${ORIGIN}/staff`);
    await fresh.close();
  });

  test('completes the Entra flow and returns to the web application', async () => {
    const response = await entraRoundTrip('co@mavericks.test');

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe(`${ORIGIN}/staff`);
    expect(await db.session.count()).toBe(1);
  });

  test('sends refused and forged Entra sign-ins back with a reason and no session', async () => {
    const stranger = await entraRoundTrip('stranger@mavericks.test');
    const forged = await entraRoundTrip('co@mavericks.test', true);
    const noCookie = await app.inject({ url: '/api/staff/entra/callback?code=x&state=y' });

    expect(stranger.headers.location).toBe(`${ORIGIN}/staff/sign-in?error=no_access`);
    expect(forged.headers.location).toBe(`${ORIGIN}/staff/sign-in?error=sign_in_failed`);
    expect(noCookie.headers.location).toBe(`${ORIGIN}/staff/sign-in?error=sign_in_failed`);
    expect(await db.session.count()).toBe(0);
  });

  test('reports an unconfigured provider as unavailable, with no password fallback', async () => {
    expect((await clerkSignIn(bare, 'good')).statusCode).toBe(503);
    expect((await bare.inject({ url: '/api/staff/sign-in/entra' })).statusCode).toBe(503);
  });
});
