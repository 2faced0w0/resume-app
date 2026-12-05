import type { PrismaClient } from '@prisma/client';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, test } from 'vitest';
import { previewImport } from './invitation-import.ts';

const SHEET = 'xl/worksheets/sheet1.xml';
const BOOK = 'xl/workbook.xml';
const LONGEST_STALL_MS = 500;

// Preview only asks which emails and IDs are taken: none here.
const db = {
  user: { findMany: async () => [] },
  candidateEnrolment: { findMany: async () => [] },
} as unknown as PrismaClient;

/** A one-candidate workbook with one XML part rewritten, as an attacker could do by hand. */
async function crafted(part: string, find: string, replacement: string): Promise<string> {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('S').addRows([
    ['Candidate ID', 'Name', 'Email'],
    ['M001', 'Asha', 'asha@mavericks.test'],
  ]);
  const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  const xml = await zip.file(part)!.async('string');
  zip.file(part, xml.replace(find, () => replacement));
  return (await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })).toString('base64');
}

/** Includes the longest time the server could not have answered anyone else. */
async function measured<T>(work: () => Promise<T>): Promise<{ result: PromiseSettledResult<T>; stall: number }> {
  let last = Date.now();
  let stall = 0;
  const tick = () => {
    stall = Math.max(stall, Date.now() - last);
    last = Date.now();
  };
  const timer = setInterval(tick, 20);
  const [result] = await Promise.allSettled([work()]);
  tick();
  clearInterval(timer);
  return { result: result!, stall };
}

const validation = (range: string) =>
  `</sheetData><dataValidations count="1"><dataValidation type="list" sqref="${range}"><formula1>"a"</formula1></dataValidation></dataValidations>`;
const definedName = (range: string) =>
  `</sheets><definedNames><definedName name="n">${range}</definedName></definedNames>`;

describe('hostile or unusual workbooks', () => {
  test('reads a sheet whose validation covers whole columns, without stalling', async () => {
    const file = await crafted(SHEET, '</sheetData>', validation('A2:C1048576'));

    const { result, stall } = await measured(() => previewImport(db, file));

    expect(result).toMatchObject({ status: 'fulfilled', value: [{ candidateId: 'M001', errors: [] }] });
    expect(stall).toBeLessThan(LONGEST_STALL_MS);
  });

  test('keeps answering while a large named range is expanded', async () => {
    const file = await crafted(BOOK, '</sheets>', definedName('S!$A$1:$T$100000'));

    const { stall } = await measured(() => previewImport(db, file));

    expect(stall).toBeLessThan(LONGEST_STALL_MS);
  });

  test('refuses a file that unpacks to far more than a candidate list needs', async () => {
    const file = await crafted(SHEET, '</sheetData>', `</sheetData>${' '.repeat(30 * 1024 * 1024)}`);

    await expect(previewImport(db, file)).rejects.toMatchObject({ status: 400, code: 'invalid_file' });
  });

  test('gives up on a workbook that would never finish loading, and still reads the next one', async () => {
    const endless = await crafted(BOOK, '</sheets>', definedName('S!$A$1:$XFD$1048576'));
    const ordinary = await crafted(SHEET, '</sheetData>', '</sheetData>');

    const { result, stall } = await measured(() => previewImport(db, endless));

    expect(result).toMatchObject({ status: 'rejected', reason: { code: 'invalid_file' } });
    expect(stall).toBeLessThan(LONGEST_STALL_MS);
    expect(await previewImport(db, ordinary)).toHaveLength(1);
  }, 40_000);
});
