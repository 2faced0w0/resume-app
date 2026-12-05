import { describe, expect, test } from 'vitest';
import { loadConfig } from './config.ts';

const base = {
  APP_MODE: 'local',
  API_PORT: '3100',
  WEB_ORIGIN: 'http://localhost:5180',
  DATABASE_URL: 'postgresql://u:p@localhost:5442/db',
  SMTP_URL: 'smtp://localhost:1035',
  MAIL_FROM: 'app@mavericks.test',
  STAFF_IDENTITY: 'clerk',
};

describe('loadConfig', () => {
  test('returns typed settings for a complete local environment', () => {
    const config = loadConfig(base);

    expect(config.port).toBe(3100);
    expect(config.staffIdentity).toBe('clerk');
    expect(config.secureCookies).toBe(false);
  });

  test('names every missing variable', () => {
    expect(() => loadConfig({ APP_MODE: 'local' })).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ APP_MODE: 'local' })).toThrow(/SMTP_URL/);
  });

  test('refuses Clerk outside local development', () => {
    expect(() => loadConfig({ ...base, APP_MODE: 'hosted' })).toThrow(/Clerk.*local/i);
  });

  const TENANT = '11111111-2222-4333-8444-555555555555';
  const entra = {
    ENTRA_ISSUER: `https://login.microsoftonline.com/${TENANT}/v2.0`,
    ENTRA_TENANT_ID: TENANT,
    ENTRA_CLIENT_ID: 'client',
    ENTRA_CLIENT_SECRET: 'test-only',
    ENTRA_REDIRECT_URI: 'https://resume.mavericks.test/api/staff/entra/callback',
  };

  test('uses secure cookies when hosted', () => {
    const config = loadConfig({
      ...base,
      ...entra,
      WEB_ORIGIN: 'https://resume.mavericks.test',
      APP_MODE: 'hosted',
      STAFF_IDENTITY: 'entra',
      TRUSTED_PROXY: '127.0.0.1',
    });

    expect(config.secureCookies).toBe(true);
    expect(config.entra?.clientId).toBe('client');
  });

  test.each(['WEB_ORIGIN', 'ENTRA_REDIRECT_URI'])('requires HTTPS for %s when hosted', (name) => {
    const hosted = { ...base, ...entra, WEB_ORIGIN: 'https://resume.mavericks.test', APP_MODE: 'hosted', STAFF_IDENTITY: 'entra' };

    expect(() => loadConfig({ ...hosted, [name]: 'http://resume.mavericks.test' })).toThrow(new RegExp(name));
  });

  const hosted = {
    ...base,
    ...entra,
    APP_MODE: 'hosted',
    STAFF_IDENTITY: 'entra',
    WEB_ORIGIN: 'https://resume.mavericks.test',
    TRUSTED_PROXY: '127.0.0.1',
  };

  test('requires the proxy to be named when hosted, so limits apply to the real caller', () => {
    expect(() => loadConfig({ ...hosted, TRUSTED_PROXY: '' })).toThrow(/TRUSTED_PROXY/);
    expect(loadConfig({ ...hosted, TRUSTED_PROXY: '127.0.0.1, 10.0.0.0/8' }).trustedProxy).toEqual([
      '127.0.0.1',
      '10.0.0.0/8',
    ]);
    expect(loadConfig(base).trustedProxy).toBeNull();
  });

  test.each(['true', '*', '0.0.0.0/0', 'proxy.local'])('refuses %s as a trusted proxy', (value) => {
    expect(() => loadConfig({ ...hosted, TRUSTED_PROXY: value })).toThrow(/TRUSTED_PROXY/);
  });

  test('requires every Entra setting when Entra is selected', () => {
    expect(() => loadConfig({ ...base, STAFF_IDENTITY: 'entra' })).toThrow(/ENTRA_ISSUER/);
  });

  test.each(['common', 'organizations', 'consumers', '99999999-2222-4333-8444-555555555555'])(
    'refuses an Entra issuer for "%s" instead of the named tenant',
    (segment) => {
      const issuer = `https://login.microsoftonline.com/${segment}/v2.0`;

      expect(() => loadConfig({ ...base, ...entra, STAFF_IDENTITY: 'entra', ENTRA_ISSUER: issuer })).toThrow(
        /ENTRA_ISSUER/,
      );
    },
  );

  test('refuses an Entra issuer without HTTPS', () => {
    expect(() =>
      loadConfig({ ...base, ...entra, STAFF_IDENTITY: 'entra', ENTRA_ISSUER: 'http://idp.example' }),
    ).toThrow(/ENTRA_ISSUER/);
  });

  test('offers Clerk only when both keys are present', () => {
    expect(loadConfig(base).clerk).toBeNull();
    expect(loadConfig({ ...base, CLERK_SECRET_KEY: 's', CLERK_PUBLISHABLE_KEY: 'p' }).clerk).toEqual({
      secretKey: 's',
      publishableKey: 'p',
    });
  });

  test('does not echo secret values in errors', () => {
    const attempt = () => loadConfig({ ...base, API_PORT: 'abc' });

    expect(attempt).toThrow(/API_PORT/);
    expect(attempt).not.toThrow(/postgresql:\/\//);
  });
});
