import fs from 'node:fs/promises';
import { test, expect } from '../../src/fixtures/test';
import { aPayment } from '../../src/data/payments';
import { SEEDED_NET_TOTAL, SEEDED_TX_COUNT, users } from '../../src/data/users';
import { appDate, isPdf, isZip, readPdf, readStatementXlsx } from '../../src/utils/exportParsers';
import { seedLocalStorage, storedTransactions } from '../../src/utils/storage';
import { round2 } from '../../src/utils/money';

const today = () => new Date().toISOString().slice(0, 10);

test.describe('Statement export: PDF', () => {
  test('downloads a real PDF with the expected name @smoke', async ({ loginAs, overview }) => {
    await loginAs('demo');
    const download = await overview.exportPdf();
    expect(download.suggestedFilename()).toBe(`statement-${today()}.pdf`);

    const file = test.info().outputPath('statement.pdf');
    await download.saveAs(file);
    const { buffer, pages } = await readPdf(file);
    expect(isPdf(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(pages).toBeGreaterThanOrEqual(1);
  });

  test('PDF content matches the account: holder, IBAN, every row and the net total', async ({ page, loginAs, overview }) => {
    const user = await loginAs('alice');
    const stored = (await storedTransactions(page, 'alice'))!;

    const download = await overview.exportPdf();
    const file = test.info().outputPath('statement.pdf');
    await download.saveAs(file);
    const { text } = await readPdf(file);

    expect(text).toContain('Bank statement');
    expect(text).toContain(`Account holder: ${user.displayName}`);
    expect(text).toContain(`IBAN: ${user.iban}`);
    expect(text).toContain(`Net total: €${SEEDED_NET_TOTAL.toLocaleString('en-US', { minimumFractionDigits: 2 })}`);

    // Every transaction must be in the file, not just the 10 shown on screen.
    for (const t of stored) {
      expect(text, `missing ${t.payee}`).toContain(t.payee);
      expect(text).toContain(t.amount.toFixed(2));
    }
  });

  test('PDF exports all rows even when the screen shows 5', async ({ loginAs, overview }) => {
    await loginAs('demo');
    await overview.setRowsPerPage(5);
    await expect(overview.rows).toHaveCount(5);
    const download = await overview.exportPdf();
    const file = test.info().outputPath('statement.pdf');
    await download.saveAs(file);
    const { text } = await readPdf(file);
    // Oldest seeded row is never on screen at "Show 5".
    expect(text).toContain('Freelance — Globex');
  });

  test('button shows a busy state and blocks a second export while running', async ({ page, loginAs, overview }) => {
    await loginAs('demo');
    // Slow down the lazy-loaded chunk so the busy state is observable.
    await page.route('**/_app/immutable/chunks/*.js', async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    const downloads: string[] = [];
    page.on('download', (d) => downloads.push(d.suggestedFilename()));

    await overview.exportPdfButton.click();
    await expect(overview.exportPdfButton).toHaveText('Exporting…');
    await expect(overview.exportPdfButton).toBeDisabled();
    await expect(overview.exportExcelButton).toBeDisabled();
    await overview.exportPdfButton.click({ force: true }).catch(() => {});

    await expect(overview.exportPdfButton).toHaveText('Export PDF', { timeout: 15_000 });
    await expect.poll(() => downloads.length).toBe(1);
  });
});

test.describe('Statement export: Excel', () => {
  test('downloads a real xlsx with Statement and Meta sheets @smoke', async ({ loginAs, overview }) => {
    await loginAs('bob');
    const download = await overview.exportExcel();
    expect(download.suggestedFilename()).toBe(`statement-${today()}.xlsx`);

    const file = test.info().outputPath('statement.xlsx');
    await download.saveAs(file);
    const { buffer, sheetNames } = await readStatementXlsx(file);
    expect(isZip(buffer)).toBe(true);
    expect(sheetNames).toEqual(['Statement', 'Meta']);
  });

  test('every Excel row matches storage, amounts are numbers not text', async ({ page, loginAs, overview }) => {
    const user = await loginAs('bob');
    const stored = (await storedTransactions(page, 'bob'))!;

    const download = await overview.exportExcel();
    const file = test.info().outputPath('statement.xlsx');
    await download.saveAs(file);
    const { rows, meta } = await readStatementXlsx(file);

    expect(rows).toHaveLength(SEEDED_TX_COUNT);
    rows.forEach((row, i) => {
      expect(row).toEqual({
        Date: appDate(stored[i].date),
        Payee: stored[i].payee,
        Category: stored[i].category,
        Amount: stored[i].amount,
      });
      expect(typeof row.Amount).toBe('number');
    });
    expect(round2(rows.reduce((s, r) => s + r.Amount, 0))).toBe(SEEDED_NET_TOTAL);

    expect(meta['Account holder']).toBe(user.displayName);
    expect(meta['IBAN']).toBe(user.iban);
    expect(Date.now() - new Date(meta['Generated']).getTime()).toBeLessThan(60_000);
  });

  test('a payment made just now is the first row in the next export', async ({ loginAs, payAndSign, overview }) => {
    await loginAs('demo');
    await payAndSign(aPayment({ recipientName: 'Export Me Ltd', amount: '88.80' }));
    await overview.goto();

    const download = await overview.exportExcel();
    const file = test.info().outputPath('statement.xlsx');
    await download.saveAs(file);
    const { rows } = await readStatementXlsx(file);
    expect(rows).toHaveLength(SEEDED_TX_COUNT + 1);
    expect(rows[0]).toMatchObject({ Payee: 'Export Me Ltd', Category: 'Payment', Amount: -88.8 });
  });

  test('awkward payee names survive the round trip into Excel unchanged', async ({ page, loginAs, overview }) => {
    const nasty = [
      '=HYPERLINK("http://evil.example","click")',
      'Comma, "quotes" & <tags>',
      'Õllepood ÄÖÜ 😀',
    ];
    await seedLocalStorage(page, {
      'ebank.demo.transactions': JSON.stringify(
        nasty.map((payee, i) => ({ id: `n${i}`, date: new Date().toISOString(), payee, amount: -1, category: 'Test' })),
      ),
    });
    await loginAs('demo');
    const download = await overview.exportExcel();
    const file = test.info().outputPath('statement.xlsx');
    await download.saveAs(file);
    const { rows } = await readStatementXlsx(file);
    expect(rows.map((r) => r.Payee)).toEqual(nasty);
  });

  test('empty statement still exports a valid file with headers only', async ({ page, loginAs, overview }) => {
    await seedLocalStorage(page, { 'ebank.demo.transactions': '[]' });
    await loginAs('demo');
    const download = await overview.exportExcel();
    const file = test.info().outputPath('statement.xlsx');
    await download.saveAs(file);
    const { rows, meta } = await readStatementXlsx(file);
    expect(rows).toHaveLength(0);
    expect(meta['IBAN']).toBe(users.demo.iban);
    expect((await fs.stat(file)).size).toBeGreaterThan(0);
  });
});
