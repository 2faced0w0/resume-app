import { Link, Navigate, useNavigate } from 'react-router';
import { api } from '../../api/client.ts';
import { useSession } from '../../session/session.tsx';
import { DocumentAcceptance, type LegalText } from '../../ui/documents.tsx';
import { ErrorNotice, useAction } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { SignOutButton } from '../../ui/sign-out.tsx';
import { useLoad } from '../../ui/use-load.ts';

export function Home() {
  const { me } = useSession();
  if (!me) return <Navigate to="/sign-in" replace />;
  if (me.type === 'staff') return <Navigate to="/staff" replace />;
  if (!me.acceptedCurrentDocuments) return <Navigate to="/documents" replace />;
  return (
    <Page title="Welcome">
      <p>You are signed in. Build your one-page resume here. Your work is saved as you go.</p>
      <p>
        <Link to="/profile">Open your resume</Link>
      </p>
      <SignOutButton />
    </Page>
  );
}

export function UpdatedDocuments() {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const pendingReading = me?.type === 'candidate' && !me.acceptedCurrentDocuments;
  const { data, error: loadError, reload } = useLoad<{ documents: LegalText[] }>(
    pendingReading ? '/api/candidate/documents' : null,
  );
  const { pending, error, run } = useAction();

  if (!pendingReading) return <Navigate to="/" replace />;

  const accept = async (documentIds: string[]) => {
    try {
      await api('/api/candidate/documents/accept', { method: 'POST', body: { documentIds } });
    } catch (failure) {
      reload();
      throw failure;
    }
    await refresh();
    await navigate('/');
  };

  return (
    <Page title="Please read the updated documents">
      <ErrorNotice message={error ?? loadError} />
      {data ? (
        <DocumentAcceptance documents={data.documents} pending={pending} onAccept={(ids) => void run(() => accept(ids))} />
      ) : null}
      <SignOutButton />
    </Page>
  );
}
