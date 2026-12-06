import type { Download } from '@playwright/test';
import { BasePage } from './BasePage';
import { parseEuro } from '../utils/money';

export class OverviewPage extends BasePage {
  readonly path = '/overview';

  readonly root = this.byTestId('overview-page');
  readonly iban = this.byTestId('account-iban');
  readonly balance = this.byTestId('balance-value');
  readonly statementTable = this.byTestId('statement-table');
  readonly rows = this.byTestId('transaction-row');
  readonly emptyRow = this.statementTable.locator('tbody tr', { hasText: 'No transactions' });
  readonly limitSelect = this.byTestId('statement-limit');
  readonly exportPdfButton = this.byTestId('export-pdf');
  readonly exportExcelButton = this.byTestId('export-excel');
  readonly exportError = this.byTestId('export-error');
  readonly newPaymentCta = this.byTestId('cta-new-payment');

  async balanceAmount(): Promise<number> {
    return parseEuro(await this.balance.innerText());
  }

  async setRowsPerPage(n: 5 | 10 | 25 | 50) {
    await this.limitSelect.selectOption(String(n));
  }

  row(index: number) {
    const r = this.rows.nth(index);
    const cells = r.locator('td');
    return {
      locator: r,
      date: cells.nth(0),
      payee: cells.nth(1),
      category: cells.nth(2),
      amount: cells.nth(3),
    };
  }

  rowById(txId: string) {
    return this.page.locator(`[data-testid="transaction-row"][data-tx-id="${txId}"]`);
  }

  async exportPdf(): Promise<Download> {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.exportPdfButton.click(),
    ]);
    return download;
  }

  async exportExcel(): Promise<Download> {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.exportExcelButton.click(),
    ]);
    return download;
  }
}
