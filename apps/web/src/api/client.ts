import type { ApiResponse } from '@mavericks/shared';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: string[];

  constructor(status: number, code: string, message: string, fields: string[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

// Held in memory only. The session itself is an HttpOnly cookie that scripts cannot read.
let csrfToken: string | null = null;
export const setCsrfToken = (token: string | null): void => {
  csrfToken = token;
};

let sessionEnded: () => void = () => {};
/** Called when the server says a request needed a session and there no longer is one. */
export const onSessionEnded = (listener: () => void): void => {
  sessionEnded = listener;
};

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
}

const unreachable = () => new ApiError(0, 'unreachable', 'The server could not be reached. Please try again.');

export async function api<T>(path: string, { method = 'GET', body, headers = {} }: Options = {}): Promise<T> {
  let response: Response;
  let envelope: ApiResponse<T>;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(csrfToken && method !== 'GET' ? { 'x-csrf-token': csrfToken } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    envelope = (await response.json()) as ApiResponse<T>;
  } catch {
    throw unreachable();
  }
  if (!response.ok || !envelope.success) {
    const { code = 'unknown', message = 'Something went wrong', fields = [] } = envelope.error ?? {};
    // "/api/me" is excluded: it is how the session is checked, so reacting to it would loop.
    if (code === 'sign_in_required' && path !== '/api/me') sessionEnded();
    throw new ApiError(response.status, code, message, fields);
  }
  return envelope.data as T;
}
