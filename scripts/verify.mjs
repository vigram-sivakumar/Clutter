import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = 'apps/app';
const npm = (...args) => ['npm', ...args];
const appScript = (name, ...args) => npm('run', name, '--workspace=apps/app', ...args);
const worker = (name, script) => npm('--prefix', 'workers/' + name, 'run', script);

export function verificationPlan(mode, platform = process.platform) {
  if (mode === 'native') {
    if (platform !== 'darwin') throw new Error('Native verification requires macOS; run verify:portable on Linux.');
    return [{ command: ['cargo', 'test', '--locked', '--manifest-path', app + '/src-tauri/Cargo.toml'] }];
  }
  if (mode !== 'portable') throw new Error('Expected portable or native verification mode.');
  if (platform !== 'linux' && platform !== 'darwin') {
    throw new Error('Portable verification currently supports Linux and macOS.');
  }
  return [
    { command: ['node', '--test', 'scripts/verify.test.mjs', 'scripts/patch-codemirror-semantic-selection.test.mjs', app + '/scripts/audit-architecture-policy.test.mjs', app + '/scripts/audit-architecture-resolution.test.mjs', 'packages/automation/atomic-test/evidence.test.mjs'] },
    { command: ['node', app + '/scripts/audit-architecture.mjs', '--check-core-ui', '--check-native-owners', '--check-cycles', '--check-source-owners'], evidence: true },
    { command: npm('run', 'test:run') },
    { command: appScript('check:atomic') },
    { command: appScript('check:privacy') },
    { command: appScript('check:legal-links') },
    { command: appScript('check:release', '--', '--portable') },
    { command: worker('unsplash-proxy', 'typecheck') },
    { command: worker('unsplash-proxy', 'test') },
    { command: appScript('build') },
  ];
}

function execute(step) {
  const [command, ...args] = step.command;
  console.log('\n> ' + step.command.join(' '));
  let fd;
  try {
    if (step.evidence) {
      const evidence = join(mkdtempSync(join(tmpdir(), 'clutter-architecture-')), 'audit.jsonl');
      console.log('Architecture audit evidence: ' + evidence);
      fd = openSync(evidence, 'wx');
    }
    const result = spawnSync(command, args, { cwd: root, stdio: fd === undefined ? 'inherit' : ['inherit', fd, 'inherit'] });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error('Verification failed: ' + step.command.join(' ') + ' (' + (result.status ?? result.signal ?? 'unknown status') + ')');
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function runVerification(mode, platform = process.platform, run = execute) {
  for (const step of verificationPlan(mode, platform)) run(step);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const mode = process.argv[2];
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/verify.mjs portable|native');
    runVerification(mode);
    console.log(mode === 'portable'
      ? '\nPortable checks passed. Native and manual/release acceptance are separate.'
      : '\nNative Cargo checks passed. Real-app automation and packaged/manual acceptance are separate.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
