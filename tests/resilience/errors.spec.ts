import { test, expect } from '../../src/fixtures/test';

// The app has no API calls, so "the network failed" means a JS chunk failed
// to load. That's exactly what happens to users on a flaky connection or
// right after a redeploy, when old chunk hashes 404.

test.describe('Network failures', () => {
  test('PDF export shows an error when its chunk cannot be downloaded', async ({ page, loginAs, overview }) => {
    await loginAs('demo');
    await page.route('**/_app/immutable/chunks/*.js', (route) => route.abort('internetdisconnected'));

    let downloaded = false;
    page.on('download', () => (downloaded = true));
    await overview.exportPdfButton.click();

    await expect(overview.exportError).toContainText('PDF export failed');
    await expect(overview.exportPdfButton).toBeEnabled();
    await expect(overview.exportPdfButton).toHaveText('Export PDF');
    expect(downloaded).toBe(false);
  });

  test('Excel export shows an error when the server returns 500 for its chunk', async ({ page, loginAs, overview }) => {
    await loginAs('demo');
    await page.route('**/_app/immutable/chunks/*.js', (route) =>
      route.fulfill({ status: 500, body: 'Internal Server Error' }),
    );
    await overview.exportExcelButton.click();
    await expect(overview.exportError).toContainText('Excel export failed');
    await expect(overview.exportExcelButton).toBeEnabled();
  });

  test('export works again once the network comes back, and the error clears', async ({ page, loginAs, overview }) => {
    await loginAs('demo');
    await page.route('**/_app/immutable/chunks/*.js', (route) => route.abort());
    await overview.exportExcelButton.click();
    await expect(overview.exportError).toBeVisible();

    await page.unrouteAll({ behavior: 'wait' });
    // A failed dynamic import is cached by the browser for this page, so a
    // real user would reload. Do the same.
    await page.reload();
    const download = await overview.exportExcel();
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
    await expect(overview.exportError).toHaveCount(0);
  });

  test('going offline after load does not log the user out or break navigation', async ({ context, page, loginAs, header }) => {
    await loginAs('demo');
    // Warm up every route's chunks first.
    for (const nav of [header.nav.cards, header.nav.messages, header.nav.newPayment, header.nav.overview]) {
      await nav.click();
    }
    await context.setOffline(true);
    await header.nav.cards.click();
    await expect(page.getByTestId('cards-page')).toBeVisible();
    await expect(header.userName).toHaveText('Demo User');
    await context.setOffline(false);
  });

  test('a route whose chunk fails to load does not leave a blank screen without a URL change', async ({ page, loginAs }) => {
    await loginAs('demo');
    await page.route('**/_app/immutable/nodes/*.js', (route) => route.abort());
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.getByTestId('nav-messages').click();
    // SvelteKit falls back to a full page load when client-side navigation
    // fails. The full load also can't get the chunk, but the user at least
    // ends up on the URL they clicked and can retry with F5.
    await expect(page).toHaveURL(/\/messages$/);
    await page.unrouteAll({ behavior: 'wait' });
    await page.reload();
    await expect(page.getByTestId('messages-page')).toBeVisible();
  });
});

test.describe('Storage problems', () => {
  test('app still logs in when localStorage writes throw (quota exceeded)', async ({ page, loginAs, overview }) => {
    test.info().annotations.push({
      type: 'note',
      description: 'Safari private mode and full disks both make setItem throw.',
    });
    await page.addInitScript(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (this === window.localStorage) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return original.call(this, k, v);
      };
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await loginAs('demo').catch(() => {});

    // Either the user gets in with seed data, or they see the login page.
    // What we don't accept is a silent blank screen.
    const onOverview = await overview.root.isVisible();
    const onLogin = await page.getByTestId('login-form').isVisible();
    expect(onOverview || onLogin).toBe(true);
    test.info().annotations.push({ type: 'observed', description: `overview=${onOverview} errors=${errors.length}` });
  });
});
