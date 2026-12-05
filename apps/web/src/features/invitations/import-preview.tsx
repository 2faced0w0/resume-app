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
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Spreadsheet preview">
        <table>
          <caption>
            {valid} of {rows.length} rows can be invited
          </caption>
          <thead>
            <tr>
              <th scope="col">Row</th>
              <th scope="col">Candidate ID</th>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Problem</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.row} className={row.errors.length > 0 ? 'row-error' : undefined}>
                <th scope="row">{row.row}</th>
                <td>{row.candidateId}</td>
                <td>{row.name}</td>
                <td>{row.email}</td>
                <td>{row.errors.join('; ') || 'None'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" disabled={pending || valid === 0} onClick={onSend}>
        Send {valid} {valid === 1 ? 'invitation' : 'invitations'}
      </button>
    </>
  );
}
