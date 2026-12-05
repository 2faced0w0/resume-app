import { defineConfig } from '@playwright/test';
import { API_PORT, E2E_DATABASE_URL, SMTP_URL, WEB_ORIGIN, WEB_PORT } from './e2e/environment.ts';

// Own ports and database, so a run never touches the development servers or their data.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  // The installed Edge is used, so no browser has to be downloaded.
  use: { baseURL: WEB_ORIGIN, channel: process.env.E2E_BROWSER_CHANNEL ?? 'msedge', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'npx tsx apps/api/src/server.ts',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      env: {
        APP_MODE: 'local',
        API_PORT: String(API_PORT),
        WEB_ORIGIN,
        DATABASE_URL: E2E_DATABASE_URL,
        SMTP_URL,
        MAIL_FROM: 'resume-app@mavericks.test',
        STAFF_IDENTITY: 'clerk',
        // Blank on purpose: no journey may reach the real Clerk instance.
        CLERK_SECRET_KEY: '',
        CLERK_PUBLISHABLE_KEY: '',
      },
    },
    {
      // The production bundle is built and served, so the journeys exercise what would be shipped.
      command: `npm run build --workspace @mavericks/web && npm run preview --workspace @mavericks/web -- --port ${WEB_PORT} --strictPort`,
      url: WEB_ORIGIN,
      timeout: 180_000,
      reuseExistingServer: false,
      env: { API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
