// @vitest-environment jsdom
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import page from '../../index.html?raw';
import initScript from '../../public/theme-init.js?raw';
import { fakeApi, renderAt } from '../../test/fake-api.tsx';
import { clerkAppearance } from '../features/staff/clerk-appearance.ts';
import { STORAGE_KEY } from './theme.tsx';

/** Stands in for the operating system's light or dark setting. Returns a way to change it. */
function fakeSystem(dark: boolean) {
  let matches = dark;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return matches;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  return (next: boolean) => {
    matches = next;
    listeners.forEach((listener) => listener());
  };
}

function breakStorage() {
  const refuse = () => {
    throw new Error('denied');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
}

const shown = () => document.documentElement.dataset.theme;
const toggle = () => screen.findByRole('group', { name: 'Theme' });
const choose = async (name: 'Light' | 'Dark') => {
  // The header is drawn again once the session is known, so wait for the screen before clicking.
  await screen.findByRole('heading', { level: 1 });
  await userEvent.click(within(await toggle()).getByRole('button', { name }));
};
const logo = () => screen.getByRole('img', { name: 'Mavericks Rise & Shine, Hexaware' }).getAttribute('src');

afterEach(() => vi.restoreAllMocks());

describe('theme', () => {
  test('follows the system setting, including a later change, until the person chooses', async () => {
    const setSystem = fakeSystem(true);
    fakeApi({});
    renderAt('/sign-in');
    await toggle();
    expect(shown()).toBe('dark');

    act(() => setSystem(false));

    expect(shown()).toBe('light');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  test('remembers a choice, which then wins over the system', async () => {
    const setSystem = fakeSystem(false);
    fakeApi({});
    renderAt('/sign-in');

    await choose('Dark');
    act(() => setSystem(true));
    act(() => setSystem(false));

    expect(shown()).toBe('dark');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('dark');
    const group = await toggle();
    expect(within(group).getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(group).getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('false');
  });

  test('starts from the remembered choice and ignores anything else stored', async () => {
    fakeSystem(false);
    window.localStorage.setItem(STORAGE_KEY, 'dark');
    fakeApi({});
    const first = renderAt('/sign-in');
    await toggle();
    expect(shown()).toBe('dark');
    first.unmount();

    window.localStorage.setItem(STORAGE_KEY, 'purple');
    renderAt('/sign-in');
    await toggle();

    expect(shown()).toBe('light');
  });

  test('still switches when storage is unavailable', async () => {
    fakeSystem(false);
    breakStorage();
    fakeApi({});
    renderAt('/sign-in');

    await choose('Dark');

    expect(shown()).toBe('dark');
  });

  test('swaps the logo with the theme', async () => {
    fakeSystem(false);
    fakeApi({});
    renderAt('/sign-in');
    await toggle();
    expect(logo()).toBe('/brand/mavericks-logo-320.png');

    await choose('Dark');

    expect(logo()).toBe('/brand/mavericks-logo-inverse-320.png');
  });

  test('is offered on staff screens and while the session cannot be checked', async () => {
    fakeApi({
      'GET /api/me': { data: { type: 'staff', userId: 'me', roles: ['coordinator'], batchIds: [], csrfToken: 'x' } },
      'GET /api/batches': { data: [] },
    });
    const staff = renderAt('/staff');
    expect(await screen.findByRole('navigation', { name: 'Staff' })).toBeTruthy();
    expect(await toggle()).toBeTruthy();
    staff.unmount();

    fakeApi({ 'GET /api/me': { status: 500, error: { code: 'broken', message: 'Something broke' } } });
    renderAt('/sign-in');

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(await toggle()).toBeTruthy();
  });

  test('gives Clerk the colours of the current theme', () => {
    expect(clerkAppearance('light').variables.colorPrimary).toBe('#392ad2');
    expect(clerkAppearance('dark').variables.colorPrimary).toBe('#9286ff');
    expect(clerkAppearance('dark').variables.colorBackground).not.toBe(
      clerkAppearance('light').variables.colorBackground,
    );
  });
});

describe('the script that sets the theme before the page draws', () => {
  const run = () => new Function(initScript)();

  test.each([
    { stored: null, systemDark: true, expected: 'dark' },
    { stored: null, systemDark: false, expected: 'light' },
    { stored: 'light', systemDark: true, expected: 'light' },
    { stored: 'dark', systemDark: false, expected: 'dark' },
    { stored: 'purple', systemDark: false, expected: 'light' },
  ])('stored $stored with a dark system $systemDark gives $expected', ({ stored, systemDark, expected }) => {
    fakeSystem(systemDark);
    if (stored) window.localStorage.setItem(STORAGE_KEY, stored);

    run();

    expect(shown()).toBe(expected);
  });

  test('follows the system when storage is unavailable', () => {
    fakeSystem(true);
    breakStorage();

    run();

    expect(shown()).toBe('dark');
  });

  test('is loaded as a file in the head, so no inline script is needed', () => {
    expect(page.split('</head>')[0]).toContain('<script src="/theme-init.js"></script>');
    expect(page).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  });
});
