import { ClerkProvider, SignIn, useAuth, useClerk } from '@clerk/react';
import { useEffect, useRef } from 'react';

type OnToken = (token: string) => Promise<void>;

function Exchange({ onToken }: { onToken: OnToken }) {
  const { isSignedIn, getToken } = useAuth();
  const clerk = useClerk();
  const busy = useRef(false);

  useEffect(() => {
    if (!isSignedIn || busy.current) return;
    busy.current = true;
    void (async () => {
      const token = await getToken();
      // Clerk only proves who this is. The application keeps its own session, so Clerk's is ended at once.
      // The empty callback stops Clerk from navigating away.
      await clerk.signOut(() => {});
      if (token) await onToken(token);
      busy.current = false;
    })();
  }, [isSignedIn, getToken, clerk, onToken]);

  return isSignedIn ? <p role="status">Checking your access…</p> : <SignIn routing="hash" withSignUp={false} />;
}

/** Local development only: the API refuses Clerk in any other mode. */
export function ClerkSignIn({ publishableKey, onToken }: { publishableKey: string; onToken: OnToken }) {
  return (
    <ClerkProvider publishableKey={publishableKey}>
      <Exchange onToken={onToken} />
    </ClerkProvider>
  );
}
