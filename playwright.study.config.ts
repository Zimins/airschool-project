import { defineConfig } from '@playwright/test';
import web from './playwright.a11y.config';

// Use the same static server and browser as the accessibility suite.
// Build dist/ and run this config with the same dummy Supabase env values.
export default defineConfig({
  ...web,
  testDir: './tests/e2e',
  testMatch: '**/study-cover.pw.ts',
});
