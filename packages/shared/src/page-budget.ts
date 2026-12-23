import { type ProfileContent, SKILL_CATEGORIES, SKILL_CATEGORY_LABELS } from './profile.ts';

/**
 * Layout constants of the Hexaware one-page template (US Letter, Aptos). Lengths are in points.
 * Heights were measured from the generated file opened in Word. Widths are a little generous, and
 * `resume-fit.test.ts` prints the fullest accepted resumes to check that they stay on one page.
 */
export const PAGE_BUDGET = {
  /** Space for body text between the header logo and the footer, measured on the template. */
  bodyPoints: 652,
  /** Room kept free because line breaks cannot be predicted exactly. */
  safetyMargin: 0.04,
  /** Width of the text column: page 612 less side margins of about 44.65 on each side. */
  columnPoints: 522.7,
  bulletIndent: 12,
  /** Average glyph width as a share of the font size: Latin small letters, capitals, then wider scripts. */
  latinWidth: 0.47,
  capitalWidth: 0.62,
  wideWidth: 0.62,
  cjkWidth: 1,
  /** Real text breaks at spaces and wastes the end of each line. */
  wrapWaste: 1.04,
} as const;

/** `after` is the space the template leaves under each paragraph of that kind. */
const TEXT = { size: 8.5, line: 10.4, after: 1.5 } as const;
const BULLET = { size: 8, line: 9.8, after: 1.2 } as const;
const ENTRY = { size: 9, line: 11, around: 5 } as const;
const CONTACT = { size: 7, line: 9 } as const;
const SECTION_HEADING = 23;

export type SectionName = 'header' | 'summary' | 'experience' | 'projects' | 'education' | 'certifications' | 'skills';

export interface PageBudget {
  usedPoints: number;
  limitPoints: number;
  overflowPoints: number;
  usedPercent: number;
  fits: boolean;
  sections: Record<SectionName, number>;
}

function glyphWidth(character: string): number {
  const code = character.codePointAt(0) ?? 0;
  if (code < 0x250) return code >= 0x41 && code <= 0x5a ? PAGE_BUDGET.capitalWidth : PAGE_BUDGET.latinWidth;
  const cjk = (code >= 0x2e80 && code <= 0x9fff) || (code >= 0xac00 && code <= 0xd7af) || code >= 0x1f000;
  return cjk ? PAGE_BUDGET.cjkWidth : PAGE_BUDGET.wideWidth;
}

/** How many lines `text` takes in a column `width` points wide. Long unbroken words are counted as wrapping. */
function lines(text: string, size: number, width: number): number {
  if (text === '') return 0;
  let points = 0;
  for (const character of text) points += glyphWidth(character) * size;
  return Math.max(1, Math.ceil((points * PAGE_BUDGET.wrapWaste) / width));
}

const column = PAGE_BUDGET.columnPoints;
const paragraph = (text: string) => (text === '' ? 0 : lines(text, TEXT.size, column) * TEXT.line + TEXT.after);
const bullet = (text: string) =>
  text === '' ? 0 : lines(text, BULLET.size, column - PAGE_BUDGET.bulletIndent) * BULLET.line + BULLET.after;
const entryHeading = (parts: string[]) =>
  Math.max(1, lines(parts.filter(Boolean).join('    '), ENTRY.size, column)) * ENTRY.line + ENTRY.around;
const sum = (points: number[]) => points.reduce((total, next) => total + next, 0);
const sectionOf = (body: number) => (body > 0 ? SECTION_HEADING + body : 0);

function header(profile: ProfileContent): number {
  const { name, title, location, phone, email, linkedin, github } = profile.header;
  const contact = [location, phone, email, linkedin, github].filter((part) => part !== '').join('  •  ');
  const nameLines = name === '' ? 1 : lines(name.toUpperCase(), 19, column);
  return nameLines * 24 + (title === '' ? 0 : 13) + lines(contact, CONTACT.size, column) * CONTACT.line + 6;
}

function experience(profile: ProfileContent): number {
  const roles = profile.experience.map(
    (role) => entryHeading([role.employer, role.role, role.location, role.start, role.end]) + sum(role.bullets.map(bullet)),
  );
  return sectionOf(sum(roles));
}

function projects(profile: ProfileContent): number {
  const entries = profile.projects.map(
    (entry) => entryHeading([entry.name, entry.technologies, entry.year]) + bullet(entry.description),
  );
  return sectionOf(sum(entries));
}

function education(profile: ProfileContent): number {
  return sectionOf(sum(profile.education.map((entry) => paragraph([entry.degree, entry.institution, entry.year].join('  |  ')))));
}

/** The template runs all certifications together in one paragraph, and all skills in another. */
function certifications(profile: ProfileContent): number {
  const all = profile.certifications.map((entry) => [entry.name, entry.issuer, entry.year].filter(Boolean).join('  |  '));
  return sectionOf(paragraph(all.join('     •     ')));
}

function skills(profile: ProfileContent): number {
  const groups = SKILL_CATEGORIES.filter((key) => profile.skills[key].length > 0).map(
    (key) => `${SKILL_CATEGORY_LABELS[key]}: ${profile.skills[key].join(', ')}`,
  );
  return sectionOf(paragraph(groups.join('    ')));
}

/** Estimates how much of the one-page template a profile uses. Pure, so the browser and the server agree. */
export function pageBudget(profile: ProfileContent): PageBudget {
  const sections: Record<SectionName, number> = {
    header: header(profile),
    summary: sectionOf(paragraph(profile.summary)),
    experience: experience(profile),
    projects: projects(profile),
    education: education(profile),
    certifications: certifications(profile),
    skills: skills(profile),
  };
  const usedPoints = sum(Object.values(sections));
  const limitPoints = PAGE_BUDGET.bodyPoints * (1 - PAGE_BUDGET.safetyMargin);
  return {
    usedPoints,
    limitPoints,
    overflowPoints: Math.max(0, usedPoints - limitPoints),
    usedPercent: Math.round((usedPoints / limitPoints) * 100),
    fits: usedPoints <= limitPoints,
    sections,
  };
}
