import { useSearchParams } from 'react-router';
import { ErrorNotice } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { useLoad } from '../../ui/use-load.ts';
import { useStaff } from '../staff/staff-layout.tsx';
import { CandidateTable, type Candidate } from './candidate-table.tsx';
import { ImportForm, InviteForm } from './invite-forms.tsx';

interface Batch {
  id: string;
  code: string;
  name: string;
}

function BatchCandidates({ batchId }: { batchId: string }) {
  const staff = useStaff();
  const admin = staff?.roles.includes('admin') ?? false;
  const canInvite = admin || Boolean(staff?.roles.includes('coordinator') && staff.batchIds.includes(batchId));
  const { data, error, reload } = useLoad<Candidate[]>(`/api/batches/${batchId}/candidates`);

  return (
    <div className={canInvite ? 'bench with-side' : 'bench'}>
      <div className="bench-list">
        <ErrorNotice message={error} />
        {data ? (
          <CandidateTable batchId={batchId} candidates={data} canInvite={canInvite} canDisable={admin} onChange={reload} />
        ) : null}
      </div>
      {canInvite ? (
        <div className="side glass">
          <InviteForm batchId={batchId} onInvited={reload} />
          <ImportForm batchId={batchId} onInvited={reload} />
        </div>
      ) : null}
    </div>
  );
}

export function CandidatesPage() {
  const [params, setParams] = useSearchParams();
  const { data: batches, error } = useLoad<Batch[]>('/api/batches');
  const assigned = useStaff()?.batchIds ?? [];
  // Without a choice in the address, open on a batch this person can work in.
  const selected =
    batches?.find((batch) => batch.id === params.get('batch')) ??
    batches?.find((batch) => assigned.includes(batch.id)) ??
    batches?.[0];

  return (
    <Page title="Candidates">
      <ErrorNotice message={error} />
      {batches && !selected ? (
        <p className="empty">No batches are available to you yet. A Training Manager creates batches and assigns coordinators.</p>
      ) : null}
      {selected ? (
        <>
          <div className="field batch-pick">
            <label htmlFor="batch">Batch</label>
            <select id="batch" value={selected.id} onChange={(event) => setParams({ batch: event.target.value })}>
              {batches?.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.code} · {batch.name}
                </option>
              ))}
            </select>
          </div>
          {/* Keyed, so that nothing typed or previewed for one batch carries over to another. */}
          <BatchCandidates key={selected.id} batchId={selected.id} />
        </>
      ) : null}
    </Page>
  );
}
