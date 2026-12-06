import { test, expect } from '../src/fixtures/test';

test('demo user can log in and see the overview @smoke', async ({ loginAs, overview, header }) => {
  const user = await loginAs('demo');
  await expect(overview.root).toBeVisible();
  await expect(header.userName).toHaveText(user.displayName);
  await expect(overview.iban).toContainText(user.iban);
  await expect(overview.rows).toHaveCount(10);
});
