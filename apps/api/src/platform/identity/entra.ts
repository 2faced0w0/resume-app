import * as oidc from 'openid-client';
import { z } from 'zod';
import type { StaffIdentity } from '../../modules/auth/staff-sign-in.ts';
import { AppError } from '../errors.ts';

export interface EntraSettings {
  issuer: string;
  /** The one directory whose members may sign in. */
  tenantId: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export const entraChecksSchema = z.object({ state: z.string(), nonce: z.string(), verifier: z.string() });
export type EntraChecks = z.infer<typeof entraChecksSchema>;

export interface EntraProvider {
  start(): Promise<{ url: URL; checks: EntraChecks }>;
  complete(callbackUrl: URL, checks: EntraChecks): Promise<StaffIdentity>;
}

const claimsSchema = z.object({
  tid: z.string().min(1),
  oid: z.string().min(1),
  preferred_username: z.string(),
  iss: z.string(),
  idp: z.string().optional(),
  acct: z.number().optional(),
});

/** A guest is vouched for by some other directory, which also controls their sign-in name. */
const isGuest = (claims: z.infer<typeof claimsSchema>) =>
  claims.acct === 1 || (claims.idp !== undefined && claims.idp !== claims.iss);

const failed = () => new AppError(401, 'sign_in_failed', 'Sign-in could not be verified. Please try again.');

export function createEntraProvider(
  settings: EntraSettings,
  options: { allowInsecureIssuer?: boolean } = {},
): EntraProvider {
  let discovered: Promise<oidc.Configuration> | null = null;

  // Discovery happens on first use, so the application still starts while the provider is down.
  const discover = () => {
    discovered ??= oidc
      .discovery(new URL(settings.issuer), settings.clientId, settings.clientSecret, undefined, {
        execute: options.allowInsecureIssuer ? [oidc.allowInsecureRequests] : [],
      })
      .catch(() => {
        discovered = null;
        throw new AppError(503, 'sign_in_unavailable', 'Corporate sign-in is unavailable. Please try again later.');
      });
    return discovered;
  };

  return {
    async start() {
      const config = await discover();
      const checks = { state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier() };
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: settings.redirectUri,
        scope: 'openid profile email',
        state: checks.state,
        nonce: checks.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(checks.verifier),
        code_challenge_method: 'S256',
      });
      return { url, checks };
    },

    async complete(callbackUrl, checks) {
      const config = await discover();
      try {
        const tokens = await oidc.authorizationCodeGrant(config, callbackUrl, {
          expectedState: checks.state,
          expectedNonce: checks.nonce,
          pkceCodeVerifier: checks.verifier,
          idTokenExpected: true,
        });
        const claims = claimsSchema.parse(tokens.claims());
        if (claims.tid !== settings.tenantId || isGuest(claims)) throw failed();
        // Not the "email" claim: whoever can edit a directory account can set it to a colleague's address.
        const email = z.email().parse(claims.preferred_username);
        return { subject: `entra:${claims.tid}:${claims.oid}`, email };
      } catch {
        throw failed();
      }
    },
  };
}
