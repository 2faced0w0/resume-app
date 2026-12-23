import { pageBudget, type ProfileContent, submitIssues } from '@mavericks/shared';
import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../../api/client.ts';
import { useSession } from '../../session/session.tsx';
import { busy, ErrorNotice, Notice, useAction } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { SignOutButton } from '../../ui/sign-out.tsx';
import { useLoad } from '../../ui/use-load.ts';
import { describeIssue } from './issues.ts';
import { Preview } from './preview.tsx';
import { CertificationsSection, EducationSection, ExperienceSection, HeaderSection, ProjectsSection, SkillsSection, SummarySection } from './sections.tsx';
import { type SaveStatus, useDraft } from './use-draft.ts';

interface Loaded {
  content: ProfileContent;
  revision: number;
  submittedVersion: number | null;
  hasUnsubmittedChanges: boolean;
}
interface VersionRow {
  version: number;
  createdAt: string;
}

const SECTION_NAMES = {
  header: 'About you',
  summary: 'Summary',
  experience: 'Experience',
  projects: 'Projects',
  education: 'Education',
  certifications: 'Certifications',
  skills: 'Skills',
} as const;

function saveText(status: SaveStatus): string {
  switch (status.kind) {
    case 'saved':
      return 'All changes are saved.';
    case 'saving':
      return 'Saving…';
    case 'unsaved':
      return 'Changes not saved yet. They save by themselves when you pause.';
    case 'invalid':
      return `Not saved: ${status.message}`;
    case 'conflict':
      return 'This resume was changed in another window or tab. Reload to see the latest version.';
    case 'failed':
      return `Not saved: ${status.message}`;
  }
}

function Meter({ content }: { content: ProfileContent }) {
  const budget = pageBudget(content);
  const used = Math.round(budget.usedPercent);
  return (
    <section aria-labelledby="meter-heading" className="meter">
      <h2 id="meter-heading">Page space</h2>
      <meter min={0} max={100} low={80} high={90} optimum={50} value={Math.min(used, 100)} aria-label="Page space used">
        {used}%
      </meter>
      <p>
        {used}% of one page used.{' '}
        {budget.fits ? 'It fits.' : 'It is too long. Shorten the biggest sections before you submit.'}
      </p>
      <ul className="hint">
        {Object.entries(budget.sections)
          .filter(([, points]) => points > 0)
          .sort(([, a], [, b]) => b - a)
          .map(([name, points]) => (
            <li key={name}>
              {SECTION_NAMES[name as keyof typeof SECTION_NAMES]}: {Math.round((points / budget.limitPoints) * 100)}%
            </li>
          ))}
      </ul>
    </section>
  );
}

function Editor({ initial, reload }: { initial: Loaded; reload: () => void }) {
  const draft = useDraft(initial);
  const { content, change, status } = draft;
  const versions = useLoad<VersionRow[]>('/api/profile/versions');
  const submit = useAction();
  const budget = pageBudget(content);
  const issues = [...submitIssues(content), ...(budget.fits ? [] : ['page'])];
  const [submittedVersion, setSubmittedVersion] = useState<number | null>(null);

  const send = async () => {
    if (!(await draft.flush())) throw new Error('Your changes could not be saved yet, so nothing was submitted.');
    const result = await api<{ version: number }>('/api/profile/submit', { method: 'POST', body: { revision: draft.revision() } });
    setSubmittedVersion(result.version);
    versions.reload();
  };

  return (
    <div className="builder-grid">
      <form className="builder-form" onSubmit={(event) => event.preventDefault()} onBlur={() => void draft.flush()} aria-label="Resume details">
        <HeaderSection content={content} change={change} />
        <SummarySection content={content} change={change} />
        <ExperienceSection content={content} change={change} />
        <ProjectsSection content={content} change={change} />
        <EducationSection content={content} change={change} />
        <CertificationsSection content={content} change={change} />
        <SkillsSection content={content} change={change} />
      </form>
      <aside className="builder-side" aria-label="Resume progress">
        <p role="status" className={`save save-${status.kind}`}>
          {saveText(status)}
        </p>
        {status.kind === 'conflict' ? (
          <button type="button" className="secondary" onClick={reload}>
            Reload the latest version
          </button>
        ) : null}
        <Meter content={content} />
        <section aria-labelledby="check-heading">
          <h2 id="check-heading">Before you submit</h2>
          {issues.length === 0 ? (
            <p>Everything needed is filled in.</p>
          ) : (
            <ul>
              {issues.map((path) => (
                <li key={path}>{describeIssue(path)}</li>
              ))}
            </ul>
          )}
          <ErrorNotice message={submit.error} />
          {submittedVersion !== null ? <Notice kind="info">Submitted as version {submittedVersion}.</Notice> : null}
          <button
            type="button"
            {...busy(submit.pending)}
            disabled={issues.length > 0}
            onClick={() => void submit.run(send)}
          >
            Submit resume
          </button>
        </section>
        <section aria-labelledby="versions-heading">
          <h2 id="versions-heading">Submitted versions</h2>
          {versions.data && versions.data.length > 0 ? (
            <ul>
              {versions.data.map((row) => (
                <li key={row.version}>
                  Version {row.version}, {new Date(row.createdAt).toLocaleDateString()}
                  <span className="downloads">
                    {(['docx', 'pdf'] as const).map((format) => (
                      <a
                        key={format}
                        className="button"
                        href={`/api/profile/versions/${row.version}/resume.${format}`}
                        aria-label={`Download ${format === 'docx' ? 'Word' : 'PDF'}, version ${row.version}`}
                        download
                      >
                        Download {format === 'docx' ? 'Word' : 'PDF'}
                      </a>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">Nothing submitted yet.</p>
          )}
        </section>
        <Preview content={content} budget={budget} />
      </aside>
    </div>
  );
}

export function ProfileBuilder() {
  const { me } = useSession();
  const { data, error, reload } = useLoad<Loaded>(me?.type === 'candidate' && me.acceptedCurrentDocuments ? '/api/profile' : null);
  if (!me) return <Navigate to="/sign-in" replace />;
  if (me.type === 'staff') return <Navigate to="/staff" replace />;
  if (!me.acceptedCurrentDocuments) return <Navigate to="/documents" replace />;
  return (
    <Page title="Your resume" wide>
      <p>
        <Link to="/">Back to your home page</Link>
      </p>
      <ErrorNotice message={error} />
      {data ? <Editor key={data.revision} initial={data} reload={reload} /> : error ? null : <p role="status">Loading your resume…</p>}
      <SignOutButton />
    </Page>
  );
}
