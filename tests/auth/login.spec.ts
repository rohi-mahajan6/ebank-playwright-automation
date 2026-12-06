import { test, expect } from '../../src/fixtures/test';
import { users } from '../../src/data/users';
import { readSession } from '../../src/utils/storage';

test.describe('Login', () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.goto();
  });

  for (const user of Object.values(users)) {
    test(`${user.username} can log in @smoke`, async ({ page, loginPage, header }) => {
      await loginPage.attempt(user.username, user.password);
      await expect(page).toHaveURL(/\/overview$/);
      await expect(header.userName).toHaveText(user.displayName);
    });
  }

  test('wrong password is rejected and no session is written', async ({ page, loginPage }) => {
    await loginPage.attempt('demo', 'demo124');
    await expect(loginPage.error).toHaveText('Invalid username or password.');
    await expect(page).toHaveURL(/\/login$/);
    expect(await readSession(page, 'ebank.session')).toBeNull();
  });

  test('unknown user gets the same error as a wrong password', async ({ loginPage }) => {
    // Different messages would let someone enumerate valid usernames.
    await loginPage.attempt('mallory', 'demo123');
    const unknownUserMsg = await loginPage.error.innerText();
    await loginPage.attempt('demo', 'nope');
    await expect(loginPage.error).toHaveText(unknownUserMsg);
  });

  test('another user\'s password does not work', async ({ loginPage }) => {
    await loginPage.attempt('alice', users.bob.password);
    await expect(loginPage.error).toBeVisible();
  });

  test('empty form is rejected', async ({ page, loginPage }) => {
    await loginPage.submit.click();
    await expect(loginPage.error).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('password only, no username, is rejected', async ({ loginPage }) => {
    await loginPage.attempt('', 'demo123');
    await expect(loginPage.error).toBeVisible();
  });

  test('username is case-insensitive and trimmed, password is not', async ({ page, loginPage }) => {
    await loginPage.attempt('DEMO', 'DEMO123');
    await expect(loginPage.error).toBeVisible();

    await loginPage.attempt('  Demo  ', 'demo123');
    await expect(page).toHaveURL(/\/overview$/);
  });

  test('password with trailing space is not trimmed', async ({ loginPage }) => {
    await loginPage.attempt('demo', 'demo123 ');
    await expect(loginPage.error).toBeVisible();
  });

  const injectionPayloads = [
    ["' OR '1'='1", "' OR '1'='1"],
    ['admin\'--', 'x'],
    ['demo', "' OR 1=1 --"],
    ['<script>alert(1)</script>', 'x'],
    ['demo"; DROP TABLE users; --', 'x'],
  ];
  for (const [u, p] of injectionPayloads) {
    test(`injection-style input is just a failed login: ${u} / ${p}`, async ({ page, loginPage }) => {
      let dialogSeen = false;
      page.on('dialog', async (d) => {
        dialogSeen = true;
        await d.dismiss();
      });
      await loginPage.attempt(u, p);
      await expect(loginPage.error).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);
      expect(dialogSeen).toBe(false);
    });
  }

  test('very long input does not hang or crash the form', async ({ loginPage }) => {
    const long = 'a'.repeat(10_000);
    await loginPage.attempt(long, long);
    await expect(loginPage.error).toBeVisible();
  });

  test('pressing Enter in the password field submits', async ({ page, loginPage }) => {
    await loginPage.fill('bob', 'bob123');
    await loginPage.password.press('Enter');
    await expect(page).toHaveURL(/\/overview$/);
  });

  test('double-clicking Sign in still produces exactly one session', async ({ page, loginPage }) => {
    await loginPage.fill('demo', 'demo123');
    await loginPage.submit.dblclick();
    await expect(page).toHaveURL(/\/overview$/);
    const session = await readSession<{ username: string }>(page, 'ebank.session');
    expect(session?.username).toBe('demo');
  });

  test('a failed attempt after an error clears the old error first', async ({ page, loginPage }) => {
    await loginPage.attempt('demo', 'bad');
    await expect(loginPage.error).toBeVisible();
    await loginPage.attempt('demo', 'demo123');
    await expect(page).toHaveURL(/\/overview$/);
    await expect(loginPage.error).toHaveCount(0);
  });
});
