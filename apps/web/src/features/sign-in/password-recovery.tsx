import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client.ts';
import { useSession } from '../../session/session.tsx';
import { busy, ErrorNotice, Field, Notice, useAction } from '../../ui/forms.tsx';
import { NewPasswordForm } from '../../ui/new-password.tsx';
import { Page } from '../../ui/page.tsx';
import { useLinkToken } from '../../ui/use-link-token.ts';

const backToSignIn = (
  <p>
    <Link to="/sign-in">Back to sign in</Link>
  </p>
);

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const { pending, error, run } = useAction();

  const request = async () => {
    const result = await api<{ message: string }>('/api/candidate/forgot-password', {
      method: 'POST',
      body: { email },
    });
    setSent(result.message);
  };

  return (
    <Page title="Forgotten password">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(request);
        }}
      >
        <Field
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <ErrorNotice message={error} />
        <button type="submit" {...busy(pending)}>
          Send reset link
        </button>
      </form>
      {sent ? <Notice kind="info">{sent}</Notice> : null}
      {backToSignIn}
    </Page>
  );
}

export function ResetPassword() {
  const token = useLinkToken();
  const { refresh } = useSession();
  const [done, setDone] = useState(false);

  const save = async (password: string) => {
    await api('/api/candidate/reset-password', { method: 'POST', body: { token, password } });
    setDone(true);
    // Resetting ends every session, including one open in this browser.
    await refresh();
  };

  if (done) {
    return (
      <Page title="Password changed">
        <p>Your new password is saved.</p>
        <p>
          <Link to="/sign-in" replace>
            Go to sign in
          </Link>
        </p>
      </Page>
    );
  }
  return (
    <Page title="Choose a new password">
      {token ? (
        <NewPasswordForm onSave={save} />
      ) : (
        <ErrorNotice message="This link is incomplete. Open it again from your email." />
      )}
      <p>
        <Link to="/forgot-password">Request a new link</Link>
      </p>
      {backToSignIn}
    </Page>
  );
}
