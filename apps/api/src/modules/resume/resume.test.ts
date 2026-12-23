import { draftSchema, type ProfileContent } from '@mavericks/shared';
import type { FastifyInstance } from 'fastify';
import JSZip from 'jszip';
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTestDb, resetDb } from '../../../test/db.ts';
import { callerFor, staffCaller, testConfig } from '../../../test/harness.ts';
import { buildApp } from '../../platform/app.ts';
import { currentDocuments, publishDocument, recordDecision } from '../onboarding/legal.ts';
import { resumeDocx } from './resume-docx.ts';
import { resumeHtml } from './resume-html.ts';
import { resumeRoutes } from './resume-routes.ts';

const sample = (): ProfileContent =>
  draftSchema.parse({
    header: {
      name: 'Asha <Rao> & "Co" $1',
      title: 'Associate Software Engineer',
      location: 'Chennai, India',
      phone: '+91 98765 43210',
      email: 'asha@example.com',
    },
    summary: 'Graduate engineer trained in cloud and Java.',
    experience: [{ employer: 'Acme', role: 'Intern', start: '2025-01', current: true, bullets: ['Built $& things', ''] }],
    projects: [{ name: 'Resume App', technologies: 'React, Node', year: '2025', description: 'A builder.' }],
    education: [{ degree: 'B.Tech', institution: 'Example Institute', year: '2026' }],
    certifications: [{ name: 'Cloud Practitioner', issuer: 'AWS', year: '2025' }],
    skills: { languages: ['Java', 'Python'] },
  });

/** The words of a Word file, without its markup. */
async function wordsOf(file: Buffer, part = 'word/document.xml') {
  const zip = await JSZip.loadAsync(file);
  const xml = (await zip.file(part)?.async('string')) ?? '';
  return xml
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

describe('the Word file', () => {
  test('holds the candidate words in the template layout and none of the sample text', async () => {
    const words = await wordsOf(await resumeDocx(sample()));

    expect(words).toContain('ASHA <RAO> & "CO" $1');
    expect(words).toContain('PROFESSIONAL SUMMARY');
    expect(words).toContain('Acme  |  Intern');
    expect(words).toContain('Jan 2025 – Present');
    expect(words).toContain('• Built $& things');
    expect(words).toContain('Languages: Java, Python');
    expect(words).not.toContain('ALEXANDRA');
    expect(words).not.toContain('Recommended limit');
    expect(words).not.toContain('Frameworks:');
  });

  test('keeps the company header and footer and carries no one else as author', async () => {
    const file = await resumeDocx(sample());
    const zip = await JSZip.loadAsync(file);

    expect(zip.file('word/header1.xml')).not.toBeNull();
    expect(await wordsOf(file, 'word/footer1.xml')).toContain('Hexaware Technologies Ltd.');
    const core = await zip.file('docProps/core.xml')?.async('string');
    expect(core).not.toContain('python-docx');
    expect(core).not.toContain('lastModifiedBy');
  });
});

describe('the page sent to the PDF printer', () => {
  test('escapes every value and allows nothing to be fetched or run', () => {
    const page = resumeHtml(sample()).html;

    expect(page).toContain('ASHA &lt;RAO&gt; &amp; &quot;CO&quot; $1');
    expect(page).not.toContain('<Rao>');
    expect(page).toContain("default-src 'none'");
    expect(page).not.toContain('<script');
    expect(page).not.toMatch(/(src|href)="https?:/);
  });
});

describe('downloading a resume', () => {
  const db = createTestDb();
  let app: FastifyInstance;
  let userId = '';
  const printed: string[] = [];

  async function newCandidate(email: string, candidateId: string) {
    const batch = (await db.batch.findFirst()) ?? (await db.batch.create({ data: { code: 'B1', name: 'One' } }));
    const user = await db.user.create({
      data: { email, name: 'Asha', type: 'candidate', enrolment: { create: { batchId: batch.id, candidateId, state: 'ready' } } },
    });
    await recordDecision(db, user.id, await currentDocuments(db), 'accepted');
    return user.id;
  }

  const addVersion = async (id: string, version: number) => {
    await db.profile.create({ data: { userId: id, draft: sample() as object } });
    await db.profileVersion.create({ data: { userId: id, version, content: sample() as object, authorId: id, source: 'candidate' } });
  };

  beforeEach(async () => {
    await resetDb(db);
    printed.length = 0;
    const print = async ({ html }: { html: string }) => {
      printed.push(html);
      return Buffer.from('%PDF-fake');
    };
    app = buildApp({ config: testConfig, db, routes: resumeRoutes(db, print) });
    await publishDocument(db, null, { kind: 'consent', body: 'c' });
    await publishDocument(db, null, { kind: 'nda', body: 'n' });
    userId = await newCandidate('asha@mavericks.test', 'M001');
    await addVersion(userId, 1);
  });
  afterEach(() => app.close());
  afterAll(() => db.$disconnect());

  test.each([
    ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['pdf', 'application/pdf'],
  ])('sends a submitted version as %s, uncached, and records it', async (format, type) => {
    const call = await callerFor(app, db, userId);

    const response = await call('GET', `/api/profile/versions/1/resume.${format}`);

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe(type);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-disposition']).toBe(`attachment; filename="Asha-Rao-Co-1-resume-v1.${format}"`);
    const audit = await db.auditEvent.findFirst({ where: { action: 'resume.downloaded' } });
    expect(audit).toMatchObject({ actorId: userId, target: `user:${userId}:v1:${format}` });
  });

  test('gives only the signed-in candidate their own versions', async () => {
    const other = await newCandidate('ravi@mavericks.test', 'M002');
    await addVersion(other, 2);
    const call = await callerFor(app, db, userId);

    expect((await call('GET', '/api/profile/versions/2/resume.pdf')).statusCode).toBe(404);
    expect((await call('GET', '/api/profile/versions/1/resume.exe')).statusCode).toBe(400);
    expect(printed).toEqual([]);
  });

  test('refuses staff and people who are not signed in', async () => {
    const { call: staff } = await staffCaller(app, db, 'admin');

    expect((await staff('GET', '/api/profile/versions/1/resume.pdf')).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/profile/versions/1/resume.pdf' })).statusCode).toBe(401);
  });
});
