import { DataTable } from '../../ui/data-table.tsx';
import { busy } from '../../ui/forms.tsx';

export interface ImportRow {
  row: number;
  candidateId: string;
  name: string;
  email: string;
  errors: string[];
}

interface Props {
  rows: ImportRow[];
  pending: boolean;
  onSend: () => void;
}

export function ImportPreview({ rows, pending, onSend }: Props) {
  const valid = rows.filter((row) => row.errors.length === 0).length;
  return (
    <>
      <DataTable
        region="Spreadsheet preview"
        caption={`${valid} of ${rows.length} rows can be invited`}
        columns={['Row', 'Candidate ID', 'Name', 'Email', 'Problem']}
        rows={rows.map((row) => ({
          key: row.row,
          className: row.errors.length > 0 ? 'row-error' : undefined,
          cells: [row.row, row.candidateId, row.name, row.email, row.errors.join('; ') || 'None'],
        }))}
        rowHeader
      />
      <button type="button" disabled={valid === 0} {...busy(pending)} onClick={onSend}>
        Send {valid} {valid === 1 ? 'invitation' : 'invitations'}
      </button>
    </>
  );
}
