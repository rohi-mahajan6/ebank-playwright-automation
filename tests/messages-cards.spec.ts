import { test, expect } from '../src/fixtures/test';
import { readLocal } from '../src/utils/storage';

test.describe('Messages', () => {
  test('opening an unread message marks it read and drops the header badge', async ({ page, loginAs, header, messages }) => {
    await loginAs('demo');
    await expect(header.unreadBadge).toHaveText('2');
    await messages.goto();
    await expect(messages.detailEmpty).toBeVisible();

    await messages.unreadItems.first().click();
    await expect(messages.detailSubject).toBeVisible();
    await expect(header.unreadBadge).toHaveText('1');

    const stored = await readLocal<{ unread: boolean }[]>(page, 'ebank.demo.messages');
    expect(stored!.filter((m) => m.unread)).toHaveLength(1);
  });

  test('mark all read clears the badge, disables itself and persists after reload', async ({ page, loginAs, header, messages }) => {
    await loginAs('alice');
    await messages.goto();
    await messages.markAllRead.click();
    await expect(messages.unreadItems).toHaveCount(0);
    await expect(messages.markAllRead).toBeDisabled();
    await expect(header.unreadBadge).toHaveCount(0);

    await page.reload();
    await expect(messages.unreadItems).toHaveCount(0);
  });

  test('read state is per user', async ({ loginAs, header, messages }) => {
    await loginAs('alice');
    await messages.goto();
    await messages.markAllRead.click();
    await header.logout();
    await loginAs('bob');
    await expect(header.unreadBadge).toHaveText('2');
  });
});

test.describe('Cards', () => {
  test('card numbers are masked everywhere on the page', async ({ page, loginAs }) => {
    await loginAs('demo');
    await page.getByTestId('nav-cards').click();
    const body = await page.getByTestId('cards-page').innerText();
    // Seeded full PANs must never be rendered.
    for (const pan of ['4111111111114242', '5555555555558001', '4012888888881881']) {
      expect(body.replace(/\s/g, '')).not.toContain(pan);
    }
    await expect(page.getByTestId('card-number').first()).toHaveText('•••• •••• •••• 4242');
  });

  test('blocked card is flagged and is not used as the account balance', async ({ page, loginAs, overview }) => {
    await loginAs('demo');
    const balance = await overview.balanceAmount();
    await page.getByTestId('nav-cards').click();
    await expect(page.locator('[data-testid="card"][data-card-status="Blocked"]')).toHaveCount(1);
    expect(balance).not.toBe(0);
  });
});
