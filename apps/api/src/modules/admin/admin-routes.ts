import { STAFF_ROLES } from '@mavericks/shared';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Access } from '../../platform/app.ts';
import { AppError, ok } from '../../platform/errors.ts';
import type { Action } from '../../platform/policy.ts';
import { listAudit } from '../audit/audit.ts';
import { registerStaff } from '../users/register-staff.ts';
import * as admin from './admin-service.ts';

const id = z.uuid();
const userParams = z.object({ userId: id });
const roleParams = z.object({ userId: id, role: z.enum(STAFF_ROLES) });
const coordinatorParams = z.object({ batchId: id, userId: id });
const staffBody = z.object({ email: z.string(), name: z.string(), role: z.enum(STAFF_ROLES) });
const batchBody = z.object({ code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(120) });
const auditQuery = z.object({ limit: z.coerce.number().int().positive().default(50) });

const requires = (action: Action) => ({ config: { access: { action } satisfies Access } });

function actorId(request: FastifyRequest): string {
  if (!request.actor) throw new AppError(401, 'sign_in_required', 'Please sign in');
  return request.actor.userId;
}

function staffAndRoleRoutes(app: FastifyInstance, db: PrismaClient) {
  const roles = requires('roles.manage');
  app.get('/api/admin/staff', roles, async () => ok(await admin.listStaff(db)));
  app.post('/api/admin/staff', roles, async (request) => {
    const user = await registerStaff(db, { ...staffBody.parse(request.body), actorId: actorId(request) });
    return ok({ id: user.id });
  });
  app.delete('/api/admin/staff/:userId/roles/:role', roles, async (request) => {
    const { userId, role } = roleParams.parse(request.params);
    await admin.removeRole(db, actorId(request), userId, role);
    return ok({ removed: true });
  });

  const users = requires('users.disable');
  app.post('/api/admin/users/:userId/disable', users, async (request) => {
    await admin.disableUser(db, actorId(request), userParams.parse(request.params).userId);
    return ok({ status: 'disabled' });
  });
  app.post('/api/admin/users/:userId/enable', users, async (request) => {
    await admin.enableUser(db, actorId(request), userParams.parse(request.params).userId);
    return ok({ status: 'active' });
  });
}

function batchRoutes(app: FastifyInstance, db: PrismaClient) {
  const batches = requires('batches.manage');
  app.get('/api/admin/batches', batches, async () => ok(await admin.listBatches(db)));
  app.post('/api/admin/batches', batches, async (request) =>
    ok(await admin.createBatch(db, actorId(request), batchBody.parse(request.body))),
  );
  app.put('/api/admin/batches/:batchId/coordinators/:userId', batches, async (request) => {
    const { batchId, userId } = coordinatorParams.parse(request.params);
    await admin.assignCoordinator(db, actorId(request), batchId, userId);
    return ok({ assigned: true });
  });
  app.delete('/api/admin/batches/:batchId/coordinators/:userId', batches, async (request) => {
    const { batchId, userId } = coordinatorParams.parse(request.params);
    await admin.removeCoordinator(db, actorId(request), batchId, userId);
    return ok({ removed: true });
  });
}

export function adminRoutes(db: PrismaClient) {
  return (app: FastifyInstance): void => {
    staffAndRoleRoutes(app, db);
    batchRoutes(app, db);
    app.get('/api/admin/audit', requires('audit.view'), async (request) => {
      const events = await listAudit(db, auditQuery.parse(request.query).limit);
      return ok(events.map((event) => ({ ...event, id: event.id.toString() })));
    });
  };
}
