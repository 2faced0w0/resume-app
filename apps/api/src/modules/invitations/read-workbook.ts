import { Worker } from 'node:worker_threads';
import { AppError } from '../../platform/errors.ts';

const SCRIPT = new URL('./workbook-worker.mjs', import.meta.url);
const TIMEOUT_MS = 10_000;
const MAX_HEAP_MB = 256;
const MAX_UNPACKED_BYTES = 10 * 1024 * 1024;

export interface SheetContent {
  headers: string[];
  tooManyRows?: boolean;
  rows?: { row: number; cells: string[] }[];
}

export const invalidFile = (message: string) => new AppError(400, 'invalid_file', message);
const tooComplex = () => invalidFile('The file is too complex to read. Save the candidate list as a new workbook.');

function parse(bytes: Buffer, maxRows: number): Promise<SheetContent> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(SCRIPT, {
      workerData: { bytes, maxRows, maxUnpackedBytes: MAX_UNPACKED_BYTES },
      resourceLimits: { maxOldGenerationSizeMb: MAX_HEAP_MB },
      execArgv: [],
    });
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      void worker.terminate();
      settle();
    };
    const timer = setTimeout(() => finish(() => reject(tooComplex())), TIMEOUT_MS);
    worker.once('message', (result: SheetContent & { problem?: string }) =>
      finish(() => (result.problem ? reject(invalidFile(result.problem)) : resolve(result))),
    );
    // Running out of the thread's memory arrives here, and ends only the thread.
    worker.once('error', () => finish(() => reject(tooComplex())));
    worker.once('exit', () => finish(() => reject(tooComplex())));
  });
}

let previous: Promise<unknown> = Promise.resolve();

/** One file at a time, so that several uploads cannot multiply the memory limit. */
export function readWorkbook(bytes: Buffer, maxRows: number): Promise<SheetContent> {
  const next = previous.then(() => parse(bytes, maxRows));
  previous = next.catch(() => undefined);
  return next;
}
