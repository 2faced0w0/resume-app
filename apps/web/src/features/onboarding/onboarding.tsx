import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client.ts';
import { DocumentAcceptance, type LegalText } from '../../ui/documents.tsx';
import { ConfirmButton, ErrorNotice, useAction } from '../../ui/forms.tsx';
import { NewPasswordForm } from '../../ui/new-password.tsx';
import { Page } from '../../ui/page.tsx';
import { Steps, STEPS_TEXT_ID } from '../../ui/steps.tsx';
import { useLinkToken } from '../../ui/use-link-token.ts';

interface Invitation {
  name: string;
  step: 'consent' | 'password';
  documents: LegalText[];
}

type Ending = 'activated' | 'declined' | null;

const post = <T,>(path: string, body: object) => api<T>(`/api/onboarding/${path}`, { method: 'POST', body });

function Finished({ ending }: { ending: Exclude<Ending, null> }) {
  if (ending === 'declined') {
    return (
      <Page title="You declined">
        <p>No account has been created. Your batch coordinator has been told, and can send a new invitation.</p>
      </Page>
    );
  }
  return (
    <Page title="Your account is ready">
      <p>Sign in with your email address and the password you just chose.</p>
      <p>
        <Link to="/sign-in" replace>
          Go to sign in
        </Link>
      </p>
    </Page>
  );
}

function useInvitation(token: string | null) {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [problem, setProblem] = useState<string | null>(
    token ? null : 'This link is incomplete. Open it again from your invitation email.',
  );
  const load = useCallback(async () => {
    if (!token) return;
    try {
      setInvitation(await post<Invitation>('state', { token }));
    } catch (error) {
      setProblem((error as Error).message);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  return { invitation, problem, load };
}

export function Onboarding() {
  const token = useLinkToken();
  const { invitation, problem, load } = useInvitation(token);
  const [ending, setEnding] = useState<Ending>(null);
  const { pending, error, run } = useAction();

  const accept = (documentIds: string[]) =>
    run(async () => {
      try {
        await post('decision', { token, decision: 'accepted', documentIds });
      } finally {
        // Reloading shows the next step, or the new wording if the documents changed meanwhile.
        await load();
      }
    });

  const decline = () =>
    run(async () => {
      await post('decision', { token, decision: 'declined', documentIds: [] });
      setEnding('declined');
    });

  const setPassword = async (password: string) => {
    await post('password', { token, password });
    setEnding('activated');
  };

  if (ending) return <Finished ending={ending} />;
  if (problem || !invitation) {
    return (
      <Page title="Your invitation">
        {problem ? <ErrorNotice message={problem} /> : <p role="status">Checking your link…</p>}
      </Page>
    );
  }
  if (invitation.step === 'password') {
    return (
      <Page title="Set your password" above={<Steps current={2} total={2} />} describedBy={STEPS_TEXT_ID}>
        <NewPasswordForm onSave={setPassword} />
      </Page>
    );
  }
  return (
    <Page title="Consent and agreement" above={<Steps current={1} total={2} />} describedBy={STEPS_TEXT_ID}>
      <p>Welcome, {invitation.name}. Please read both documents before you continue.</p>
      <ErrorNotice message={error} />
      <DocumentAcceptance documents={invitation.documents} pending={pending} onAccept={(ids) => void accept(ids)}>
        <ConfirmButton
          label="Decline"
          question="Decline and stop onboarding?"
          confirmLabel="Yes, decline"
          disabled={pending}
          onConfirm={() => void decline()}
        />
      </DocumentAcceptance>
    </Page>
  );
}
