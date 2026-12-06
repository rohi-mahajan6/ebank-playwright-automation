import { BasePage } from './BasePage';

export class PaymentPreviewPage extends BasePage {
  readonly path = '/payment/preview';

  readonly root = this.byTestId('payment-preview-page');
  readonly from = this.byTestId('preview-from');
  readonly recipientName = this.byTestId('preview-recipient-name');
  readonly recipientIban = this.byTestId('preview-recipient-iban');
  readonly amount = this.byTestId('preview-amount');
  readonly description = this.byTestId('preview-description');
  readonly reference = this.byTestId('preview-reference');
  readonly editButton = this.byTestId('preview-edit');
  readonly confirmButton = this.byTestId('preview-confirm');

  async confirm() {
    await this.confirmButton.click();
    await this.page.waitForURL('**/payment/sign');
  }
}
