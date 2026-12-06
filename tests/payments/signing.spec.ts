import { test, expect } from '../../src/fixtures/test';
import { aPayment } from '../../src/data/payments';
import { users } from '../../src/data/users';
import { readSession, storedTransactions } from '../../src/utils/storage';

test.describe('SMS signing', () => {
  test.beforeEach(async ({ page, loginAs, paymentForm, paymentPreview }) => {
    await loginAs('demo');
    await paymentForm.goto();
    await paymentForm.submit(aPayment({ recipientName: 'Signing Target', amount: '19.99' }));
    await page.waitForURL('**/payment/preview');
    await paymentPreview.confirm();
  });

  test('SMS banner goes to the user\'s phone and shows a 4-digit code', async ({ paymentSign }) => {
    await expect(paymentSign.smsBanner).toContainText(users.demo.phone);
    expect(await paymentSign.readSmsCode()).toMatch(/^\d{4}$/);
    await expect(paymentSign.amount).toHaveText('€19.99');
    await expect(paymentSign.recipient).toHaveText('Signing Target');
    await expect(paymentSign.attempts).toHaveText('Attempts used: 0 / 3');
  });

  test('correct code signs the payment @smoke', async ({ page, paymentSign }) => {
    await paymentSign.signWithSmsCode();
    await expect(paymentSign.success).toBeVisible();
    await expect(paymentSign.successAmount).toHaveText('€19.99');
    await expect(paymentSign.successRecipient).toHaveText('Signing Target');
    // Signing state must be gone, or a replay would be possible.
    expect(await readSession(page, 'ebank.pendingSigning')).toBeNull();
    expect(await readSession(page, 'ebank.pendingPayment')).toBeNull();
  });

  test('a wrong code is rejected and counted', async ({ page, paymentSign }) => {
    await paymentSign.enterCode(await paymentSign.wrongCode());
    await expect(paymentSign.error).toContainText('Incorrect code.');
    await expect(paymentSign.attempts).toHaveText('Attempts used: 1 / 3');
    const signing = await readSession<{ attempts: number }>(page, 'ebank.pendingSigning');
    expect(signing?.attempts).toBe(1);
  });

  test('repeated wrong codes lock the payment and nothing is booked', async ({ page, paymentSign }) => {
    // Not hardcoding "3 tries" here: see the known-defect test below.
    for (let i = 0; i < 3 && (await paymentSign.smsCode.count()) > 0; i++) {
      await paymentSign.enterCode(await paymentSign.wrongCode());
    }
    await expect(paymentSign.locked).toBeVisible();
    await expect(paymentSign.locked).toContainText('Payment cancelled');
    expect(await readSession(page, 'ebank.pendingSigning')).toBeNull();
    expect(await readSession(page, 'ebank.pendingPayment')).toBeNull();

    const tx = (await storedTransactions(page, 'demo'))!;
    expect(tx.some((t) => t.payee === 'Signing Target')).toBe(false);

    await paymentSign.restartButton.click();
    await expect(page).toHaveURL(/\/payment\/new$/);
  });

  test('right code after one wrong one still works', async ({ paymentSign }) => {
    await paymentSign.enterCode(await paymentSign.wrongCode());
    await paymentSign.signWithSmsCode();
    await expect(paymentSign.success).toBeVisible();
  });

  const malformed = ['', '   ', '12', 'abcd', '12a4'];
  for (const code of malformed) {
    test(`malformed code "${code}" does not sign`, async ({ page, paymentSign }) => {
      await paymentSign.codeInput.fill(code);
      await paymentSign.submitButton.click();
      await expect(paymentSign.success).toHaveCount(0);
      const tx = (await storedTransactions(page, 'demo'))!;
      expect(tx.some((t) => t.payee === 'Signing Target')).toBe(false);
    });
  }

  test('code input is capped at 4 characters', async ({ paymentSign }) => {
    await paymentSign.codeInput.fill('123456');
    await expect(paymentSign.codeInput).toHaveValue('1234');
  });

  test('resend issues a new code and the old one stops working', async ({ paymentSign }) => {
    const oldCode = await paymentSign.readSmsCode();
    // There's a 1 in 9000 chance the new code equals the old one. Retry resend
    // until it differs so the test is deterministic.
    let newCode = oldCode;
    for (let i = 0; i < 5 && newCode === oldCode; i++) {
      await paymentSign.resendButton.click();
      newCode = await paymentSign.readSmsCode();
    }
    expect(newCode).not.toBe(oldCode);

    await paymentSign.enterCode(oldCode);
    await expect(paymentSign.error).toContainText('Incorrect code');
    await paymentSign.enterCode(newCode);
    await expect(paymentSign.success).toBeVisible();
  });

  test('refreshing the sign page keeps the same code and attempt count', async ({ page, paymentSign }) => {
    const code = await paymentSign.readSmsCode();
    await paymentSign.enterCode(await paymentSign.wrongCode());
    await page.reload();
    await expect(paymentSign.smsCode).toHaveText(code);
    await expect(paymentSign.attempts).toHaveText('Attempts used: 1 / 3');
  });

  test('user should get 3 tries, not 2 @known-defect', async ({ paymentSign }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'handleSubmit calls registerAttempt() and then reads signing.attempts + 1 from the $derived store, which has already been bumped. Every wrong code counts twice: first miss says "1 attempt(s) left", second miss locks with "3/3".',
    });
    test.fail();
    await paymentSign.enterCode(await paymentSign.wrongCode());
    await expect(paymentSign.error).toHaveText('Incorrect code. 2 attempt(s) left.', { timeout: 2000 });
    await paymentSign.enterCode(await paymentSign.wrongCode());
    await expect(paymentSign.locked).toHaveCount(0);
    await paymentSign.signWithSmsCode();
    await expect(paymentSign.success).toBeVisible();
  });

  test('resend should not reset the attempt counter @known-defect', async ({ paymentSign }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'startSigning() sets attempts back to 0, so wrong, resend, wrong, resend... never hits the limit.',
    });
    test.fail();
    await paymentSign.enterCode(await paymentSign.wrongCode());
    await expect(paymentSign.attempts).toHaveText('Attempts used: 1 / 3');
    await paymentSign.resendButton.click();
    await expect(paymentSign.attempts).toHaveText('Attempts used: 1 / 3', { timeout: 2000 });
  });
});
