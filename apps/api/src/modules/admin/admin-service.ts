import type { StaffRole } from '@mavericks/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { AppError } from '../../platform/errors.ts';
import { revokeUserSessions } from '../../platform/sessions.ts';
import { recordAudit } from '../audit/audit.ts';

const notFound = () => new AppError(404, 'not_found', 'Not found');

export async function listStaff(db: PrismaClient) {
  const users = await db.user.findMany({
    where: { type: 'staff' },
    orderBy: { email: 'asc' },
    select: { id: true, email: true, name: true, status: true, roles: { select: { role: true } } },
  });
  return users.map((user) => ({ ...user, roles: user.roles.map((entry) => entry.role) }));
}

export const listBatches = (db: PrismaClient) =>
  db.batch.findMany({ orderBy: { code: 'asc' }, include: { coordinators: { select: { userId: true } } } });

export async function createBatch(db: PrismaClient, actorId: string, input: { code: string; name: string }) {
  try {
    const batch = await db.batch.create({ data: input });
    await recordAudit(db, { actorId, action: 'batch.created', target: `batch:${batch.id}` });
    return batch;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'batch_exists', 'A batch with this code already exists');
    }
    throw error;
  }
}

export async function assignCoordinator(db: PrismaClient, actorId: string, batchId: string, userId: string) {
  // The role is checked and the assignment written together, so that a removal cannot slip between.
  await guarded(db, async (tx) => {
    if (!(await tx.batch.findUnique({ where: { id: batchId } }))) throw notFound();
    const role = await tx.roleAssignment.findUnique({ where: { userId_role: { userId, role: 'coordinator' } } });
    if (!role) throw new AppError(409, 'not_a_coordinator', 'Give this person the coordinator role first');
    const key = { batchId, userId };
    await tx.batchCoordinator.upsert({ where: { batchId_userId: key }, create: key, update: {} });
    await recordAudit(tx, { actorId, action: 'batch.coordinator_assigned', target: `batch:${batchId}:user:${userId}` });
  });
}

export async function removeCoordinator(db: PrismaClient, actorId: string, batchId: string, userId: string) {
  const removed = await db.batchCoordinator.deleteMany({ where: { batchId, userId } });
  if (removed.count === 0) throw notFound();
  await recordAudit(db, { actorId, action: 'batch.coordinator_removed', target: `batch:${batchId}:user:${userId}` });
}

async function assertAnotherAdmin(db: Prisma.TransactionClient, userId: string) {
  const isAdmin = await db.roleAssignment.findUnique({ where: { userId_role: { userId, role: 'admin' } } });
  if (!isAdmin) return;
  const others = await db.roleAssignment.count({
    where: { role: 'admin', userId: { not: userId }, user: { status: 'active' } },
  });
  if (others === 0) throw new AppError(409, 'last_admin', 'At least one active Training Manager is required');
}

/** Serializable, so two admins cannot remove each other at the same moment. */
const guarded = <T>(db: PrismaClient, work: (tx: Prisma.TransactionClient) => Promise<T>) =>
  db.$transaction(work, { isolationLevel: 'Serializable' });

export async function removeRole(db: PrismaClient, actorId: string, userId: string, role: StaffRole) {
  await guarded(db, async (tx) => {
    if (role === 'admin') await assertAnotherAdmin(tx, userId);
    const removed = await tx.roleAssignment.deleteMany({ where: { userId, role } });
    if (removed.count === 0) throw notFound();
    if (role === 'coordinator') await tx.batchCoordinator.deleteMany({ where: { userId } });
    await recordAudit(tx, { actorId, action: 'staff.role_removed', target: `user:${userId}:${role}` });
  });
}

export async function disableUser(db: PrismaClient, actorId: string, userId: string) {
  await guarded(db, async (tx) => {
    if (!(await tx.user.findUnique({ where: { id: userId } }))) throw notFound();
    await assertAnotherAdmin(tx, userId);
    await tx.user.update({ where: { id: userId }, data: { status: 'disabled' } });
    await recordAudit(tx, { actorId, action: 'user.disabled', target: `user:${userId}` });
  });
  await revokeUserSessions(db, userId);
}

export async function enableUser(db: PrismaClient, actorId: string, userId: string) {
  const changed = await db.user.updateMany({ where: { id: userId }, data: { status: 'active' } });
  if (changed.count === 0) throw notFound();
  await recordAudit(db, { actorId, action: 'user.enabled', target: `user:${userId}` });
}
