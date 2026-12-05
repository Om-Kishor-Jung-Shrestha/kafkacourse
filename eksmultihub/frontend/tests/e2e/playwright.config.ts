import { defineConfig, devices } from '@playwright/test';

/**
 * Application-wide E2E: drives a real browser against the RUNNING stack (`docker compose up` from the repo root).
 * It does not start the apps itself, so the environment stays under your control. Specs live next to this file (tests/e2e) — a SEPARATE npm package, so Playwright never enters the frontend dependency tree.
 */
export default defineConfig({
  testDir: '.',
  globalSetup: './global-setup.ts', // compiles every dev-server route once, so no test pays the first-compile cost
  // The whole stack (Postgres, Kafka, Redis, Dapr, Kong, Next DEV server, backend…) shares one machine with the browser. Measured on a laptop:
  // with 3 workers every page took 3-5x longer and unrelated tests timed out at random. So the default is ONE worker (deterministic, ~8 min)
  // with generous, still-bounded timeouts. Faster machine / CI runner:  E2E_WORKERS=3 ./scripts/test.sh e2e
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI, // a stray test.only fails CI instead of silently narrowing the run
  retries: 1, // one retry absorbs a dev-server hiccup; a retried-then-passed test is reported as FLAKY, never hidden
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : 1,
  outputDir: 'artifacts/test-results', // traces / screenshots / videos of failures
  reporter: [
    ['list'],
    ['html', { outputFolder: 'artifacts/playwright-report', open: 'never' }],
    ['junit', { outputFile: 'artifacts/reports/junit/e2e.xml' }],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost',
    headless: true,
    actionTimeout: 30_000,
    navigationTimeout: 60_000, // dev-server compile + hydration on a loaded machine
    trace: 'retain-on-failure', // screenshots + network + DOM per step: enough to debug; video recording is off (it costs CPU on every test)
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
