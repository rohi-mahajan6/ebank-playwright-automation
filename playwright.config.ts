import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

// The app lives in its own folder. Point EBANK_APP_DIR somewhere else if your
// checkout is not next to this one.
const appDir = process.env.EBANK_APP_DIR ?? path.resolve(__dirname, '..', 'ebank-app');
const port = Number(process.env.EBANK_PORT ?? 4173);
const baseURL = process.env.EBANK_BASE_URL ?? `http://localhost:${port}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    acceptDownloads: true,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  // Tests run against the production build (vite preview), not the dev server.
  // That's what actually gets deployed, and the chunk loading behaves like prod.
  webServer: process.env.EBANK_BASE_URL
    ? undefined
    : {
        command: `npm run build && npm run preview -- --port ${port} --strictPort`,
        cwd: appDir,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
