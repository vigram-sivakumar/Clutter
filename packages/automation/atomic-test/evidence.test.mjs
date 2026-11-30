import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { expected, selectSpecs, verifyEvidence } from './evidence.mjs';

const dir = fileURLToPath(new URL('.', import.meta.url));
const names = selectSpecs(dir);
const kill = 'crash-1-kill.spec.ts';
const events = names.flatMap(spec => [
  ...Array.from({ length: expected[spec] }, (_, i) => ({ kind: 'test', spec, title: 'test ' + i, passed: true })),
  { kind: 'worker', spec, exitCode: spec === kill ? 1 : 0, retries: 0 },
  ...(spec === kill ? [{ kind: 'kill', spec }] : []),
]);

test('default inventory and intentional crash require complete chain', () => {
  assert.deepEqual(verifyEvidence(names, events, 1), { specs: 12, passed: 18, crashExit: true });
  assert.throws(() => selectSpecs(dir, 'specs/crash-1-kill.spec.ts'), /entire crash chain/);
  assert.deepEqual(selectSpecs(dir, 'specs/build-matrix.spec.ts'), ['build-matrix.spec.ts']);
  assert.throws(() => selectSpecs(dir, 'specs/no-such.spec.ts'), /No atomic specs/);
});

test('refuses partial, failed, duplicate and missing worker evidence', () => {
  assert.throws(() => verifyEvidence(names, events.slice(0, 2), 1));
  assert.throws(() => verifyEvidence(names, events.filter(e => e.kind !== 'kill'), 1), /Missing intentional kill/);
  assert.throws(() => verifyEvidence(names, events.filter(e => e.kind !== 'worker' || e.spec !== 'autosave.spec.ts'), 1), /Incomplete/);
  assert.throws(() => verifyEvidence(names, [...events, events[0]], 1), /duplicate/);
  assert.throws(() => verifyEvidence(names, events.map(e => e === events[0] ? { ...e, passed: false } : e), 1), /Failed/);
});

test('refuses non-crash failures, retries and unexpected launcher status', () => {
  assert.throws(() => verifyEvidence(names, events.map(e => e.kind === 'worker' && e.spec === 'autosave.spec.ts' ? { ...e, exitCode: 1 } : e), 1), /Worker failed/);
  assert.throws(() => verifyEvidence(names, events.map(e => e.kind === 'worker' && e.spec === kill ? { ...e, retries: 1 } : e), 1), /Invalid/);
  assert.throws(() => verifyEvidence(names, events, 2), /Unexpected WDIO exit/);
  const normal = events.map(e => e.kind === 'worker' ? { ...e, exitCode: 0 } : e);
  assert.equal(verifyEvidence(names, normal, 0).crashExit, false);
  assert.throws(() => verifyEvidence(names, normal, 1), /Unexpected WDIO exit/);
});
