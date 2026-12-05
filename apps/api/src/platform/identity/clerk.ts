import { createClerkClient, verifyToken } from '@clerk/backend';
import type { StaffIdentity } from '../../modules/auth/staff-sign-in.ts';
import { AppError } from '../errors.ts';

export interface ClerkGateway {
  verify(token: string): Promise<{ sub: string }>;
  getUser(id: string): Promise<{
    primaryEmailAddressId: string | null;
    emailAddresses: { id: string; emailAddress: string; verification: { status: string | null } | null }[];
  }>;
}

export function clerkGateway(secretKey: string, webOrigin: string): ClerkGateway {
  const client = createClerkClient({ secretKey });
  return {
    verify: (token) => verifyToken(token, { secretKey, authorizedParties: [webOrigin] }),
    getUser: (id) => client.users.getUser(id),
  };
}

const failed = () => new AppError(401, 'sign_in_failed', 'Sign-in could not be verified. Please try again.');

export function createClerkVerifier(gateway: ClerkGateway): (token: string) => Promise<StaffIdentity> {
  return async (token) => {
    const claims = await gateway.verify(token).catch(() => {
      throw failed();
    });
    const user = await gateway.getUser(claims.sub);
    const primary = user.emailAddresses.find((entry) => entry.id === user.primaryEmailAddressId);
    if (!primary || primary.verification?.status !== 'verified') throw failed();
    return { subject: `clerk:${claims.sub}`, email: primary.emailAddress };
  };
}
