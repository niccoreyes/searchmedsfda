import { defineConfig, devices } from '@playwright/test';

/** Tests the production output: run `npm run build:web` first. */
const port = Number(process.env.PORT ?? 4220);
const desktop = { viewport: { width: 1280, height: 800 } };
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  workers: 2,
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    // Screens change at once, so that no test meets one that is still on its way out. e2e/motion.spec.ts turns it on.
    contextOptions: { reducedMotion: 'reduce' },
    // The tour comes by itself the first time. It has its own tests.
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${port}`, localStorage: [{ name: 'rx-expo-tour', value: 'seen' }] }] },
  },
  webServer: { command: `npm run serve -- ${port}`, url: `http://localhost:${port}`, reuseExistingServer: false },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], ...desktop } },
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'], ...desktop } },
    { name: 'chromium-phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'webkit-phone', use: { ...devices['iPhone 14'], viewport: { width: 390, height: 844 } } },
  ],
});
