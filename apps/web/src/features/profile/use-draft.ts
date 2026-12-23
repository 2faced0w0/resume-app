import { draftSchema, type ProfileContent } from '@mavericks/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api/client.ts';

/** How long typing must pause before the draft is saved. Leaving a field saves at once. */
export const AUTOSAVE_DELAY_MS = 1500;

export type SaveStatus =
  | { kind: 'saved' }
  | { kind: 'unsaved' }
  | { kind: 'saving' }
  | { kind: 'invalid'; message: string }
  | { kind: 'conflict' }
  | { kind: 'failed'; message: string };

interface Initial {
  content: ProfileContent;
  revision: number;
}

/**
 * Holds the working copy of the resume and saves it in the background.
 * Saves go one at a time, each carrying the revision the server last confirmed.
 */
export function useDraft(initial: Initial) {
  const [content, setContent] = useState(initial.content);
  const [status, setStatus] = useState<SaveStatus>({ kind: 'saved' });
  const latest = useRef(initial.content);
  const revision = useRef(initial.revision);
  const dirty = useRef(false);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const attempt = useCallback(async (): Promise<boolean> => {
    const parsed = draftSchema.safeParse(latest.current);
    if (!parsed.success) {
      setStatus({ kind: 'invalid', message: parsed.error.issues[0]?.message ?? 'Some entries are not valid' });
      return false;
    }
    dirty.current = false;
    setStatus({ kind: 'saving' });
    try {
      const saved = await api<{ revision: number }>('/api/profile/draft', {
        method: 'PUT',
        body: { revision: revision.current, content: parsed.data },
      });
      revision.current = saved.revision;
      setStatus(dirty.current ? { kind: 'unsaved' } : { kind: 'saved' });
      return true;
    } catch (failure) {
      dirty.current = true;
      if (failure instanceof ApiError && failure.code === 'profile_changed') setStatus({ kind: 'conflict' });
      else setStatus({ kind: 'failed', message: failure instanceof Error ? failure.message : 'Saving failed' });
      return false;
    }
  }, []);

  /** Saves what is waiting. Resolves true when nothing is left unsaved. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (inFlight.current) {
      if (!(await inFlight.current)) return false;
      return flush();
    }
    if (!dirty.current) return true;
    const run = attempt();
    inFlight.current = run;
    const ok = await run;
    inFlight.current = null;
    return ok ? flush() : false;
  }, [attempt]);

  const change = useCallback(
    (update: (current: ProfileContent) => ProfileContent) => {
      latest.current = update(latest.current);
      dirty.current = true;
      setContent(latest.current);
      setStatus((current) => (current.kind === 'conflict' ? current : { kind: 'unsaved' }));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    },
    [flush],
  );

  // Leaving the screen saves what is waiting.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (dirty.current) void flush();
    },
    [flush],
  );

  return { content, status, change, flush, revision: () => revision.current };
}
