#!/usr/bin/env node
/**
 * Repository-wide architecture evidence collector; optional narrow core/UI boundary gate.
 * Run at repository root: node apps/app/scripts/audit-architecture.mjs > /tmp/clutter-architecture-audit.jsonl
 * Reads tracked files only, never edits files or imports application runtime.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { createAuditResolver } from './audit-architecture-resolution.mjs';
import { isExplicitTypeOnly, coreUiBoundaryViolation, summarizeAppDependencies, guardedNativeCommandReference, unexpectedDependencyCycles, sharedPlacementViolation, inspectSourceOwnership } from './audit-architecture-policy.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const root = git('rev-parse', '--show-toplevel').trim();
const revision = git('rev-parse', 'HEAD').trim();
if (git('status', '--porcelain=v1', '--untracked-files=no').trim()) {
  throw new Error('Tracked checkout is dirty. Commit/stash tracked changes before collecting pinned evidence.');
}
const paths = git('ls-files', '-z').split('\0').filter(Boolean);
const tracked = new Set(paths);
const emit = (record) => process.stdout.write(JSON.stringify(record) + '\n');
const checkCoreUi = process.argv.includes('--check-core-ui');
const checkNativeOwners = process.argv.includes('--check-native-owners');
const checkCycles = process.argv.includes('--check-cycles');
const checkSourceOwners = process.argv.includes('--check-source-owners');
const importRecords = [];
const counts = { tracked: paths.length, classified: 0, syntaxFiles: 0, textFiles: 0, imports: 0, candidates: 0, parseDiagnostics: 0, readErrors: 0, unresolvedLocalImports: 0, configDiagnostics: 0, compilerResolvedTrackedImports: 0, trackedAssetImports: 0, coreUiBoundaryViolations: 0, nativeCommandReferences: 0, nativeOwnerViolations: 0, unexpectedDependencyCycles: 0, sharedPlacementViolations: 0, sourceOwnerReferences: 0, sourceOwnerViolations: 0 };
const byRole = {};
const byFamily = {};
const codeExt = /\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/i;
const textExt = /\.(?:rs|m|mm|h|sh|bash|py|json|toml|ya?ml|html|css|scss|sql|plist|entitlements|xcprivacy|md)$/i;
const isTest = /(?:^|\/)(?:__tests__|fixtures|testing|test|tests)(?:\/|$)|\.(?:test|spec)\.[^/]+$/i;
const lockFile = /(?:^|\/)(?:package-lock\.json|Cargo\.lock|pnpm-lock\.yaml|yarn\.lock)$/;
const generated = /(?:^|\/)(?:dist|target|node_modules|gen\/schemas)(?:\/|$)/;
function role(path) {
  if (lockFile.test(path)) return 'lockfile';
  if (generated.test(path)) return 'generated-candidate';
  if (isTest.test(path)) return 'test-or-fixture';
  if (/\.md$/i.test(path)) return 'contract-or-doc';
  if (codeExt.test(path) || /\.(?:rs|m|mm|h|sh|bash|py)$/i.test(path)) return 'source-or-tool';
  if (textExt.test(path)) return 'configuration-or-text';
  return 'other-resource';
}

// Deliberately broad, overlapping evidence categories: match member names
// (including optional chains and literal element accesses) and constructions.
// These are candidate boundaries; a method name alone cannot establish its owner.
const families = {
  I01_ownership: /^(?:create|open|close|save|delete|archive|restore|rename|move|duplicate|mutateBody|mutateBodyAndSave|enqueue|dispatch|requestSave|updateMetadata|createPage|createFolder|commitEdit|commitTitle|commitDescription|setDate|toggleComplete|remove|merge|declare)$/,
  I02_read: /^(?:getPage|getPages|getAllPages|getAllVisiblePages|getPagesByTag|getTasks|tasks|tags|analysis|markdown|source|currentRevision|savedRevision|sourceVersion|sourceFingerprint|startOffset|endOffset|rawText|getLiveTitle|getLiveDescription|getDraft|getBodyForMutation|getSession|getAllAssets|knowledgeGraph|embeds|aliases|headings|blockReferences|resolveWikiLink|createWikiLinkResolver|getTagLineContexts|getTagOccurrenceRanges|candidateFor|getSnapshot|pagesInParent|foldersInParent|resourcesInParent)$/,
  I03_lifecycle: /^(?:subscribe|unsubscribe|notify|refresh|emit|dispose|destroy|markDisposed|open|close|clear|openPage|closePage|openDraft|setActive|attachVault|useEffect|useLayoutEffect|useSyncExternalStore|addEventListener|removeEventListener|listen|unlisten)$/,
  I04_persistence: /^(?:writeFile|readFile|deleteFile|trashFile|moveFile|renameFile|createDirectory|removeDirectory|mkdir|unlink|rename|writeAtomic|replaceFileGuarded|writeParseRebuildReplace|persistSyncedPageDocument|addPage|replacePage|removePage|updatePagePath|addFolder|replaceFolder|removeFolder|moveFolder|addResource|replaceResource|removeResource|updateResourcePath|enqueue|beginSave|completeSave|failSave|scheduleSave|scheduleRetry|flushAll|flushActivePage|recover|reconcilePath|contentIdentity|fingerprint|markSaved|markSaveFailed|commit|setTimeout|clearTimeout|setInterval|clearInterval)$/,
  I05_editor: /^(?:dispatch|transaction|transactionFilter|updateListener|commitEdit|syncMarkdownIntoView|createEditorView|EditorView|EditorState|undo|redo|history|addToHistory|selection|setSelection|setPointerCapture|releasePointerCapture|preventDefault|stopPropagation|parse|analyze|extract|rebuild|serializeDocument|buildTasks|buildTags|buildLinks|buildEmbeds|buildHeadings|buildBlockReferences|splitTargetFragment|revealRange|revealRanges)$/,
  I06_platform: /^(?:invoke|listen|unlisten|emit|localStorage|sessionStorage|getItem|setItem|removeItem|fetch|openExternalUrl|openUrl|openPath|revealItemInDir|readText|writeText|clipboard|register|unregister|setBadgeCount|requestPermission|setTheme|setWindow|checkForUpdates|downloadAndInstall|relaunch|exit)$/,
  I07_cache: /^(?:Map|Set|WeakMap|WeakSet|useMemo|useCallback|memo|invalidate|invalidateCache|clearCache|rebuild|refreshProjections|refreshTasks|buildTasks|buildTags|sort|filter|find|flatMap|reduce|cache|memoize|gc)$/,
};
const construction = /(?:Application|Operations|Coordinator|Service|Registry|Session|Workspace|Selector|Store|Projection|Builder|Rebuilder|Parser|Extractor|Analyzer|Mapper|Resolver|Index|FileSystem|Watcher|EditorView|EditorState|Worker|Map|Set|WeakMap|WeakSet)$/;
const textPattern = /\b(?:NSApplication|dispatch_async|dispatch_get_main_queue|SPUUpdater|SPUStandardUpdaterController|tauri::command|invoke_handler|generate_handler|std::fs|tokio::fs|write_all|sync_all|rename|remove_file|create_dir|Command::new|spawn|Mutex|RwLock|Atomic\w*|watcher|notify|capabilities|permissions|allowlist|entitlements|security|updater|signing|notari[sz]|sandbox|release|publish|cargo|npm|fsync|flock|rm\s+-[rf]+|git\s+push|wrangler)\b/gi;

const resolveImport = createAuditResolver(root, tracked, diagnostic => {
  counts.configDiagnostics++;
  emit({ kind: 'configDiagnostic', ...diagnostic });
});

function memberName(node) {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && node.argumentExpression && ts.isStringLiteralLike(node.argumentExpression)) return node.argumentExpression.text;
  return '';
}

emit({ kind: 'header', revision, node: process.version, typescript: ts.version, tracked: paths.length, note: 'Evidence inventory only. Syntactic TS/JS candidates; text-only native/config candidates. No semantic proof or pass/fail.' });

for (const path of paths) {
  const classification = role(path);
  counts.classified++;
  byRole[classification] = (byRole[classification] ?? 0) + 1;
  const filename = resolve(root, path);
  let bytes;
  try {
    bytes = statSync(filename).size;
  } catch (error) {
    counts.readErrors++;
    emit({ kind: 'readError', path, message: String(error) });
    continue;
  }
  emit({ kind: 'file', path, role: classification, bytes });
  if (classification === 'lockfile' || classification === 'generated-candidate' || classification === 'other-resource') continue;
  if (!codeExt.test(path) && !textExt.test(path)) continue;
  // The tracked-path classification is complete; test and contract files
  // remain inventoried but are not production call-site candidates.
  if (classification === 'test-or-fixture' || classification === 'contract-or-doc') continue;
  let source;
  try {
    source = readFileSync(filename, 'utf8');
  } catch (error) {
    counts.readErrors++;
    emit({ kind: 'readError', path, message: String(error) });
    continue;
  }
  if (codeExt.test(path)) {
    counts.syntaxFiles++;
    const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
    for (const diagnostic of file.parseDiagnostics ?? []) {
      counts.parseDiagnostics++;
      emit({ kind: 'parseDiagnostic', path, start: diagnostic.start, message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n') });
    }
    for (const entry of inspectSourceOwnership(path, file)) {
      counts.sourceOwnerReferences++;
      if (!entry.allowed) counts.sourceOwnerViolations++;
      emit({ kind: 'sourceOwnershipReference', path, ...entry });
    }
    const location = (node) => {
      const pos = file.getLineAndCharacterOfPosition(node.getStart(file));
      return { line: pos.line + 1, column: pos.character + 1 };
    };
    const snippet = (node) => node.getText(file).replace(/\s+/g, ' ').slice(0, 180);
    const recordImport = (node, specifier, typeOnly, form) => {
      counts.imports++;
      const resolution = resolveImport(specifier, filename);
      if (resolution.resolution === 'unresolved-local') counts.unresolvedLocalImports++;
      if (resolution.resolution === 'typescript') counts.compilerResolvedTrackedImports++;
      if (resolution.resolution === 'tracked-asset') counts.trackedAssetImports++;
      const record = { kind: 'import', path, ...location(node), specifier, typeOnly, form, ...resolution };
      emit(record);
      importRecords.push(record);
      const placementViolation = sharedPlacementViolation(record);
      if (placementViolation) {
        counts.sharedPlacementViolations++;
        emit({ ...record, kind: 'boundaryViolation', rule: placementViolation });
      }
      const violation = coreUiBoundaryViolation(record);
      if (violation) {
        counts.coreUiBoundaryViolations++;
        emit({ ...record, kind: 'boundaryViolation', rule: violation });
      }
    };
    const candidate = (node, name, form, extra = []) => {
      const matches = Object.entries(families).filter(([, regex]) => regex.test(name)).map(([key]) => key);
      const tags = [...new Set([...matches, ...extra])];
      if (!tags.length) return;
      counts.candidates++;
      for (const tag of tags) byFamily[tag] = (byFamily[tag] ?? 0) + 1;
      emit({ kind: 'candidate', path, ...location(node), form, name, families: tags, evidence: snippet(node) });
    };
    function visit(node) {
      if (ts.isStringLiteralLike(node)) {
        const reference = guardedNativeCommandReference(path, node.text);
        if (reference) {
          counts.nativeCommandReferences++;
          if (!reference.allowed) counts.nativeOwnerViolations++;
          emit({ kind: 'nativeCommandReference', path, ...location(node), ...reference });
        }
      }
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        if (node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
          const typeOnly = isExplicitTypeOnly(node);
          recordImport(node, node.moduleSpecifier.text, typeOnly, ts.isImportDeclaration(node) ? 'import' : 'export');
        }
      } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
        const expression = node.moduleReference.expression;
        if (expression && ts.isStringLiteralLike(expression)) recordImport(node, expression.text, !!node.isTypeOnly, 'importEquals');
      } else if (ts.isCallExpression(node)) {
        const name = memberName(node.expression);
        if ((node.expression.kind === ts.SyntaxKind.ImportKeyword || name === 'require') && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
          recordImport(node, node.arguments[0].text, false, name === 'require' ? 'require' : 'dynamic');
        } else {
          candidate(node, name, 'call');
        }
      } else if (ts.isNewExpression(node)) {
        const name = memberName(node.expression);
        candidate(node, name, 'construct', construction.test(name) ? ['I01_ownership'] : []);
      } else if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        // Do not duplicate the property access of a call/new expression.
        const parent = node.parent;
        if (!((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.expression === node)) {
          const name = memberName(node);
          if (families.I02_read.test(name) || families.I06_platform.test(name)) candidate(node, name, 'access');
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
  } else {
    counts.textFiles++;
    const lines = source.split(/\r?\n/);
    for (let index = 0; index < lines.length; index++) {
      textPattern.lastIndex = 0;
      const matches = [...lines[index].matchAll(textPattern)].map(match => match[0]);
      if (!matches.length) continue;
      counts.candidates++;
      byFamily.I06_native_text = (byFamily.I06_native_text ?? 0) + 1;
      emit({ kind: 'candidate', path, line: index + 1, form: 'text', names: [...new Set(matches)], families: ['I06_native_text'], evidence: lines[index].trim().slice(0, 180) });
    }
  }
}
const dependencyGraph = summarizeAppDependencies(importRecords);
const unexpectedCycles = unexpectedDependencyCycles(dependencyGraph);
counts.unexpectedDependencyCycles = unexpectedCycles.length;
for (const members of unexpectedCycles) emit({ kind: 'dependencyCycleViolation', members });
emit({ kind: 'summary', revision, counts, byRole, byFamily, dependencyGraph, note: 'All candidates require source/contract review. Unresolved local imports can include non-TS assets/config aliases. Tests, docs, generated and lockfile contents require separate classification/review. No architecture acceptance inferred.' });
if (counts.readErrors || counts.parseDiagnostics || counts.configDiagnostics || (checkCoreUi && counts.coreUiBoundaryViolations) || (checkNativeOwners && counts.nativeOwnerViolations) || (checkCycles && counts.unexpectedDependencyCycles) || (checkSourceOwners && (counts.sharedPlacementViolations || counts.sourceOwnerViolations))) process.exitCode = 1;
