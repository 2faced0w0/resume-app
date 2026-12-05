import { ErrorNotice } from '../../ui/forms.tsx';
import { Page } from '../../ui/page.tsx';
import { useLoad } from '../../ui/use-load.ts';
import type { StaffMember } from './types.ts';

interface AuditEvent {
  id: string;
  actorId: string | null;
  action: string;
  target: string;
  at: string;
}

export function AuditPage() {
  const events = useLoad<AuditEvent[]>('/api/admin/audit?limit=100');
  const staff = useLoad<StaffMember[]>('/api/admin/staff');
  const who = (actorId: string | null) => {
    if (!actorId) return 'System or visitor';
    return staff.data?.find((person) => person.id === actorId)?.name ?? actorId;
  };

  return (
    <Page title="Audit log" wide>
      <ErrorNotice message={events.error ?? staff.error} />
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Audit events">
        <table>
          <caption>The 100 most recent events</caption>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Who</th>
              <th scope="col">Action</th>
              <th scope="col">Target</th>
            </tr>
          </thead>
          <tbody>
            {events.data?.map((event) => (
              <tr key={event.id}>
                <td>
                  <time dateTime={event.at}>{new Date(event.at).toLocaleString('en-GB')}</time>
                </td>
                <td>{who(event.actorId)}</td>
                <td>{event.action}</td>
                <td>{event.target}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Page>
  );
}
