import { cleanup, render } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router';
import { afterEach, vi } from 'vitest';
import { setCsrfToken } from '../src/api/client.ts';
import { App } from '../src/app.tsx';

export interface Call {
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
}

interface Reply {
  status?: number;
  data?: unknown;
  error?: { code: string; message: string };
}

type Route = Reply | ((call: Call) => Reply);

const signedOut: Reply = { status: 401, error: { code: 'sign_in_required', message: 'Please sign in' } };

/** Stands in for the server. Keys look like "POST /api/candidate/sign-in". */
export function fakeApi(routes: Record<string, Route>) {
  const calls: Call[] = [];
  const table: Record<string, Route> = { 'GET /api/me': signedOut, ...routes };
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const call: Call = {
      method: init.method ?? 'GET',
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      headers: (init.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const route = table[`${call.method} ${path}`];
    const reply = typeof route === 'function' ? route(call) : route;
    if (!reply) throw new Error(`No fake route for ${call.method} ${path}`);
    const status = reply.status ?? 200;
    const envelope = { success: status < 400, data: reply.data ?? null, error: reply.error ?? null };
    return new Response(JSON.stringify(envelope), { status });
  });
  const sent = (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);
  return { calls, sent, set: (key: string, route: Route) => void (table[key] = route) };
}

export const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <App />
    </MemoryRouter>,
  );

/** Colour contrast needs real layout, so it is checked in a browser instead. */
export async function accessibilityViolations(): Promise<string[]> {
  const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
  return result.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setCsrfToken(null);
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});
