import { defineConfig, devices } from '@playwright/test';

/** Tests the production output: run `npm run build:web` first. */
const desktop = { viewport: { width: 1280, height: 800 } };
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  workers: 2,
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4220' },
  webServer: { command: 'npm run serve -- 4220', url: 'http://localhost:4220', reuseExistingServer: false },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], ...desktop } },
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'], ...desktop } },
    { name: 'chromium-phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'webkit-phone', use: { ...devices['iPhone 14'], viewport: { width: 390, height: 844 } } },
  ],
});
