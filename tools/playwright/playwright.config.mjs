import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const executablePath = process.env.CLUTTER_TEST_CHROMIUM;
// Another checkout's catalogue may already own 6006; select a free port instead of stopping it.
const port = process.env.CLUTTER_STORYBOOK_PORT ?? '6006';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.mjs',
  outputDir: '../../test-results/component-browser',
  // Visual baselines are platform-specific and reviewed before they are accepted.
  snapshotPathTemplate: '{testDir}/visual-baselines/{platform}/{arg}{ext}',
  use: {
    baseURL,
    browserName: 'chromium',
    // Fixed locale and zone keep date formatting and visual baselines independent of the host machine.
    locale: 'en-US',
    timezoneId: 'UTC',
    viewport: { width: 900, height: 600 },
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    // The later --port wins, so package.json's storybook script remains the one owner of the command.
    command: `npm run storybook -- --port ${port} --ci`,
    cwd: root,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
