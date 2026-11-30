import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { isExplicitTypeOnly, coreUiBoundaryViolation } from './audit-architecture-policy.mjs';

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
