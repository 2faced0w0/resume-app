import { useState } from 'react';
import { api } from '../../api/client.ts';
import { DOCUMENT_NAMES, type LegalText } from '../../ui/documents.tsx';
import { ConfirmButton, ErrorNotice, Notice, useAction } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { useLoad } from '../../ui/use-load.ts';

function PublishForm({ onPublished }: { onPublished: () => void }) {
  const [kind, setKind] = useState<LegalText['kind']>('consent');
  const [body, setBody] = useState('');
  const [published, setPublished] = useState<string | null>(null);
  const { pending, error, run } = useAction();

  const publish = async () => {
    setPublished(null);
    const result = await api<{ version: number }>('/api/admin/legal-documents', {
      method: 'POST',
      body: { kind, body },
    });
    setPublished(`${DOCUMENT_NAMES[kind]} version ${result.version} published.`);
    setBody('');
    onPublished();
  };

  return (
    <section className="add-bar stacked glass" aria-labelledby="publish">
      <h2 id="publish">Publish new wording</h2>
      <div className="field">
        <label htmlFor="kind">Document</label>
        <select id="kind" value={kind} onChange={(event) => setKind(event.target.value as LegalText['kind'])}>
          <option value="consent">{DOCUMENT_NAMES.consent}</option>
          <option value="nda">{DOCUMENT_NAMES.nda}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="wording">New wording</label>
        <textarea id="wording" rows={10} maxLength={50_000} value={body} onChange={(event) => setBody(event.target.value)} />
      </div>
      <ErrorNotice message={error} />
      {published ? <Notice kind="info">{published}</Notice> : null}
      <ConfirmButton
        label="Publish new version"
        question="Every candidate will have to accept again. Publish?"
        confirmLabel="Yes, publish"
        disabled={pending || body.trim() === ''}
        onConfirm={() => void run(publish)}
      />
    </section>
  );
}

export function DocumentsPage() {
  const { data, error, reload } = useLoad<LegalText[]>('/api/admin/legal-documents');
  return (
    <Page title="Documents">
      <ErrorNotice message={error} />
      {data?.length === 0 ? <p>Nothing is published yet. Candidates cannot onboard until both documents are.</p> : null}
      {data?.map((document) => (
        <section key={document.id} className="panel" aria-labelledby={`current-${document.id}`}>
          <h2 id={`current-${document.id}`}>
            {DOCUMENT_NAMES[document.kind]} <span className="hint">current version {document.version}</span>
          </h2>
          <div className="legal" tabIndex={0} role="region" aria-label={`${DOCUMENT_NAMES[document.kind]} text`}>
            {document.body}
          </div>
        </section>
      ))}
      <PublishForm onPublished={reload} />
    </Page>
  );
}
