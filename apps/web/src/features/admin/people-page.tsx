import { STAFF_ROLES, type StaffRole } from '@mavericks/shared';
import { useState } from 'react';
import { api } from '../../api/client.ts';
import { DataTable } from '../../ui/data-table.tsx';
import { busy, ConfirmButton, ErrorNotice, Field, useAction } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { StatusChip } from '../../ui/status-chip.tsx';
import { useLoad } from '../../ui/use-load.ts';
import { ROLE_NAMES, type StaffMember } from './types.ts';

type Perform = (work: () => Promise<unknown>) => void;

function AddPerson({ pending, perform }: { pending: boolean; perform: Perform }) {
  const [values, setValues] = useState({ email: '', name: '', role: 'coordinator' as StaffRole });
  return (
    <section className="add-bar glass" aria-labelledby="add-person">
      <h2 id="add-person">Add a person or role</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          perform(async () => {
            await api('/api/admin/staff', { method: 'POST', body: values });
            setValues({ ...values, email: '', name: '' });
          });
        }}
      >
        <Field
          label="Work email"
          type="email"
          required
          value={values.email}
          onChange={(event) => setValues({ ...values, email: event.target.value })}
        />
        <Field
          label="Full name"
          required
          value={values.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })}
        />
        <div className="field">
          <label htmlFor="role">Role</label>
          <select
            id="role"
            value={values.role}
            onChange={(event) => setValues({ ...values, role: event.target.value as StaffRole })}
          >
            {STAFF_ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_NAMES[role]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" {...busy(pending)}>
          Add person
        </button>
      </form>
    </section>
  );
}

interface PersonProps {
  person: StaffMember;
  pending: boolean;
  perform: Perform;
}

function RoleButtons({ person, pending, perform }: PersonProps) {
  const removeRole = (role: StaffRole) =>
    perform(() => api(`/api/admin/staff/${person.id}/roles/${role}`, { method: 'DELETE' }));
  return (
    <div className="row-actions">
      {person.roles.map((role) => (
        <ConfirmButton
          key={role}
          label={
            <>
              Remove {ROLE_NAMES[role]} role<span className="visually-hidden"> from {person.name}</span>
            </>
          }
          question="Remove this role?"
          confirmLabel="Yes, remove"
          disabled={pending}
          onConfirm={() => removeRole(role)}
        />
      ))}
    </div>
  );
}

function AccessButton({ person, pending, perform }: PersonProps) {
  const access = (verb: 'disable' | 'enable') =>
    perform(() => api(`/api/admin/users/${person.id}/${verb}`, { method: 'POST' }));
  if (person.status !== 'active') {
    return (
      <button type="button" className="secondary" {...busy(pending)} onClick={() => access('enable')}>
        Enable<span className="visually-hidden"> {person.name}</span>
      </button>
    );
  }
  return (
    <ConfirmButton
      label={
        <>
          Disable<span className="visually-hidden"> {person.name}</span>
        </>
      }
      question="Sign them out and block access?"
      confirmLabel="Yes, disable"
      disabled={pending}
      onConfirm={() => access('disable')}
    />
  );
}

export function PeoplePage() {
  const { data, error: loadError, reload } = useLoad<StaffMember[]>('/api/admin/staff');
  const { pending, error, run } = useAction();
  const perform: Perform = (work) =>
    void run(async () => {
      await work();
      reload();
    });

  return (
    <Page title="People">
      <ErrorNotice message={error ?? loadError} />
      <DataTable
        region="Staff list"
        caption="Staff with access"
        columns={['Name', 'Email', 'Status', 'Roles', 'Access']}
        rows={(data ?? []).map((person) => ({
          key: person.id,
          cells: [
            person.name,
            person.email,
            person.status === 'active' ? (
              <StatusChip tone="ok">Active</StatusChip>
            ) : (
              <StatusChip tone="bad">Disabled</StatusChip>
            ),
            <RoleButtons person={person} pending={pending} perform={perform} />,
            <AccessButton person={person} pending={pending} perform={perform} />,
          ],
        }))}
        rowHeader
      />
      <AddPerson pending={pending} perform={perform} />
    </Page>
  );
}
