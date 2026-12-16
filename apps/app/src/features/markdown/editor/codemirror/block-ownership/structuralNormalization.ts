import { ChangeSet, EditorState, Transaction, type Extension } from '@codemirror/state';
import { ensureSyntaxTree, foldedRanges, syntaxTree } from '@codemirror/language';
import { createMarkdownProofState } from '../markdownLanguage';
import { blockDefinition, blockIndexAt, sourceBlockScopes, sourceBoundaryRoles, type SemanticBlockRange, type SourceBlockScope } from './sourceBlockPartition';
import { tableSelectionTransition } from '../table/engine/tableSelectionIntent';
import { planEmbedBlockBoundaries } from '../embed/embedBlockBoundaries';
import { externalSync } from '../externalMarkdownSync';
import { planRequiredStructuralSeparators, planStructuralTypeTransition } from './blockInsertionBoundaries';
import { leadingIndentColumns } from '@shared/markdownIndentation';
import { mappedIndentLine, preservesIndentedSubtrees } from '../indent/markdownIndentAdmission';
import { inSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { intersectsSemanticFold } from '../semantic-block-selection/semanticBlockRanges';
import { planStructuralOrderedListNormalization } from '../list/orderedListStructuralNormalization';
import { taskMarkerOnLine, taskCompletionRemovalRanges } from '../task/taskEngagement';
import { taskContentBoundaryAfter } from './listMarkerSource';

/** Only an actually recognised, affected root may lose redundant
 * horizontal prefix bytes. The static capability is not permission
 * to reinterpret marker-looking code or inherited container source.
 * A table without an explicit outer pipe can contain first-cell
 * padding; refuse that ambiguous prefix. Keep multiline heading
 * content beyond a simple two-line Setext pair intact.
 *
 * This source plan is deliberately part of the existing structural
 * normalizer, not another filter or a save/open cleanup.
 */
function planAffectedRootPrefixes(state: EditorState, changed: ChangeSet): ChangeSet {
  const empty = state.changes([]);
  if (state.readOnly || changed.empty) return empty;
  const affected: { from: number; to: number }[] = [];
  changed.iterChangedRanges((_fromA, _toA, from, to) => affected.push({ from, to }));
  // Ordinary flush-left typing cannot have a redundant prefix. A
  // paired heading or table may have one on another owned line, so
  // include an actual multiline grammar ancestor in the cheap prefilter.
  const currentTree = syntaxTree(state);
  const possible = affected.some(range => {
    for (let n = state.doc.lineAt(range.from).number; n <= state.doc.lineAt(range.to).number; n++) {
      const line = state.doc.line(n);
      if (/^[ \t]+\S/.test(line.text)) return true;
      for (let node = currentTree.resolve(line.from, 1); node; node = node.parent!) {
        if (node.parent?.name === 'Document' && blockDefinition(node.name)?.rootPrefix &&
            state.doc.lineAt(node.from).number !== state.doc.lineAt(node.to).number) return true;
      }
    }
    return false;
  });
  if (!possible || !ensureSyntaxTree(state, state.doc.length, 100)) return empty;
  const before = sourceBoundaryRoles(state);
  if (!before) return empty;
  const candidates = new Set<SemanticBlockRange>();
  for (const range of affected) {
    // Do not select an untouched neighbour just because a newline
    // was removed/inserted at its physical boundary.
    for (let n = state.doc.lineAt(range.from).number; n <= state.doc.lineAt(range.to).number; n++) {
      const line = state.doc.line(n);
      const unit = before.raw[blockIndexAt(before.raw, line.from)];
      if (!unit || !blockDefinition(unit.kind)?.rootPrefix) continue;
      const touched = range.from === range.to
        ? range.from > unit.from && range.from < unit.to
        : range.from < unit.to && range.to > unit.from;
      if (touched) candidates.add(unit);
    }
  }
  const edits: { from: number; to: number; insert: string }[] = [];
  for (const unit of candidates) {
    const policy = blockDefinition(unit.kind)!.rootPrefix;
    const first = state.doc.lineAt(unit.from), last = state.doc.lineAt(unit.to);
    if (policy === 'block' && last.number - first.number > 1) continue;
    let protectedSource = false;
    foldedRanges(state).between(unit.from, Math.min(state.doc.length, unit.to + 1), (from, to) => {
      if (from <= unit.to && to > unit.from) protectedSource = true;
    });
    if (protectedSource) continue;
    const local: typeof edits = [];
    for (let n = first.number; n <= last.number; n++) {
      const line = state.doc.line(n);
      const prefix = /^[ \t]*/.exec(line.text)![0];
      if (!prefix || !line.text.trim()) continue;
      if (policy === 'outer-pipe' && line.text[prefix.length] !== '|') {
        protectedSource = true;
        break;
      }
      const marker = line.from + prefix.length;
      for (let node = syntaxTree(state).resolve(marker, 1); node; node = node.parent!) {
        if (['ListItem', 'Blockquote', 'CodeBlock', 'FencedCode'].includes(node.name)) {
          protectedSource = true;
          break;
        }
      }
      if (protectedSource) break;
      local.push({ from: line.from, to: marker, insert: '' });
    }
    if (!protectedSource) edits.push(...local);
  }
  if (!edits.length) return empty;
  const cleanup = state.changes(edits);
  const preview = createMarkdownProofState(state, cleanup);
  const after = preview && sourceBoundaryRoles(preview);
  if (!preview || !after || before.raw.length !== after.raw.length ||
      syntaxTree(state).toString() !== syntaxTree(preview).toString()) return empty;
  // Only those exact prefix deletions may differ. Preserve every
  // mapped physical owner, grammar kind, reserved gap and terminal role.
  if (before.raw.some((unit, i) => {
    const next = after.raw[i]!;
    return unit.kind !== next.kind ||
      cleanup.mapPos(unit.from, -1) !== next.from ||
      cleanup.mapPos(unit.to, 1) !== next.to ||
      before.structural.has(unit) !== after.structural.has(next) ||
      (before.terminal === unit) !== (after.terminal === next);
  })) return empty;
  return cleanup;
}

/** One source normalization entry point. Preserve ambiguous lazy list
 * and quote source; isolate eligible media,
 * then enforce the shared directional gap policy on
 * the resulting canonical source. Scratch states are never dispatched.
 * A null changed range is explicit admitted incoming source, never raw sync/history.
 */
export function planStructuralNormalization(state: EditorState, changed: ChangeSet | null, spaceExit?: number,
  options: { readonly affectedRootPrefixes?: boolean } = {}): ChangeSet {
  if (state.readOnly) return state.changes([]);
  const media = planEmbedBlockBoundaries(state, changed, spaceExit);
  const afterMedia = media.empty ? state : state.update({ changes: media, filter: false }).state;
  const prefixes = changed && options.affectedRootPrefixes
    ? planAffectedRootPrefixes(afterMedia, changed.compose(media)) : afterMedia.changes([]);
  const normalized = media.compose(prefixes);
  const afterPrefixes = prefixes.empty ? afterMedia : afterMedia.update({ changes: prefixes, filter: false }).state;
  const gaps = planRequiredStructuralSeparators(afterPrefixes, changed === null ? null : changed.compose(normalized));
  return normalized.compose(gaps);
}

/** Final proof for explicit indentation: any downstream source delta
 * beyond the admitted whitespace/numbering plan must be exactly the
 * composition of the existing transition and normalization owners.
 * Use the same source-only plans in root filter order. No dispatch,
 * filter replay, new gap decision or provenance state. Ordinary edits
 * with no downstream changes need no additional scratch revision.
 * The caller still proves all physical content, protected syntax,
 * selection and final canonical roles; this is not mutation admission.
 */
export function admittedIndentationStructuralRepair(old: EditorState, planned: ChangeSet, actual: ChangeSet):
  { transition: ChangeSet | undefined; normalization: ChangeSet } | null {
  const equal = (a: ChangeSet, b: ChangeSet) => JSON.stringify(a.toJSON()) === JSON.stringify(b.toJSON());
  if (equal(planned, actual)) return { transition: undefined, normalization: ChangeSet.empty(planned.newLength) };
  const repair = planIndentationStructuralRepair(old, planned);
  return repair && equal(repair.changes, actual) ? repair : null;
}

/** Explicit semantic indentation needs final coordinates before
 * publishing selection intent. Reuse exactly the same transition/gap
 * composition as the ordinary indentation readback proof. */
export function planIndentationStructuralRepair(old: EditorState, planned: ChangeSet) {
  const provisional = old.update({ changes: planned, filter: false }).state;
  const transition = planStructuralTypeTransition(old, planned, provisional, { inferIndentedCode: false });
  if (transition === null) return null;
  const composed = transition ? planned.compose(transition) : planned;
  const repaired = transition && !transition.empty
    ? provisional.update({ changes: transition, filter: false }).state : provisional;
  const normalized = planStructuralNormalization(repaired, composed);
  return { transition, normalization: normalized, changes: composed.compose(normalized) };
}

/** Explicit insertion producers need final positions before constructing
 * post-change occurrence effects. Use exactly the root normalization plan. */
export function normalizeStructuralInsertion(state: EditorState, changes: ChangeSet) {
  const provisional = state.update({ changes, filter: false }).state;
  const boundaries = planStructuralNormalization(provisional, changes, undefined, { affectedRootPrefixes: true });
  return { provisional, boundaries, changes: changes.compose(boundaries) };
}

/** Native selection deletion is still source-local. Only a wholly
 * removed, previously proven list parent can justify carrying its
 * surviving roots. A failed promotion delegates to unchanged native
 * normalization; explicit indentation admission is not a deletion veto.
 * The result includes the ordinary structural repair, before the shared
 * final ordered-list pass. */
function planRemovedParentPromotion(tr: Transaction, affectedRootPrefixes: boolean): ChangeSet | undefined {
  const old = tr.startState, next = tr.state, range = old.selection.main;
  if (!(tr.isUserEvent('delete.cut') || tr.isUserEvent('delete.selection') ||
        tr.isUserEvent('delete.backward') || tr.isUserEvent('delete.forward') ||
        tr.annotation(Transaction.userEvent) === 'delete') ||
      old.selection.ranges.length !== 1 || range.empty || !tr.newSelection.main.empty ||
      tr.newSelection.ranges.length !== 1 || inSemanticBlockMode(old) ||
      tr.effects.some(effect => effect.is(tableSelectionTransition))) return undefined;
  const { from, to } = range;
  // Whole physical lines, not a partially erased marker, title or
  // selected replacement. A trailing newline is optional.
  const first = old.doc.lineAt(from), last = old.doc.lineAt(to);
  if (from !== first.from || (to !== last.from && to !== last.to)) return undefined;
  let count = 0, exact = false;
  tr.changes.iterChanges((a, b, _c, _d, inserted) => {
    count++;
    exact = a === from && b === to && inserted.length === 0;
  });
  if (count !== 1 || !exact) return undefined;
  // Most complete-line text deletions never touch a parsed list.
  // Avoid the complete ownership projection on those native paths.
  const tree = ensureSyntaxTree(old, to, 100);
  let touchesList = false;
  tree?.iterate({ from, to, enter(node) { if (node.name === 'ListItem') touchesList = true; } });
  if (!touchesList || !ensureSyntaxTree(old, old.doc.length, 100)) return undefined;
  const scopes = sourceBlockScopes(old)?.filter(scope => scope.range.kind !== 'BlankLine');
  if (!scopes) return undefined;
  const removed = new Set<SourceBlockScope>();
  const retained: SourceBlockScope[] = [];
  for (const scope of scopes) {
    const line = old.doc.lineAt(scope.range.from);
    if (line.from >= from && line.to <= to && line.from < to) {
      // A partially deleted non-list block is not an orphan repair.
      if (scope.range.kind === 'ListItem') removed.add(scope);
      else if (scope.range.to > to) return undefined;
    } else retained.push(scope);
  }
  const roots = retained.filter(scope => scope.parent && removed.has(scope.parent));
  if (!roots.length) return undefined;
  const destination = (scope: SourceBlockScope) => {
    let parent = scope.parent;
    while (parent && removed.has(parent)) parent = parent.parent;
    return parent;
  };
  const edits: { from: number; to: number }[] = [];
  const expectedLines = new Map<number, string>();
  for (const root of roots) {
    if (root.range.from < to || intersectsSemanticFold(old, root.range.from, root.range.to)) return undefined;
    // Do not infer edits to literal code or table transport. The
    // selected native deletion remains available in these cases.
    if (scopes.some(scope => scope.range.from >= root.range.from && scope.range.to <= root.range.to &&
        ['CodeBlock', 'FencedCode', 'Table'].includes(scope.range.kind))) return undefined;
    let outer = root.parent!;
    while (outer.parent && removed.has(outer.parent)) outer = outer.parent;
    const reduction = leadingIndentColumns(old.doc.lineAt(root.range.from).text) -
      leadingIndentColumns(old.doc.lineAt(outer.range.from).text);
    if (reduction <= 0) return undefined;
    const prefix = ' '.repeat(reduction);
    for (let n = old.doc.lineAt(root.range.from).number; n <= old.doc.lineAt(root.range.to).number; n++) {
      const line = old.doc.line(n);
      if (!line.text.trim()) continue; // preserve intentional blank source
      const mapped = mappedIndentLine(next, tr.changes, line);
      // Preserve literal remaining prefix bytes as well as columns.
      // In particular a mixed/tab prefix may not silently realign.
      if (mapped.text !== line.text || !line.text.startsWith(prefix) ||
          leadingIndentColumns(line.text.slice(reduction)) !== leadingIndentColumns(line.text) - reduction)
        return undefined;
      edits.push({ from: mapped.from, to: mapped.from + reduction });
      expectedLines.set(n, line.text.slice(reduction));
    }
  }
  if (!edits.length) return undefined;
  const promotion = next.changes(edits);
  const promoted = next.update({ changes: promotion, filter: false }).state;
  const composed = tr.changes.compose(promotion);
  const gaps = planStructuralNormalization(promoted, composed, undefined, { affectedRootPrefixes });
  const repair = promotion.compose(gaps), planned = tr.changes.compose(repair);
  const checked = createMarkdownProofState(old, planned);
  if (!checked || !preservesIndentedSubtrees(old, checked, planned, roots)) return undefined;
  // All surviving independently owned source must keep its kind and
  // original parent, skipping only the removed ancestor chain. This
  // also detects accidental adoption of the roots by an earlier item.
  const actual = sourceBlockScopes(checked)?.filter(scope => scope.range.kind !== 'BlankLine');
  if (!actual || actual.length !== retained.length) return undefined;
  const byStart = new Map(actual.map(scope => [scope.range.from, scope]));
  const mappedStart = (scope: SourceBlockScope) => mappedIndentLine(checked, planned, old.doc.lineAt(scope.range.from)).from;
  for (const scope of retained) {
    const member = byStart.get(mappedStart(scope)), parent = destination(scope);
    if (!member || member.range.kind !== scope.range.kind ||
        (member.parent?.range.from ?? null) !== (parent ? mappedStart(parent) : null)) return undefined;
    if ((scope.range.to < from || scope.range.from >= to) &&
        member.range.to !== mappedIndentLine(checked, planned, old.doc.lineAt(scope.range.to)).to) return undefined;
  }
  for (const [n, expected] of expectedLines) {
    if (mappedIndentLine(checked, planned, old.doc.line(n)).text !== expected) return undefined;
  }
  // Do not make an optional promotion reject the native operation
  // because a newly exposed numbering width cannot be safely applied.
  if (planStructuralOrderedListNormalization(old, planned, checked) === null) return undefined;
  return repair;
}

/** A local source edit which actually destroys a task opening also
 * consumes its still-present completion metadata. Reuse the same
 * parsed removal ranges as explicit joins. No open/sync cleanup, no
 * inference from a checkbox-shaped literal or unrelated task text.
 */
function planLostTaskCompletion(tr: Transaction): ChangeSet {
  const old = tr.startState, next = tr.state;
  const edits: { from: number; to: number }[] = [];
  const visited = new Set<number>();
  if (tr.effects.some(effect => effect.is(tableSelectionTransition)) ||
      inSemanticBlockMode(old) ||
      !(tr.isUserEvent('input.type') || tr.isUserEvent('input.complete') ||
        tr.isUserEvent('input.paste') || tr.isUserEvent('delete.backward') ||
        tr.isUserEvent('delete.forward') || tr.isUserEvent('delete.cut') ||
        tr.isUserEvent('delete.selection') || tr.annotation(Transaction.userEvent) === 'delete')) {
    return next.changes([]);
  }
  tr.changes.iterChangedRanges((from, to, newFrom, newTo) => {
    const line = old.doc.lineAt(from);
    // The explicit merge owner handles structural joins. Native
    // marker edits must retain physical row identity.
    if (to > line.to || next.doc.lineAt(newFrom).number !== next.doc.lineAt(newTo).number ||
        visited.has(line.from) || !line.text.includes('@completed:')) return;
    const marker = taskMarkerOnLine(old, line);
    const opening = marker?.parent?.parent?.firstChild;
    if (!marker || !opening || to < opening.from ||
        from >= taskContentBoundaryAfter(old, marker)) return;
    visited.add(line.from);
    const mappedLine = next.doc.lineAt(tr.changes.mapPos(line.from, -1));
    if (!ensureSyntaxTree(next, mappedLine.to, 100) || taskMarkerOnLine(next, mappedLine)) return;
    for (const range of taskCompletionRemovalRanges(old, marker)) {
      if (intersectsSemanticFold(old, range.from, range.to)) continue;
      const token = tr.changes.mapPos(range.tokenFrom, 1);
      const end = tr.changes.mapPos(range.to, -1);
      if (token < mappedLine.from || end > mappedLine.to || end - token !== range.to - range.tokenFrom ||
          next.sliceDoc(token, end) !== old.sliceDoc(range.tokenFrom, range.to)) continue;
      const start = tr.changes.mapPos(range.from, 1);
      edits.push({ from: next.sliceDoc(start, end) === old.sliceDoc(range.from, range.to) ? start : token, to: end });
    }
  });
  return next.changes(edits);
}

/** Native typing, text paste, formatting and deletion use the shared plan in one root CM6
 * transaction. Initial state construction stays pure; no filter for external sync, undo/redo or
 * in-progress IME composition. Explicit insertion producers already plan
 * their boundaries before creating post-change effects. */
export function structuralBlockNormalization(): Extension {
  return EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged || tr.startState.readOnly || tr.annotation(externalSync) === true ||
        tr.isUserEvent('input.type.compose') ||
        !(tr.isUserEvent('input') || tr.isUserEvent('delete'))) return tr;
    let spaceExit: number | undefined;
    if (tr.isUserEvent('input.type') && tr.startState.selection.ranges.length === 1 &&
        tr.startState.selection.main.empty && tr.newSelection.main.empty) {
      let count = 0;
      tr.changes.iterChanges((fromA, toA, _fromB, toB, inserted) => {
        count++;
        if (fromA === toA && fromA === tr.startState.selection.main.head &&
            inserted.toString() === ' ' && tr.newSelection.main.head === toB) spaceExit = toB;
      });
      if (count !== 1) spaceExit = undefined;
    }
    // Explicit source typing/deletion and incoming paste are the only
    // new cleanup triggers. Structural duplication, Tab/Shift-Tab and
    // bounded table-cell edits keep their existing exact source plans.
    const affectedRootPrefixes = !tr.effects.some(effect => effect.is(tableSelectionTransition)) &&
      (tr.isUserEvent('input.type') || tr.isUserEvent('input.complete') || tr.isUserEvent('input.paste') ||
        tr.isUserEvent('delete.backward') || tr.isUserEvent('delete.forward') ||
        tr.annotation(Transaction.userEvent) === 'delete');
    const completion = planLostTaskCompletion(tr);
    const provisional = completion.empty ? tr.state : tr.state.update({ changes: completion, filter: false }).state;
    const changes = completion.empty
      ? planRemovedParentPromotion(tr, affectedRootPrefixes) ??
        planStructuralNormalization(tr.state, tr.changes, spaceExit, { affectedRootPrefixes })
      : completion.compose(planStructuralNormalization(provisional, tr.changes.compose(completion),
        spaceExit === undefined ? undefined : completion.mapPos(spaceExit), { affectedRootPrefixes }));
    return changes.empty ? tr : [tr, { changes, sequential: true }];
  });
}
