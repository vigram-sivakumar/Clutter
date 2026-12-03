import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runVerification, verificationPlan } from './verify.mjs';

test('portable plan is identical on Linux and macOS and never invokes native tools', () => {
  const linux = verificationPlan('portable', 'linux');
  assert.deepEqual(linux, verificationPlan('portable', 'darwin'));
  assert.ok(linux.every(({ command }) => command[0] === 'npm' || command[0] === 'node'));
  assert.ok(linux.some(({ command }) => command.join(' ') === 'npm run test:run'));
  assert.ok(linux.some(({ command }) => command.join(' ') === 'npm run check:release --workspace=apps/app -- --portable'));
  const audit = linux.find(step => step.evidence);
  assert.deepEqual(audit.command.slice(2), ['--check-core-ui', '--check-native-owners', '--check-cycles', '--check-source-owners']);
  assert.deepEqual(linux.at(-1).command, ['npm', 'run', 'build', '--workspace=apps/app']);
});

test('native mode uses the complete locked default Cargo suite, not Vitest or publishing', () => {
  assert.deepEqual(verificationPlan('native', 'darwin'), [
    { command: ['cargo', 'test', '--locked', '--manifest-path', 'apps/app/src-tauri/Cargo.toml'] },
  ]);
  assert.throws(() => verificationPlan('native', 'linux'), /requires macOS/);
  assert.throws(() => verificationPlan('portable', 'win32'), /Linux and macOS/);
  assert.throws(() => verificationPlan('release', 'darwin'), /Expected portable or native/);
});

test('failed or unavailable verification stops execution and cannot report success', () => {
  const seen = [];
  assert.throws(() => runVerification('portable', 'linux', step => {
    seen.push(step);
    if (seen.length === 2) throw new Error('check failed');
  }), /check failed/);
  assert.equal(seen.length, 2);
  assert.throws(() => runVerification('native', 'linux', () => assert.fail('must not execute')), /requires macOS/);
});
