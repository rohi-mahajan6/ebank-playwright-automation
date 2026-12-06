import { test, expect } from '../../src/fixtures/test';
import { SEEDED_DEBIT_BALANCE, SEEDED_TX_COUNT, users } from '../../src/data/users';
import { seedLocalStorage, storedTransactions } from '../../src/utils/storage';
import { parseEuro } from '../../src/utils/money';
import { appDate } from '../../src/utils/exportParsers';

test.describe('Statement', () => {
  test('default view shows 10 of the 15 seeded rows, newest first', async ({ page, loginAs, overview }) => {
    await loginAs('demo');
    await expect(overview.rows).toHaveCount(10);

    const stored = (await storedTransactions(page, 'demo'))!;
    expect(stored).toHaveLength(SEEDED_TX_COUNT);

    // Rows must match storage order, and storage must be sorted by date desc.
    const dates = stored.map((t) => new Date(t.date).getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
    for (let i = 0; i < 10; i++) {
      await expect(overview.rows.nth(i)).toHaveAttribute('data-tx-id', stored[i].id);
    }
  });

  test('each row shows what storage holds: date, payee, category, signed amount', async ({ page, loginAs, overview }) => {
    await loginAs('alice');
    const stored = (await storedTransactions(page, 'alice'))!;
    for (const i of [0, 1, 9]) {
      const row = overview.row(i);
      await expect(row.date).toHaveText(appDate(stored[i].date));
      await expect(row.payee).toHaveText(stored[i].payee);
      await expect(row.category).toHaveText(stored[i].category ?? '');
      expect(parseEuro(await row.amount.innerText())).toBeCloseTo(stored[i].amount, 2);
      await expect(row.amount).toHaveClass(stored[i].amount >= 0 ? /amount-positive/ : /amount-negative/);
    }
  });

  const pageSizes = [
    { size: 5, expected: 5 },
    { size: 10, expected: 10 },
    { size: 25, expected: SEEDED_TX_COUNT }, // more than we have
    { size: 50, expected: SEEDED_TX_COUNT },
  ] as const;
  for (const { size, expected } of pageSizes) {
    test(`"Show ${size}" renders ${expected} rows`, async ({ loginAs, overview }) => {
      await loginAs('demo');
      await overview.setRowsPerPage(size);
      await expect(overview.rows).toHaveCount(expected);
      await expect(overview.root).toContainText(`Last ${expected} transactions`);
    });
  }

  test('switching page size down and back up keeps the same first and last rows', async ({ loginAs, overview }) => {
    await loginAs('demo');
    await overview.setRowsPerPage(50);
    const firstId = await overview.rows.first().getAttribute('data-tx-id');
    const lastId = await overview.rows.last().getAttribute('data-tx-id');

    await overview.setRowsPerPage(5);
    await expect(overview.rows.first()).toHaveAttribute('data-tx-id', firstId!);

    await overview.setRowsPerPage(50);
    await expect(overview.rows.last()).toHaveAttribute('data-tx-id', lastId!);
    // The oldest seeded transaction is the 15th one.
    expect(lastId).toBe('demo-t15');
  });

  test('exactly one transaction: no off-by-one at the edge', async ({ page, loginAs, overview }) => {
    await seedLocalStorage(page, {
      'ebank.demo.transactions': JSON.stringify([
        { id: 'only-one', date: new Date().toISOString(), payee: 'Single row', amount: -1, category: 'Test' },
      ]),
    });
    await loginAs('demo');
    await expect(overview.rows).toHaveCount(1);
    await overview.setRowsPerPage(5);
    await expect(overview.rows).toHaveCount(1);
    await expect(overview.emptyRow).toHaveCount(0);
  });

  test('empty statement shows the empty state, not a broken table', async ({ page, loginAs, overview }) => {
    await seedLocalStorage(page, { 'ebank.demo.transactions': '[]' });
    await loginAs('demo');
    await expect(overview.rows).toHaveCount(0);
    await expect(overview.emptyRow).toBeVisible();
    await expect(overview.root).toContainText('Last 0 transactions');
  });

  test('balance comes from the active debit card, and matches storage', async ({ loginAs, overview }) => {
    await loginAs('bob');
    expect(await overview.balanceAmount()).toBe(SEEDED_DEBIT_BALANCE);
  });

  test('each user only sees their own statement', async ({ page, loginAs, overview, header }) => {
    await loginAs('alice');
    await expect(overview.rows.first()).toHaveAttribute('data-tx-id', /^alice-/);
    await header.logout();

    await loginAs('bob');
    const ids = await overview.rows.evaluateAll((rows) => rows.map((r) => r.getAttribute('data-tx-id')));
    expect(ids.every((id) => id?.startsWith('bob-'))).toBe(true);
    await expect(overview.iban).toContainText(users.bob.iban);
  });

  test('corrupted transaction storage gets re-seeded instead of crashing the page', async ({ page, loginAs, overview }) => {
    await seedLocalStorage(page, { 'ebank.demo.transactions': '{{{ broken' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await loginAs('demo');
    await expect(overview.rows).toHaveCount(10);
    expect(errors).toEqual([]);
  });
});
