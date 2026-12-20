import { z } from 'zod';

/** The five groups of the Hexaware template's Technical Skills section. */
export const SKILL_CATEGORIES = ['languages', 'frameworks', 'cloudDevops', 'databases', 'aiData'] as const;
export type SkillCategory = (typeof SKILL_CATEGORIES)[number];

export const SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  languages: 'Languages',
  frameworks: 'Frameworks',
  cloudDevops: 'Cloud & DevOps',
  databases: 'Databases',
  aiData: 'AI / Data',
};

/** Where an entry came from, so people can tell their own words from imported or uploaded ones. */
export const ENTRY_SOURCES = ['candidate', 'imported', 'training_upload'] as const;
export type EntrySource = (typeof ENTRY_SOURCES)[number];

/**
 * Hard limits, so no single field can use up the page. The page itself holds only about 2,000 characters in all,
 * so these limits alone do not guarantee a fit; the page budget check does.
 */
export const PROFILE_LIMITS = {
  name: 80,
  title: 80,
  location: 80,
  phone: 30,
  email: 120,
  link: 120,
  summary: 450,
  employer: 80,
  role: 80,
  bullet: 250,
  bulletsPerRole: 3,
  roleCharacters: 650,
  projectName: 80,
  technologies: 100,
  projectDescription: 250,
  degree: 100,
  institution: 100,
  certification: 100,
  issuer: 60,
  skill: 40,
  skillsPerCategory: 15,
  experience: 3,
  projects: 4,
  education: 3,
  certifications: 6,
} as const;

/** Control characters, and the characters that reorder or hide text, have no place in a resume. */
function isPlain(text: string): boolean {
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    const control = code < 32 || (code >= 127 && code < 160);
    const reorders = (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069) || code === 0x200b;
    if (control || reorders) return false;
  }
  return true;
}

const line = (max: number) => z.string().trim().max(max).refine(isPlain, 'Contains characters that are not allowed');
const year = z.string().trim().regex(/^(\d{4})?$/, 'Use a four-digit year');
const month = z.string().trim().regex(/^(\d{4}-(0[1-9]|1[0-2]))?$/, 'Use YYYY-MM');
const source = z.enum(ENTRY_SOURCES).default('candidate');

const header = z.strictObject({
  name: line(PROFILE_LIMITS.name).default(''),
  title: line(PROFILE_LIMITS.title).default(''),
  location: line(PROFILE_LIMITS.location).default(''),
  phone: line(PROFILE_LIMITS.phone).default(''),
  email: line(PROFILE_LIMITS.email).default(''),
  linkedin: line(PROFILE_LIMITS.link).default(''),
  github: line(PROFILE_LIMITS.link).default(''),
});

const experience = z
  .strictObject({
    employer: line(PROFILE_LIMITS.employer).default(''),
    role: line(PROFILE_LIMITS.role).default(''),
    location: line(PROFILE_LIMITS.location).default(''),
    start: month.default(''),
    end: month.default(''),
    current: z.boolean().default(false),
    bullets: z.array(line(PROFILE_LIMITS.bullet)).max(PROFILE_LIMITS.bulletsPerRole).default([]),
    source,
  })
  .refine((role) => role.bullets.join('').length <= PROFILE_LIMITS.roleCharacters, {
    message: `A role holds at most ${PROFILE_LIMITS.roleCharacters} characters of bullets`,
    path: ['bullets'],
  });

const project = z.strictObject({
  name: line(PROFILE_LIMITS.projectName).default(''),
  technologies: line(PROFILE_LIMITS.technologies).default(''),
  year: year.default(''),
  description: line(PROFILE_LIMITS.projectDescription).default(''),
  source,
});

const education = z.strictObject({
  degree: line(PROFILE_LIMITS.degree).default(''),
  institution: line(PROFILE_LIMITS.institution).default(''),
  year: year.default(''),
  source,
});

const certification = z.strictObject({
  name: line(PROFILE_LIMITS.certification).default(''),
  issuer: line(PROFILE_LIMITS.issuer).default(''),
  year: year.default(''),
  source,
});

/** A skill appears once, however it is capitalised. The first spelling wins. */
function distinct(skills: string[]): string[] {
  const seen = new Set<string>();
  return skills.filter((skill) => {
    const key = skill.toLowerCase();
    if (skill === '' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const skillList = z.array(line(PROFILE_LIMITS.skill)).max(PROFILE_LIMITS.skillsPerCategory).default([]).transform(distinct);

/** What autosave accepts: anything within the limits, however unfinished. */
export const draftSchema = z.strictObject({
  header,
  summary: line(PROFILE_LIMITS.summary).default(''),
  experience: z.array(experience).max(PROFILE_LIMITS.experience).default([]),
  projects: z.array(project).max(PROFILE_LIMITS.projects).default([]),
  education: z.array(education).max(PROFILE_LIMITS.education).default([]),
  certifications: z.array(certification).max(PROFILE_LIMITS.certifications).default([]),
  skills: z.strictObject({
    languages: skillList,
    frameworks: skillList,
    cloudDevops: skillList,
    databases: skillList,
    aiData: skillList,
  }),
});

export type ProfileContent = z.output<typeof draftSchema>;

export function emptyProfile(): ProfileContent {
  return draftSchema.parse({
    header: {},
    summary: '',
    experience: [],
    projects: [],
    education: [],
    certifications: [],
    skills: {},
  });
}

const PHONE = /^\+?[\d\s().-]{7,25}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** A web address with or without its scheme. Anything else, such as `javascript:`, is refused. */
const LINK = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i;

/**
 * What stops a profile being submitted, as field paths such as `header.email` or `experience.0.end`.
 * Autosave never calls this: a draft may be unfinished.
 */
export function submitIssues(profile: ProfileContent): string[] {
  const issues: string[] = [];
  const need = (path: string, value: string, valid = true) => {
    if (value === '' || !valid) issues.push(path);
  };
  const { header: top } = profile;

  need('header.name', top.name);
  need('header.title', top.title);
  need('header.phone', top.phone, PHONE.test(top.phone) && top.phone.replace(/\D/g, '').length >= 7);
  need('header.email', top.email, EMAIL.test(top.email));
  if (top.linkedin !== '' && !LINK.test(top.linkedin)) issues.push('header.linkedin');
  if (top.github !== '' && !LINK.test(top.github)) issues.push('header.github');
  need('summary', profile.summary);

  profile.experience.forEach((role, index) => {
    const at = `experience.${index}`;
    need(`${at}.employer`, role.employer);
    need(`${at}.role`, role.role);
    need(`${at}.start`, role.start);
    if (!role.current) need(`${at}.end`, role.end, role.end >= role.start);
  });
  profile.projects.forEach((entry, index) => need(`projects.${index}.name`, entry.name));
  if (profile.education.length === 0) issues.push('education');
  profile.education.forEach((entry, index) => {
    need(`education.${index}.degree`, entry.degree);
    need(`education.${index}.institution`, entry.institution);
    need(`education.${index}.year`, entry.year);
  });
  profile.certifications.forEach((entry, index) => need(`certifications.${index}.name`, entry.name));
  if (Object.values(profile.skills).every((list) => list.length === 0)) issues.push('skills');
  return issues;
}
