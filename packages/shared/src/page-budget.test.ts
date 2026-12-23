import { describe, expect, test } from 'vitest';
import { PAGE_BUDGET, pageBudget } from './page-budget.ts';
import { draftSchema, emptyProfile, PROFILE_LIMITS, type ProfileContent } from './profile.ts';

const words = (count: number) => Array.from({ length: count }, (_, i) => `word${i % 10}`).join(' ');
const text = (length: number) => words(Math.ceil(length / 6)).slice(0, length).trim();

/** A well-filled profile like the template's own sample: two roles, projects, education, skills. */
function typical(): ProfileContent {
  return draftSchema.parse({
    header: {
      name: 'Asha Rao',
      title: 'Associate Software Engineer',
      location: 'Chennai, India',
      phone: '+91 98765 43210',
      email: 'asha@example.com',
      linkedin: 'linkedin.com/in/asha',
      github: 'github.com/asha',
    },
    summary: text(350),
    experience: [
      { employer: 'Acme Labs', role: 'Intern', start: '2025-01', end: '2025-06', bullets: [text(150), text(150)] },
      { employer: 'Beta Soft', role: 'Trainee', start: '2024-06', end: '2024-12', bullets: [text(150), text(150)] },
    ],
    projects: [
      { name: 'Resume App', technologies: 'React, Node', year: '2025', description: text(150) },
      { name: 'Chat Service', technologies: 'Go, Redis', year: '2024', description: text(150) },
    ],
    education: [{ degree: 'B.Tech Computer Science', institution: 'Example Institute', year: '2026' }],
    certifications: [{ name: 'Cloud Practitioner', issuer: 'AWS', year: '2025' }],
    skills: { languages: ['Java', 'Python', 'SQL'], frameworks: ['Spring', 'React'], cloudDevops: ['AWS', 'Docker'] },
  });
}

/** Every section filled to its largest allowed size. */
function everythingAtMaximum(): ProfileContent {
  const L = PROFILE_LIMITS;
  const role = () => ({
    employer: text(L.employer), role: text(L.role), start: '2024-01', end: '2024-12',
    bullets: [text(216), text(216), text(216)],
  });
  return draftSchema.parse({
    header: { name: text(L.name), title: text(L.title), location: text(L.location), phone: '+91 98765 43210', email: 'a@b.co' },
    summary: text(L.summary),
    experience: Array.from({ length: L.experience }, role),
    projects: Array.from({ length: L.projects }, () => ({
      name: text(L.projectName), technologies: text(L.technologies), year: '2025', description: text(L.projectDescription),
    })),
    education: Array.from({ length: L.education }, () => ({ degree: text(L.degree), institution: text(L.institution), year: '2026' })),
    certifications: Array.from({ length: L.certifications }, () => ({ name: text(L.certification), issuer: text(L.issuer), year: '2025' })),
    skills: Object.fromEntries(
      ['languages', 'frameworks', 'cloudDevops', 'databases', 'aiData'].map((k) => [k, Array.from({ length: 15 }, (_, i) => `Skill${k}${i}`)]),
    ),
  });
}

describe('pageBudget', () => {
  test('an empty profile uses almost none of the page', () => {
    const result = pageBudget(emptyProfile());

    expect(result.fits).toBe(true);
    expect(result.usedPercent).toBeLessThan(15);
  });

  test('a well-filled typical profile fits with room to spare', () => {
    const result = pageBudget(typical());

    expect(result.fits).toBe(true);
    expect(result.usedPercent).toBeGreaterThan(40);
    expect(result.usedPercent).toBeLessThan(100);
  });

  test('every section at its own maximum cannot fit one page', () => {
    const result = pageBudget(everythingAtMaximum());

    expect(result.fits).toBe(false);
    expect(result.usedPercent).toBeGreaterThan(150);
    expect(result.overflowPoints).toBeGreaterThan(0);
  });

  // Checked in Word: this prints on one page, with little room left.
  test('a fresher with four projects, three degrees and a full internship still fits, mostly full', () => {
    const profile = typical();
    const fresher: ProfileContent = {
      ...profile,
      summary: text(450),
      experience: [{ ...profile.experience[0]!, bullets: [text(210), text(210), text(210)] }],
      projects: Array.from({ length: 4 }, (_, i) => ({ ...profile.projects[0]!, name: `Project ${i}`, description: text(250) })),
      education: Array.from({ length: 3 }, (_, i) => ({ ...profile.education[0]!, degree: `Degree ${i} ${text(80)}` })),
    };

    expect(pageBudget(fresher).fits).toBe(true);
    expect(pageBudget(fresher).usedPercent).toBeGreaterThan(75);
  });

  test('keeps a safety margin below the physical page', () => {
    const result = pageBudget(typical());

    expect(result.limitPoints).toBeCloseTo(PAGE_BUDGET.bodyPoints * (1 - PAGE_BUDGET.safetyMargin), 5);
    expect(result.limitPoints).toBeLessThan(PAGE_BUDGET.bodyPoints);
  });

  test('more text never uses less page', () => {
    const profile = typical();
    const more = { ...profile, summary: `${profile.summary} ${text(80)}`.slice(0, PROFILE_LIMITS.summary) };

    expect(pageBudget(more).usedPoints).toBeGreaterThanOrEqual(pageBudget(profile).usedPoints);
  });

  test('a long word with no spaces still wraps and is counted, not ignored', () => {
    const base = pageBudget({ ...emptyProfile(), summary: 'short' });
    const unbroken = pageBudget({ ...emptyProfile(), summary: 'x'.repeat(PROFILE_LIMITS.summary) });

    expect(unbroken.usedPoints).toBeGreaterThan(base.usedPoints + 20);
  });

  test('sections with nothing in them take no space', () => {
    const withoutProjects = pageBudget({ ...typical(), projects: [] });

    expect(withoutProjects.sections.projects).toBe(0);
    expect(pageBudget(typical()).sections.projects).toBeGreaterThan(0);
  });

  test('reports where the space goes, section by section, adding up to the total', () => {
    const result = pageBudget(typical());
    const parts = Object.values(result.sections).reduce((sum, points) => sum + points, 0);

    expect(Object.keys(result.sections)).toEqual(
      expect.arrayContaining(['header', 'summary', 'experience', 'projects', 'education', 'certifications', 'skills']),
    );
    expect(parts).toBeCloseTo(result.usedPoints, 5);
  });

  test('is the same every time for the same profile', () => {
    expect(pageBudget(typical())).toEqual(pageBudget(typical()));
  });

  test('wide scripts count as wider text, so a Hindi summary uses at least as much space as Latin', () => {
    const latin = pageBudget({ ...emptyProfile(), summary: 'a'.repeat(400) });
    const hindi = pageBudget({ ...emptyProfile(), summary: 'अ'.repeat(400) });

    expect(hindi.usedPoints).toBeGreaterThanOrEqual(latin.usedPoints);
  });
});
