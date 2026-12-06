import fs from 'node:fs/promises';
import * as XLSX from 'xlsx';
// The package's index.js runs a self-test when there's no parent module, so
// go straight to the implementation.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse: (buf: Buffer) => Promise<{ text: string; numpages: number }> = require('pdf-parse/lib/pdf-parse.js');

export async function readPdf(filePath: string) {
  const buf = await fs.readFile(filePath);
  const parsed = await pdfParse(buf);
  return { buffer: buf, text: parsed.text, pages: parsed.numpages };
}

export interface ExcelStatementRow {
  Date: string;
  Payee: string;
  Category: string;
  Amount: number;
}

export async function readStatementXlsx(filePath: string) {
  const buf = await fs.readFile(filePath);
  const wb = XLSX.read(buf, { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json<ExcelStatementRow>(wb.Sheets['Statement']);
  const metaPairs = XLSX.utils.sheet_to_json<[string, string]>(wb.Sheets['Meta'], { header: 1 });
  const meta = Object.fromEntries(metaPairs);
  return { buffer: buf, sheetNames: wb.SheetNames, rows, meta };
}

// Magic bytes. A file named .pdf that isn't a PDF is a classic export bug.
export const isPdf = (buf: Buffer) => buf.subarray(0, 5).toString('latin1') === '%PDF-';
export const isZip = (buf: Buffer) => buf[0] === 0x50 && buf[1] === 0x4b; // xlsx is a zip

// Same formatting the app uses for dates in the statement and exports.
export const appDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(iso),
  );
