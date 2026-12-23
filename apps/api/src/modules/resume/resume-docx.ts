import { readFile } from 'node:fs/promises';
import type { ProfileContent } from '@mavericks/shared';
import JSZip from 'jszip';
import { type Look, type Paragraph, resumeParagraphs, type Style } from './resume-model.ts';

const TEMPLATE = new URL('./template.docx', import.meta.url);

/** Paragraph settings copied from the template's own paragraphs. */
const PARAGRAPH: Record<Style, string> = {
  name: '<w:pStyle w:val="ResumeName"/><w:spacing w:after="0"/>',
  role: '<w:pStyle w:val="ResumeRole"/><w:spacing w:after="20"/>',
  contact: '',
  section:
    '<w:pStyle w:val="ResumeSection"/><w:pBdr><w:bottom w:val="single" w:sz="5" w:space="2" w:color="3F30DC"/></w:pBdr><w:spacing w:before="120"/>',
  body: '',
  entry: '<w:pStyle w:val="ResumeCompany"/><w:spacing w:before="80" w:after="20"/>',
  bullet: '<w:spacing w:after="24"/><w:ind w:left="216" w:hanging="158"/>',
};

function runSettings(style: Style, look: Look): string {
  if (style === 'contact') return '<w:color w:val="5F5F69"/><w:sz w:val="14"/>';
  if (style === 'bullet') return '<w:sz w:val="16"/>';
  if (look === 'muted') return '<w:b w:val="0"/><w:color w:val="5F5F69"/><w:sz w:val="15"/>';
  if (look === 'label') return '<w:b/><w:color w:val="3F30DC"/>';
  return look === 'bold' ? '<w:b/>' : '';
}

/** Characters XML cannot hold at all are dropped; the rest are written as entities. */
const xmlText = (value: string): string =>
  value
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const paragraphXml = ({ style, runs }: Paragraph): string => {
  const inner = runs
    .map(({ text, look }) => `<w:r><w:rPr>${runSettings(style, look)}</w:rPr><w:t xml:space="preserve">${xmlText(text)}</w:t></w:r>`)
    .join('');
  return `<w:p><w:pPr>${PARAGRAPH[style]}</w:pPr>${inner}</w:p>`;
};

/** Replaces the template's own details, which name whoever last edited it. */
const properties = (name: string) =>
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
  `<dc:title>${xmlText(name)} - Resume</dc:title><dc:creator>Mavericks Resume Management</dc:creator></cp:coreProperties>`;

/** Fills the company template with one candidate's words. Its styles, logo header and footer are left as they are. */
export async function resumeDocx(content: ProfileContent): Promise<Buffer> {
  const zip = await JSZip.loadAsync(await readFile(TEMPLATE));
  const document = await zip.file('word/document.xml')?.async('string');
  if (!document) throw new Error('The resume template is not readable');

  const body = resumeParagraphs(content).map(paragraphXml).join('');
  // A function, so that "$" in a candidate's text is never read as a replacement pattern.
  zip.file('word/document.xml', document.replace(/<w:body>[\s\S]*(?=<w:sectPr)/, () => `<w:body>${body}`));
  zip.file('docProps/core.xml', properties(content.header.name));

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
