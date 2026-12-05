import argon2 from 'argon2';
import { z } from 'zod';

export const passwordSchema = z.string().min(12).max(128);

export const hashPassword = (password: string): Promise<string> =>
  argon2.hash(password, { type: argon2.argon2id });

let decoy: Promise<string> | null = null;

/** With no stored hash a decoy is checked, so unknown and known accounts take similar time. */
export async function verifyPassword(hash: string | null, password: string): Promise<boolean> {
  decoy ??= hashPassword('decoy-password-never-valid');
  const matches = await argon2.verify(hash ?? (await decoy), password);
  return hash !== null && matches;
}

export interface Throttle {
  /** Counts one attempt. False means the limit for this window is used up. */
  take(key: string): boolean;
  /** Gives back an attempt that turned out to be genuine. */
  release(key: string): void;
  clear(key: string): void;
  clearStartingWith(prefix: string): void;
}

/** In memory, so limits are per server process. Move to shared storage before running several. */
export function createThrottle(options: { limit: number; windowMs: number; now?: () => number }): Throttle {
  const { limit, windowMs, now = Date.now } = options;
  const windows = new Map<string, { count: number; resetAt: number }>();

  return {
    take(key) {
      const time = now();
      for (const [stored, window] of windows) if (window.resetAt <= time) windows.delete(stored);
      const window = windows.get(key) ?? { count: 0, resetAt: time + windowMs };
      windows.set(key, { ...window, count: window.count + 1 });
      return window.count < limit;
    },
    release(key) {
      const window = windows.get(key);
      if (window && window.count > 0) windows.set(key, { ...window, count: window.count - 1 });
    },
    clear: (key) => void windows.delete(key),
    clearStartingWith(prefix) {
      for (const key of windows.keys()) if (key.startsWith(prefix)) windows.delete(key);
    },
  };
}
