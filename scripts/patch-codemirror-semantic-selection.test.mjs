import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { patchSelectionSource, version } from './patch-codemirror-semantic-selection.mjs';

// Exact compiled layout from the owner's ESM/CJS excerpt, with only the
// adjacent caret and legacy branch bodies reduced to boundary doubles.
const fixture = [
  "                if (main.empty) {",
  "                    rawSel.collapse(anchor.node, anchor.offset);",
  "                }",
  "                else if (rawSel.extend) {",
  "                    // Selection.extend can be used to create an 'inverted' selection",
  "                    // (one where the focus is before the anchor), but not all",
  "                    // browsers support it yet.",
  "                    rawSel.collapse(anchor.node, anchor.offset);",
  "                    // Safari will ignore the call above when the editor is",
  "                    // hidden, and then raise an error on the call to extend",
  "                    // (#940).",
  "                    try {",
  "                        rawSel.extend(head.node, head.offset);",
  "                    }",
  "                    catch (_) { }",
  "                }",
  "                else {",
  "                    legacy();",
  "                }",
].join('\n');

test('patch is version-shape guarded, idempotent and does not modify the collapsed or legacy branches', () => {
  const patched = patchSelectionSource(fixture);
  assert.notEqual(patched, fixture);
  assert.equal(patchSelectionSource(patched), patched);
  assert.ok(patched.startsWith(fixture.slice(0, fixture.indexOf('                else if'))));
  assert.ok(patched.endsWith('                else {\n                    legacy();\n                }'));
  assert.throws(() => patchSelectionSource(fixture.replace('rawSel.extend(head.node, head.offset)', 'other()')), /Unexpected/);
  assert.throws(() => patchSelectionSource(fixture + '\n' + fixture), /Unexpected/);
  assert.throws(() => patchSelectionSource(patched.replace('clutterSelectionSet = true;', 'clutterSelectionSet = false;')), /Unexpected/);
});

function run({ semantic = true, webkit = true, chrome = false, empty = false, composing = false, throws = false, available = true, extend = true, backwards = false, original = false } = {}) {
  const events = [];
  const rawSel = {
    collapse: (...args) => events.push(['collapse', ...args]),
    extend: extend ? (...args) => events.push(['extend', ...args]) : undefined,
    setBaseAndExtent: available ? (...args) => {
      events.push(['atomic', ...args]);
      if (throws) throw Error('native selection rejected');
    } : undefined,
  };
  const anchor = { node: 'anchor', offset: backwards ? 9 : 2 };
  const head = { node: 'head', offset: backwards ? 2 : 9 };
  const receiver = { hasComposition: composing, view: { dom: { getAttribute: () => semantic ? 'active' : 'inactive' } } };
  const execute = new Function('main', 'rawSel', 'anchor', 'head', 'browser', 'legacy', original ? fixture : patchSelectionSource(fixture));
  execute.call(receiver, { empty }, rawSel, anchor, head, { webkit, chrome }, () => events.push(['legacy']));
  return events;
}

test('one native call preserves forward and reversed ranges instead of the intermediate caret', () => {
  assert.deepEqual(run({ original: true }), [['collapse', 'anchor', 2], ['extend', 'head', 9]]);
  assert.deepEqual(run(), [['atomic', 'anchor', 2, 'head', 9]]);
  assert.deepEqual(run({ backwards: true }), [['atomic', 'anchor', 9, 'head', 2]]);
});

test('native caret, text range, composition, other engines and unsupported/failed API retain upstream paths', () => {
  const pair = [['collapse', 'anchor', 2], ['extend', 'head', 9]];
  for (const options of [{ semantic: false }, { webkit: false }, { chrome: true }, { composing: true }, { available: false }])
    assert.deepEqual(run(options), pair);
  assert.deepEqual(run({ empty: true }), [pair[0]]);
  assert.deepEqual(run({ extend: false }), [['legacy']]);
  assert.deepEqual(run({ throws: true }), [['atomic', 'anchor', 2, 'head', 9], ...pair]);
});

test('both locked installed entry points carry the exact guarded patch', () => {
  const require = createRequire(new URL('../apps/app/package.json', import.meta.url));
  const dist = dirname(require.resolve('@codemirror/view'));
  assert.equal(JSON.parse(readFileSync(join(dist, '..', 'package.json'), 'utf8')).version, version);
  for (const name of ['index.js', 'index.cjs']) {
    const source = readFileSync(join(dist, name), 'utf8');
    assert.ok(source.includes('// Clutter: atomic WebKit semantic range'), name);
    assert.equal(patchSelectionSource(source), source, name);
  }
});
