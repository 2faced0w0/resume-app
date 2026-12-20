import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api, setCsrfToken } from '../../api/client.ts';
import { useSession } from '../../session/session.tsx';
import { busy, ErrorNotice, Field, useAction } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';

export function CandidateSignIn() {
  const { me, refresh } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { pending, error, run } = useAction();

  if (me) return <Navigate to="/" replace />;

  const signIn = async () => {
    const result = await api<{ csrfToken: string }>('/api/candidate/sign-in', {
      method: 'POST',
      body: { email, password },
    });
    setCsrfToken(result.csrfToken);
    await refresh();
  };

  return (
    <Page title="Candidate sign in">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(signIn);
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
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <ErrorNotice message={error} />
        <button type="submit" {...busy(pending)}>
          Sign in
        </button>
      </form>
      <p>
        <Link to="/forgot-password">I forgot my password</Link>
      </p>
      <p className="hint">Accounts are created by invitation only. Ask your batch coordinator if you need one.</p>
      <p>
        <Link to="/staff/sign-in">Hexaware staff sign in</Link>
      </p>
    </Page>
  );
}
