import ts from 'typescript';

/** Explicit type-only syntax cannot introduce a value dependency. Mixed
 * clauses and side-effect imports remain value evidence. */
export function isExplicitTypeOnly(node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (clause?.isTypeOnly) return true;
    const named = clause?.namedBindings;
    return !!clause && !clause.name && !!named && ts.isNamedImports(named) &&
      named.elements.length > 0 && named.elements.every(element => element.isTypeOnly);
  }
  if (ts.isExportDeclaration(node)) {
    if (node.isTypeOnly) return true;
    const named = node.exportClause;
    return !!named && ts.isNamedExports(named) && named.elements.length > 0 &&
      named.elements.every(element => element.isTypeOnly);
  }
  return false;
}

/** Rule 7: core runtime must not import UI. Keep unresolved core-local
 * edges visible and blocking because they cannot be classified safely.
 * This is one direct-edge guard, not a complete dependency/IPC proof. */
export function coreUiBoundaryViolation(record) {
  if (!record.path.startsWith('apps/app/src/core/')) return null;
  if (record.local && !record.trackedTarget) return 'unresolved-core-local-import';
  if (!record.typeOnly && record.target && /^apps\/app\/src\/(?:app|features|components|design-system)\//.test(record.target)) {
    return 'core-to-ui-value-import';
  }
  return null;
}
