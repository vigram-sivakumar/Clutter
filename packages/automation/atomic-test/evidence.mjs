import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Explicit inventory makes an incomplete/filtered run fail closed. Keep counts
// in sync with the actual spec files, including parameterised test cases.
export const expected = Object.freeze({
  'autosave.spec.ts': 1,
  'build-matrix.spec.ts': 1,
  'crash-1-kill.spec.ts': 1,
  'crash-2-recover.spec.ts': 1,
  'crash-3-clean.spec.ts': 1,
  'disk-full.spec.ts': 1,
  'editor-disk-conflict.spec.ts': 1,
  'linked-space.spec.ts': 1,
  'profile-isolation.spec.ts': 5,
  'restart-1-save.spec.ts': 1,
  'restart-2-reopen.spec.ts': 1,
  'unsupported-volume.spec.ts': 3,
  'watcher-external-replace.spec.ts': 1,
});

const crashChain = ['crash-1-kill.spec.ts', 'crash-2-recover.spec.ts', 'crash-3-clean.spec.ts'];

export function selectSpecs(directory, pattern) {
  const actual = fs.readdirSync(path.join(directory, 'specs')).filter(name => name.endsWith('.spec.ts')).sort();
  if (JSON.stringify(actual) !== JSON.stringify(Object.keys(expected).sort())) {
    throw new Error('Atomic spec inventory changed; review expected evidence');
  }
  const names = actual.filter(name => pattern
    ? path.matchesGlob('specs/' + name, pattern)
    : name !== 'build-matrix.spec.ts');
  if (!names.length) throw new Error('No atomic specs selected');
  if (names.some(name => crashChain.includes(name)) && !crashChain.every(name => names.includes(name))) {
    throw new Error('Select the entire crash chain in one isolated run');
  }
  if (names.includes('build-matrix.spec.ts') && names.length !== 1) {
    throw new Error('Build matrix must run in its own cell');
  }
  return names;
}

export function appendEvidence(event) {
  const file = process.env.CLUTTER_ATOMIC_EVIDENCE;
  if (!file) throw new Error('Missing isolated atomic evidence path');
  fs.appendFileSync(file, JSON.stringify(event) + '\n');
}

export function verifyEvidence(names, events, exitCode) {
  const tests = new Map(names.map(name => [name, new Set()]));
  const workers = new Map();
  let killed = false;
  for (const event of events) {
    const { kind, spec } = event;
    if (!tests.has(spec)) throw new Error('Unexpected spec: ' + spec);
    if (kind === 'test') {
      if (event.passed !== true || typeof event.title !== 'string' || !event.title || tests.get(spec).has(event.title)) {
        throw new Error('Failed, duplicate or invalid test: ' + spec + ' ' + event.title);
      }
      tests.get(spec).add(event.title);
    } else if (kind === 'worker') {
      if (workers.has(spec) || ![0, 1].includes(event.exitCode) || event.retries !== 0) {
        throw new Error('Invalid or repeated worker completion: ' + spec);
      }
      workers.set(spec, event.exitCode);
    } else if (kind === 'kill') {
      if (spec !== crashChain[0] || killed) throw new Error('Unexpected kill evidence');
      killed = true;
    } else {
      throw new Error('Unknown evidence event');
    }
  }
  for (const name of names) {
    if (tests.get(name).size !== expected[name] || !workers.has(name)) {
      throw new Error('Incomplete evidence: ' + name + ' (' + tests.get(name).size + '/' + expected[name] + ' tests)');
    }
    if (workers.get(name) !== 0 && name !== crashChain[0]) {
      throw new Error('Worker failed: ' + name);
    }
  }
  if (names.includes(crashChain[0]) && (!killed || !crashChain.every(name => names.includes(name)))) {
    throw new Error('Missing intentional kill or complete recovery chain');
  }
  const crashExit = workers.get(crashChain[0]) === 1;
  if (exitCode !== (crashExit ? 1 : 0)) throw new Error('Unexpected WDIO exit status: ' + exitCode);
  return { specs: names.length, passed: [...tests.values()].reduce((sum, set) => sum + set.size, 0), crashExit };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, pattern = '', file, status] = process.argv.slice(2);
  const names = selectSpecs(path.dirname(fileURLToPath(import.meta.url)), pattern);
  if (mode === 'plan') {
    console.log('Atomic expected: ' + names.length + ' specs, ' + names.reduce((sum, name) => sum + expected[name], 0) + ' tests');
  } else if (mode === 'verify') {
    const events = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    console.log(JSON.stringify({ diagnostic: 'atomic-evidence-v1', ...verifyEvidence(names, events, Number(status)) }));
  } else {
    throw new Error('Unknown atomic evidence mode');
  }
}
