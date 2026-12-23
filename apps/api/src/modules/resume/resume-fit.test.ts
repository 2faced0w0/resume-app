import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { draftSchema, PROFILE_LIMITS as LIMITS, pageBudget, type ProfileContent } from '@mavericks/shared';
import { afterAll, describe, expect, test } from 'vitest';
import { createPdfRenderer } from './pdf-renderer.ts';
import { resumeDocx } from './resume-docx.ts';
import { resumeHtml } from './resume-html.ts';

/**
 * Prints the fullest resumes the estimator accepts. Set RESUME_OUT to a folder to keep the PDF and Word files;
 * the Word files are the ones to open in Word, which lays out a little taller than the PDF.
 */
const renderer = createPdfRenderer();
afterAll(() => renderer.close());

const PHRASE = 'Designed reliable cloud services with Java and AWS, reducing release effort for the whole team. ';
const prose = (length: number) => PHRASE.repeat(8).slice(0, length).trim();
const pages = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0;
const times = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, i) => make(i));
/** Three bullets share the 650 characters a role may hold. */
const BULLET = 216;

const base = {
  header: {
    name: 'Alexandra Sharma',
    title: 'Associate Software Engineer',
    location: 'Bengaluru, India',
    phone: '+91 98765 43210',
    email: 'alexandra.sharma@example.com',
    linkedin: 'linkedin.com/in/alexandrasharma',
    github: 'github.com/alexandrasharma',
  },
  education: [{ degree: 'B.Tech Computer Science', institution: 'Example Institute of Technology', year: '2026' }],
};

const role = (length: number, text = prose) => ({
  employer: 'Hexaware Technologies',
  role: 'Software Engineer Intern',
  location: 'Chennai',
  start: '2025-01',
  end: '2025-06',
  bullets: times(3, () => text(Math.min(length, BULLET))),
});
const project = (length: number) => ({
  name: 'Enterprise Knowledge Copilot',
  technologies: 'Python, RAG, AWS',
  year: '2025',
  description: prose(Math.min(length, LIMITS.projectDescription)),
});
const certification = () => ({ name: 'AWS Certified Developer', issuer: 'Amazon Web Services', year: '2025' });
const skills = (count: number) =>
  Object.fromEntries(
    ['languages', 'frameworks', 'cloudDevops', 'databases', 'aiData'].map((key, group) => [
      key,
      times(Math.min(count, LIMITS.skillsPerCategory), (i) => `Skill ${group}${i}`),
    ]),
  );

/** Grows a profile one step at a time and returns the last one the estimator still accepts. */
function fullest(build: (size: number) => object): ProfileContent {
  let best: ProfileContent | null = null;
  for (let size = 0; size <= 220; size += 1) {
    const content = draftSchema.parse(build(size));
    if (pageBudget(content).fits) best = content;
  }
  if (!best) throw new Error('Nothing fitted');
  return best;
}

const shapes: Record<string, (size: number) => object> = {
  experience: (size) => ({
    ...base,
    summary: prose(300),
    experience: times(3, () => role(60 + size)),
    skills: skills(4),
  }),
  projects: (size) => ({
    ...base,
    summary: prose(Math.min(150 + size * 3, LIMITS.summary)),
    experience: size > 60 ? [role(size)] : [],
    projects: times(LIMITS.projects, () => project(40 + size * 3)),
    certifications: times(LIMITS.certifications, certification),
    skills: skills(3 + Math.floor(size / 8)),
  }),
  lists: (size) => ({
    ...base,
    summary: prose(LIMITS.summary),
    experience: times(2, () => role(20 + size)),
    projects: times(2, () => project(20 + size)),
    certifications: times(LIMITS.certifications, certification),
    skills: skills(LIMITS.skillsPerCategory),
  }),
  capitals: (size) => ({
    ...base,
    summary: prose(300).toUpperCase(),
    experience: times(3, () => role(20 + size, (length) => prose(length).toUpperCase())),
    skills: skills(6),
  }),
};

async function print(name: string, content: ProfileContent) {
  const pdf = await renderer.print(resumeHtml(content));
  const out = process.env.RESUME_OUT;
  if (out) {
    await writeFile(join(out, `${name}.pdf`), pdf);
    await writeFile(join(out, `${name}.docx`), await resumeDocx(content));
    process.stdout.write(`${name}: estimator ${pageBudget(content).usedPercent}%, ${pages(pdf)} PDF page(s)\n`);
  }
  return pages(pdf);
}

describe('one page, as printed', () => {
  test.each(Object.entries(shapes))('the fullest %s-heavy resume the builder accepts is one page', async (name, build) => {
    expect(await print(name, fullest(build))).toBe(1);
  });

  test('a resume with everything at its largest spills over, so the check above can fail', async () => {
    const content = draftSchema.parse({
      ...base,
      summary: prose(LIMITS.summary),
      experience: times(LIMITS.experience, () => role(BULLET)),
      projects: times(LIMITS.projects, () => project(LIMITS.projectDescription)),
      certifications: times(LIMITS.certifications, () => ({
        name: prose(LIMITS.certification),
        issuer: prose(LIMITS.issuer),
        year: '2025',
      })),
      skills: skills(LIMITS.skillsPerCategory),
    });

    expect(pageBudget(content).fits).toBe(false);
    expect(await print('overflow', content)).toBeGreaterThan(1);
  });
});
