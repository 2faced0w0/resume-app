import type { OnboardingState, StaffRole } from '@mavericks/shared';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError, onSessionEnded, setCsrfToken } from '../api/client.ts';
import { Masthead } from '../ui/masthead.tsx';

export type Me = { userId: string; csrfToken: string } & (
  | { type: 'staff'; roles: StaffRole[]; batchIds: string[] }
  | { type: 'candidate'; onboardingState: OnboardingState; acceptedCurrentDocuments: boolean }
);

type State = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; me: Me | null };

interface Session {
  me: Me | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('SessionProvider is missing');
  return session;
}

async function fetchMe(): Promise<Me | null> {
  try {
    const me = await api<Me>('/api/me');
    setCsrfToken(me.csrfToken);
    return me;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    setCsrfToken(null);
    return null;
  }
}

/** Screens render only once the session is known, so every request already carries the right token. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  const refresh = useCallback(async () => {
    try {
      setState({ status: 'ready', me: await fetchMe() });
    } catch (error) {
      setState({ status: 'failed', message: error instanceof Error ? error.message : 'Something went wrong' });
    }
  }, []);

  const signOut = useCallback(async () => {
    await api('/api/sign-out', { method: 'POST' });
    await refresh();
  }, [refresh]);

  useEffect(() => {
    onSessionEnded(() => void refresh());
    void refresh();
  }, [refresh]);

  if (state.status === 'loading') {
    return (
      <>
        <Masthead />
        <p role="status">Loading…</p>
      </>
    );
  }
  if (state.status === 'failed') {
    return (
      <>
        <Masthead />
        <main id="main" className="page" tabIndex={-1}>
          <p role="alert" className="notice notice-error">
            {state.message}
          </p>
          <button type="button" onClick={() => void refresh()}>
            Try again
          </button>
        </main>
      </>
    );
  }
  return <SessionContext value={{ me: state.me, refresh, signOut }}>{children}</SessionContext>;
}
