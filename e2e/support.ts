import { randomBytes } from 'node:crypto';
import { type Browser, expect, type Page, test as base } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { assignCoordinator, createBatch } from '../apps/api/src/modules/admin/admin-service.ts';
import { registerStaff } from '../apps/api/src/modules/users/register-staff.ts';
import { SESSION_COOKIE } from '../apps/api/src/platform/app.ts';
import { createSession } from '../apps/api/src/platform/sessions.ts';
import { E2E_DATABASE_URL, MAILPIT_URL, WEB_ORIGIN } from './environment.ts';

export interface World {
  admin: { id: string };
  batch: { id: string; code: string };
  coordinator: { id: string; email: string };
  candidate: { id: string; name: string; email: string; password: string };
}

const unique = () => randomBytes(4).toString('hex');

/** A fresh batch, coordinator and not-yet-invited candidate for each journey. */
async function createWorld(db: PrismaClient): Promise<World> {
  const key = unique();
  const admin = await registerStaff(db, {
    email: `admin-${key}@mavericks.test`,
    name: 'Journey Admin',
    role: 'admin',
    actorId: null,
  });
  const coordinator = await registerStaff(db, {
    email: `coordinator-${key}@mavericks.test`,
    name: 'Journey Coordinator',
    role: 'coordinator',
    actorId: admin.id,
  });
  const batch = await createBatch(db, admin.id, { code: `E2E-${key}`, name: 'Journey batch' });
  await assignCoordinator(db, admin.id, batch.id, coordinator.id);
  return {
    admin,
    batch,
    coordinator,
    candidate: {
      id: `C-${key}`,
      name: `Asha ${key}`,
      email: `asha-${key}@mavericks.test`,
      password: `Journey ${unique()} ${unique()}`,
    },
  };
}

export const test = base.extend<{ db: PrismaClient; world: World }>({
  // Playwright requires the destructuring pattern even when no other fixture is needed.
  // eslint-disable-next-line no-empty-pattern
  db: async ({}, use) => {
    const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
    await use(db);
    await db.$disconnect();
  },
  world: async ({ db }, use) => use(await createWorld(db)),
});

/**
 * Opens a browser already signed in as a staff member. The identity provider step is skipped:
 * it belongs to Clerk or Entra, and is covered by the API tests against stand-ins.
 */
export async function staffPage(browser: Browser, db: PrismaClient, userId: string): Promise<Page> {
  const session = await createSession(db, userId);
  const context = await browser.newContext({ baseURL: WEB_ORIGIN });
  await context.addCookies([
    { name: SESSION_COOKIE, value: session.token, url: WEB_ORIGIN, httpOnly: true, sameSite: 'Lax' },
  ]);
  return context.newPage();
}

async function mailTexts(address: string): Promise<{ subject: string; text: string }[]> {
  const query = encodeURIComponent(`to:"${address}"`);
  const search = (await (await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`)).json()) as {
    messages: { ID: string }[];
  };
  return Promise.all(
    search.messages.map(async ({ ID }) => {
      const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${ID}`)).json()) as {
        Subject: string;
        Text: string;
      };
      return { subject: message.Subject, text: message.Text };
    }),
  );
}

export async function waitForMail(address: string, subject: RegExp): Promise<string> {
  let found: string | undefined;
  await expect
    .poll(async () => (found = (await mailTexts(address)).find((mail) => subject.test(mail.subject))?.text))
    .toBeDefined();
  return found ?? '';
}

export function linkIn(text: string): string {
  const link = text.match(/https?:\/\/\S+#token=[\w-]+/)?.[0];
  if (!link) throw new Error('No link in the mail');
  return link;
}

/** The coordinator invites the candidate through the screen; returns the emailed link. */
export async function inviteThroughScreen(browser: Browser, db: PrismaClient, world: World): Promise<string> {
  const page = await staffPage(browser, db, world.coordinator.id);
  await page.goto('/staff');
  const form = page.getByRole('region', { name: 'Invite one candidate' });
  await form.getByLabel('Candidate ID').fill(world.candidate.id);
  await form.getByLabel('Full name').fill(world.candidate.name);
  await form.getByLabel('Email').fill(world.candidate.email);
  await form.getByRole('button', { name: 'Send invitation' }).click();
  await expect(form.getByText(`Invitation sent to ${world.candidate.email}.`)).toBeVisible();
  await expect(page.getByRole('table')).toContainText(world.candidate.email);
  await page.context().close();
  return linkIn(await waitForMail(world.candidate.email, /invitation/i));
}

export async function acceptAndSetPassword(page: Page, link: string, password: string): Promise<void> {
  await page.goto(link);
  await page.getByRole('checkbox', { name: /Personal Information Consent Notice/ }).check();
  await page.getByRole('checkbox', { name: /Non-Disclosure and Confidentiality Agreement/ }).check();
  await page.getByRole('button', { name: 'Accept NDA & Continue' }).click();
  await page.getByLabel('New password').fill(password);
  await page.getByLabel('Repeat the password').fill(password);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Your account is ready' })).toBeVisible();
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export { expect };
