import { DataTable } from '../../ui/data-table.tsx';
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
    <Page title="Audit log">
      <ErrorNotice message={events.error ?? staff.error} />
      <DataTable
        region="Audit events"
        caption="The 100 most recent events"
        columns={['When', 'Who', 'Action', 'Target']}
        rows={(events.data ?? []).map((event) => ({
          key: event.id,
          cells: [
            <time dateTime={event.at}>{new Date(event.at).toLocaleString('en-GB')}</time>,
            who(event.actorId),
            event.action,
            event.target,
          ],
        }))}
      />
    </Page>
  );
}
