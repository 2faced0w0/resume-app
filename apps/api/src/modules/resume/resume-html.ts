import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { ProfileContent } from '@mavericks/shared';
import { type Paragraph, resumeParagraphs } from './resume-model.ts';

export interface PrintJob {
  html: string;
  header: string;
  footer: string;
}

const base64 = (file: string | URL) => readFileSync(file).toString('base64');
const require_ = createRequire(import.meta.url);
/**
 * Aptos, the template's font, cannot be embedded, so the PDF uses Manrope, which the web app already ships.
 * Word lays the same words out a little taller, so one page here does not prove one page in Word.
 */
const font = (subset: string) => base64(require_.resolve(`@fontsource-variable/manrope/files/manrope-${subset}-wght-normal.woff2`));
const FONTS = ['latin', 'latin-ext']
  .map((subset) => `@font-face{font-family:Resume;font-weight:200 800;src:url(data:font/woff2;base64,${font(subset)}) format('woff2')}`)
  .join('');
const LOGO = `data:image/png;base64,${base64(new URL('./logo.png', import.meta.url))}`;

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const text = (value: string) => value.replace(/[&<>"']/g, (character) => escapes[character] ?? character);

/** Sizes follow the template: points, US Letter. */
const STYLE = `
*{margin:0;padding:0;box-sizing:border-box}
body{font:8.5pt/1.22 Resume,'Segoe UI',sans-serif;color:#23232d}
p{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:1.5pt}
.name{font-size:19pt;font-weight:700;margin:0}
.role{font-size:10pt;font-weight:700;color:#3f30dc;margin-bottom:1pt}
.contact{font-size:7pt}
.section{font-size:9.5pt;font-weight:700;color:#3f30dc;border-bottom:.6pt solid #3f30dc;padding-bottom:2pt;margin:6pt 0 2pt}
.entry{font-size:9pt;font-weight:700;margin:4pt 0 1pt}
.bullet{font-size:8pt;padding-left:10.8pt;text-indent:-7.9pt;margin-bottom:1.2pt}
.bold{font-weight:700}
.muted{font-size:7.5pt;font-weight:400;color:#5f5f69}
.contact .muted{font-size:7pt}
.label{font-weight:700;color:#3f30dc}
`;

const paragraphHtml = ({ style, runs }: Paragraph) =>
  `<p class="${style}">${runs.map((run) => `<span class="${run.look}">${text(run.text)}</span>`).join('')}</p>`;

/** Only escaped profile text and files shipped with the application go into the page. */
export function resumeHtml(content: ProfileContent): PrintJob {
  const body = resumeParagraphs(content).map(paragraphHtml).join('');
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">` +
    `<title>${text(content.header.name)} - Resume</title><style>${FONTS}${STYLE}</style></head><body>${body}</body></html>`;
  return {
    html,
    header: `<div style="width:100%;padding:0 .62in;margin-top:.2in;text-align:right"><img src="${LOGO}" style="width:1.55in;height:.813in"></div>`,
    footer: '<div style="width:100%;text-align:center;font:6pt sans-serif;color:#64646e">Hexaware Technologies Ltd.</div>',
  };
}
