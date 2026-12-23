import { draftSchema } from '@mavericks/shared';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Access } from '../../platform/app.ts';
import { AppError, ok } from '../../platform/errors.ts';
import * as profiles from './profile-service.ts';

/** A profile is a few kilobytes of text. Anything much larger is not one. */
const BODY_LIMIT = 64 * 1024;

const revision = z.number().int().positive();
const saveBody = z.strictObject({ revision, content: draftSchema });
const submitBody = z.strictObject({ revision });
const versionParams = z.object({ version: z.coerce.number().int().positive() });

/** Route setting for anything a candidate may do only to their own profile. */
export const own = {
  config: {
    access: {
      action: 'profile.own',
      resource: (request: FastifyRequest) => (request.actor ? { ownerId: request.actor.userId } : {}),
    } satisfies Access,
  },
};

export function candidateId(request: FastifyRequest): string {
  if (!request.actor) throw new AppError(401, 'sign_in_required', 'Please sign in');
  return request.actor.userId;
}

/** A candidate's own profile. Every route is limited to the signed-in candidate; no id is ever taken from the request. */
export function profileRoutes(db: PrismaClient) {
  return (app: FastifyInstance): void => {
    app.get('/api/profile', own, async (request) => ok(await profiles.getProfile(db, candidateId(request))));

    app.put('/api/profile/draft', { ...own, bodyLimit: BODY_LIMIT }, async (request) => {
      const body = saveBody.parse(request.body);
      return ok(await profiles.saveDraft(db, candidateId(request), body.revision, body.content));
    });

    app.post('/api/profile/submit', { ...own, bodyLimit: BODY_LIMIT }, async (request) => {
      const body = submitBody.parse(request.body);
      return ok(await profiles.submitProfile(db, candidateId(request), body.revision));
    });

    app.get('/api/profile/versions', own, async (request) => ok(await profiles.listVersions(db, candidateId(request))));

    app.get('/api/profile/versions/:version', own, async (request) => {
      const { version } = versionParams.parse(request.params);
      return ok(await profiles.getVersion(db, candidateId(request), version));
    });
  };
}
