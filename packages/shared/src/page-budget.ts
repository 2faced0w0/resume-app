import { type ProfileContent, SKILL_CATEGORIES, SKILL_CATEGORY_LABELS } from './profile.ts';

/**
 * Layout constants of the Hexaware one-page template (US Letter, Aptos). Lengths are in points.
 * Aptos cannot be measured or embedded here, so widths use an Arial-like average. The PDF step measures the real page;
 * this estimate only has to be close enough to warn early and to block a submit that clearly cannot fit.
 */
export const PAGE_BUDGET = {
  /** Space for body text between the header logo and the footer, measured on the template. */
  bodyPoints: 652,
  /** Word breaks lines a little differently from a browser, so a tenth of the page stays unused. */
  safetyMargin: 0.1,
  /** Width of the text column: page 612 less side margins of about 44.65 on each side. */
  columnPoints: 522.7,
  bulletIndent: 12,
  /** Average glyph width as a share of the font size. Latin text, then wider scripts such as Devanagari. */
  latinWidth: 0.5,
  wideWidth: 0.62,
  cjkWidth: 1,
  /** Real text breaks at spaces and wastes the end of each line. */
  wrapWaste: 1.06,
} as const;

const TEXT = { size: 8.5, line: 10.6 } as const;
const BULLET = { size: 8, line: 10 } as const;
const CONTACT = { size: 7, line: 9 } as const;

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
  if (code < 0x250) return PAGE_BUDGET.latinWidth;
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
const SECTION_HEADING = 22;

const textBlock = (text: string) => lines(text, TEXT.size, column) * TEXT.line;
const sectionOf = (body: number) => (body > 0 ? SECTION_HEADING + body : 0);

function header(profile: ProfileContent): number {
  const { name, title, location, phone, email, linkedin, github } = profile.header;
  const contact = [location, phone, email, linkedin, github].filter((part) => part !== '').join('  |  ');
  const contactLines = lines(contact, CONTACT.size, column);
  const nameLines = name === '' ? 1 : lines(name, 19, column);
  return nameLines * 24 + (title === '' ? 0 : 13) + contactLines * CONTACT.line + 6;
}

function experience(profile: ProfileContent): number {
  const roles = profile.experience.map((role) => {
    const bullets = role.bullets.reduce(
      (sum, bullet) => sum + lines(bullet, BULLET.size, column - PAGE_BUDGET.bulletIndent) * BULLET.line + 1.5,
      0,
    );
    return lines(`${role.employer} ${role.location} ${role.start} ${role.end}`, 9, column) * 11.5 + 13 + bullets + 5;
  });
  return sectionOf(roles.reduce((sum, points) => sum + points, 0));
}

function projects(profile: ProfileContent): number {
  const entries = profile.projects.map(
    (entry) => lines(`${entry.name} ${entry.technologies} ${entry.year}`, 9, column) * 11.5 + textBlock(entry.description) + 4,
  );
  return sectionOf(entries.reduce((sum, points) => sum + points, 0));
}

function education(profile: ProfileContent): number {
  const entries = profile.education.map((entry) => lines(`${entry.degree} ${entry.institution} ${entry.year}`, 9, column) * 11.5 + 3);
  return sectionOf(entries.reduce((sum, points) => sum + points, 0));
}

function certifications(profile: ProfileContent): number {
  const entries = profile.certifications.map((entry) => lines(`${entry.name} ${entry.issuer} ${entry.year}`, TEXT.size, column) * TEXT.line + 1);
  return sectionOf(entries.reduce((sum, points) => sum + points, 0));
}

function skills(profile: ProfileContent): number {
  const groups = SKILL_CATEGORIES.filter((key) => profile.skills[key].length > 0).map(
    (key) => lines(`${SKILL_CATEGORY_LABELS[key]}: ${profile.skills[key].join(', ')}`, TEXT.size, column) * TEXT.line + 1,
  );
  return sectionOf(groups.reduce((sum, points) => sum + points, 0));
}

/** Estimates how much of the one-page template a profile uses. Pure, so the browser and the server agree. */
export function pageBudget(profile: ProfileContent): PageBudget {
  const sections: Record<SectionName, number> = {
    header: header(profile),
    summary: sectionOf(textBlock(profile.summary)),
    experience: experience(profile),
    projects: projects(profile),
    education: education(profile),
    certifications: certifications(profile),
    skills: skills(profile),
  };
  const usedPoints = Object.values(sections).reduce((sum, points) => sum + points, 0);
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
