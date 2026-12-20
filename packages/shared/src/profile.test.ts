import { describe, expect, test } from 'vitest';
import { draftSchema, emptyProfile, PROFILE_LIMITS, type ProfileContent, submitIssues } from './profile.ts';

const complete = (): ProfileContent =>
  draftSchema.parse({
    header: {
      name: 'Asha Rao',
      title: 'Associate Software Engineer',
      location: 'Chennai, India',
      phone: '+91 98765 43210',
      email: 'asha@example.com',
      linkedin: 'linkedin.com/in/asha',
      github: 'github.com/asha',
    },
    summary: 'Graduate engineer trained in cloud and Java.',
    experience: [
      {
        employer: 'ABC Technologies',
        role: 'Intern',
        location: 'Hyderabad',
        start: '2025-01',
        end: '2025-06',
        bullets: ['Built REST APIs.'],
      },
    ],
    projects: [{ name: 'Copilot', technologies: 'Python, RAG', year: '2025', description: 'Grounded answers.' }],
    education: [{ degree: 'B.Tech Computer Science', institution: 'Example Institute', year: '2026' }],
    certifications: [{ name: 'AWS Developer Associate', issuer: 'AWS', year: '2025' }],
    skills: { languages: ['Java', 'Python'] },
  });

describe('profile draft rules', () => {
  test('an empty profile is a valid draft', () => {
    expect(draftSchema.safeParse(emptyProfile()).success).toBe(true);
  });

  test('trims text and gives every entry a source', () => {
    const profile = draftSchema.parse({
      ...emptyProfile(),
      header: { ...emptyProfile().header, name: '  Asha Rao  ' },
      education: [{ degree: 'B.Tech', institution: 'IIT', year: '2026' }],
    });

    expect(profile.header.name).toBe('Asha Rao');
    expect(profile.education[0]?.source).toBe('candidate');
  });

  test.each(['line\nbreak', 'tab\there', 'bell\u0007', 'nul\u0000'])('refuses control characters: %j', (text) => {
    const result = draftSchema.safeParse({ ...emptyProfile(), summary: text });
    expect(result.success).toBe(false);
  });

  test('refuses text longer than the field allows', () => {
    const header = { ...emptyProfile().header, name: 'x'.repeat(PROFILE_LIMITS.name + 1) };
    expect(draftSchema.safeParse({ ...emptyProfile(), header }).success).toBe(false);
    const exact = { ...header, name: 'x'.repeat(PROFILE_LIMITS.name) };
    expect(draftSchema.safeParse({ ...emptyProfile(), header: exact }).success).toBe(true);
  });

  test('refuses fields it does not know, so nothing extra is stored', () => {
    expect(draftSchema.safeParse({ ...emptyProfile(), isAdmin: true }).success).toBe(false);
    const education = [{ degree: 'B.Tech', institution: 'IIT', year: '2026', gpa: 9 }];
    expect(draftSchema.safeParse({ ...emptyProfile(), education }).success).toBe(false);
  });

  test('limits a role to three bullets and 650 characters in all', () => {
    const role = (bullets: string[]) => ({ ...complete().experience[0], bullets });
    const withRole = (bullets: string[]) => draftSchema.safeParse({ ...emptyProfile(), experience: [role(bullets)] });

    expect(withRole(['a', 'b', 'c', 'd']).success).toBe(false);
    expect(withRole(['x'.repeat(200), 'y'.repeat(200), 'z'.repeat(250)]).success).toBe(true);
    expect(withRole(['x'.repeat(250), 'y'.repeat(250), 'z'.repeat(151)]).success).toBe(false);
  });

  test('limits how many entries each section holds', () => {
    const education = Array.from({ length: PROFILE_LIMITS.education + 1 }, () => ({
      degree: 'B',
      institution: 'I',
      year: '2026',
    }));
    expect(draftSchema.safeParse({ ...emptyProfile(), education }).success).toBe(false);
  });

  test('keeps each skill once, whatever its case, and refuses unknown categories', () => {
    const profile = draftSchema.parse({ ...emptyProfile(), skills: { languages: ['Java', 'java', ' JAVA ', 'Python'] } });
    expect(profile.skills.languages).toEqual(['Java', 'Python']);
    expect(draftSchema.safeParse({ ...emptyProfile(), skills: { hobbies: ['chess'] } }).success).toBe(false);
  });

  test('accepts only real year and month formats', () => {
    const education = (year: string) => [{ degree: 'B', institution: 'I', year }];
    const year = (value: string) => draftSchema.safeParse({ ...emptyProfile(), education: education(value) }).success;
    expect(year('2026')).toBe(true);
    expect(year('')).toBe(true);
    expect(year('26')).toBe(false);

    const role = complete().experience[0];
    const start = (value: string) =>
      draftSchema.safeParse({ ...emptyProfile(), experience: [{ ...role, start: value }] }).success;
    expect(start('2025-01')).toBe(true);
    expect(start('2025-13')).toBe(false);
  });
});

describe('what a submitted profile needs', () => {
  test('a complete profile has no issues', () => {
    expect(submitIssues(complete())).toEqual([]);
  });

  test('an empty profile lists what is missing', () => {
    expect(submitIssues(emptyProfile())).toEqual(
      expect.arrayContaining(['header.name', 'header.title', 'header.phone', 'header.email', 'summary', 'education', 'skills']),
    );
  });

  test('links are optional, and links, phone and email are checked', () => {
    const profile = complete();
    const withHeader = (change: object): ProfileContent => ({ ...profile, header: { ...profile.header, ...change } });

    expect(submitIssues(withHeader({ linkedin: '', github: '' }))).toEqual([]);
    expect(submitIssues(withHeader({ linkedin: 'javascript:alert(1)' }))).toContain('header.linkedin');
    expect(submitIssues(withHeader({ github: 'https://github.com/a b' }))).toContain('header.github');
    expect(submitIssues(withHeader({ phone: 'call me' }))).toContain('header.phone');
    expect(submitIssues(withHeader({ email: 'not-an-email' }))).toContain('header.email');
  });

  test('checks the dates and main fields of a role', () => {
    const profile = complete();
    const role = profile.experience[0];
    if (!role) throw new Error('the fixture has a role');
    const withRole = (change: object): ProfileContent => ({ ...profile, experience: [{ ...role, ...change }] });

    expect(submitIssues(withRole({ end: '2024-01' }))).toContain('experience.0.end');
    expect(submitIssues(withRole({ current: true, end: '' }))).toEqual([]);
    expect(submitIssues(withRole({ end: '' }))).toContain('experience.0.end');
    expect(submitIssues(withRole({ employer: '' }))).toContain('experience.0.employer');
  });

  test('an entry that was started needs its main fields', () => {
    const profile = complete();
    const project = { name: '', technologies: '', year: '', description: '', source: 'candidate' as const };
    const certification = { name: '', issuer: '', year: '', source: 'candidate' as const };

    expect(submitIssues({ ...profile, projects: [project] })).toContain('projects.0.name');
    expect(submitIssues({ ...profile, certifications: [certification] })).toContain('certifications.0.name');
  });
});
