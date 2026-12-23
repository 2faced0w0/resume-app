import { type PageBudget, type ProfileContent, SKILL_CATEGORIES, SKILL_CATEGORY_LABELS } from '@mavericks/shared';

const when = (start: string, end: string, current: boolean) =>
  [start, current ? 'Present' : end].filter(Boolean).join(' – ');

/** A plain-text picture of the resume. The downloadable file is made separately, so this is a guide to length and order. */
export function Preview({ content, budget }: { content: ProfileContent; budget: PageBudget }) {
  const { header, skills } = content;
  const contact = [header.location, header.phone, header.email, header.linkedin, header.github].filter(Boolean);
  const skillRows = SKILL_CATEGORIES.filter((category) => skills[category].length > 0);
  return (
    <section aria-labelledby="preview-heading" className="preview-wrap">
      <h2 id="preview-heading">Preview</h2>
      <div className={`sheet${budget.fits ? '' : ' over'}`} aria-hidden="true">
        <p className="sheet-name">{header.name || 'Your name'}</p>
        <p className="sheet-title">{header.title}</p>
        <p className="sheet-contact">{contact.join(' · ')}</p>
        {content.summary ? (
          <>
            <p className="sheet-h">Professional summary</p>
            <p>{content.summary}</p>
          </>
        ) : null}
        {content.experience.length > 0 ? <p className="sheet-h">Experience</p> : null}
        {content.experience.map((role, index) => (
          <div key={index}>
            <p className="sheet-row">
              <strong>{[role.role, role.employer].filter(Boolean).join(', ')}</strong>
              <span>{when(role.start, role.end, role.current)}</span>
            </p>
            <ul>{role.bullets.filter(Boolean).map((bullet, at) => <li key={at}>{bullet}</li>)}</ul>
          </div>
        ))}
        {content.projects.length > 0 ? <p className="sheet-h">Selected projects</p> : null}
        {content.projects.map((project, index) => (
          <p key={index}>
            <strong>{project.name}</strong> {project.technologies ? `(${project.technologies})` : ''} {project.year} {project.description}
          </p>
        ))}
        {content.education.length > 0 ? <p className="sheet-h">Education</p> : null}
        {content.education.map((entry, index) => (
          <p key={index}>{[entry.degree, entry.institution, entry.year].filter(Boolean).join(', ')}</p>
        ))}
        {content.certifications.length > 0 ? <p className="sheet-h">Certifications</p> : null}
        {content.certifications.map((entry, index) => (
          <p key={index}>{[entry.name, entry.issuer, entry.year].filter(Boolean).join(', ')}</p>
        ))}
        {skillRows.length > 0 ? <p className="sheet-h">Technical skills</p> : null}
        {skillRows.map((category) => (
          <p key={category}>
            <strong>{SKILL_CATEGORY_LABELS[category]}:</strong> {skills[category].join(', ')}
          </p>
        ))}
      </div>
    </section>
  );
}
