const SECTION: Record<string, string> = {
  experience: 'Experience',
  projects: 'Project',
  education: 'Education',
  certifications: 'Certification',
};

const FIELD: Record<string, string> = {
  employer: 'employer is needed',
  role: 'role is needed',
  start: 'start month is needed',
  end: 'end month is needed, on or after the start (or tick "I still work here")',
  name: 'name is needed',
  degree: 'degree is needed',
  institution: 'institution is needed',
  year: 'year is needed',
};

const HEADER: Record<string, string> = {
  name: 'Your name is needed',
  title: 'Your job title is needed',
  phone: 'A valid phone number is needed',
  email: 'A valid email address is needed',
  linkedin: 'The LinkedIn address is not valid',
  github: 'The GitHub address is not valid',
};

const WHOLE: Record<string, string> = {
  summary: 'Write a professional summary',
  education: 'Add at least one education entry',
  skills: 'Add at least one skill',
  page: 'The resume is too long for one page',
};

/** Turns a field path such as `experience.0.end` into a sentence for the checklist. */
export function describeIssue(path: string): string {
  const whole = WHOLE[path];
  if (whole) return whole;
  const [section = '', index = '', field = ''] = path.split('.');
  if (section === 'header') return HEADER[index] ?? 'A detail at the top is not valid';
  const label = SECTION[section];
  if (label && field) return `${label} ${Number(index) + 1}: ${FIELD[field] ?? 'a detail is not valid'}`;
  return 'A detail is not valid';
}
