import { useId, useState } from 'react';
import { busy, ErrorNotice, Field, useAction } from './forms.tsx';

const MIN_LENGTH = 12;
const MAX_LENGTH = 128;

export function NewPasswordForm({ onSave }: { onSave: (password: string) => Promise<unknown> }) {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  /** Counts refusals, so the same message is a new element, and so is spoken again, each time. */
  const [mismatches, setMismatches] = useState(0);
  const { pending, error, run, setError } = useAction();
  const messageId = useId();
  const common = { type: 'password', autoComplete: 'new-password', required: true, maxLength: MAX_LENGTH };
  const doNotMatch = error !== null && mismatches > 0 && password !== repeat;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (password !== repeat) {
          setMismatches((count) => count + 1);
          return setError('The two passwords do not match.');
        }
        setMismatches(0);
        void run(() => onSave(password));
      }}
    >
      <Field
        {...common}
        label="New password"
        hint={`At least ${MIN_LENGTH} characters. A short sentence works well.`}
        minLength={MIN_LENGTH}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Field
        {...common}
        label="Repeat the password"
        aria-invalid={doNotMatch || undefined}
        aria-describedby={doNotMatch ? messageId : undefined}
        value={repeat}
        onChange={(event) => setRepeat(event.target.value)}
      />
      <ErrorNotice key={mismatches} id={doNotMatch ? messageId : undefined} message={error} />
      <button type="submit" {...busy(pending)}>
        Save password
      </button>
    </form>
  );
}
