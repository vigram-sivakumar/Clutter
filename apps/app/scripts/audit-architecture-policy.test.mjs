import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { isExplicitTypeOnly, coreUiBoundaryViolation, summarizeAppDependencies, guardedNativeCommandReference, unexpectedDependencyCycles } from './audit-architecture-policy.mjs';

test('classifies explicitly type-only clauses without treating mixed or side-effect imports as type-only', () => {
  const cases = [
    ["import type { T } from './ui'", true],
    ["import { type T, type U as V } from './ui'", true],
    ["export type { T } from './ui'", true],
    ["export { type T } from './ui'", true],
    ["import { type T, value } from './ui'", false],
    ["import value, { type T } from './ui'", false],
    ["import './ui'", false],
    ["import {} from './ui'", false],
    ["export * from './ui'", false],
    ["export { type T, value } from './ui'", false],
  ];
  for (const [source, expected] of cases) {
    const node = ts.createSourceFile('fixture.ts', source, ts.ScriptTarget.Latest, true).statements[0];
    assert.equal(isExplicitTypeOnly(node), expected, source);
  }
});

test('blocks direct core-to-UI value imports and unresolved core-local edges, not type-only or downward edges', () => {
  const record = { path: 'apps/app/src/core/presentation/owner.ts', target: 'apps/app/src/features/view.ts', local: true, trackedTarget: true, typeOnly: false };
  assert.equal(coreUiBoundaryViolation(record), 'core-to-ui-value-import');
  assert.equal(coreUiBoundaryViolation({ ...record, target: 'apps/app/src/components/menu.ts' }), 'core-to-ui-value-import');
  assert.equal(coreUiBoundaryViolation({ ...record, target: 'apps/app/src/app/layout.ts' }), 'core-to-ui-value-import');
  assert.equal(coreUiBoundaryViolation({ ...record, target: 'apps/app/src/design-system/tokens.ts' }), 'core-to-ui-value-import');
  assert.equal(coreUiBoundaryViolation({ ...record, typeOnly: true }), null);
  assert.equal(coreUiBoundaryViolation({ ...record, target: 'apps/app/src/core/vault/owner.ts' }), null);
  assert.equal(coreUiBoundaryViolation({ ...record, target: 'apps/app/src/shared/helpers/value.ts' }), null);
  assert.equal(coreUiBoundaryViolation({ ...record, path: 'apps/app/src/features/view.ts' }), null);
  assert.equal(coreUiBoundaryViolation({ ...record, target: null, trackedTarget: false }), 'unresolved-core-local-import');
  assert.equal(coreUiBoundaryViolation({ ...record, target: null, trackedTarget: false, local: false }), null);
});


test('reports unique value edges, layer counts, SCCs and self-imports', () => {
  const p = 'apps/app/src/';
  const edge = (from, to, extra = {}) => ({ path: p + from, target: p + to, resolution: 'typescript', typeOnly: false, ...extra });
  const result = summarizeAppDependencies([
    edge('features/a.ts', 'features/b.ts'), edge('features/b.ts', 'features/a.ts'),
    edge('features/a.ts', 'features/b.ts'),
    edge('features/b.ts', 'core/c.ts'),
    edge('core/c.ts', 'features/a.ts', { typeOnly: true }),
    edge('core/c.ts', 'core/c.ts'),
    edge('features/a.ts', 'features/style.css', { resolution: 'tracked-asset' }),
  ]);
  assert.equal(result.vertices, 3);
  assert.equal(result.edges, 4);
  assert.deepEqual(result.cycles, [[p + 'core/c.ts'], [p + 'features/a.ts', p + 'features/b.ts']]);
  assert.deepEqual(result.byLayer, { 'core -> core': 1, 'features -> core': 1, 'features -> features': 2 });
});

test('guards exact native persistence command references and permits the existing inspection probe', () => {
  const p = 'apps/app/src/';
  assert.deepEqual(guardedNativeCommandReference(p + 'core/vault/atomicWrite/NativeAtomicVaultWriter.ts', 'atomic_write_file'), { command: 'atomic_write_file', allowed: true });
  assert.equal(guardedNativeCommandReference(p + 'core/vault/atomicWrite/createAtomicWriteStack.ts', 'atomic_inspect_write').allowed, true);
  assert.equal(guardedNativeCommandReference(p + 'core/vault/atomicWrite/createAtomicWriteStack.ts', 'atomic_write_file').allowed, false);
  assert.equal(guardedNativeCommandReference(p + 'features/notes/editor.ts', 'write_file_no_clobber').allowed, false);
  assert.equal(guardedNativeCommandReference(p + 'shared/helpers/nativeExport.ts', 'export_write_file').allowed, true);
  assert.equal(guardedNativeCommandReference(p + 'features/notes/editor.ts', 'frontend_ready'), null);
  assert.equal(guardedNativeCommandReference('packages/automation/test.ts', 'atomic_write_file'), null);
  assert.equal(guardedNativeCommandReference(p + 'features/notes/editor.ts', 'constructor'), null);
});


test('reports UI placement edges separately and rejects any cycle beyond the precise recursive embed pair', () => {
  const p = 'apps/app/src/';
  const a = 'features/markdown/editor/codemirror/buildEditorExtensions.ts';
  const b = 'features/markdown/editor/codemirror/embed/embedLivePreview.ts';
  const edge = (from, to, extra = {}) => ({ path: p + from, target: p + to, resolution: 'typescript', typeOnly: false, ...extra });
  const baseline = [edge(a, b), edge(b, a), edge('features/view.ts', 'app/layout.ts'), edge('components/picker.ts', 'features/folder.ts'), edge('components/picker.ts', 'features/folder.ts'), edge('core/c.ts', 'features/view.ts', { typeOnly: true })];
  const graph = summarizeAppDependencies(baseline);
  assert.deepEqual(unexpectedDependencyCycles(graph), []);
  assert.deepEqual(graph.placementEdges, [
    { from: 'components/picker.ts', to: 'features/folder.ts' },
    { from: 'features/view.ts', to: 'app/layout.ts' },
  ]);
  assert.deepEqual(unexpectedDependencyCycles(summarizeAppDependencies([])), []);
  assert.equal(unexpectedDependencyCycles(summarizeAppDependencies([...baseline, edge(a, a)])).length, 1);
  assert.equal(unexpectedDependencyCycles(summarizeAppDependencies([...baseline, edge(a, 'features/extra.ts'), edge('features/extra.ts', b)])).length, 1);
  assert.equal(unexpectedDependencyCycles(summarizeAppDependencies([...baseline, edge('core/c.ts', 'core/c.ts')])).length, 1);
});
