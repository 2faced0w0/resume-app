// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { fakeApi, renderAt } from '../../test/fake-api.tsx';
import { viewFor } from './view.ts';

describe('view selection', () => {
  test.each([
    ['/', 'candidate'],
    ['/sign-in', 'candidate'],
    ['/onboarding', 'candidate'],
    ['/staffing', 'candidate'],
    ['/staff/sign-in', 'staff-sign-in'],
    ['/staff', 'workbench'],
    ['/staff/', 'workbench'],
    ['/staff/admin', 'control'],
    ['/staff/admin/people', 'control'],
    ['/STAFF/Admin/audit', 'control'],
    ['/staff/administrators', 'workbench'],
  ])('%s is the %s view', (path, view) => {
    expect(viewFor(path)).toBe(view);
  });

  test('marks the page with the view of its address', async () => {
    fakeApi({});
    renderAt('/sign-in');
    await screen.findByRole('heading', { level: 1 });

    expect(document.querySelector('[data-view]')?.getAttribute('data-view')).toBe('candidate');
  });

  test('shows the invitation step beside its step bar', async () => {
    fakeApi({ 'POST /api/onboarding/state': { data: { name: 'Asha', step: 'password', documents: [] } } });
    renderAt('/onboarding#token=t');

    expect(await screen.findByText('Step 2 of 2')).toBeTruthy();
    expect(document.querySelectorAll('.track span.reached')).toHaveLength(2);
  });
});

describe('staff tables', () => {
  const staff = (roles: string[], batchIds: string[]) => ({
    data: { type: 'staff', userId: 'me', roles, batchIds, csrfToken: 'x' },
  });
  /** What is drawn: the text without the part kept for screen readers. */
  const drawn = (element: Element) => {
    const copy = element.cloneNode(true) as Element;
    copy.querySelectorAll('.visually-hidden').forEach((hidden) => hidden.remove());
    return copy.textContent?.trim();
  };

  test('shortens row buttons on screen and keeps the name for screen readers', async () => {
    fakeApi({
      'GET /api/me': staff(['admin'], []),
      'GET /api/admin/staff': {
        data: [{ id: 's1', name: 'Co Ord', email: 'co@mavericks.test', status: 'active', roles: ['coordinator'] }],
      },
    });
    renderAt('/staff/admin/people');

    const remove = await screen.findByRole('button', { name: 'Remove Coordinator role from Co Ord' });
    expect(drawn(remove)).toBe('Remove Coordinator role');
    expect(drawn(screen.getByRole('button', { name: 'Disable Co Ord' }))).toBe('Disable');
  });

  test('names each cell for the narrow layout and marks status by more than colour', async () => {
    fakeApi({
      'GET /api/me': staff(['coordinator'], ['b1']),
      'GET /api/batches': { data: [{ id: 'b1', code: 'B1', name: 'June joiners' }] },
      'GET /api/batches/b1/candidates': {
        data: [
          {
            userId: 'c1',
            candidateId: 'M001',
            name: 'Asha',
            email: 'asha@mavericks.test',
            state: 'declined',
            deliveryStatus: 'sent',
            revoked: false,
            expiresAt: null,
          },
        ],
      },
    });
    renderAt('/staff');

    const email = await screen.findByRole('cell', { name: 'asha@mavericks.test' });
    expect(email.getAttribute('data-label')).toBe('Email');
    expect(screen.getByText('Declined').className).toBe('chip chip-bad');
  });
});
