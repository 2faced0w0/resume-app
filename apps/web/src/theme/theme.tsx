import { createContext, type ReactNode, useCallback, useContext, useLayoutEffect, useState, useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

/** Also read by public/theme-init.js. */
export const STORAGE_KEY = 'mavericks-theme';

function readChoice(): Theme | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    // Storage can be blocked. The system setting then decides.
    return null;
  }
}

function saveChoice(theme: Theme): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Storage can be blocked or full. The choice then lasts until the page is reloaded.
  }
}

const darkQuery = () => window.matchMedia?.('(prefers-color-scheme: dark)');
const systemIsDark = () => darkQuery()?.matches ?? false;

function watchSystem(onChange: () => void): () => void {
  const query = darkQuery();
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

interface ThemeState {
  theme: Theme;
  choose: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

export function useTheme(): ThemeState {
  const state = useContext(ThemeContext);
  if (!state) throw new Error('ThemeProvider is missing');
  return state;
}

/** Follows the system setting until the person chooses, and remembers the choice in this browser only. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState(readChoice);
  const systemDark = useSyncExternalStore(watchSystem, systemIsDark);
  const theme: Theme = choice ?? (systemDark ? 'dark' : 'light');

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const choose = useCallback((next: Theme) => {
    saveChoice(next);
    setChoice(next);
  }, []);

  return <ThemeContext value={{ theme, choose }}>{children}</ThemeContext>;
}
