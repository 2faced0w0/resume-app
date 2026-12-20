import { type ReactNode, useState } from 'react';
import { busy } from './forms.tsx';

export interface LegalText {
  id: string;
  kind: 'consent' | 'nda';
  version: number;
  body: string;
}

export const DOCUMENT_NAMES = { consent: 'Consent form', nda: 'Non-disclosure agreement' } as const;

/** What the candidate agrees to, in the wording of the supplied NDA and consent template. */
const AGREEMENTS = {
  consent:
    'I have read and understood the Personal Information Consent Notice and agree to the collection and use of my information for the Maverick Learning Portal and associated training programme.',
  nda: 'I have read and agree to the Non-Disclosure and Confidentiality Agreement.',
} as const;

interface Props {
  documents: LegalText[];
  pending: boolean;
  onAccept: (documentIds: string[]) => void;
  children?: ReactNode;
}

export function DocumentAcceptance({ documents, pending, onAccept, children }: Props) {
  // Keyed by document, so newly published wording always starts unticked.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const agreed = documents.length > 0 && documents.every((document) => ticked[document.id]);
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
          <label className="check">
            <input
              type="checkbox"
              checked={ticked[document.id] ?? false}
              onChange={(event) => setTicked({ ...ticked, [document.id]: event.target.checked })}
            />
            <span>{AGREEMENTS[document.kind]}</span>
          </label>
        </section>
      ))}
      <div className="actions">
        <button
          type="button"
          disabled={!agreed}
          {...busy(pending)}
          onClick={() => onAccept(documents.map((document) => document.id))}
        >
          Accept NDA & Continue
        </button>
        {children}
      </div>
    </>
  );
}
