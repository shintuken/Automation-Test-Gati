import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '.env') });

const { deviceScaleFactor: _deviceScaleFactor, ...desktopEdge } = devices['Desktop Edge'];

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['./src/utils/uat-reporter.ts'],
  ],
  use: {
    baseURL: process.env.GATI_BASE_URL || 'https://gati.vn',
    channel: 'msedge',
    viewport: { width: 1920, height: 1080 },
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: 'on',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  projects: [
    {
      name: 'gati-edge',
      use: { ...desktopEdge, channel: 'msedge', viewport: { width: 1920, height: 1080 } },
    },
  ],
});
