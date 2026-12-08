import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AutomationSessionBootstrap from '../bootstrap/session';

const here = path.dirname(fileURLToPath(import.meta.url));
const binary = process.env.CLUTTER_ATOMIC_TEST_BINARY ?? '';
const fakeHome = process.env.CLUTTER_FAKE_HOME ?? '';
if (path.basename(binary) !== 'clutter-atomictest' ||
    !/^\/(private\/)?tmp\/clutter-atomictest-/.test(fakeHome)) {
  throw new Error('Refusing to launch a non-isolated application');
}
export const config: WebdriverIO.Config = {
  runner: 'local',
  specs: [path.join(here, 'editor-scroll.spec.ts')],
  maxInstances: 1,
  services: [
    ['@wdio/tauri-service', { driverProvider: 'embedded', env: { TAURI_AUTOMATION: '1', HOME: fakeHome } }],
    [AutomationSessionBootstrap, {}],
  ],
  capabilities: [{ browserName: 'tauri', 'tauri:options': { application: binary } }],
  logLevel: 'warn',
  bail: 1,
  waitforTimeout: 15000,
  connectionRetryTimeout: 90000,
  connectionRetryCount: 2,
  framework: 'mocha',
  mochaOpts: { ui: 'bdd', timeout: 180000 },
  reporters: ['spec'],
};
