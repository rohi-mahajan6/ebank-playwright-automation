import { test, expect } from '../../src/fixtures/test';
import { aPayment } from '../../src/data/payments';
import { SEEDED_DEBIT_BALANCE, SEEDED_TX_COUNT } from '../../src/data/users';
import { storedDebitBalance, storedTransactions } from '../../src/utils/storage';
import { round2 } from '../../src/utils/money';
import { PaymentFormPage, PaymentPreviewPage, PaymentSignPage } from '../../src/pages';

// "Backend" here is localStorage. These tests check that what the UI says
// happened is what actually got stored, and the other way round.

test.describe('Payment data integrity', () => {
  test('signed payment lands in storage, statement and balance with matching values', async ({ page, loginAs, payAndSign, overview }) => {
    await loginAs('demo');
    const p = aPayment({ recipientName: 'Integrity Check OÜ', amount: '123.45', reference: 'INV-2026-77' });
    await payAndSign(p);

    // storage
    const tx = (await storedTransactions(page, 'demo'))!;
    expect(tx).toHaveLength(SEEDED_TX_COUNT + 1);
    const booked = tx[0];
    expect(booked).toMatchObject({
      payee: p.recipientName,
      amount: -123.45,
      category: 'Payment',
      reference: p.reference,
      description: p.description,
      iban: 'EE47 1000 0010 2014 5685',
    });
    const expectedBalance = round2(SEEDED_DEBIT_BALANCE - 123.45);
    expect(await storedDebitBalance(page, 'demo')).toBe(expectedBalance);

    // UI
    await overview.goto();
    await expect(overview.rows.first()).toHaveAttribute('data-tx-id', booked.id);
    await expect(overview.row(0).payee).toHaveText(p.recipientName);
    await expect(overview.row(0).amount).toHaveText('-€123.45');
    expect(await overview.balanceAmount()).toBe(expectedBalance);
  });

  test('payment survives a reload and a logout/login', async ({ page, loginAs, payAndSign, overview, header }) => {
    await loginAs('bob');
    await payAndSign(aPayment({ recipientName: 'Persisted Payee', amount: '10' }));
    await header.logout();
    await loginAs('bob');
    await page.reload();
    await expect(overview.row(0).payee).toHaveText('Persisted Payee');
  });

  test('one user\'s payment never shows up for another user', async ({ page, loginAs, payAndSign, header, overview }) => {
    await loginAs('alice');
    await payAndSign(aPayment({ recipientName: 'Alice Only', amount: '5' }));
    await header.logout();

    await loginAs('bob');
    await expect(overview.statementTable).not.toContainText('Alice Only');
    const bobTx = (await storedTransactions(page, 'bob'))!;
    expect(bobTx.some((t) => t.payee === 'Alice Only')).toBe(false);
  });

  test('cent rounding: three small payments add up exactly', async ({ page, loginAs, payAndSign, overview }) => {
    await loginAs('demo');
    for (const amount of ['0.10', '0.20', '0.30']) {
      await payAndSign(aPayment({ amount }));
    }
    // 3284.12 - 0.6 has float noise if the app doesn't round. It should.
    expect(await storedDebitBalance(page, 'demo')).toBe(3283.52);
    await overview.goto();
    await expect(overview.balance).toHaveText('€3,283.52');
  });

  test('paying more than the balance should be blocked @known-defect', async ({ page, loginAs, payAndSign }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'No funds check anywhere in the flow. €100,000 goes through on a €3,284.12 balance and the balance goes negative.',
    });
    test.fail();
    await loginAs('demo');
    await payAndSign(aPayment({ amount: '100000' })).catch(() => {});
    expect(await storedDebitBalance(page, 'demo')).toBeGreaterThanOrEqual(0);
  });
});

test.describe('Double submits and replays', () => {
  test('double-click on Sign payment books exactly one transaction', async ({ page, loginAs, paymentForm, paymentPreview, paymentSign }) => {
    await loginAs('demo');
    await paymentForm.goto();
    await paymentForm.submit(aPayment({ recipientName: 'Double Click Ltd', amount: '7.77' }));
    await page.waitForURL('**/payment/preview');
    await paymentPreview.confirm();

    await paymentSign.codeInput.fill(await paymentSign.readSmsCode());
    await paymentSign.submitButton.dblclick();
    await expect(paymentSign.success).toBeVisible();

    const tx = (await storedTransactions(page, 'demo'))!;
    expect(tx.filter((t) => t.payee === 'Double Click Ltd')).toHaveLength(1);
    expect(await storedDebitBalance(page, 'demo')).toBe(round2(SEEDED_DEBIT_BALANCE - 7.77));
  });

  test('form submitted five times in the same tick still books once', async ({ page, loginAs, paymentForm, paymentPreview, paymentSign }) => {
    await loginAs('demo');
    await paymentForm.goto();
    await paymentForm.submit(aPayment({ recipientName: 'Enter Spam', amount: '1' }));
    await page.waitForURL('**/payment/preview');
    await paymentPreview.confirm();
    await paymentSign.codeInput.fill(await paymentSign.readSmsCode());
    // Faster than any human: five submits before the UI can re-render.
    await page.getByTestId('sign-form').evaluate((form: HTMLFormElement) => {
      for (let i = 0; i < 5; i++) form.requestSubmit();
    });
    await expect(paymentSign.success).toBeVisible();

    const tx = (await storedTransactions(page, 'demo'))!;
    expect(tx.filter((t) => t.payee === 'Enter Spam')).toHaveLength(1);
  });

  test('double-click on Confirm & sign generates one signing session', async ({ page, loginAs, paymentForm, paymentPreview, paymentSign }) => {
    await loginAs('demo');
    await paymentForm.goto();
    await paymentForm.submit(aPayment());
    await page.waitForURL('**/payment/preview');
    await paymentPreview.confirmButton.dblclick();
    await page.waitForURL('**/payment/sign');
    // Whatever code is on screen must be the one that works.
    await paymentSign.signWithSmsCode();
    await expect(paymentSign.success).toBeVisible();
  });

  test('Back after signing cannot replay the payment', async ({ page, loginAs, payAndSign }) => {
    await loginAs('demo');
    await payAndSign(aPayment({ recipientName: 'No Replay', amount: '3' }));
    await page.goBack(); // preview
    await page.goBack(); // new
    await page.goForward();
    await page.goForward();
    await expect(page).toHaveURL(/\/payment\/new$/);

    const tx = (await storedTransactions(page, 'demo'))!;
    expect(tx.filter((t) => t.payee === 'No Replay')).toHaveLength(1);
  });

  test('reloading the success page does not book the payment twice', async ({ page, loginAs, payAndSign }) => {
    await loginAs('demo');
    await payAndSign(aPayment({ recipientName: 'Reload Once', amount: '2' }));
    await page.reload();
    await expect(page).toHaveURL(/\/payment\/new$/);
    const tx = (await storedTransactions(page, 'demo'))!;
    expect(tx.filter((t) => t.payee === 'Reload Once')).toHaveLength(1);
  });
});

test.describe('Two tabs, same user', () => {
  test('payment made in tab A shows up in tab B after reload', async ({ context, page, loginAs, payAndSign }) => {
    await loginAs('demo');
    const tabB = await context.newPage();
    await tabB.goto('/login');
    await tabB.getByTestId('login-username').fill('demo');
    await tabB.getByTestId('login-password').fill('demo123');
    await tabB.getByTestId('login-submit').click();
    await tabB.waitForURL('**/overview');
    const balanceBefore = await tabB.getByTestId('balance-value').innerText();

    await payAndSign(aPayment({ recipientName: 'Seen In Tab B', amount: '50' }));

    // Tab B is stale until it reloads. That's expected for a storage-backed app.
    await expect(tabB.getByTestId('balance-value')).toHaveText(balanceBefore);
    await tabB.reload();
    await expect(tabB.getByTestId('transaction-row').first()).toContainText('Seen In Tab B');
    await expect(tabB.getByTestId('balance-value')).toHaveText('€3,234.12');
  });

  test('two tabs signing at once: both payments should survive @known-defect', async ({ context, page, loginAs, paymentSign }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'Each tab keeps its own in-memory copy of the transaction list and writes the whole array back. Last writer wins and the other payment is silently lost.',
    });
    test.fail();

    async function prepare(p: typeof page, name: string) {
      const form = new PaymentFormPage(p);
      const preview = new PaymentPreviewPage(p);
      await form.goto();
      await form.submit(aPayment({ recipientName: name, amount: '1' }));
      await p.waitForURL('**/payment/preview');
      await preview.confirm();
    }

    await loginAs('demo');
    const tabB = await context.newPage();
    await tabB.goto('/login');
    await tabB.getByTestId('login-username').fill('demo');
    await tabB.getByTestId('login-password').fill('demo123');
    await tabB.getByTestId('login-submit').click();
    await tabB.waitForURL('**/overview');

    await prepare(page, 'Tab A payment');
    await prepare(tabB, 'Tab B payment');

    const signB = new PaymentSignPage(tabB);
    await paymentSign.signWithSmsCode();
    await signB.signWithSmsCode();
    await expect(signB.success).toBeVisible();

    const tx = (await storedTransactions(page, 'demo'))!;
    const payees = tx.map((t) => t.payee);
    expect(payees).toContain('Tab A payment');
    expect(payees).toContain('Tab B payment');
  });
});
