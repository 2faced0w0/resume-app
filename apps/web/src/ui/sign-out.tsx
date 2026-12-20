import { useSession } from '../session/session.tsx';
import { busy, ErrorNotice, useAction } from './forms.tsx';

export function SignOutButton() {
  const { signOut } = useSession();
  const { pending, error, run } = useAction();
  return (
    <>
      <button type="button" className="secondary" {...busy(pending)} onClick={() => void run(signOut)}>
        Sign out
      </button>
      <ErrorNotice message={error} />
    </>
  );
}
