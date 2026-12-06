import { test, expect } from '../../src/fixtures/test';
import { aPayment, hostileStrings } from '../../src/data/payments';
import { readSession } from '../../src/utils/storage';

test.describe('Payment form validation', () => {
  test.beforeEach(async ({ loginAs, paymentForm }) => {
    await loginAs('demo');
    await paymentForm.goto();
  });

  test('empty form shows all three required-field errors and stays put', async ({ page, paymentForm }) => {
    await paymentForm.continueButton.click();
    await expect(paymentForm.errors.recipientName).toHaveText('Recipient name is required.');
    await expect(paymentForm.errors.recipientIban).toHaveText('IBAN is required.');
    await expect(paymentForm.errors.amount).toHaveText('Amount is required.');
    await expect(paymentForm.recipientName).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/payment\/new$/);
    expect(await readSession(page, 'ebank.pendingPayment')).toBeNull();
  });

  test('whitespace-only recipient name counts as empty', async ({ paymentForm }) => {
    await paymentForm.submit(aPayment({ recipientName: '    ' }));
    await expect(paymentForm.errors.recipientName).toBeVisible();
  });

  const rejectedAmounts = [
    { amount: '0', why: 'zero' },
    { amount: '0.00', why: 'zero with decimals' },
    { amount: '-1', why: 'negative' },
    { amount: '-0.01', why: 'smallest negative' },
    { amount: '100000.01', why: 'one cent over the cap' },
    { amount: '1e6', why: 'scientific notation over the cap' },
    { amount: '999999999999999999999', why: 'absurdly large' },
  ];
  for (const { amount, why } of rejectedAmounts) {
    test(`amount ${amount} (${why}) is rejected`, async ({ page, paymentForm }) => {
      await paymentForm.submit(aPayment({ amount }));
      await expect(paymentForm.errors.amount).toBeVisible();
      await expect(page).toHaveURL(/\/payment\/new$/);
    });
  }

  const acceptedAmounts = [
    { amount: '0.01', shown: '€0.01', why: 'smallest positive' },
    { amount: '100000', shown: '€100,000.00', why: 'exactly the cap' },
    { amount: '12.345', shown: '€12.35', why: 'third decimal rounds' },
  ];
  for (const { amount, shown, why } of acceptedAmounts) {
    test(`amount ${amount} (${why}) goes through to preview as ${shown}`, async ({ page, paymentForm, paymentPreview }) => {
      await paymentForm.submit(aPayment({ amount }));
      await page.waitForURL('**/payment/preview');
      await expect(paymentPreview.amount).toHaveText(shown);
    });
  }

  test('non-numeric text cannot be typed into the amount field', async ({ paymentForm }) => {
    // type=number. fill() throws on non-numeric input in Chromium, so type it.
    await paymentForm.amount.pressSequentially('abc');
    await expect(paymentForm.amount).toHaveValue('');
    await paymentForm.recipientName.fill('X');
    await paymentForm.recipientIban.fill('EE471000001020145685');
    await paymentForm.continueButton.click();
    await expect(paymentForm.errors.amount).toHaveText('Amount is required.');
  });

  const badIbans = [
    'EE38',                                  // way too short
    '1234 5678 9012 3456',                   // no country code
    'EE3X 2200 2210 2014 5685',              // letter in check digits
    'EE38 2200 2210 2014 5685 1234 5678 9012 3456', // over 34 chars
    "EE38' OR '1'='1",
  ];
  for (const iban of badIbans) {
    test(`IBAN "${iban}" is rejected`, async ({ paymentForm }) => {
      await paymentForm.submit(aPayment({ recipientIban: iban }));
      await expect(paymentForm.errors.recipientIban).toHaveText('IBAN does not look valid.');
    });
  }

  test('lowercase IBAN with spaces is normalised to upper case', async ({ page, paymentForm, paymentPreview }) => {
    await paymentForm.submit(aPayment({ recipientIban: 'ee47 1000 0010 2014 5685' }));
    await page.waitForURL('**/payment/preview');
    await expect(paymentPreview.recipientIban).toHaveText('EE47 1000 0010 2014 5685');
  });

  test('description and reference stop at their max lengths', async ({ paymentForm }) => {
    await paymentForm.description.fill('d'.repeat(200));
    await paymentForm.reference.fill('r'.repeat(50));
    await expect(paymentForm.description).toHaveValue('d'.repeat(140));
    await expect(paymentForm.reference).toHaveValue('r'.repeat(35));
  });

  test('fixing a field clears only that field\'s error on resubmit', async ({ paymentForm }) => {
    await paymentForm.submit(aPayment({ recipientName: '', amount: '0' }));
    await expect(paymentForm.errors.recipientName).toBeVisible();
    await expect(paymentForm.errors.amount).toBeVisible();

    await paymentForm.recipientName.fill('Fixed Name');
    await paymentForm.continueButton.click();
    await expect(paymentForm.errors.recipientName).toHaveCount(0);
    await expect(paymentForm.errors.amount).toBeVisible();
  });

  for (const [label, payload] of Object.entries(hostileStrings)) {
    test(`recipient name "${label}" is shown as plain text, never executed`, async ({ page, paymentForm, paymentPreview }) => {
      let dialog = false;
      page.on('dialog', async (d) => {
        dialog = true;
        await d.dismiss();
      });
      await paymentForm.submit(aPayment({ recipientName: payload, description: payload }));
      await page.waitForURL('**/payment/preview');

      await expect(paymentPreview.recipientName).toHaveText(payload);
      await expect(paymentPreview.description).toHaveText(payload);
      await expect(paymentPreview.recipientName.locator('script, img')).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
      expect(dialog).toBe(false);
    });
  }

  test('Back to edit keeps what was typed', async ({ page, paymentForm, paymentPreview }) => {
    const p = aPayment({ amount: '42.10' });
    await paymentForm.submit(p);
    await page.waitForURL('**/payment/preview');
    await paymentPreview.editButton.click();
    await page.waitForURL('**/payment/new');
    await expect(paymentForm.recipientName).toHaveValue(p.recipientName);
    await expect(paymentForm.amount).toHaveValue('42.1');
    await expect(paymentForm.reference).toHaveValue(p.reference!);
  });

  test('Cancel throws away the pending payment', async ({ page, paymentForm }) => {
    await paymentForm.submit(aPayment());
    await page.goto('/payment/new');
    await paymentForm.cancelButton.click();
    await page.waitForURL('**/overview');
    expect(await readSession(page, 'ebank.pendingPayment')).toBeNull();
  });

  test('preview and sign pages cannot be opened without a pending payment', async ({ page }) => {
    await page.goto('/payment/preview');
    await expect(page).toHaveURL(/\/payment\/new$/);
    await page.goto('/payment/sign');
    await expect(page).toHaveURL(/\/payment\/new$/);
  });
});

test.describe('Payment validation gaps @known-defect', () => {
  test.beforeEach(async ({ loginAs, paymentForm }) => {
    await loginAs('demo');
    await paymentForm.goto();
  });

  test('0.001 should be rejected, not rounded down to a €0.00 payment', async ({ page, paymentForm }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'Validation runs on the raw number (0.001 > 0), then toFixed(2) rounds it to 0. The user can sign a zero payment.',
    });
    test.fail();
    await paymentForm.submit(aPayment({ amount: '0.001' }));
    await expect(paymentForm.errors.amount).toBeVisible({ timeout: 2000 });
    await expect(page).toHaveURL(/\/payment\/new$/);
  });

  test('IBAN with a bad checksum should be rejected', async ({ paymentForm }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'Only the format is checked. No mod-97 checksum, so typos in an IBAN go through.',
    });
    test.fail();
    await paymentForm.submit(aPayment({ recipientIban: 'EE00 0000 0000 0000 0000' }));
    await expect(paymentForm.errors.recipientIban).toBeVisible({ timeout: 2000 });
  });

  test('recipient name should have a sensible length limit', async ({ paymentForm }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'No maxlength on recipient name. SEPA caps it at 70 characters.',
    });
    test.fail();
    await paymentForm.recipientName.fill('N'.repeat(500));
    expect((await paymentForm.recipientName.inputValue()).length).toBeLessThanOrEqual(70);
  });
});
