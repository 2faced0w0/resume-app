import { STAFF_ROLES, type StaffRole } from '@mavericks/shared';
import { useState } from 'react';
import { api } from '../../api/client.ts';
import { ConfirmButton, ErrorNotice, Field, useAction } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { useLoad } from '../../ui/use-load.ts';
import { ROLE_NAMES, type StaffMember } from './types.ts';

type Perform = (work: () => Promise<unknown>) => void;

function AddPerson({ pending, perform }: { pending: boolean; perform: Perform }) {
  const [values, setValues] = useState({ email: '', name: '', role: 'coordinator' as StaffRole });
  return (
    <section aria-labelledby="add-person">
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
        <button type="submit" disabled={pending}>
          Add person
        </button>
      </form>
    </section>
  );
}

function PersonRow({ person, pending, perform }: { person: StaffMember; pending: boolean; perform: Perform }) {
  const access = (verb: 'disable' | 'enable') =>
    perform(() => api(`/api/admin/users/${person.id}/${verb}`, { method: 'POST' }));
  const removeRole = (role: StaffRole) =>
    perform(() => api(`/api/admin/staff/${person.id}/roles/${role}`, { method: 'DELETE' }));
  return (
    <tr>
      <th scope="row">{person.name}</th>
      <td>{person.email}</td>
      <td>{person.status === 'active' ? 'Active' : 'Disabled'}</td>
      <td>
        <div className="row-actions">
          {person.roles.map((role) => (
            <ConfirmButton
              key={role}
              label={`Remove ${ROLE_NAMES[role]} role from ${person.name}`}
              question="Remove this role?"
              confirmLabel="Yes, remove"
              disabled={pending}
              onConfirm={() => removeRole(role)}
            />
          ))}
        </div>
      </td>
      <td>
        {person.status === 'active' ? (
          <ConfirmButton
            label={`Disable ${person.name}`}
            question="Sign them out and block access?"
            confirmLabel="Yes, disable"
            disabled={pending}
            onConfirm={() => access('disable')}
          />
        ) : (
          <button type="button" className="secondary" disabled={pending} onClick={() => access('enable')}>
            Enable {person.name}
          </button>
        )}
      </td>
    </tr>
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
    <Page title="People" wide>
      <ErrorNotice message={error ?? loadError} />
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Staff list">
        <table>
          <caption>Staff with access</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Status</th>
              <th scope="col">Roles</th>
              <th scope="col">Access</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((person) => <PersonRow key={person.id} person={person} pending={pending} perform={perform} />)}
          </tbody>
        </table>
      </div>
      <AddPerson pending={pending} perform={perform} />
    </Page>
  );
}
