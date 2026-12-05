import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export const MOCK_CLIENT_ID = 'test-client';

export interface MockOidc {
  issuer: string;
  /** Registers what the next code exchange returns, as the provider would after the user signs in. */
  grant(code: string, claims: Record<string, unknown>, challenge: string): void;
  close(): Promise<void>;
}

export async function startMockOidc(): Promise<MockOidc> {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const grants = new Map<string, { claims: Record<string, unknown>; challenge: string }>();
  let issuer = '';

  const server = createServer(async (request, response) => {
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    if (request.url === '/.well-known/openid-configuration') {
      return send(200, {
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        response_types_supported: ['code'],
        subject_types_supported: ['pairwise'],
        id_token_signing_alg_values_supported: ['RS256'],
      });
    }
    if (request.url === '/jwks') return send(200, { keys: [jwk] });
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const form = new URLSearchParams(raw);
    const grant = grants.get(form.get('code') ?? '');
    const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
    if (!grant || grant.challenge !== challenge) return send(400, { error: 'invalid_grant' });
    const idToken = await new SignJWT(grant.claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(issuer)
      .setAudience(MOCK_CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
    return send(200, { access_token: 'mock-access', token_type: 'bearer', id_token: idToken });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    issuer,
    grant: (code, claims, challenge) => void grants.set(code, { claims, challenge }),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
