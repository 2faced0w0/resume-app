import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client.ts';

/** Loads one resource, with a way to load it again after a change. */
export function useLoad<T>(path: string | null) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string } | null>(null);
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((value) => value + 1), []);

  useEffect(() => {
    if (!path) return;
    let current = true;
    api<T>(path)
      .then((data) => current && setResult({ path, data }))
      .catch((error: Error) => current && setResult({ path, error: error.message }));
    return () => {
      current = false;
    };
  }, [path, round]);

  // A result for a different path is never shown.
  const fresh = result?.path === path ? result : null;
  return { data: fresh?.data, error: fresh?.error ?? null, reload };
}
