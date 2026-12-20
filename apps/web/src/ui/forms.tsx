import { type InputHTMLAttributes, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export function Field({ label, hint, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint ? (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Notice({ kind, children }: { kind: 'error' | 'info'; children: ReactNode }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`notice notice-${kind}`}>
      {children}
    </div>
  );
}

export function ErrorNotice({ message }: { message: string | null }) {
  return message ? <Notice kind="error">{message}</Notice> : null;
}

/** Runs a request, remembering whether it is under way and why it failed. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>): Promise<void> {
    setPending(true);
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong');
    } finally {
      setPending(false);
    }
  }

  return { pending, error, run, setError };
}

interface ConfirmProps {
  label: ReactNode;
  question: string;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
}

/** A second, explicit press for actions that are hard to take back. */
export function ConfirmButton({ label, question, confirmLabel, disabled = false, onConfirm }: ConfirmProps) {
  const [asking, setAsking] = useState(false);
  const confirm = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const owesFocus = useRef(false);
  /** Where focus waits while a confirmed action runs, and stays if the action takes the button away. */
  const waitingPlace = useRef<HTMLElement | null>(null);

  // Focus follows the buttons as they replace each other, so keyboard users never lose their place.
  useEffect(() => {
    if (asking) {
      owesFocus.current = true;
      confirm.current?.focus();
      return;
    }
    // A button that is still disabled cannot take focus yet.
    if (!owesFocus.current || disabled) return;
    owesFocus.current = false;
    // Someone who has moved on in the meantime is left where they are.
    if (document.activeElement === document.body || document.activeElement === waitingPlace.current) {
      trigger.current?.focus();
    }
  }, [asking, disabled]);

  // The reloaded list may drop this button after focus has returned to it. A layout effect runs while it is still there.
  useLayoutEffect(
    () => () => {
      if (trigger.current && trigger.current === document.activeElement) waitingPlace.current?.focus();
    },
    [],
  );

  if (!asking) {
    return (
      <button type="button" ref={trigger} className="secondary" disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="confirm" role="group" aria-label={question}>
      <span>{question}</span>
      <button
        type="button"
        ref={confirm}
        className="danger"
        disabled={disabled}
        onClick={(event) => {
          waitingPlace.current = event.currentTarget.closest<HTMLElement>('[role="region"], main');
          waitingPlace.current?.focus({ preventScroll: true });
          setAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      <button
        type="button"
        className="secondary"
        onClick={() => {
          waitingPlace.current = null;
          setAsking(false);
        }}
      >
        Cancel
      </button>
    </span>
  );
}
