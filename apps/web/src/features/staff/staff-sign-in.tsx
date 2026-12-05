import { lazy, Suspense, useCallback, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { api, setCsrfToken } from '../../api/client.ts';
import { useSession } from '../../session/session.tsx';
import { ErrorNotice } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { useLoad } from '../../ui/use-load.ts';

// Loaded only when used, so Clerk's code never reaches candidates.
const ClerkSignIn = lazy(async () => ({ default: (await import('./clerk-sign-in.tsx')).ClerkSignIn }));

const REASONS: Record<string, string> = {
  no_access: 'Your account has not been given access. Ask an administrator to add you, then sign in again.',
  sign_in_failed: 'Sign-in could not be verified. Please try again.',
  sign_in_unavailable: 'Single sign-on is not available at the moment. Please try again later.',
  too_many_attempts: 'Too many attempts. Please wait and try again.',
};

interface Options {
  provider: 'clerk' | 'entra';
  clerkPublishableKey: string | null;
}

function Provider({ options, onToken }: { options: Options; onToken: (token: string) => Promise<void> }) {
  if (options.provider === 'entra') {
    return (
      <p>
        <a className="button" href="/api/staff/sign-in/entra">
          Sign in with Microsoft
        </a>
      </p>
    );
  }
  if (!options.clerkPublishableKey) {
    return <ErrorNotice message="Clerk is not configured. Add the development keys to .env and restart the API." />;
  }
  return (
    <Suspense fallback={<p role="status">Loading sign-in…</p>}>
      <ClerkSignIn publishableKey={options.clerkPublishableKey} onToken={onToken} />
    </Suspense>
  );
}

export function StaffSignIn() {
  const { me, refresh } = useSession();
  const [params] = useSearchParams();
  const { data, error: loadError } = useLoad<Options>('/api/staff/sign-in/options');
  const [refused, setRefused] = useState<string | null>(null);
  const code = params.get('error');

  const onToken = useCallback(
    async (token: string) => {
      setRefused(null);
      try {
        const result = await api<{ csrfToken: string }>('/api/staff/sign-in/clerk', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}` },
        });
        setCsrfToken(result.csrfToken);
        await refresh();
      } catch (error) {
        setRefused((error as Error).message);
      }
    },
    [refresh],
  );

  if (me) return <Navigate to={me.type === 'staff' ? '/staff' : '/'} replace />;

  // The text comes from our own list, never from the address bar.
  const reason = code ? (REASONS[code] ?? REASONS.sign_in_failed) : null;
  return (
    <Page title="Staff sign in">
      <p>Coordinators, the execution team and administrators sign in with single sign-on.</p>
      <ErrorNotice message={refused ?? reason ?? loadError} />
      {data ? <Provider options={data} onToken={onToken} /> : null}
      <p>
        <Link to="/sign-in">Candidate sign in</Link>
      </p>
    </Page>
  );
}
