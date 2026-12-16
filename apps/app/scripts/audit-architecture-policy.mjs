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
const atomic = vault + 'atomic-write/NativeAtomicVaultWriter.ts';
const fs = vault + 'providers/LocalFileSystem.ts';
const cache = vault + 'providers/TauriParsedNoteCacheBackend.ts';
const recovery = 'core/recovery/TauriRecoveryStorage.ts';
const space = vault + 'providers/spaceFolders.ts';
const exportOwner = 'shared/native-interaction/nativeExport.ts';
const protectedOwners = {
  atomic_write_file: [atomic],
  atomic_inspect_write: [atomic, vault + 'atomic-write/createAtomicWriteStack.ts'],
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
  snapshot_media_stage: ['features/collection/snapshots/nativeSnapshotMedia.ts'],
  snapshot_media_verify: ['features/collection/snapshots/nativeSnapshotMedia.ts'],
  snapshot_media_release: ['features/collection/snapshots/nativeSnapshotMedia.ts'],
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


/** Shared primitives must not acquire a dependency on a feature or shell;
 * shared utilities must not render UI components. app/features are peers
 * in the architecture target and their integration edges remain evidence. */
export function sharedPlacementViolation(record) {
  if (record.typeOnly || !record.target) return null;
  const root = 'apps/app/src/';
  if (!record.path.startsWith(root) || !record.target.startsWith(root)) return null;
  const from = record.path.slice(root.length).split('/')[0];
  const to = record.target.slice(root.length).split('/')[0];
  if (from === 'components' && ['app', 'features'].includes(to)) return 'component-to-shell-or-feature';
  if (from === 'shared' && ['app', 'features', 'components'].includes(to)) return 'shared-to-ui';
  return null;
}

const rootOwner = 'core/application/Application.ts';
const constructionOwners = {
  Workspace: [rootOwner],
  DocumentRegistry: [rootOwner],
  PagePersistenceCoordinator: [rootOwner],
  PageOperations: [rootOwner],
  FolderOperations: [rootOwner],
  NavigationRouter: [rootOwner],
  VaultSyncService: [rootOwner],
  LocalFileSystemWatcher: [rootOwner],
  VaultQuery: [rootOwner, 'core/application/page/PageOperations.ts'],
  LocalVaultProvider: [rootOwner, 'core/vault/providers/openVaultFileSystem.ts'],
};

function staticName(node) {
  if (!node) return '';
  if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) return node.argumentExpression.text;
  if (ts.isComputedPropertyName(node) && ts.isStringLiteralLike(node.expression)) return node.expression.text;
  return '';
}

/** Narrow syntactic owner tripwires. Named import aliases are recognised,
 * but arbitrary runtime aliases, reflective calls and computed names require
 * separate semantic review. Does not enforce service behavior. */
export function inspectSourceOwnership(path, file) {
  const root = 'apps/app/src/';
  if (!path.startsWith(root)) return [];
  const relative = path.slice(root.length);
  const editor = 'features/markdown/editor/';
  const inEditor = relative.startsWith(editor);
  const aliases = new Map();
  for (const node of file.statements) {
    if (!ts.isImportDeclaration(node) || node.importClause?.isTypeOnly) continue;
    const named = node.importClause?.namedBindings;
    if (named && ts.isNamedImports(named)) {
      for (const entry of named.elements) if (!entry.isTypeOnly) aliases.set(entry.name.text, (entry.propertyName ?? entry.name).text);
    }
  }
  const evidence = [];
  function record(node, rule, name, allowed) {
    evidence.push({ line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, rule, name, allowed });
  }
  function visit(node) {
    if (ts.isNewExpression(node)) {
      const raw = staticName(node.expression);
      const name = ts.isIdentifier(node.expression) ? aliases.get(raw) ?? raw : raw;
      if (Object.hasOwn(constructionOwners, name)) record(node, 'service-construction', name, constructionOwners[name].includes(relative));
    }
    if (inEditor && ts.isCallExpression(node)) {
      const name = staticName(node.expression);
      if (name === 'domEventHandlers' && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])) {
        for (const prop of node.arguments[0].properties) {
          if (staticName(prop.name) === 'paste') record(prop, 'editor-paste-registration', 'domEventHandlers', relative === editor + 'codemirror/paste/pasteRouting.ts');
        }
      }
      if (name === 'addEventListener' && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]) && node.arguments[0].text === 'paste') {
        record(node, 'editor-paste-registration', 'addEventListener', relative === editor + 'codemirror/table/engine/tableProjection.ts');
      }
    }
    if (inEditor && ts.isJsxAttribute(node) && ['onPaste', 'onPasteCapture'].includes(staticName(node.name))) {
      record(node, 'editor-paste-registration', staticName(node.name), false);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return evidence;
}
