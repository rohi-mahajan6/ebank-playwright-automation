import { BasePage } from './BasePage';

export class PaymentSignPage extends BasePage {
  readonly path = '/payment/sign';

  readonly root = this.byTestId('payment-sign-page');
  readonly amount = this.byTestId('sign-amount');
  readonly recipient = this.byTestId('sign-recipient');
  readonly smsBanner = this.byTestId('sms-banner');
  readonly smsCode = this.byTestId('sms-code');
  readonly codeInput = this.byTestId('sign-code-input');
  readonly submitButton = this.byTestId('sign-submit');
  readonly resendButton = this.byTestId('sign-resend');
  readonly error = this.byTestId('sign-error');
  readonly attempts = this.byTestId('sign-attempts');

  readonly success = this.byTestId('payment-success');
  readonly successAmount = this.byTestId('success-amount');
  readonly successRecipient = this.byTestId('success-recipient');
  readonly locked = this.byTestId('payment-locked');
  readonly restartButton = this.byTestId('locked-restart');

  // In a real bank the code arrives by SMS. The demo prints it in a banner,
  // which stands in for reading it from an SMS gateway stub.
  async readSmsCode(): Promise<string> {
    const code = (await this.smsCode.innerText()).trim();
    if (!/^\d{4}$/.test(code)) throw new Error(`SMS code looks wrong: "${code}"`);
    return code;
  }

  async enterCode(code: string) {
    await this.codeInput.fill(code);
    await this.submitButton.click();
  }

  async signWithSmsCode() {
    await this.enterCode(await this.readSmsCode());
  }

  // Anything 4 digits long that isn't the real code.
  async wrongCode(): Promise<string> {
    const real = await this.readSmsCode();
    return real === '0000' ? '1111' : '0000';
  }
}
