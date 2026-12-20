import { useState } from 'react';
import { api } from '../../api/client.ts';
import { busy, ErrorNotice, Field, Notice, useAction } from '../../ui/forms.tsx';
import { ImportPreview, type ImportRow } from './import-preview.tsx';

const MAX_FILE_BYTES = 512 * 1024;
const EMPTY = { candidateId: '', name: '', email: '' };

interface Props {
  batchId: string;
  onInvited: () => void;
}

export function InviteForm({ batchId, onInvited }: Props) {
  const [values, setValues] = useState(EMPTY);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { pending, error, run } = useAction();
  const bind = (key: keyof typeof EMPTY) => ({
    value: values[key],
    required: true,
    onChange: (event: { target: { value: string } }) => setValues({ ...values, [key]: event.target.value }),
  });

  const invite = async () => {
    setSentTo(null);
    const result = await api<{ deliveryStatus: string }>(`/api/batches/${batchId}/invitations`, {
      method: 'POST',
      body: values,
    });
    onInvited();
    if (result.deliveryStatus === 'failed') {
      throw new Error(`${values.name} was added, but the email could not be delivered. Use Resend to try again.`);
    }
    setSentTo(values.email);
    setValues(EMPTY);
  };

  return (
    <section aria-labelledby="invite-one">
      <h2 id="invite-one">Invite one candidate</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(invite);
        }}
      >
        <Field label="Candidate ID" maxLength={40} {...bind('candidateId')} />
        <Field label="Full name" maxLength={120} {...bind('name')} />
        <Field label="Email" type="email" {...bind('email')} />
        <ErrorNotice message={error} />
        {sentTo ? <Notice kind="info">Invitation sent to {sentTo}.</Notice> : null}
        <button type="submit" {...busy(pending)}>
          Send invitation
        </button>
      </form>
    </section>
  );
}

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });

function useImport(batchId: string, onInvited: () => void) {
  const [upload, setUpload] = useState<{ file: string; rows: ImportRow[] } | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const action = useAction();
  const post = <T,>(path: string, file: string) =>
    api<T>(`/api/batches/${batchId}/invitations/${path}`, { method: 'POST', body: { file } });

  const choose = (chosen: File | undefined) => {
    setUpload(null);
    setSummary(null);
    if (!chosen) return;
    void action.run(async () => {
      if (chosen.size > MAX_FILE_BYTES) throw new Error('The file is larger than 512 KB.');
      const file = await toBase64(chosen);
      setUpload({ file, rows: await post<ImportRow[]>('preview', file) });
    });
  };

  const send = () =>
    void action.run(async () => {
      if (!upload) return;
      const result = await post<{ invited: number; undelivered: number; skipped: ImportRow[] }>('bulk', upload.file);
      setSummary(`${result.invited} invited, ${result.undelivered} not delivered, ${result.skipped.length} skipped.`);
      setUpload(null);
      onInvited();
    });

  return { upload, summary, choose, send, pending: action.pending, error: action.error };
}

export function ImportForm({ batchId, onInvited }: Props) {
  const { upload, summary, choose, send, pending, error } = useImport(batchId, onInvited);
  return (
    <section aria-labelledby="invite-many">
      <h2 id="invite-many">Invite from a spreadsheet</h2>
      <div className="field">
        <label htmlFor="import-file">Excel file (.xlsx)</label>
        <input
          id="import-file"
          type="file"
          accept=".xlsx"
          aria-describedby="import-hint"
          disabled={pending}
          onChange={(event) => choose(event.target.files?.[0])}
        />
        <p id="import-hint" className="hint">
          First row: Candidate ID, Name, Email. Up to 500 rows. Nothing is sent until you confirm.
        </p>
      </div>
      <ErrorNotice message={error} />
      {pending ? <p role="status">Working…</p> : null}
      {summary ? <Notice kind="info">{summary}</Notice> : null}
      {upload ? <ImportPreview rows={upload.rows} pending={pending} onSend={send} /> : null}
    </section>
  );
}
