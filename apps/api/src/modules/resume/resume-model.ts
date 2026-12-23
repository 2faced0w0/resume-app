import { type ProfileContent, SKILL_CATEGORIES, SKILL_CATEGORY_LABELS } from '@mavericks/shared';

/** The template's paragraph kinds. The Word and PDF writers each decide how one looks. */
export type Style = 'name' | 'role' | 'contact' | 'section' | 'body' | 'entry' | 'bullet';
export type Look = 'plain' | 'bold' | 'muted' | 'label';
export interface Run {
  text: string;
  look: Look;
}
export interface Paragraph {
  style: Style;
  runs: Run[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const run = (text: string, look: Look = 'plain'): Run => ({ text, look });
const paragraph = (style: Style, ...runs: Run[]): Paragraph => ({ style, runs: runs.filter((r) => r.text !== '') });
const joined = (parts: string[], separator: string) => parts.filter(Boolean).join(separator);
const section = (title: string, body: Paragraph[]): Paragraph[] =>
  body.length === 0 ? [] : [paragraph('section', run(title.toUpperCase())), ...body];

/** "2022-04" becomes "Apr 2022". */
function monthName(value: string): string {
  const [year, month] = value.split('-');
  return year && month ? `${MONTHS[Number(month) - 1]} ${year}` : '';
}

function experience(roles: ProfileContent['experience']): Paragraph[] {
  return roles.flatMap((role) => {
    const heading = joined([role.employer, role.role], '  |  ');
    const dates = joined([monthName(role.start), role.current ? 'Present' : monthName(role.end)], ' – ');
    const detail = joined([role.location, dates], '  •  ');
    const bullets = role.bullets.filter(Boolean).map((text) => paragraph('bullet', run(`• ${text}`)));
    if (!heading && !role.start && bullets.length === 0) return [];
    return [paragraph('entry', run(heading), run(detail ? `    ${detail}` : '', 'muted')), ...bullets];
  });
}

function projects(entries: ProfileContent['projects']): Paragraph[] {
  return entries.flatMap((entry) => {
    const heading = joined([entry.name, entry.technologies], '  |  ');
    if (!heading && !entry.description) return [];
    return [
      paragraph('entry', run(heading), run(entry.year ? `    ${entry.year}` : '', 'muted')),
      ...(entry.description ? [paragraph('bullet', run(`• ${entry.description}`))] : []),
    ];
  });
}

function education(entries: ProfileContent['education']): Paragraph[] {
  return entries
    .filter((entry) => entry.degree || entry.institution)
    .map((entry) => {
      const rest = joined([entry.institution, entry.year], '  |  ');
      return paragraph('body', run(entry.degree, 'bold'), run(rest ? `  |  ${rest}` : ''));
    });
}

/** The template runs certifications together on one line. */
function certifications(entries: ProfileContent['certifications']): Paragraph[] {
  const runs = entries
    .filter((entry) => entry.name)
    .flatMap((entry, index) => {
      const rest = joined([entry.issuer, entry.year], '  •  ');
      return [run(index > 0 ? '     •     ' : ''), run(entry.name, 'bold'), run(rest ? `  |  ${rest}` : '')];
    });
  return runs.length === 0 ? [] : [paragraph('body', ...runs)];
}

function skills(all: ProfileContent['skills']): Paragraph[] {
  const runs = SKILL_CATEGORIES.filter((category) => all[category].length > 0).flatMap((category) => [
    run(`${SKILL_CATEGORY_LABELS[category]}: `, 'label'),
    run(`${all[category].join(', ')}    `),
  ]);
  return runs.length === 0 ? [] : [paragraph('body', ...runs)];
}

export function resumeParagraphs(content: ProfileContent): Paragraph[] {
  const { header } = content;
  const contact = joined([header.location, header.phone, header.email, header.linkedin, header.github], '  •  ');
  return [
    paragraph('name', run(header.name.toUpperCase())),
    paragraph('role', run(header.title)),
    paragraph('contact', run(contact, 'muted')),
    ...section('Professional summary', content.summary ? [paragraph('body', run(content.summary))] : []),
    ...section('Experience', experience(content.experience)),
    ...section('Selected projects', projects(content.projects)),
    ...section('Education', education(content.education)),
    ...section('Certifications', certifications(content.certifications)),
    ...section('Technical skills', skills(content.skills)),
  ];
}
