import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, resetDb } from '../test/db.ts';
import { memoryMailer, ORIGIN, testConfig } from '../test/harness.ts';
import { adminRoutes } from './modules/admin/admin-routes.ts';
import { candidateRoutes } from './modules/auth/candidate-routes.ts';
import { staffRoutes } from './modules/auth/staff-routes.ts';
import { invitationRoutes } from './modules/invitations/invitation-routes.ts';
import { publishPlaceholders } from './modules/onboarding/legal.ts';
import { onboardingRoutes } from './modules/onboarding/onboarding-routes.ts';
import { buildApp } from './platform/app.ts';

/** Every feature route that answers without a session. Adding one must be a deliberate edit here. */
const PUBLIC_ROUTES = [
  'GET /api/staff/entra/callback',
  'GET /api/staff/sign-in/entra',
  'GET /api/staff/sign-in/options',
  'POST /api/candidate/forgot-password',
  'POST /api/candidate/reset-password',
  'POST /api/candidate/sign-in',
  'POST /api/onboarding/decision',
  'POST /api/onboarding/password',
  'POST /api/onboarding/state',
  'POST /api/staff/sign-in/clerk',
];

const STRANGER = 'stranger@example.test';
const attempt = {
  email: STRANGER,
  name: 'Stranger',
  password: 'a long enough passphrase',
  token: 'invented-token',
  decision: 'accepted',
  documentIds: [],
  role: 'admin',
};

const db = createTestDb();
const routes: { method: 'GET' | 'POST' | 'PUT' | 'DELETE'; url: string; access: unknown }[] = [];
let app: FastifyInstance;

beforeAll(async () => {
  const { mailer } = memoryMailer();
  const deps = { config: testConfig, db, mailer };
  app = buildApp({
    config: testConfig,
    db,
    routes: (scope) => {
      scope.addHook('onRoute', (route) => {
        for (const method of [route.method].flat()) {
          if (method === 'HEAD') continue;
          routes.push({ method: method as 'GET', url: route.url, access: route.config?.access });
        }
      });
      // A real, verified identity that nobody registered.
      const clerk = async () => ({ subject: 'clerk:stranger', email: STRANGER });
      staffRoutes({ config: testConfig, db, clerk, entra: null })(scope);
      adminRoutes(db)(scope);
      invitationRoutes(deps)(scope);
      onboardingRoutes(deps)(scope);
      candidateRoutes(deps)(scope);
    },
  });
  await app.ready();
});
beforeEach(async () => {
  await resetDb(db);
  await publishPlaceholders(db);
});
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

const open = () => routes.filter((route) => route.access === 'public');
const closed = () => routes.filter((route) => route.access !== 'public');

describe('account creation', () => {
  it('leaves only the expected routes open to people without a session', () => {
    expect(
      open()
        .map((route) => `${route.method} ${route.url}`)
        .sort(),
    ).toEqual(PUBLIC_ROUTES);
  });

  it('creates no account through any open route', async () => {
    for (const { method, url } of open()) {
      await app.inject({
        method,
        url,
        headers: { origin: ORIGIN, authorization: 'Bearer stranger-token' },
        ...(method === 'GET' ? {} : { payload: attempt }),
      });
    }

    expect(await db.user.count()).toBe(0);
  });

  it('refuses every other route to a person without a session', async () => {
    const statuses = await Promise.all(
      closed().map(async ({ method, url }) => {
        const response = await app.inject({
          method,
          url: url.replace(':role', 'admin').replace(/:\w+/g, '00000000-0000-4000-8000-000000000000'),
          headers: { origin: ORIGIN },
          ...(method === 'GET' ? {} : { payload: attempt }),
        });
        return `${method} ${url} ${response.statusCode}`;
      }),
    );

    expect(statuses.length).toBeGreaterThan(10);
    expect(statuses.filter((status) => !status.endsWith(' 401'))).toEqual([]);
  });

  it.each(['/api/sign-up', '/api/register', '/api/candidate/sign-up', '/api/staff', '/api/users'])(
    'has no registration endpoint at %s',
    async (url) => {
      const response = await app.inject({ method: 'POST', url, payload: attempt, headers: { origin: ORIGIN } });

      expect(response.statusCode).toBe(404);
    },
  );
});
