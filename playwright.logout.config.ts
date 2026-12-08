import { defineConfig } from '@playwright/test';

// UI regression fixtures only. No real Supabase accounts, email or logout calls.
export default defineConfig({
  testDir: './__tests__/browser/logout',
  use: { baseURL: 'http://127.0.0.1:3116', browserName: 'chromium', headless: true },
  workers: 1,
  reporter: 'list',
  outputDir: './test-results/logout',
});
