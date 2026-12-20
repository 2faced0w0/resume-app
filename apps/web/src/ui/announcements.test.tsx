// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { fakeApi, renderAt } from '../../test/fake-api.tsx';
import { Notice } from './forms.tsx';
import { NewPasswordForm } from './new-password.tsx';

async function fillPasswords(user: ReturnType<typeof userEvent.setup>, first: string, second: string) {
  await user.clear(screen.getByLabelText('New password'));
  await user.type(screen.getByLabelText('New password'), first);
  await user.clear(screen.getByLabelText('Repeat the password'));
  await user.type(screen.getByLabelText('Repeat the password'), second);
}

describe('password mismatch', () => {
  test('marks the repeat field invalid and ties it to the message', async () => {
    const user = userEvent.setup();
    render(<NewPasswordForm onSave={vi.fn()} />);

    await fillPasswords(user, 'a long first password', 'a different second one');
    await user.click(screen.getByRole('button', { name: 'Save password' }));

    const repeat = screen.getByLabelText('Repeat the password');
    const alert = await screen.findByRole('alert');
    expect(repeat.getAttribute('aria-invalid')).toBe('true');
    expect(repeat.getAttribute('aria-describedby')?.split(' ')).toContain(alert.id);
    expect(screen.getByLabelText('New password').getAttribute('aria-invalid')).toBeNull();
  });

  test('announces the message again when the same mistake is repeated', async () => {
    const user = userEvent.setup();
    render(<NewPasswordForm onSave={vi.fn()} />);
    await fillPasswords(user, 'a long first password', 'a different second one');

    await user.click(screen.getByRole('button', { name: 'Save password' }));
    const first = await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Save password' }));

    // A screen reader speaks a message when it appears, so the second one must be a new element.
    expect(screen.getByRole('alert')).not.toBe(first);
  });

  test('clears the mark once the passwords agree', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<NewPasswordForm onSave={onSave} />);
    await fillPasswords(user, 'a long first password', 'a different second one');
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    await screen.findByRole('alert');

    await fillPasswords(user, 'a long first password', 'a long first password');
    await user.click(screen.getByRole('button', { name: 'Save password' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Repeat the password').getAttribute('aria-invalid')).toBeNull();
  });
});

describe('a request under way', () => {
  test('keeps the button focusable and ignores a second press', async () => {
    let finish: () => void = () => undefined;
    const onSave = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<NewPasswordForm onSave={onSave} />);
    await fillPasswords(user, 'a long first password', 'a long first password');

    const save = screen.getByRole('button', { name: 'Save password' });
    await user.click(save);

    await waitFor(() => expect(save.getAttribute('aria-disabled')).toBe('true'));
    expect((save as HTMLButtonElement).disabled).toBe(false);
    expect(document.activeElement).toBe(save);
    await user.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);

    finish();
    await waitFor(() => expect(save.getAttribute('aria-disabled')).toBeNull());
  });
});

describe('status messages', () => {
  test('puts the words into a status region that is already on the page', async () => {
    // Before any effect has run, the region is there and empty: readers watch for words added to a region they already know.
    const firstPaint = renderToString(<Notice kind="info">Invitation sent to asha@mavericks.test.</Notice>);
    expect(firstPaint).toContain('role="status"');
    expect(firstPaint).not.toContain('Invitation sent');

    render(<Notice kind="info">Invitation sent to asha@mavericks.test.</Notice>);

    const status = screen.getByRole('status');
    await waitFor(() => expect(status.textContent).toBe('Invitation sent to asha@mavericks.test.'));
  });

  test('speaks errors at once', () => {
    render(<Notice kind="error">That did not work.</Notice>);

    expect(screen.getByRole('alert').textContent).toBe('That did not work.');
  });
});

describe('step heading', () => {
  test('is described by the step it belongs to', async () => {
    fakeApi({ 'POST /api/onboarding/state': { data: { name: 'Asha', step: 'password', documents: [] } } });
    renderAt('/onboarding#token=t');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Set your password' });
    const describedBy = heading.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe('Step 2 of 2');
  });
});
