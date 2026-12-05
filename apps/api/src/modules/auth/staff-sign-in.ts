import type { PrismaClient, User } from '@prisma/client';
import { AppError } from '../../platform/errors.ts';
import { recordAudit } from '../audit/audit.ts';

export interface StaffIdentity {
  /** Provider-qualified and stable, for example "entra:<tenant>:<object id>". */
  subject: string;
  /** Verified by the identity provider. */
  email: string;
}

const NO_ACCESS = 'You do not have access. Ask a Training Manager to register you and assign a role.';

async function findStaff(db: PrismaClient, identity: StaffIdentity) {
  const include = { roles: true } as const;
  const bound = await db.user.findUnique({ where: { identitySubject: identity.subject }, include });
  if (bound) return bound;
  // First sign-in only: an email already bound to another identity is never taken over.
  return db.user.findFirst({
    where: { email: identity.email.trim().toLowerCase(), identitySubject: null },
    include,
  });
}

export async function signInStaff(db: PrismaClient, identity: StaffIdentity): Promise<User> {
  const user = await findStaff(db, identity);
  if (!user || user.type !== 'staff' || user.status !== 'active' || user.roles.length === 0) {
    await recordAudit(db, {
      actorId: null,
      action: 'staff.sign_in_refused',
      target: user ? `user:${user.id}` : 'unregistered',
    });
    throw new AppError(403, 'no_access', NO_ACCESS);
  }
  if (!user.identitySubject) {
    await db.user.update({ where: { id: user.id }, data: { identitySubject: identity.subject } });
  }
  await recordAudit(db, { actorId: user.id, action: 'staff.signed_in', target: `user:${user.id}` });
  return user;
}
