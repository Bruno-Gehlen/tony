import { defineConfig, devices } from '@playwright/test';

const E2E_DB = process.env.E2E_DATABASE_URL ?? 'postgres://tony:tony@localhost:5432/tony_e2e';
const chromiumPath = process.env.PW_CHROMIUM_PATH;

export default defineConfig({
  testDir: '.',
  testMatch: ['panel.spec.ts', 'client.spec.ts'],
  // Os cenários alteram o mesmo banco: um de cada vez, na ordem.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'off',
    launchOptions: chromiumPath ? { executablePath: chromiumPath } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // Recria e povoa o banco `tony_e2e` antes de subir a API (que migra no boot e usa só esse banco).
      command: 'pnpm --filter @tony/api e2e:reset && pnpm --filter @tony/api dev',
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: { DATABASE_URL: E2E_DB, E2E_DATABASE_URL: E2E_DB, COOKIE_SECURE: 'false', NODE_ENV: 'development' },
    },
    {
      command: 'pnpm --filter @tony/web dev --port 5173 --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
