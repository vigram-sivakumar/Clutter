/**
 * WebdriverIO config for the atomic-save real-app tests. It drives only the isolated binary (see README.md) and
 * refuses to start on anything else.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AutomationSessionBootstrap from '../bootstrap/session';
import { appendEvidence, selectSpecs } from './evidence.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const binary = process.env.CLUTTER_ATOMIC_TEST_BINARY ?? '';
const fakeHome = process.env.CLUTTER_FAKE_HOME ?? '';

if (path.basename(binary) !== 'clutter-atomictest') {
  throw new Error(`Refusing to run: CLUTTER_ATOMIC_TEST_BINARY must be the isolated build (clutter-atomictest), got ${JSON.stringify(binary)}`);
}
if (!/^\/(private\/)?tmp\/clutter-atomictest-/.test(fakeHome)) {
  throw new Error(`Refusing to run: CLUTTER_FAKE_HOME must be /tmp/clutter-atomictest-*, got ${JSON.stringify(fakeHome)}`);
}

let workerSpec: string | undefined;
function singleSpec(specs: string[]): string {
  if (specs.length !== 1) throw new Error('Expected one isolated spec per worker');
  return path.basename(specs[0]!);
}

export const config: WebdriverIO.Config = {
  runner: 'local',
  specs: selectSpecs(__dirname, process.env.CLUTTER_ATOMIC_SPEC).map(name => path.join(__dirname, 'specs', name)),
  beforeSession(_config, _caps, specs) {
    workerSpec = singleSpec(specs);
  },
  afterTest(test, _context, result) {
    if (!workerSpec) throw new Error('Missing worker spec identity');
    appendEvidence({ kind: 'test', spec: workerSpec, title: test.parent + ' / ' + test.title, passed: result.passed === true });
  },
  onWorkerEnd(_cid, exitCode, specs, retries) {
    appendEvidence({ kind: 'worker', spec: singleSpec(specs), exitCode, retries });
  },
  maxInstances: 1,
  services: [
    ['@wdio/tauri-service', { driverProvider: 'embedded', env: { TAURI_AUTOMATION: '1', HOME: fakeHome } }],
    // Without it every element command pays a ~10-20 s focus-check tax (see AUTOMATION.md, Performance).
    [AutomationSessionBootstrap, {}],
  ],
  capabilities: [{ browserName: 'tauri', 'tauri:options': { application: binary } }],
  logLevel: 'warn',
  bail: 0,
  waitforTimeout: 10000,
  connectionRetryTimeout: 90000,
  connectionRetryCount: 3,
  framework: 'mocha',
  mochaOpts: { ui: 'bdd', timeout: 120000 },
  reporters: ['spec'],
};
