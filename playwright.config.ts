import { defineConfig } from '@playwright/test';

/**
 * The browser tests run against a real build, served with its real security headers.
 * Set CHROMIUM_PATH to use a Chromium that's already installed.
 */
const ORIGIN = 'http://localhost:4180';
const executablePath = process.env.CHROMIUM_PATH;
/** GitHub's computers can be a lot slower than ours. */
const patience = process.env.CI ? 2 : 1;

export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  workers: '100%',
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000 * patience,
  expect: { timeout: 7_000 * patience },
  reporter: 'list',
  use: { baseURL: ORIGIN, actionTimeout: 7_000 * patience, viewport: { width: 1360, height: 900 }, launchOptions: executablePath ? { executablePath } : {}, screenshot: 'only-on-failure' },
  projects: [{ name: 'setup', testMatch: 'setup.ts' }, { name: 'journeys', dependencies: ['setup'] }],
  webServer: { command: 'node test/e2e/serve.mjs', url: `${ORIGIN}/api/health`, timeout: 60_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 } },
});
