import type { ReactNode, TextareaHTMLAttributes } from 'react';
import { useId, useState } from 'react';
import { Field } from '../../ui/forms.tsx';

export { Field };

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  /** Shown as "12 of 450" and read out when it is close to the limit. */
  limit?: number;
}

export function TextArea({ label, hint, limit, value, ...rest }: TextAreaProps) {
  const id = useId();
  const length = typeof value === 'string' ? value.length : 0;
  const describedBy = [hint ? `${id}-hint` : null, limit ? `${id}-count` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={3} value={value} maxLength={limit} aria-describedby={describedBy} {...rest} />
      {hint ? (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
      {limit ? (
        <p id={`${id}-count`} className="hint count">
          {length} of {limit} characters
        </p>
      ) : null}
    </div>
  );
}

interface EntryProps {
  title: string;
  onRemove: () => void;
  children: ReactNode;
}

/** One repeated entry, such as a single role. Removing needs a second press so a stray click loses nothing. */
export function Entry({ title, onRemove, children }: EntryProps) {
  const [asking, setAsking] = useState(false);
  return (
    <fieldset className="entry">
      <legend>{title}</legend>
      {children}
      <div className="entry-actions">
        {asking ? (
          <>
            <button type="button" className="danger" onClick={onRemove}>
              Yes, remove {title}
            </button>
            <button type="button" className="secondary" onClick={() => setAsking(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" className="secondary" onClick={() => setAsking(true)}>
            Remove {title}
          </button>
        )}
      </div>
    </fieldset>
  );
}
