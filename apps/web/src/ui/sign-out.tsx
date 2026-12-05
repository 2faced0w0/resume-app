import { useSession } from '../session/session.tsx';
import { ErrorNotice, useAction } from './forms.tsx';

export function SignOutButton() {
  const { signOut } = useSession();
  const { pending, error, run } = useAction();
  return (
    <>
      <button type="button" className="secondary" disabled={pending} onClick={() => void run(signOut)}>
        Sign out
      </button>
      <ErrorNotice message={error} />
    </>
  );
}
