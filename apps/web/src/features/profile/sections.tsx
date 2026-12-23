import {
  PROFILE_LIMITS as LIMITS,
  type ProfileContent,
  SKILL_CATEGORIES,
  SKILL_CATEGORY_LABELS,
} from '@mavericks/shared';
import { useState } from 'react';
import { Entry, Field, TextArea } from './profile-fields.tsx';

type Change = (update: (current: ProfileContent) => ProfileContent) => void;
interface Props {
  content: ProfileContent;
  change: Change;
}

type List = 'experience' | 'projects' | 'education' | 'certifications';
type Item<K extends List> = ProfileContent[K][number];

const replaceAt = <T,>(list: readonly T[], index: number, patch: Partial<T>): T[] =>
  list.map((item, at) => (at === index ? { ...item, ...patch } : item));
const without = <T,>(list: readonly T[], index: number): T[] => list.filter((_, at) => at !== index);

/** Edits one entry in a repeated section without touching the others. */
function editor<K extends List>(change: Change, key: K) {
  return {
    set: (index: number, patch: Partial<Item<K>>) =>
      change((current) => ({ ...current, [key]: replaceAt(current[key] as Item<K>[], index, patch) })),
    remove: (index: number) => change((current) => ({ ...current, [key]: without(current[key] as Item<K>[], index) })),
    add: (entry: Item<K>) => change((current) => ({ ...current, [key]: [...current[key], entry] })),
  };
}

export function HeaderSection({ content, change }: Props) {
  const { header } = content;
  const set = (patch: Partial<typeof header>) => change((current) => ({ ...current, header: { ...current.header, ...patch } }));
  return (
    <section aria-labelledby="sec-header">
      <h2 id="sec-header">About you</h2>
      <Field label="Full name" value={header.name} maxLength={LIMITS.name} autoComplete="name" onChange={(e) => set({ name: e.target.value })} />
      <Field label="Job title" value={header.title} maxLength={LIMITS.title} hint="For example: Associate Software Engineer" onChange={(e) => set({ title: e.target.value })} />
      <Field label="Location" value={header.location} maxLength={LIMITS.location} autoComplete="address-level2" onChange={(e) => set({ location: e.target.value })} />
      <Field label="Phone" type="tel" value={header.phone} maxLength={LIMITS.phone} autoComplete="tel" onChange={(e) => set({ phone: e.target.value })} />
      <Field label="Email" type="email" value={header.email} maxLength={LIMITS.email} autoComplete="email" onChange={(e) => set({ email: e.target.value })} />
      <Field label="LinkedIn (optional)" value={header.linkedin} maxLength={LIMITS.link} hint="For example: linkedin.com/in/yourname" onChange={(e) => set({ linkedin: e.target.value })} />
      <Field label="GitHub (optional)" value={header.github} maxLength={LIMITS.link} hint="For example: github.com/yourname" onChange={(e) => set({ github: e.target.value })} />
    </section>
  );
}

export function SummarySection({ content, change }: Props) {
  return (
    <section aria-labelledby="sec-summary">
      <h2 id="sec-summary">Professional summary</h2>
      <TextArea
        label="Summary"
        hint="Two or three sentences on who you are and what you are good at."
        limit={LIMITS.summary}
        value={content.summary}
        onChange={(e) => change((current) => ({ ...current, summary: e.target.value.replace(/[\r\n]+/g, ' ') }))}
      />
    </section>
  );
}

export function ExperienceSection({ content, change }: Props) {
  const edit = editor(change, 'experience');
  return (
    <section aria-labelledby="sec-experience">
      <h2 id="sec-experience">Experience</h2>
      <p className="hint">Internships and jobs, newest first. Up to {LIMITS.bulletsPerRole} bullets and {LIMITS.roleCharacters} characters for each.</p>
      {content.experience.map((role, index) => {
        const title = `experience ${index + 1}`;
        const setBullet = (at: number, text: string) => edit.set(index, { bullets: role.bullets.map((bullet, i) => (i === at ? text : bullet)) });
        return (
          <Entry key={index} title={title} onRemove={() => edit.remove(index)}>
            <Field label="Employer" value={role.employer} maxLength={LIMITS.employer} onChange={(e) => edit.set(index, { employer: e.target.value })} />
            <Field label="Role" value={role.role} maxLength={LIMITS.role} onChange={(e) => edit.set(index, { role: e.target.value })} />
            <Field label="Start month" type="month" value={role.start} onChange={(e) => edit.set(index, { start: e.target.value })} />
            <Field label="End month" type="month" value={role.end} disabled={role.current} onChange={(e) => edit.set(index, { end: e.target.value })} />
            <div className="field check">
              <input id={`current-${index}`} type="checkbox" checked={role.current} onChange={(e) => edit.set(index, { current: e.target.checked, end: e.target.checked ? '' : role.end })} />
              <label htmlFor={`current-${index}`}>I still work here ({title})</label>
            </div>
            {role.bullets.map((bullet, at) => (
              <TextArea
                key={at}
                label={`Bullet ${at + 1} for ${title}`}
                limit={LIMITS.bullet}
                value={bullet}
                onChange={(e) => setBullet(at, e.target.value.replace(/[\r\n]+/g, ' '))}
              />
            ))}
            <p className="hint count">
              {role.bullets.join('').length} of {LIMITS.roleCharacters} characters used in {title}
            </p>
            {role.bullets.length < LIMITS.bulletsPerRole ? (
              <button type="button" className="secondary" onClick={() => edit.set(index, { bullets: [...role.bullets, ''] })}>
                Add a bullet to {title}
              </button>
            ) : null}
          </Entry>
        );
      })}
      {content.experience.length < LIMITS.experience ? (
        <button type="button" className="secondary" onClick={() => edit.add({ employer: '', role: '', location: '', start: '', end: '', current: false, bullets: [''], source: 'candidate' })}>
          Add experience
        </button>
      ) : null}
    </section>
  );
}

export function ProjectsSection({ content, change }: Props) {
  const edit = editor(change, 'projects');
  return (
    <section aria-labelledby="sec-projects">
      <h2 id="sec-projects">Selected projects</h2>
      {content.projects.map((project, index) => {
        const title = `project ${index + 1}`;
        return (
          <Entry key={index} title={title} onRemove={() => edit.remove(index)}>
            <Field label="Project name" value={project.name} maxLength={LIMITS.projectName} onChange={(e) => edit.set(index, { name: e.target.value })} />
            <Field label="Technologies" value={project.technologies} maxLength={LIMITS.technologies} hint="Comma separated, for example: React, Node, PostgreSQL" onChange={(e) => edit.set(index, { technologies: e.target.value })} />
            <Field label="Year" inputMode="numeric" value={project.year} maxLength={4} onChange={(e) => edit.set(index, { year: e.target.value })} />
            <TextArea label={`What it does (${title})`} limit={LIMITS.projectDescription} value={project.description} onChange={(e) => edit.set(index, { description: e.target.value.replace(/[\r\n]+/g, ' ') })} />
          </Entry>
        );
      })}
      {content.projects.length < LIMITS.projects ? (
        <button type="button" className="secondary" onClick={() => edit.add({ name: '', technologies: '', year: '', description: '', source: 'candidate' })}>
          Add a project
        </button>
      ) : null}
    </section>
  );
}

export function EducationSection({ content, change }: Props) {
  const edit = editor(change, 'education');
  return (
    <section aria-labelledby="sec-education">
      <h2 id="sec-education">Education</h2>
      {content.education.map((entry, index) => (
        <Entry key={index} title={`education ${index + 1}`} onRemove={() => edit.remove(index)}>
          <Field label="Degree" value={entry.degree} maxLength={LIMITS.degree} onChange={(e) => edit.set(index, { degree: e.target.value })} />
          <Field label="Institution" value={entry.institution} maxLength={LIMITS.institution} onChange={(e) => edit.set(index, { institution: e.target.value })} />
          <Field label="Year of completion" inputMode="numeric" value={entry.year} maxLength={4} onChange={(e) => edit.set(index, { year: e.target.value })} />
        </Entry>
      ))}
      {content.education.length < LIMITS.education ? (
        <button type="button" className="secondary" onClick={() => edit.add({ degree: '', institution: '', year: '', source: 'candidate' })}>
          Add education
        </button>
      ) : null}
    </section>
  );
}

export function CertificationsSection({ content, change }: Props) {
  const edit = editor(change, 'certifications');
  return (
    <section aria-labelledby="sec-certifications">
      <h2 id="sec-certifications">Certifications</h2>
      {content.certifications.map((entry, index) => (
        <Entry key={index} title={`certification ${index + 1}`} onRemove={() => edit.remove(index)}>
          <Field label="Certification" value={entry.name} maxLength={LIMITS.certification} onChange={(e) => edit.set(index, { name: e.target.value })} />
          <Field label="Issued by" value={entry.issuer} maxLength={LIMITS.issuer} onChange={(e) => edit.set(index, { issuer: e.target.value })} />
          <Field label="Year" inputMode="numeric" value={entry.year} maxLength={4} onChange={(e) => edit.set(index, { year: e.target.value })} />
        </Entry>
      ))}
      {content.certifications.length < LIMITS.certifications ? (
        <button type="button" className="secondary" onClick={() => edit.add({ name: '', issuer: '', year: '', source: 'candidate' })}>
          Add a certification
        </button>
      ) : null}
    </section>
  );
}

/** Keeps what was typed, commas and all, and hands the tidy list to the draft. */
function SkillsField({ category, list, change }: { category: (typeof SKILL_CATEGORIES)[number]; list: string[]; change: Change }) {
  const [raw, setRaw] = useState(list.join(', '));
  return (
    <Field
      label={SKILL_CATEGORY_LABELS[category]}
      value={raw}
      hint="Separate with commas"
      onChange={(e) => {
        setRaw(e.target.value);
        const skills = e.target.value.split(',').map((skill) => skill.trim()).filter(Boolean).slice(0, LIMITS.skillsPerCategory);
        change((current) => ({ ...current, skills: { ...current.skills, [category]: skills } }));
      }}
    />
  );
}

export function SkillsSection({ content, change }: Props) {
  return (
    <section aria-labelledby="sec-skills">
      <h2 id="sec-skills">Technical skills</h2>
      {SKILL_CATEGORIES.map((category) => (
        <SkillsField key={category} category={category} list={content.skills[category]} change={change} />
      ))}
    </section>
  );
}
