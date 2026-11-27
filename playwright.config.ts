import fs from 'node:fs';
import { defineConfig } from '@playwright/test';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browserChannel = fs.existsSync(chromePath)
  ? 'chrome'
  : fs.existsSync(edgePath)
    ? 'msedge'
    : undefined;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    ...(browserChannel ? { channel: browserChannel } : {}),
    headless: true,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop-1440x900',
      use: {
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile-390x844',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'npm run start -- -p 3100 -H 127.0.0.1',
    url: 'http://127.0.0.1:3100/pin',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      APP_PIN: '2468',
      TMDB_API_KEY: 'e2e-mock-tmdb-key',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/cinemateca?sslmode=require',
    },
  },
});
