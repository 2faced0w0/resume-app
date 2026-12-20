// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { accessibilityViolations, fakeApi, renderAt } from '../../test/fake-api.tsx';

const documents = [
  { id: 'd1', kind: 'consent', version: 1, body: 'Consent wording' },
  { id: 'd2', kind: 'nda', version: 2, body: 'NDA wording' },
];
const candidate = (accepted: boolean) => ({
  data: {
    type: 'candidate',
    userId: 'u1',
    onboardingState: 'profile_in_progress',
    acceptedCurrentDocuments: accepted,
    csrfToken: 'csrf-1',
  },
});
const heading = (name: RegExp) => screen.findByRole('heading', { level: 1, name });
const type = (label: RegExp, value: string) => userEvent.type(screen.getByLabelText(label), value);
const press = (name: RegExp) => userEvent.click(screen.getByRole('button', { name }));
const consentBox = () =>
  screen.getByRole('checkbox', {
    name: 'I have read and understood the Personal Information Consent Notice and agree to the collection and use of my information for the Maverick Learning Portal and associated training programme.',
  });
const ndaBox = () =>
  screen.getByRole('checkbox', { name: 'I have read and agree to the Non-Disclosure and Confidentiality Agreement.' });
async function tickBoth() {
  await userEvent.click(consentBox());
  await userEvent.click(ndaBox());
}

async function fillSignIn() {
  await heading(/candidate sign in/i);
  await type(/email/i, 'asha@mavericks.test');
  await type(/^password/i, 'a long enough passphrase');
  await press(/^sign in$/i);
}

describe('candidate sign-in', () => {
  test('offers no way to sign up', async () => {
    fakeApi({});
    renderAt('/signup');

    expect(await heading(/page not found/i)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /sign up|register|create account/i })).toBeNull();
  });

  test('signs in, lands on the home page and signs out with the CSRF token', async () => {
    const api = fakeApi({
      'POST /api/candidate/sign-in': () => {
        api.set('GET /api/me', candidate(true));
        return { data: { csrfToken: 'csrf-1', needsAcceptance: false } };
      },
      'POST /api/sign-out': () => {
        api.set('GET /api/me', { status: 401 });
        return { data: { signedOut: true } };
      },
    });
    renderAt('/sign-in');
    await fillSignIn();

    expect(await heading(/welcome/i)).toBeTruthy();
    await press(/sign out/i);

    expect(await heading(/candidate sign in/i)).toBeTruthy();
    expect(api.sent('POST', '/api/sign-out')[0]?.headers['x-csrf-token']).toBe('csrf-1');
  });

  test('shows the reason when sign-in is refused', async () => {
    fakeApi({
      'POST /api/candidate/sign-in': {
        status: 401,
        error: { code: 'invalid_credentials', message: 'Email or password is not correct.' },
      },
    });
    renderAt('/sign-in');
    await fillSignIn();

    expect((await screen.findByRole('alert')).textContent).toContain('Email or password is not correct.');
    expect(await accessibilityViolations()).toEqual([]);
  });

  test('asks for the updated documents before showing the home page', async () => {
    const api = fakeApi({
      'GET /api/me': candidate(false),
      'GET /api/candidate/documents': { data: { needsAcceptance: true, documents } },
      'POST /api/candidate/documents/accept': () => {
        api.set('GET /api/me', candidate(true));
        return { data: { recorded: true } };
      },
    });
    renderAt('/');

    expect(await screen.findByText('NDA wording')).toBeTruthy();
    await tickBoth();
    await press(/^accept nda & continue$/i);

    expect(await heading(/welcome/i)).toBeTruthy();
    expect(api.sent('POST', '/api/candidate/documents/accept')[0]?.body).toEqual({ documentIds: ['d1', 'd2'] });
  });
});

describe('password recovery', () => {
  test('confirms a reset request without saying whether the account exists', async () => {
    fakeApi({
      'POST /api/candidate/forgot-password': { data: { message: 'If that account exists, a reset link has been sent.' } },
    });
    renderAt('/forgot-password');
    await heading(/forgotten password/i);
    await type(/email/i, 'asha@mavericks.test');
    await press(/send reset link/i);

    expect((await screen.findByRole('status')).textContent).toContain('If that account exists');
  });

  test('sends the token from the link only once both passwords match', async () => {
    const api = fakeApi({ 'POST /api/candidate/reset-password': { data: { next: 'sign-in' } } });
    renderAt('/reset-password#token=reset-token');
    await heading(/choose a new password/i);
    await type(/^new password/i, 'a different long passphrase');
    await type(/repeat/i, 'something else entirely');
    await press(/save password/i);
    expect((await screen.findByRole('alert')).textContent).toMatch(/do not match/i);
    expect(api.sent('POST', '/api/candidate/reset-password')).toHaveLength(0);

    await userEvent.clear(screen.getByLabelText(/repeat/i));
    await type(/repeat/i, 'a different long passphrase');
    await press(/save password/i);

    expect(await screen.findByRole('link', { name: /go to sign in/i })).toBeTruthy();
    expect(api.sent('POST', '/api/candidate/reset-password')[0]?.body).toEqual({
      token: 'reset-token',
      password: 'a different long passphrase',
    });
  });
});

describe('onboarding', () => {
  const invited = { data: { name: 'Asha', step: 'consent', documents } };

  test('goes from the documents to the password and on to sign-in', async () => {
    const api = fakeApi({
      'POST /api/onboarding/state': invited,
      'POST /api/onboarding/decision': () => {
        api.set('POST /api/onboarding/state', { data: { name: 'Asha', step: 'password', documents } });
        return { data: { recorded: true } };
      },
      'POST /api/onboarding/password': { data: { next: 'sign-in' } },
    });
    renderAt('/onboarding#token=invite-token');
    await screen.findByText('Consent wording');
    expect(await accessibilityViolations()).toEqual([]);
    const accept = screen.getByRole<HTMLButtonElement>('button', { name: /^accept nda & continue$/i });
    expect(accept.disabled).toBe(true);

    await userEvent.click(consentBox());
    expect(accept.disabled).toBe(true);
    await userEvent.click(consentBox());
    await userEvent.click(ndaBox());
    expect(accept.disabled).toBe(true);
    await userEvent.click(consentBox());
    await userEvent.click(accept);
    await heading(/set your password/i);
    await type(/^new password/i, 'a long enough passphrase');
    await type(/repeat/i, 'a long enough passphrase');
    await press(/save password/i);

    expect(await screen.findByRole('link', { name: /go to sign in/i })).toBeTruthy();
    expect(api.sent('POST', '/api/onboarding/decision')[0]?.body).toEqual({
      token: 'invite-token',
      decision: 'accepted',
      documentIds: ['d1', 'd2'],
    });
  });

  test('declines only after confirmation', async () => {
    const api = fakeApi({
      'POST /api/onboarding/state': invited,
      'POST /api/onboarding/decision': { data: { recorded: true } },
    });
    renderAt('/onboarding#token=invite-token');
    await screen.findByText('Consent wording');
    await press(/^decline$/i);
    expect(api.sent('POST', '/api/onboarding/decision')).toHaveLength(0);

    await press(/yes, decline/i);

    expect(await heading(/you declined/i)).toBeTruthy();
  });

  test('explains a link that no longer works, or is incomplete', async () => {
    const api = fakeApi({
      'POST /api/onboarding/state': { status: 410, error: { code: 'link_invalid', message: 'This link is no longer valid.' } },
    });
    renderAt('/onboarding#token=old');
    expect((await screen.findByRole('alert')).textContent).toContain('no longer valid');

    renderAt('/onboarding');
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    expect(api.sent('POST', '/api/onboarding/state')).toHaveLength(1);
  });
});
