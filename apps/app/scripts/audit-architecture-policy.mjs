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


/** Syntactic value graph of resolved tracked app source. Type-only and
 * non-code asset edges are deliberately not runtime graph evidence. */
export function summarizeAppDependencies(records) {
  const root = 'apps/app/src/';
  const graph = new Map();
  const byLayer = new Map();
  const placementEdges = [];
  const selfImports = [];
  for (const edge of records) {
    if (edge.typeOnly || edge.resolution !== 'typescript' ||
      !edge.path.startsWith(root) || !edge.target?.startsWith(root)) continue;
    if (!graph.has(edge.path)) graph.set(edge.path, new Set());
    if (!graph.has(edge.target)) graph.set(edge.target, new Set());
    if (graph.get(edge.path).has(edge.target)) continue;
    graph.get(edge.path).add(edge.target);
    const layer = path => path.slice(root.length).split('/')[0];
    const key = layer(edge.path) + ' -> ' + layer(edge.target);
    byLayer.set(key, (byLayer.get(key) ?? 0) + 1);
    if (edge.path === edge.target) selfImports.push(edge.path);
    if (['features -> app', 'components -> app', 'components -> features', 'shared -> components'].includes(key)) {
      placementEdges.push({ from: edge.path.slice(root.length), to: edge.target.slice(root.length) });
    }
  }
  // Tarjan SCC: a single traversal of the graph; include self-imports.
  let next = 0;
  const index = new Map(), low = new Map(), stack = [], active = new Set(), cycles = [];
  function visit(node) {
    index.set(node, next);
    low.set(node, next++);
    stack.push(node);
    active.add(node);
    for (const target of graph.get(node)) {
      if (!index.has(target)) {
        visit(target);
        low.set(node, Math.min(low.get(node), low.get(target)));
      } else if (active.has(target)) {
        low.set(node, Math.min(low.get(node), index.get(target)));
      }
    }
    if (low.get(node) !== index.get(node)) return;
    const group = [];
    let member;
    do {
      member = stack.pop();
      active.delete(member);
      group.push(member);
    } while (member !== node);
    if (group.length > 1 || graph.get(node).has(node)) cycles.push(group.sort());
  }
  for (const node of [...graph.keys()].sort()) if (!index.has(node)) visit(node);
  cycles.sort((a, b) => a[0].localeCompare(b[0]));
  return {
    vertices: graph.size,
    edges: [...graph.values()].reduce((count, set) => count + set.size, 0),
    byLayer: Object.fromEntries([...byLayer].sort(([a], [b]) => a.localeCompare(b))),
    cycles,
    selfImports: selfImports.sort(),
    placementEdges: placementEdges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to)),
  };
}

// Exact command-name references, not IPC data flow. Scan every string literal
// in production source, including injected call arguments and command maps.
// An unrelated string equal to a guarded command is deliberately reviewable.
const vault = 'core/vault/';
const atomic = vault + 'atomicWrite/NativeAtomicVaultWriter.ts';
const fs = vault + 'providers/LocalFileSystem.ts';
const cache = vault + 'providers/TauriParsedNoteCacheBackend.ts';
const recovery = 'core/recovery/TauriRecoveryStorage.ts';
const space = vault + 'providers/spaceFolders.ts';
const exportOwner = 'shared/helpers/nativeExport.ts';
const protectedOwners = {
  atomic_write_file: [atomic],
  atomic_inspect_write: [atomic, vault + 'atomicWrite/createAtomicWriteStack.ts'],
  atomic_confirm_durability: [atomic],
  initialize_space: [vault + 'initialize/initializeSpace.ts'],
  move_file_no_clobber: [fs],
  copy_file_no_clobber: [fs],
  write_file_no_clobber: [fs],
  create_directory: [fs],
  delete_path: [fs],
  trash_path: [fs],
  parse_cache_write: [cache],
  parse_cache_remove: [cache],
  recovery_write: [recovery],
  recovery_remove: [recovery],
  create_space_folder: [space],
  rename_space_folder: [space],
  export_pick_destination: [exportOwner],
  export_copy_file: [exportOwner],
  export_write_file: [exportOwner],
};

export function guardedNativeCommandReference(path, command) {
  const root = 'apps/app/src/';
  if (!path.startsWith(root) || !Object.hasOwn(protectedOwners, command)) return null;
  return { command, allowed: protectedOwners[command].includes(path.slice(root.length)) };
}


// One existing intentional recursive construction: the embed factory builds
// the same permanently read-only editor extensions for eligible descendant
// notes. Ancestry and max-depth checks precede construction. This exception
// applies to exactly the mutual pair, not larger SCCs or self-imports.
const embedCycle = [
  'apps/app/src/features/markdown/editor/codemirror/buildEditorExtensions.ts',
  'apps/app/src/features/markdown/editor/codemirror/embed/embedLivePreview.ts',
];

export function unexpectedDependencyCycles(graph) {
  return graph.cycles.filter(group =>
    group.length !== embedCycle.length ||
    group.some((path, index) => path !== embedCycle[index]) ||
    group.some(path => graph.selfImports.includes(path))
  );
}
