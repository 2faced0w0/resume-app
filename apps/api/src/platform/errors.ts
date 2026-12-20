import type { ApiResponse } from '@mavericks/shared';

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  /** Names of the input fields the refusal is about, such as `header.email`. */
  readonly fields: string[] | undefined;

  constructor(status: number, code: string, message: string, fields?: string[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const ok = <T>(data: T): ApiResponse<T> => ({ success: true, data, error: null });

export const fail = (code: string, message: string, fields?: string[]): ApiResponse<never> => ({
  success: false,
  data: null,
  error: fields ? { code, message, fields } : { code, message },
});
