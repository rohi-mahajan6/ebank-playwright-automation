import { test as base, expect } from '@playwright/test';
import {
  Header,
  LoginPage,
  MessagesPage,
  OverviewPage,
  PaymentFormPage,
  PaymentPreviewPage,
  PaymentSignPage,
} from '../pages';
import { users, type BankUser, type UserKey } from '../data/users';
import type { PaymentInput } from '../data/payments';

interface Pages {
  header: Header;
  loginPage: LoginPage;
  overview: OverviewPage;
  paymentForm: PaymentFormPage;
  paymentPreview: PaymentPreviewPage;
  paymentSign: PaymentSignPage;
  messages: MessagesPage;
}

interface Helpers {
  loginAs: (who: UserKey | BankUser) => Promise<BankUser>;
  // Runs the whole form -> preview -> SMS sign flow and returns once the
  // success card is visible.
  payAndSign: (p: PaymentInput) => Promise<void>;
}

export const test = base.extend<Pages & Helpers>({
  header: async ({ page }, use) => use(new Header(page)),
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  overview: async ({ page }, use) => use(new OverviewPage(page)),
  paymentForm: async ({ page }, use) => use(new PaymentFormPage(page)),
  paymentPreview: async ({ page }, use) => use(new PaymentPreviewPage(page)),
  paymentSign: async ({ page }, use) => use(new PaymentSignPage(page)),
  messages: async ({ page }, use) => use(new MessagesPage(page)),

  loginAs: async ({ loginPage }, use) => {
    await use(async (who) => {
      const user = typeof who === 'string' ? users[who] : who;
      await loginPage.loginAs(user);
      return user;
    });
  },

  payAndSign: async ({ page, paymentForm, paymentPreview, paymentSign }, use) => {
    await use(async (p) => {
      await paymentForm.goto();
      await paymentForm.submit(p);
      await page.waitForURL('**/payment/preview');
      await paymentPreview.confirm();
      await paymentSign.signWithSmsCode();
      await expect(paymentSign.success).toBeVisible();
    });
  },
});

export { expect };
