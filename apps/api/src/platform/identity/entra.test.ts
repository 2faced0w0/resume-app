import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { MOCK_CLIENT_ID, type MockOidc, startMockOidc } from '../../../test/mock-oidc.ts';
import { createEntraProvider, type EntraProvider } from './entra.ts';

const REDIRECT = 'http://localhost:5180/api/staff/entra/callback';
let mock: MockOidc;
let provider: EntraProvider;

beforeAll(async () => {
  mock = await startMockOidc();
  provider = createEntraProvider(
    { issuer: mock.issuer, tenantId: 'tenant-1', clientId: MOCK_CLIENT_ID, clientSecret: 'test-only', redirectUri: REDIRECT },
    { allowInsecureIssuer: true },
  );
});
afterAll(() => mock.close());

const claims = { sub: 's1', oid: 'object-1', tid: 'tenant-1', preferred_username: 'co@mavericks.test' };

async function signInAs(overrides: Record<string, unknown> = {}, stateOverride?: string) {
  const { url, checks } = await provider.start();
  mock.grant('code-1', { ...claims, nonce: checks.nonce, ...overrides }, url.searchParams.get('code_challenge') ?? '');
  const callback = new URL(`${REDIRECT}?code=code-1&state=${stateOverride ?? checks.state}`);
  return provider.complete(callback, checks);
}

describe('Entra ID adapter', () => {
  test('starts an authorization code flow with PKCE, state and nonce', async () => {
    const { url, checks } = await provider.start();

    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe(checks.state);
    expect(url.searchParams.get('nonce')).toBe(checks.nonce);
  });

  test('returns a tenant-qualified identity', async () => {
    expect(await signInAs()).toEqual({ subject: 'entra:tenant-1:object-1', email: 'co@mavericks.test' });
  });

  // The "email" claim can be edited by anyone who manages a directory account.
  test('identifies the person by their sign-in name, not the editable email claim', async () => {
    const identity = await signInAs({ email: 'admin@mavericks.test' });

    expect(identity.email).toBe('co@mavericks.test');
  });

  test('rejects a token that carries only the editable email claim', async () => {
    const attempt = signInAs({ preferred_username: undefined, email: 'co@mavericks.test' });

    await expect(attempt).rejects.toMatchObject({ code: 'sign_in_failed' });
  });

  test.each([
    ['another tenant', { tid: 'tenant-2' }],
    ['a guest from another identity provider', { idp: 'https://sts.windows.net/tenant-2/' }],
    ['an account marked as a guest', { acct: 1 }],
  ])('rejects %s', async (_label, claims) => {
    await expect(signInAs(claims)).rejects.toMatchObject({ code: 'sign_in_failed' });
  });

  test('rejects a wrong state', async () => {
    await expect(signInAs({}, 'forged')).rejects.toMatchObject({ code: 'sign_in_failed' });
  });

  test('rejects a wrong nonce', async () => {
    await expect(signInAs({ nonce: 'replayed' })).rejects.toMatchObject({ code: 'sign_in_failed' });
  });

  test('rejects a token without a tenant or object id', async () => {
    await expect(signInAs({ oid: undefined })).rejects.toMatchObject({ code: 'sign_in_failed' });
  });

  test('says clearly when the provider cannot be reached', async () => {
    const down = createEntraProvider(
      { issuer: 'http://127.0.0.1:1', tenantId: 'tenant-1', clientId: 'x', clientSecret: 'x', redirectUri: REDIRECT },
      { allowInsecureIssuer: true },
    );

    await expect(down.start()).rejects.toMatchObject({ status: 503, code: 'sign_in_unavailable' });
  });
});
