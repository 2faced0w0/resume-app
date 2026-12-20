import { useState } from 'react';
import { api } from '../../api/client.ts';
import { busy, ErrorNotice, Field, useAction } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { useLoad } from '../../ui/use-load.ts';
import type { StaffMember } from './types.ts';

interface Batch {
  id: string;
  code: string;
  name: string;
  coordinators: { userId: string }[];
}

type Perform = (work: () => Promise<unknown>) => void;

interface CardProps {
  batch: Batch;
  staff: StaffMember[];
  pending: boolean;
  perform: Perform;
}

function BatchSection({ batch, staff, pending, perform }: CardProps) {
  const [chosen, setChosen] = useState('');
  const assigned = new Set(batch.coordinators.map((entry) => entry.userId));
  const available = staff.filter((person) => person.roles.includes('coordinator') && !assigned.has(person.id));
  const path = (userId: string) => `/api/admin/batches/${batch.id}/coordinators/${userId}`;
  const nameOf = (userId: string) => staff.find((person) => person.id === userId)?.name ?? 'Unknown person';

  return (
    <section className="panel" aria-labelledby={`batch-${batch.id}`}>
      <h2 id={`batch-${batch.id}`}>
        {batch.code} · {batch.name}
      </h2>
      <ul>
        {batch.coordinators.map(({ userId }) => (
          <li key={userId}>
            {nameOf(userId)}{' '}
            <button
              type="button"
              className="secondary"
              {...busy(pending)}
              onClick={() => perform(() => api(path(userId), { method: 'DELETE' }))}
            >
              Remove<span className="visually-hidden"> {nameOf(userId)}</span>
            </button>
          </li>
        ))}
        {assigned.size === 0 ? <li className="hint">No coordinator yet.</li> : null}
      </ul>
      <form
        className="inline"
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen) perform(() => api(path(chosen), { method: 'PUT' }));
          setChosen('');
        }}
      >
        <label htmlFor={`add-${batch.id}`}>Add coordinator</label>
        <select id={`add-${batch.id}`} value={chosen} required onChange={(event) => setChosen(event.target.value)}>
          <option value="">Choose a person</option>
          {available.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name} ({person.email})
            </option>
          ))}
        </select>
        <button type="submit" {...busy(pending)}>
          Assign
        </button>
      </form>
    </section>
  );
}

function CreateBatch({ pending, perform }: { pending: boolean; perform: Perform }) {
  const [values, setValues] = useState({ code: '', name: '' });
  return (
    <section className="add-bar glass" aria-labelledby="new-batch">
      <h2 id="new-batch">New batch</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          perform(async () => {
            await api('/api/admin/batches', { method: 'POST', body: values });
            setValues({ code: '', name: '' });
          });
        }}
      >
        <Field
          label="Batch code"
          required
          maxLength={40}
          value={values.code}
          onChange={(event) => setValues({ ...values, code: event.target.value })}
        />
        <Field
          label="Batch name"
          required
          maxLength={120}
          value={values.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })}
        />
        <button type="submit" {...busy(pending)}>
          Create batch
        </button>
      </form>
    </section>
  );
}

export function BatchesPage() {
  const batches = useLoad<Batch[]>('/api/admin/batches');
  const staff = useLoad<StaffMember[]>('/api/admin/staff');
  const { pending, error, run } = useAction();
  const perform: Perform = (work) =>
    void run(async () => {
      await work();
      batches.reload();
    });

  return (
    <Page title="Batches">
      <ErrorNotice message={error ?? batches.error ?? staff.error} />
      {batches.data && staff.data
        ? batches.data.map((batch) => (
            <BatchSection key={batch.id} batch={batch} staff={staff.data ?? []} pending={pending} perform={perform} />
          ))
        : null}
      <CreateBatch pending={pending} perform={perform} />
    </Page>
  );
}
