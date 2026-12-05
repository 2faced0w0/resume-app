import { type ReactNode, useState } from 'react';

export interface LegalText {
  id: string;
  kind: 'consent' | 'nda';
  version: number;
  body: string;
}

export const DOCUMENT_NAMES = { consent: 'Consent form', nda: 'Non-disclosure agreement' } as const;

interface Props {
  documents: LegalText[];
  pending: boolean;
  onAccept: (documentIds: string[]) => void;
  children?: ReactNode;
}

export function DocumentAcceptance({ documents, pending, onAccept, children }: Props) {
  const [agreed, setAgreed] = useState(false);
  return (
    <>
      {documents.map((document) => (
        <section key={document.id} aria-labelledby={`doc-${document.id}`}>
          <h2 id={`doc-${document.id}`}>
            {DOCUMENT_NAMES[document.kind]} <span className="hint">version {document.version}</span>
          </h2>
          {/* Focusable so that long text can be scrolled from the keyboard. */}
          <div className="legal" tabIndex={0} role="region" aria-label={`${DOCUMENT_NAMES[document.kind]} text`}>
            {document.body}
          </div>
        </section>
      ))}
      <label className="check">
        <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
        <span>I have read and accept the consent form and the non-disclosure agreement.</span>
      </label>
      <div className="actions">
        <button
          type="button"
          disabled={!agreed || pending}
          onClick={() => onAccept(documents.map((document) => document.id))}
        >
          Accept and continue
        </button>
        {children}
      </div>
    </>
  );
}
