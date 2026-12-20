import type { StaffRole } from '@mavericks/shared';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { registerStaff } from '../src/modules/users/register-staff.ts';
import { SESSION_COOKIE } from '../src/platform/app.ts';
import { loadConfig } from '../src/platform/config.ts';
import type { Mail, Mailer } from '../src/platform/email.ts';
import { createSession } from '../src/platform/sessions.ts';

export const ORIGIN = 'http://localhost:5180';

export const testConfig = loadConfig({
  APP_MODE: 'local',
  API_PORT: '3100',
  WEB_ORIGIN: ORIGIN,
  DATABASE_URL: 'postgresql://unused',
  SMTP_URL: 'smtp://localhost:1035',
  MAIL_FROM: 'app@mavericks.test',
  STAFF_IDENTITY: 'clerk',
});

export function memoryMailer() {
  const sent: Mail[] = [];
  const state = { failing: false };
  const mailer: Mailer = {
    async send(mail) {
      if (state.failing) throw new Error('mail server down');
      sent.push(mail);
    },
  };
  return { mailer, sent, state };
}

/** The token is carried in the URL fragment, so it never reaches a server log. */
export function tokenFrom(mail: Mail | undefined): string {
  const token = mail?.text.match(/#token=([\w-]+)/)?.[1];
  if (!token) throw new Error('No link in the mail');
  return token;
}

export async function staffCaller(
  app: FastifyInstance,
  db: PrismaClient,
  role: StaffRole,
  email = `${role}@mavericks.test`,
) {
  const user = await registerStaff(db, { email, name: role, role, actorId: null });
  return { user, call: await callerFor(app, db, user.id) };
}

export async function callerFor(app: FastifyInstance, db: PrismaClient, userId: string) {
  const session = await createSession(db, userId);
  return (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload ? { payload } : {}),
      cookies: { [SESSION_COOKIE]: session.token },
      headers: { origin: ORIGIN, 'x-csrf-token': session.csrfToken },
    });
}

export const anonymous = (app: FastifyInstance, url: string, payload: object) =>
  app.inject({ method: 'POST', url, payload, headers: { origin: ORIGIN } });
