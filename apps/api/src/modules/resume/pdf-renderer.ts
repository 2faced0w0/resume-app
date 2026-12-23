import { type Browser, chromium } from 'playwright-core';
import { AppError } from '../../platform/errors.ts';
import type { PrintJob } from './resume-html.ts';

/** Printing is the costliest thing a candidate can ask for, so only a few may wait in line. */
const MAX_WAITING = 8;
const TIMEOUT_MS = 20_000;

export interface PdfBrowser {
  channel?: string;
  executablePath?: string;
}

/** One headless browser, printing one page at a time, with scripts off and no network. */
export function createPdfRenderer({ channel, executablePath }: PdfBrowser = {}) {
  let browser: Promise<Browser> | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  let waiting = 0;

  function launch(): Promise<Browser> {
    browser ??= chromium
      .launch({ timeout: TIMEOUT_MS, ...(executablePath ? { executablePath } : { channel: channel ?? 'msedge' }) })
      .then((started) => {
        started.on('disconnected', () => (browser = null));
        return started;
      })
      .catch((failure) => {
        browser = null;
        throw failure;
      });
    return browser;
  }

  async function printNow({ html, header, footer }: PrintJob): Promise<Buffer> {
    const context = await (await launch()).newContext({ javaScriptEnabled: false });
    try {
      context.setDefaultTimeout(TIMEOUT_MS);
      await context.route('**/*', (route) => route.abort());
      const page = await context.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      return await page.pdf({
        format: 'Letter',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: header,
        footerTemplate: footer,
        margin: { top: '1.333in', bottom: '0.611in', left: '0.62in', right: '0.62in' },
      });
    } finally {
      await context.close();
    }
  }

  return {
    async print(job: PrintJob): Promise<Buffer> {
      if (waiting >= MAX_WAITING) throw new AppError(503, 'busy', 'Too many downloads at once. Please try again shortly.');
      waiting += 1;
      const turn = tail.then(() => printNow(job));
      tail = turn.catch(() => {});
      try {
        return await turn;
      } finally {
        waiting -= 1;
      }
    },
    async close(): Promise<void> {
      const started = await browser?.catch(() => null);
      await started?.close();
      browser = null;
    },
  };
}
