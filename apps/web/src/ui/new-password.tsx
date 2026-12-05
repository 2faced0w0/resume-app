import { useState } from 'react';
import { ErrorNotice, Field, useAction } from './forms.tsx';

const MIN_LENGTH = 12;
const MAX_LENGTH = 128;

export function NewPasswordForm({ onSave }: { onSave: (password: string) => Promise<unknown> }) {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const { pending, error, run, setError } = useAction();
  const common = { type: 'password', autoComplete: 'new-password', required: true, maxLength: MAX_LENGTH };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (password !== repeat) return setError('The two passwords do not match.');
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
      <Field {...common} label="Repeat the password" value={repeat} onChange={(event) => setRepeat(event.target.value)} />
      <ErrorNotice message={error} />
      <button type="submit" disabled={pending}>
        Save password
      </button>
    </form>
  );
}
