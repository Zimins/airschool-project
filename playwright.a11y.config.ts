import { defineConfig, devices } from '@playwright/test';

/**
 * Accessibility regression tests (WCAG 2.1 AA, LIGH-575): axe-core on the
 * main pages plus keyboard checks, against the exported web build.
 *
 *   npx expo export --platform web      # builds dist/
 *   npm run test:a11y
 *
 * Public data is read from the Supabase project in .env with the anon key;
 * signed-in pages use a stubbed session (see tests/a11y/stubs.ts), so no
 * real account is needed and nothing is written.
 * Set PW_CHANNEL=chrome to use the installed Google Chrome instead of
 * Playwright's bundled Chromium.
 */
const PORT = 8085;

export default defineConfig({
  testDir: './tests/a11y',
  testMatch: '**/*.a11y.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined },
    },
  ],
  webServer: {
    command: `node tests/a11y/serve.js dist ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
