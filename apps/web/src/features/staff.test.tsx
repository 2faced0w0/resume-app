// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { accessibilityViolations, fakeApi, renderAt } from '../../test/fake-api.tsx';

vi.mock('./staff/clerk-sign-in.tsx', () => ({
  ClerkSignIn: ({ onToken }: { onToken: (token: string) => void }) => (
    <button type="button" onClick={() => onToken('clerk-token')}>
      Stand-in for Clerk
    </button>
  ),
}));

const staff = (roles: string[], batchIds: string[] = []) => ({
  data: { type: 'staff', userId: 'me', roles, batchIds, csrfToken: 'csrf-9' },
});
const batches = { data: [{ id: 'b1', code: 'B1', name: 'June joiners' }] };
const asha = {
  userId: 'c1',
  candidateId: 'M001',
  name: 'Asha',
  email: 'asha@mavericks.test',
  state: 'invited',
  deliveryStatus: 'sent',
  revoked: false,
  expiresAt: '2026-12-11T00:00:00.000Z',
};
const candidatePage = {
  'GET /api/batches': batches,
  'GET /api/batches/b1/candidates': { data: [asha] },
};
const heading = (name: RegExp) => screen.findByRole('heading', { level: 1, name });
const type = (label: RegExp, value: string) => userEvent.type(screen.getByLabelText(label), value);
const press = (name: RegExp) => userEvent.click(screen.getByRole('button', { name }));
const options = (provider: string, key: string | null) => ({ data: { provider, clerkPublishableKey: key } });

describe('staff sign-in', () => {
  test('sends a signed-out visitor to single sign-on, with no password field', async () => {
    fakeApi({ 'GET /api/staff/sign-in/options': options('entra', null) });
    renderAt('/staff');

    const link = await screen.findByRole('link', { name: /sign in with microsoft/i });

    expect(link.getAttribute('href')).toBe('/api/staff/sign-in/entra');
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    expect(await accessibilityViolations()).toEqual([]);
  });

  test('explains a refused account', async () => {
    fakeApi({ 'GET /api/staff/sign-in/options': options('entra', null) });
    renderAt('/staff/sign-in?error=no_access');

    expect((await screen.findByRole('alert')).textContent).toMatch(/ask a training manager/i);
  });

  test('says what is missing when the Clerk keys are not set', async () => {
    fakeApi({ 'GET /api/staff/sign-in/options': options('clerk', null) });
    renderAt('/staff/sign-in');

    expect((await screen.findByRole('alert')).textContent).toMatch(/\.env/);
  });

  test('exchanges the Clerk token for an application session', async () => {
    const api = fakeApi({
      ...candidatePage,
      'GET /api/staff/sign-in/options': options('clerk', 'pk_test_value'),
      'POST /api/staff/sign-in/clerk': () => {
        api.set('GET /api/me', staff(['coordinator']));
        return { data: { csrfToken: 'csrf-9' } };
      },
    });
    renderAt('/staff/sign-in');

    await userEvent.click(await screen.findByRole('button', { name: /stand-in for clerk/i }));

    expect(await heading(/candidates/i)).toBeTruthy();
    expect(api.sent('POST', '/api/staff/sign-in/clerk')[0]?.headers.authorization).toBe('Bearer clerk-token');
  });

  test('turns a signed-in candidate away from staff screens', async () => {
    fakeApi({
      'GET /api/me': {
        data: { type: 'candidate', userId: 'u', onboardingState: 'ready', acceptedCurrentDocuments: true, csrfToken: 'x' },
      },
    });
    renderAt('/staff/admin/people');

    expect(await heading(/welcome/i)).toBeTruthy();
  });
});

describe('candidates', () => {
  test('lets a coordinator invite into their batch, and shows no admin screens', async () => {
    const api = fakeApi({
      ...candidatePage,
      'GET /api/me': staff(['coordinator'], ['b1']),
      'POST /api/batches/b1/invitations': { data: { userId: 'c2', deliveryStatus: 'failed' } },
    });
    renderAt('/staff');
    expect(await screen.findByRole('cell', { name: 'asha@mavericks.test' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /audit log/i })).toBeNull();
    expect(await accessibilityViolations()).toEqual([]);

    await type(/candidate id/i, 'M002');
    await type(/full name/i, 'Ben');
    await type(/email/i, 'ben@mavericks.test');
    await press(/send invitation$/i);

    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be delivered/i);
    const sent = api.sent('POST', '/api/batches/b1/invitations')[0];
    expect(sent?.body).toEqual({ candidateId: 'M002', name: 'Ben', email: 'ben@mavericks.test' });
    expect(sent?.headers['x-csrf-token']).toBe('csrf-9');
  });

  test('resends and revokes an invitation', async () => {
    const api = fakeApi({
      ...candidatePage,
      'GET /api/me': staff(['coordinator'], ['b1']),
      'POST /api/batches/b1/candidates/c1/resend': { data: { userId: 'c1', deliveryStatus: 'sent' } },
      'POST /api/batches/b1/candidates/c1/revoke': { data: { revoked: true } },
    });
    renderAt('/staff');
    await userEvent.click(await screen.findByRole('button', { name: /resend invitation to asha/i }));
    expect((await screen.findByRole('status')).textContent).toMatch(/new invitation sent/i);

    await press(/revoke invitation for asha/i);
    await press(/yes, revoke/i);

    expect(await screen.findByText(/invitation revoked for asha/i)).toBeTruthy();
    expect(api.sent('POST', '/api/batches/b1/candidates/c1/revoke')).toHaveLength(1);
  });

  test('returns focus to the button when a confirmation is cancelled', async () => {
    fakeApi({ ...candidatePage, 'GET /api/me': staff(['coordinator'], ['b1']) });
    renderAt('/staff');
    await userEvent.click(await screen.findByRole('button', { name: /revoke invitation for asha/i }));

    await press(/cancel/i);

    expect(document.activeElement).toBe(screen.getByRole('button', { name: /revoke invitation for asha/i }));
  });

  test('keeps focus on the same button once a confirmed action has finished', async () => {
    fakeApi({
      ...candidatePage,
      'GET /api/me': staff(['coordinator'], ['b1']),
      'POST /api/batches/b1/candidates/c1/revoke': { data: { revoked: true } },
    });
    renderAt('/staff');
    await userEvent.click(await screen.findByRole('button', { name: /revoke invitation for asha/i }));

    await press(/yes, revoke/i);
    await screen.findByText(/invitation revoked for asha/i);

    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: /revoke invitation for asha/i })),
    );
  });

  test('moves focus to the list when a confirmed action removes its button', async () => {
    const api = fakeApi({
      ...candidatePage,
      'GET /api/me': staff(['coordinator'], ['b1']),
      'POST /api/batches/b1/candidates/c1/revoke': () => {
        api.set('GET /api/batches/b1/candidates', { data: [{ ...asha, revoked: true }] });
        return { data: { revoked: true } };
      },
    });
    renderAt('/staff');
    await userEvent.click(await screen.findByRole('button', { name: /revoke invitation for asha/i }));

    await press(/yes, revoke/i);
    await screen.findByRole('cell', { name: 'Revoked' });

    expect(screen.queryByRole('button', { name: /revoke invitation for asha/i })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Candidate list' }));
  });

  test('goes back to sign-in when the session has ended', async () => {
    const api = fakeApi({
      ...candidatePage,
      'GET /api/me': staff(['coordinator'], ['b1']),
      'GET /api/staff/sign-in/options': options('entra', null),
      'POST /api/batches/b1/candidates/c1/resend': () => {
        api.set('GET /api/me', { status: 401 });
        return { status: 401, error: { code: 'sign_in_required', message: 'Please sign in' } };
      },
    });
    renderAt('/staff');

    await userEvent.click(await screen.findByRole('button', { name: /resend invitation to asha/i }));

    expect(await heading(/staff sign in/i)).toBeTruthy();
  });

  test('shows a coordinator another batch without invitation controls', async () => {
    fakeApi({ ...candidatePage, 'GET /api/me': staff(['coordinator'], ['b9']) });
    renderAt('/staff');
    await screen.findByRole('cell', { name: 'asha@mavericks.test' });

    expect(screen.queryByRole('button', { name: /invitation/i })).toBeNull();
    expect(screen.queryByLabelText(/candidate id/i)).toBeNull();
  });

  test('opens on a batch the coordinator is assigned to, not just the first one', async () => {
    fakeApi({
      'GET /api/batches': {
        data: [
          { id: 'b0', code: 'A0', name: 'Someone else' },
          { id: 'b1', code: 'B1', name: 'June joiners' },
        ],
      },
      'GET /api/batches/b1/candidates': { data: [asha] },
      'GET /api/me': staff(['coordinator'], ['b1']),
    });
    renderAt('/staff');
    await screen.findByRole('cell', { name: 'asha@mavericks.test' });

    expect((screen.getByLabelText(/^batch$/i) as HTMLSelectElement).value).toBe('b1');
    expect(screen.getByLabelText(/candidate id/i)).toBeTruthy();
  });

  test('previews a spreadsheet and sends only after confirmation', async () => {
    const rows = [
      { row: 2, candidateId: 'M002', name: 'Ben', email: 'ben@mavericks.test', errors: [] },
      { row: 3, candidateId: 'M001', name: 'Dup', email: 'dup@mavericks.test', errors: ['Candidate ID is already registered'] },
    ];
    const api = fakeApi({
      ...candidatePage,
      'GET /api/me': staff(['admin']),
      'POST /api/batches/b1/invitations/preview': { data: rows },
      'POST /api/batches/b1/invitations/bulk': { data: { invited: 1, undelivered: 0, skipped: [rows[1]] } },
    });
    renderAt('/staff');
    await screen.findByRole('cell', { name: 'asha@mavericks.test' });

    await userEvent.upload(screen.getByLabelText(/excel file/i), new File(['sheet'], 'joiners.xlsx'));
    expect(await screen.findByRole('cell', { name: 'Candidate ID is already registered' })).toBeTruthy();
    expect(api.sent('POST', '/api/batches/b1/invitations/bulk')).toHaveLength(0);
    await press(/send 1 invitation$/i);

    expect(await screen.findByText(/1 invited, 0 not delivered, 1 skipped/i)).toBeTruthy();
    expect(api.sent('POST', '/api/batches/b1/invitations/bulk')[0]?.body).toEqual({ file: btoa('sheet') });
  });
});

describe('administration', () => {
  const people = {
    data: [{ id: 's1', name: 'Co Ord', email: 'co@mavericks.test', status: 'active', roles: ['coordinator'] }],
  };

  test('is refused to staff who are not Training Managers', async () => {
    fakeApi({ 'GET /api/me': staff(['coordinator']) });
    renderAt('/staff/admin/audit');

    expect(await heading(/not available/i)).toBeTruthy();
    expect(screen.getByText('Only Training Managers can open this screen.')).toBeTruthy();
  });

  test('offers exactly the two staff roles', async () => {
    fakeApi({ 'GET /api/me': staff(['admin']), 'GET /api/admin/staff': people });
    renderAt('/staff/admin/people');
    await screen.findByRole('cell', { name: 'co@mavericks.test' });

    const role = screen.getByLabelText(/^role/i);

    expect(within(role).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Training Manager',
      'Coordinator',
    ]);
  });

  test('adds a staff member and disables one after confirmation', async () => {
    const api = fakeApi({
      'GET /api/me': staff(['admin']),
      'GET /api/admin/staff': people,
      'POST /api/admin/staff': { data: { id: 's2' } },
      'POST /api/admin/users/s1/disable': { data: { status: 'disabled' } },
    });
    renderAt('/staff/admin/people');
    await screen.findByRole('cell', { name: 'co@mavericks.test' });
    expect(await accessibilityViolations()).toEqual([]);

    await type(/work email/i, 'new@mavericks.test');
    await type(/full name/i, 'New Person');
    await userEvent.selectOptions(screen.getByLabelText(/^role/i), 'admin');
    await press(/add person/i);
    await press(/disable co ord/i);
    await press(/yes, disable/i);

    expect(api.sent('POST', '/api/admin/staff')[0]?.body).toEqual({
      email: 'new@mavericks.test',
      name: 'New Person',
      role: 'admin',
    });
    expect(api.sent('POST', '/api/admin/users/s1/disable')).toHaveLength(1);
  });

  test('creates a batch and assigns a coordinator', async () => {
    const api = fakeApi({
      'GET /api/me': staff(['admin']),
      'GET /api/admin/staff': people,
      'GET /api/admin/batches': { data: [{ id: 'b1', code: 'B1', name: 'June joiners', coordinators: [] }] },
      'POST /api/admin/batches': { data: {} },
      'PUT /api/admin/batches/b1/coordinators/s1': { data: { assigned: true } },
    });
    renderAt('/staff/admin/batches');
    const row = await screen.findByRole('region', { name: /B1/ });

    await userEvent.selectOptions(within(row).getByLabelText(/add coordinator/i), 's1');
    await userEvent.click(within(row).getByRole('button', { name: /assign/i }));
    await type(/batch code/i, 'B2');
    await type(/batch name/i, 'July joiners');
    await press(/create batch/i);

    expect(api.sent('PUT', '/api/admin/batches/b1/coordinators/s1')).toHaveLength(1);
    expect(api.sent('POST', '/api/admin/batches')[0]?.body).toEqual({ code: 'B2', name: 'July joiners' });
  });

  test('publishes new document wording only after confirmation', async () => {
    const api = fakeApi({
      'GET /api/me': staff(['admin']),
      'GET /api/admin/legal-documents': { data: [{ id: 'd1', kind: 'consent', version: 1, body: 'Old wording' }] },
      'POST /api/admin/legal-documents': { data: { id: 'd2', version: 2 } },
    });
    renderAt('/staff/admin/documents');
    await screen.findByText('Old wording');

    await type(/^new wording/i, 'New wording text');
    await press(/publish new version/i);
    expect(api.sent('POST', '/api/admin/legal-documents')).toHaveLength(0);
    await press(/yes, publish/i);

    expect(api.sent('POST', '/api/admin/legal-documents')[0]?.body).toEqual({
      kind: 'consent',
      body: 'New wording text',
    });
  });

  test('lists audit events with the staff name where known', async () => {
    fakeApi({
      'GET /api/me': staff(['admin']),
      'GET /api/admin/staff': people,
      'GET /api/admin/audit?limit=100': {
        data: [{ id: '7', actorId: 's1', action: 'batch.created', target: 'batch:b1', at: '2026-12-04T10:00:00.000Z' }],
      },
    });
    renderAt('/staff/admin/audit');

    expect(await screen.findByRole('cell', { name: 'Co Ord' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'batch.created' })).toBeTruthy();
  });
});
