import { type InputHTMLAttributes, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export function Field({ label, hint, 'aria-describedby': also, ...input }: FieldProps) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, also].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={describedBy} {...input} />
      {hint ? (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Notice({ kind, id, children }: { kind: 'error' | 'info'; id?: string; children: ReactNode }) {
  // Readers speak words added to a status region they already know, but often miss one that arrives complete. Errors use
  // an alert, which they do speak on arrival.
  const [arrived, setArrived] = useState(kind === 'error');
  useEffect(() => setArrived(true), []);
  return (
    <div id={id} role={kind === 'error' ? 'alert' : 'status'} className={`notice notice-${kind}`}>
      {arrived ? children : null}
    </div>
  );
}

export function ErrorNotice({ message, id }: { message: string | null; id?: string }) {
  return message ? (
    <Notice kind="error" id={id}>
      {message}
    </Notice>
  ) : null;
}

/** Marks a button as busy without taking it out of the tab order, so keyboard focus stays where it was. */
export function busy(pending: boolean): { 'aria-disabled'?: true } {
  return pending ? { 'aria-disabled': true } : {};
}

/** Runs a request, remembering whether it is under way and why it failed. A second request waits for the first. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const underWay = useRef(false);

  async function run(work: () => Promise<unknown>): Promise<void> {
    if (underWay.current) return;
    underWay.current = true;
    setPending(true);
    setError(null);
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong');
    } finally {
      underWay.current = false;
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
