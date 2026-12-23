import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { recordAudit } from '../audit/audit.ts';
import { candidateId, own } from '../profile/profile-routes.ts';
import { getVersion } from '../profile/profile-service.ts';
import { resumeDocx } from './resume-docx.ts';
import { type PrintJob, resumeHtml } from './resume-html.ts';

export type PrintPdf = (job: PrintJob) => Promise<Buffer>;

const params = z.object({ version: z.coerce.number().int().positive(), format: z.enum(['docx', 'pdf']) });

const TYPES = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
} as const;

/** Only letters, digits and hyphens reach the header, whatever the name holds. */
const fileStem = (name: string) =>
  name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'candidate';

/** A candidate's download of their own submitted resume. The candidate id is never read from the request. */
export function resumeRoutes(db: PrismaClient, print: PrintPdf) {
  return (app: FastifyInstance): void => {
    app.get('/api/profile/versions/:version/resume.:format', own, async (request, reply) => {
      const { version, format } = params.parse(request.params);
      const userId = candidateId(request);
      const { content } = await getVersion(db, userId, version);
      const file = format === 'docx' ? await resumeDocx(content) : await print(resumeHtml(content));
      await recordAudit(db, { actorId: userId, action: 'resume.downloaded', target: `user:${userId}:v${version}:${format}` });
      return reply
        .type(TYPES[format])
        .header('cache-control', 'no-store')
        .header('content-disposition', `attachment; filename="${fileStem(content.header.name)}-resume-v${version}.${format}"`)
        .send(file);
    });
  };
}
