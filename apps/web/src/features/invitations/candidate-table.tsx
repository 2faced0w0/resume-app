import type { OnboardingState } from '@mavericks/shared';
import { useState } from 'react';
import { api } from '../../api/client.ts';
import { DataTable } from '../../ui/data-table.tsx';
import { busy, ConfirmButton, ErrorNotice, Notice, useAction } from '../../ui/forms.tsx';
import { StatusChip, type Tone } from '../../ui/status-chip.tsx';

export interface Candidate {
  userId: string;
  candidateId: string;
  name: string;
  email: string;
  state: OnboardingState;
  deliveryStatus: 'pending' | 'sent' | 'failed' | null;
  revoked: boolean;
  expiresAt: string | null;
}

const STATES: Record<OnboardingState, { label: string; tone: Tone }> = {
  invited: { label: 'Invited', tone: 'info' },
  consented: { label: 'Documents accepted', tone: 'info' },
  declined: { label: 'Declined', tone: 'bad' },
  expired: { label: 'Invitation expired', tone: 'warn' },
  activated: { label: 'Account set up', tone: 'ok' },
  profile_in_progress: { label: 'Profile in progress', tone: 'info' },
  ready: { label: 'Ready', tone: 'ok' },
  stale: { label: 'Update needed', tone: 'warn' },
  disabled: { label: 'Disabled', tone: 'bad' },
};
const NOT_YET_ACTIVE: ReadonlySet<OnboardingState> = new Set(['invited', 'consented', 'declined', 'expired']);

function invitationText(candidate: Candidate): string {
  if (!NOT_YET_ACTIVE.has(candidate.state)) return '—';
  if (candidate.revoked) return 'Revoked';
  if (candidate.deliveryStatus === 'failed') return 'Not delivered';
  const until = candidate.expiresAt ? new Date(candidate.expiresAt).toLocaleDateString('en-GB') : '';
  return candidate.deliveryStatus === 'sent' ? `Sent, valid to ${until}` : 'Sending';
}

interface Props {
  batchId: string;
  candidates: Candidate[];
  canInvite: boolean;
  canDisable: boolean;
  onChange: () => void;
}

function useCandidateActions(batchId: string, onChange: () => void) {
  const [message, setMessage] = useState<string | null>(null);
  const action = useAction();
  const perform = (work: () => Promise<string>) => {
    setMessage(null);
    void action.run(async () => {
      setMessage(await work());
      onChange();
    });
  };
  const base = `/api/batches/${batchId}/candidates`;

  return {
    message,
    pending: action.pending,
    error: action.error,
    resend: (candidate: Candidate) =>
      perform(async () => {
        const result = await api<{ deliveryStatus: string }>(`${base}/${candidate.userId}/resend`, { method: 'POST' });
        if (result.deliveryStatus === 'failed') throw new Error(`The email to ${candidate.name} could not be delivered.`);
        return `New invitation sent to ${candidate.name}.`;
      }),
    revoke: (candidate: Candidate) =>
      perform(async () => {
        await api(`${base}/${candidate.userId}/revoke`, { method: 'POST' });
        return `Invitation revoked for ${candidate.name}.`;
      }),
    setAccess: (candidate: Candidate, verb: 'disable' | 'enable') =>
      perform(async () => {
        await api(`/api/admin/users/${candidate.userId}/${verb}`, { method: 'POST' });
        return `${candidate.name} is now ${verb}d.`;
      }),
  };
}

type Actions = ReturnType<typeof useCandidateActions>;

function RowActions({ candidate, actions, canInvite, canDisable }: { candidate: Candidate; actions: Actions } & Pick<Props, 'canInvite' | 'canDisable'>) {
  const waiting = NOT_YET_ACTIVE.has(candidate.state);
  const open = (candidate.state === 'invited' || candidate.state === 'consented') && !candidate.revoked;
  const { pending } = actions;
  return (
    <div className="row-actions">
      {canInvite && waiting ? (
        <button type="button" className="secondary" {...busy(pending)} onClick={() => actions.resend(candidate)}>
          Resend<span className="visually-hidden"> invitation to {candidate.name}</span>
        </button>
      ) : null}
      {canInvite && open ? (
        <ConfirmButton
          label={
            <>
              Revoke invitation<span className="visually-hidden"> for {candidate.name}</span>
            </>
          }
          question="The link stops working. Revoke?"
          confirmLabel="Yes, revoke"
          disabled={pending}
          onConfirm={() => actions.revoke(candidate)}
        />
      ) : null}
      {canDisable && candidate.state !== 'disabled' ? (
        <ConfirmButton
          label={
            <>
              Disable<span className="visually-hidden"> {candidate.name}</span>
            </>
          }
          question="Sign them out and block access?"
          confirmLabel="Yes, disable"
          disabled={pending}
          onConfirm={() => actions.setAccess(candidate, 'disable')}
        />
      ) : null}
      {canDisable && candidate.state === 'disabled' ? (
        <button type="button" className="secondary" {...busy(pending)} onClick={() => actions.setAccess(candidate, 'enable')}>
          Enable<span className="visually-hidden"> {candidate.name}</span>
        </button>
      ) : null}
    </div>
  );
}

export function CandidateTable({ batchId, candidates, canInvite, canDisable, onChange }: Props) {
  const actions = useCandidateActions(batchId, onChange);
  if (candidates.length === 0) return <p className="empty">No candidates in this batch yet.</p>;
  const controls = canInvite || canDisable;
  const columns = ['Candidate ID', 'Name', 'Email', 'Status', 'Invitation', ...(controls ? ['Actions'] : [])];
  const rows = candidates.map((candidate) => ({
    key: candidate.userId,
    cells: [
      candidate.candidateId,
      candidate.name,
      candidate.email,
      <StatusChip tone={STATES[candidate.state].tone}>{STATES[candidate.state].label}</StatusChip>,
      invitationText(candidate),
      ...(controls
        ? [<RowActions candidate={candidate} actions={actions} canInvite={canInvite} canDisable={canDisable} />]
        : []),
    ],
  }));
  return (
    <>
      <ErrorNotice message={actions.error} />
      {actions.message ? <Notice kind="info">{actions.message}</Notice> : null}
      <DataTable region="Candidate list" caption="Candidates in this batch" columns={columns} rows={rows} rowHeader />
    </>
  );
}
