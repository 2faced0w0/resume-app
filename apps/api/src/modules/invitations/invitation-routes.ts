import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Access } from '../../platform/app.ts';
import { AppError, ok } from '../../platform/errors.ts';
import type { Action } from '../../platform/policy.ts';
import { MAX_FILE_CHARS, previewImport } from './invitation-import.ts';
import * as invitations from './invitation-service.ts';

const batchParams = z.object({ batchId: z.uuid() });
const candidateParams = z.object({ batchId: z.uuid(), userId: z.uuid() });
const fileBody = z.object({ file: z.string().min(1).max(MAX_FILE_CHARS) });

const inBatch = (action: Action) => ({
  config: {
    access: {
      action,
      resource: (request: FastifyRequest) => ({ batchId: (request.params as { batchId: string }).batchId }),
    } satisfies Access,
  },
});

function actorId(request: FastifyRequest): string {
  if (!request.actor) throw new AppError(401, 'sign_in_required', 'Please sign in');
  return request.actor.userId;
}

async function importCandidates(deps: invitations.InvitationDeps, actor: string, batchId: string, file: string) {
  const rows = await previewImport(deps.db, file);
  let invited = 0;
  let undelivered = 0;
  const skipped = rows.filter((row) => row.errors.length > 0);
  // One at a time, to stay within mail server limits.
  for (const row of rows.filter((entry) => entry.errors.length === 0)) {
    const result = await invitations.inviteCandidate(deps, actor, batchId, row);
    invited += 1;
    if (result.deliveryStatus === 'failed') undelivered += 1;
  }
  return { invited, undelivered, skipped };
}

export function invitationRoutes(deps: invitations.InvitationDeps) {
  return (app: FastifyInstance): void => {
    const invite = inBatch('candidates.invite');
    const base = '/api/batches/:batchId';

    app.get('/api/batches', { config: { access: 'signed-in' } }, async (request) => {
      if (request.actor?.type !== 'staff') throw new AppError(403, 'forbidden', 'Access denied');
      return ok(await invitations.listVisibleBatches(deps.db, request.actor));
    });

    app.get(`${base}/candidates`, inBatch('candidates.view'), async (request) =>
      ok(await invitations.listCandidates(deps.db, batchParams.parse(request.params).batchId)),
    );
    app.post(`${base}/invitations`, invite, async (request) => {
      const { batchId } = batchParams.parse(request.params);
      const input = invitations.candidateSchema.parse(request.body);
      return ok(await invitations.inviteCandidate(deps, actorId(request), batchId, input));
    });
    app.post(`${base}/invitations/preview`, invite, async (request) =>
      ok(await previewImport(deps.db, fileBody.parse(request.body).file)),
    );
    app.post(`${base}/invitations/bulk`, invite, async (request) => {
      const { batchId } = batchParams.parse(request.params);
      return ok(await importCandidates(deps, actorId(request), batchId, fileBody.parse(request.body).file));
    });
    app.post(`${base}/candidates/:userId/resend`, invite, async (request) => {
      const { batchId, userId } = candidateParams.parse(request.params);
      return ok(await invitations.resendInvitation(deps, actorId(request), batchId, userId));
    });
    app.post(`${base}/candidates/:userId/revoke`, invite, async (request) => {
      const { batchId, userId } = candidateParams.parse(request.params);
      await invitations.revokeInvitation(deps.db, actorId(request), batchId, userId);
      return ok({ revoked: true });
    });
  };
}
