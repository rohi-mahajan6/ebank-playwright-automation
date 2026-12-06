import { test, expect } from '../../src/fixtures/test';
import { readSession } from '../../src/utils/storage';

const protectedRoutes = ['/overview', '/cards', '/messages', '/payment/new', '/payment/preview', '/payment/sign'];

test.describe('Route protection', () => {
  for (const route of protectedRoutes) {
    test(`${route} redirects to /login without a session`, async ({ page, header }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
      await expect(header.root).toHaveCount(0);
    });
  }

  test('root path sends a logged-out visitor to /login', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('logged-in user visiting /login is bounced to /overview', async ({ page, loginAs }) => {
    await loginAs('demo');
    await page.goto('/login');
    await expect(page).toHaveURL(/\/overview$/);
  });

  test('unknown route returns a 404 instead of leaking a page', async ({ page }) => {
    const res = await page.goto('/admin');
    expect(res?.status()).toBe(404);
  });
});

test.describe('Logout and session lifetime', () => {
  test('logout wipes the session and the pending payment', async ({ page, loginAs, header, paymentForm }) => {
    await loginAs('demo');
    await paymentForm.goto();
    await paymentForm.submit({ recipientName: 'X', recipientIban: 'EE471000001020145685', amount: '5' });
    await page.waitForURL('**/payment/preview');
    expect(await readSession(page, 'ebank.pendingPayment')).not.toBeNull();

    await header.logout();

    expect(await readSession(page, 'ebank.session')).toBeNull();
    expect(await readSession(page, 'ebank.pendingPayment')).toBeNull();
  });

  test('browser Back after logout does not show account data', async ({ page, loginAs, header }) => {
    await loginAs('demo');
    // Login itself uses replaceState, so put a real history entry on the stack.
    await header.nav.cards.click();
    await page.waitForURL('**/cards');
    await header.logout();

    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('cards-page')).toHaveCount(0);
    await expect(header.root).toHaveCount(0);
  });

  test('deep link after logout lands on /login', async ({ page, loginAs, header }) => {
    await loginAs('alice');
    await header.logout();
    await page.goto('/payment/new');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('session does not carry over into a new browser context', async ({ browser, loginAs }) => {
    await loginAs('demo');
    // A new context is the closest thing to "closed the browser and came back".
    const fresh = await browser.newContext();
    const p = await fresh.newPage();
    await p.goto('/overview');
    await expect(p).toHaveURL(/\/login$/);
    await fresh.close();
  });

  test('session is per tab: a second tab in the same browser is logged out', async ({ context, loginAs }) => {
    await loginAs('demo');
    const tab2 = await context.newPage();
    await tab2.goto('/overview');
    await expect(tab2).toHaveURL(/\/login$/);
  });

  test('logging out in one tab does not kill the other tab\'s session', async ({ context, page, loginAs, header }) => {
    // Each tab holds its own sessionStorage. Documenting this so nobody
    // assumes "log out everywhere" exists.
    await loginAs('demo');
    const tab2 = await context.newPage();
    await tab2.goto('/login');
    await tab2.getByTestId('login-username').fill('demo');
    await tab2.getByTestId('login-password').fill('demo123');
    await tab2.getByTestId('login-submit').click();
    await tab2.waitForURL('**/overview');

    await header.logout();
    await tab2.reload();
    await expect(tab2).toHaveURL(/\/overview$/);
    await expect(page).toHaveURL(/\/login$/);
  });

  test('corrupt session JSON is treated as logged out', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('ebank.session', '{not json'));
    await page.goto('/overview');
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('Session trust @known-defect', () => {
  test('a hand-written session object should not grant access', async ({ page, overview }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'The route guard only checks that ebank.session is non-null. Anyone can type a session into devtools and get in as any user, no password needed.',
    });
    test.fail();
    await page.addInitScript(() =>
      sessionStorage.setItem('ebank.session', JSON.stringify({ username: 'bob', displayName: 'Not Bob' })),
    );
    await page.goto('/overview');
    // Checking the URL first. A bare toBeHidden() can pass before the page
    // has even rendered.
    await expect(page).toHaveURL(/\/login$/);
    await expect(overview.root).toBeHidden();
  });

  test('a session that is a day old should have expired', async ({ page, overview }) => {
    test.info().annotations.push({
      type: 'issue',
      description: 'loginAt is stored but never checked. There is no idle or absolute timeout.',
    });
    test.fail();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await page.addInitScript((loginAt) => {
      sessionStorage.setItem(
        'ebank.session',
        JSON.stringify({
          username: 'demo',
          displayName: 'Demo User',
          phone: '+372 5555 0101',
          iban: 'EE38 2200 2210 2014 5685',
          loginAt,
        }),
      );
    }, yesterday);
    await page.goto('/overview');
    await expect(page).toHaveURL(/\/login$/);
    await expect(overview.root).toBeHidden();
  });
});
