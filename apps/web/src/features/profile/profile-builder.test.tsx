// @vitest-environment jsdom
import { draftSchema, emptyProfile, type ProfileContent } from '@mavericks/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { accessibilityViolations, fakeApi, renderAt } from '../../../test/fake-api.tsx';

const me = {
  data: { type: 'candidate', userId: 'u1', onboardingState: 'profile_in_progress', acceptedCurrentDocuments: true, csrfToken: 'csrf-1' },
};

const complete = (): ProfileContent =>
  draftSchema.parse({
    header: { name: 'Asha Rao', title: 'Associate Engineer', location: 'Chennai', phone: '+91 98765 43210', email: 'asha@example.com' },
    summary: 'Graduate engineer trained in cloud and Java.',
    education: [{ degree: 'B.Tech', institution: 'Example Institute', year: '2026' }],
    skills: { languages: ['Java'] },
  });

const profile = (content: ProfileContent, revision = 1) => ({
  data: { content, revision, submittedVersion: null, hasUnsubmittedChanges: true },
});

const open = (content: ProfileContent, extra: Parameters<typeof fakeApi>[0] = {}) => {
  const api = fakeApi({ 'GET /api/me': me, 'GET /api/profile': profile(content), 'GET /api/profile/versions': { data: [] }, ...extra });
  renderAt('/profile');
  return api;
};

/** The heading shows at once; the form arrives with the data. */
const builder = () => screen.findByLabelText('Full name');

describe('the resume builder', () => {
  test('saves a typed change when the field is left, with the revision it was loaded at', async () => {
    const api = open(emptyProfile(), { 'PUT /api/profile/draft': { data: { revision: 2 } } });
    await builder();

    await userEvent.type(screen.getByLabelText('Full name'), 'Asha Rao');
    await userEvent.tab();

    await waitFor(() => expect(api.sent('PUT', '/api/profile/draft')).toHaveLength(1));
    expect(api.sent('PUT', '/api/profile/draft')[0]?.body).toMatchObject({ revision: 1, content: { header: { name: 'Asha Rao' } } });
    expect(await screen.findByText('All changes are saved.')).toBeTruthy();
  });

  test('lists what is missing and keeps Submit unavailable', async () => {
    open(emptyProfile());
    await builder();

    const checklist = screen.getByRole('region', { name: /before you submit/i });
    expect(within(checklist).getByText('Your name is needed')).toBeTruthy();
    expect(within(checklist).getByText('Add at least one skill')).toBeTruthy();
    expect((screen.getByRole('button', { name: /submit resume/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('submits a complete resume and reports the version', async () => {
    const api = open(complete(), { 'POST /api/profile/submit': { data: { version: 1 } } });
    await builder();

    await userEvent.click(screen.getByRole('button', { name: /submit resume/i }));

    expect(await screen.findByText('Submitted as version 1.')).toBeTruthy();
    expect(api.sent('POST', '/api/profile/submit')[0]?.body).toEqual({ revision: 1 });
  });

  test('warns when the resume no longer fits on one page and blocks Submit', async () => {
    const words = 'word '.repeat(60).trim();
    const role = { employer: 'Firm', role: 'Engineer', start: '2024-01', end: '2024-12', bullets: Array(3).fill(words.slice(0, 216)) };
    const crowded = draftSchema.parse({
      ...complete(),
      summary: words.slice(0, 450),
      experience: [role, role, role],
      projects: Array(4).fill({ name: 'P', technologies: words.slice(0, 100), year: '2025', description: words.slice(0, 250) }),
      certifications: Array(6).fill({ name: words.slice(0, 100), issuer: words.slice(0, 60), year: '2025' }),
    });
    open(crowded);
    await builder();

    expect(screen.getByText('The resume is too long for one page')).toBeTruthy();
    expect((screen.getByRole('button', { name: /submit resume/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('says so, and offers a reload, when the resume was changed in another tab', async () => {
    open(emptyProfile(), {
      'PUT /api/profile/draft': { status: 409, error: { code: 'profile_changed', message: 'changed' } },
    });
    await builder();

    await userEvent.type(screen.getByLabelText('Full name'), 'A');
    await userEvent.tab();

    expect(await screen.findByText(/changed in another window or tab/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /reload the latest version/i })).toBeTruthy();
  });

  test('adds and removes an experience entry', async () => {
    open(emptyProfile());
    await builder();

    await userEvent.click(screen.getByRole('button', { name: /add experience/i }));
    expect(screen.getByLabelText('Employer')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /remove experience 1/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, remove experience 1/i }));

    expect(screen.queryByLabelText('Employer')).toBeNull();
  });

  test('edits every section and saves the tidy result', async () => {
    const api = open(emptyProfile(), { 'PUT /api/profile/draft': { data: { revision: 2 } } });
    await builder();
    const type = (label: string | RegExp, text: string) => userEvent.type(screen.getByLabelText(label), text);

    await type('Summary', 'Hello there');
    await userEvent.click(screen.getByRole('button', { name: /add experience/i }));
    await type('Employer', 'Acme');
    await userEvent.click(screen.getByLabelText(/i still work here/i));
    await userEvent.click(screen.getByRole('button', { name: /add a bullet to experience 1/i }));
    await type('Bullet 1 for experience 1', 'Built things');
    await userEvent.click(screen.getByRole('button', { name: /add a project/i }));
    await type('Project name', 'Resume App');
    await userEvent.click(screen.getByRole('button', { name: /add education/i }));
    await type('Degree', 'B.Tech');
    await userEvent.click(screen.getByRole('button', { name: /add a certification/i }));
    await type('Certification', 'Cloud Practitioner');
    await type('Languages', 'Java, Python, java,');
    await userEvent.tab();

    await waitFor(() => expect(api.sent('PUT', '/api/profile/draft').length).toBeGreaterThan(0));
    const saved = api.sent('PUT', '/api/profile/draft').at(-1)?.body as { content: ProfileContent };
    expect(saved.content).toMatchObject({
      summary: 'Hello there',
      experience: [{ employer: 'Acme', current: true }],
      projects: [{ name: 'Resume App' }],
      education: [{ degree: 'B.Tech' }],
      certifications: [{ name: 'Cloud Practitioner' }],
      skills: { languages: ['Java', 'Python'] },
    });
  });

  test('offers each submitted version as a Word file and a PDF', async () => {
    open(complete(), { 'GET /api/profile/versions': { data: [{ version: 2, createdAt: '2026-12-20T10:00:00Z' }] } });
    await builder();

    const word = await screen.findByRole('link', { name: 'Download Word, version 2' });
    const pdf = screen.getByRole('link', { name: 'Download PDF, version 2' });

    expect(word.getAttribute('href')).toBe('/api/profile/versions/2/resume.docx');
    expect(pdf.getAttribute('href')).toBe('/api/profile/versions/2/resume.pdf');
    expect(pdf.hasAttribute('download')).toBe(true);
  });

  test('has no accessibility violations', async () => {
    open(complete());
    await builder();

    expect(await accessibilityViolations()).toEqual([]);
  });
});
