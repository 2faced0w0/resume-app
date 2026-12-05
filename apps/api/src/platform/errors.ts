import type { ApiResponse } from '@mavericks/shared';

export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const ok = <T>(data: T): ApiResponse<T> => ({ success: true, data, error: null });

export const fail = (code: string, message: string): ApiResponse<never> => ({
  success: false,
  data: null,
  error: { code, message },
});
