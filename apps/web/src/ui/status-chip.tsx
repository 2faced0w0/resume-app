import type { ReactNode } from 'react';

export type Tone = 'info' | 'ok' | 'warn' | 'bad';

/** The words carry the status; colour and the shape of the mark repeat it. */
export function StatusChip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}
