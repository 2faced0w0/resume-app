// Runs in a worker thread: an uploaded workbook is untrusted, and loading one can block for as long
// as its author likes. Plain JavaScript, so the thread needs no TypeScript loader.
import { Buffer } from 'node:buffer';
import { parentPort, workerData } from 'node:worker_threads';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';

const UNREADABLE = 'The file is not a readable .xlsx workbook';
const TOO_LARGE = 'The file unpacks to more than a candidate list needs';
// These describe cell ranges that the reader expands cell by cell, and none of them is used here.
const IGNORED = ['dataValidations', 'mergeCells', 'conditionalFormatting'];

/** Counts what actually comes out: the sizes a zip declares cannot be trusted. */
async function unpacksWithin(bytes, limit) {
  const zip = await JSZip.loadAsync(bytes);
  let total = 0;
  for (const entry of Object.values(zip.files)) {
    const fits = await new Promise((resolve, reject) => {
      const stream = entry.nodeStream();
      stream.on('data', (chunk) => {
        total += chunk.length;
        if (total <= limit) return;
        stream.pause();
        resolve(false);
      });
      stream.on('end', () => resolve(true));
      stream.on('error', reject);
    });
    if (!fits) return false;
  }
  return true;
}

async function read({ bytes, maxUnpackedBytes, maxRows }) {
  const buffer = Buffer.from(bytes);
  if (!(await unpacksWithin(buffer, maxUnpackedBytes))) return { problem: TOO_LARGE };
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer, { ignoreNodes: IGNORED });
  const sheet = book.worksheets[0];
  if (!sheet) return { problem: 'The workbook has no sheet' };
  const cells = (row) => [1, 2, 3].map((column) => row.getCell(column).text.trim());
  const headers = cells(sheet.getRow(1));
  if (sheet.rowCount - 1 > maxRows) return { headers, tooManyRows: true };
  const rows = [];
  sheet.eachRow((row, number) => {
    if (number > 1) rows.push({ row: number, cells: cells(row) });
  });
  return { headers, rows };
}

read(workerData)
  .catch(() => ({ problem: UNREADABLE }))
  .then((result) => parentPort.postMessage(result));
