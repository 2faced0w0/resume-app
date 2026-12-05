import type { StaffRole } from '@mavericks/shared';
import { STAFF_ROLES } from '@mavericks/shared';
import type { PrismaClient, User } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../platform/errors.ts';
import { recordAudit } from '../audit/audit.ts';

const schema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(1).max(120),
  role: z.enum(STAFF_ROLES),
  actorId: z.uuid().nullable(),
});

export interface RegisterStaffInput {
  email: string;
  name: string;
  role: StaffRole;
  actorId: string | null;
}

export async function registerStaff(db: PrismaClient, input: RegisterStaffInput): Promise<User> {
  const { email, name, role, actorId } = schema.parse(input);

  return db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email } });
    if (existing?.type === 'candidate') {
      throw new AppError(409, 'email_in_use', 'This email belongs to a candidate account');
    }
    const user = existing ?? (await tx.user.create({ data: { email, name, type: 'staff' } }));
    await tx.roleAssignment.upsert({
      where: { userId_role: { userId: user.id, role } },
      create: { userId: user.id, role },
      update: {},
    });
    await recordAudit(tx, { actorId, action: 'staff.role_assigned', target: `user:${user.id}:${role}` });
    return user;
  });
}
