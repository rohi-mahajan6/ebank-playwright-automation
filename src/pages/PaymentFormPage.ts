import { BasePage } from './BasePage';
import type { PaymentInput } from '../data/payments';

export class PaymentFormPage extends BasePage {
  readonly path = '/payment/new';

  readonly root = this.byTestId('payment-new-page');
  readonly recipientName = this.byTestId('payment-recipient-name');
  readonly recipientIban = this.byTestId('payment-recipient-iban');
  readonly amount = this.byTestId('payment-amount');
  readonly description = this.byTestId('payment-description');
  readonly reference = this.byTestId('payment-reference');
  readonly continueButton = this.byTestId('payment-continue');
  readonly cancelButton = this.byTestId('payment-cancel');

  readonly errors = {
    recipientName: this.byTestId('error-recipient-name'),
    recipientIban: this.byTestId('error-recipient-iban'),
    amount: this.byTestId('error-amount'),
  };

  async fill(p: PaymentInput) {
    await this.recipientName.fill(p.recipientName);
    await this.recipientIban.fill(p.recipientIban);
    await this.amount.fill(p.amount);
    if (p.description !== undefined) await this.description.fill(p.description);
    if (p.reference !== undefined) await this.reference.fill(p.reference);
  }

  async submit(p: PaymentInput) {
    await this.fill(p);
    await this.continueButton.click();
  }
}
