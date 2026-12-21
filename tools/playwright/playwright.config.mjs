import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const executablePath = process.env.CLUTTER_TEST_CHROMIUM;
const baseURL = 'http://127.0.0.1:6006';

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.mjs',
  outputDir: '../../test-results/component-browser',
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 900, height: 600 },
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: 'npm run storybook -- --ci',
    cwd: root,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
