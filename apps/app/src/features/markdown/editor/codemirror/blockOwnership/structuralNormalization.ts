import { ChangeSet, EditorState, Transaction, type Extension } from '@codemirror/state';
import { ensureSyntaxTree, foldedRanges, syntaxTree } from '@codemirror/language';
import { createMarkdownProofState } from '../markdownLanguage';
import { blockDefinition, blockIndexAt, sourceBoundaryRoles, type SemanticBlockRange } from './sourceBlockPartition';
import { tableSelectionTransition } from '../table-engine/tableSelectionHistory';
import { planEmbedBlockBoundaries } from '../embed/embedBlockBoundaries';
import { externalSync } from '../externalMarkdownSync';
import { planImportedQuoteExits, planListProseExits, planRequiredStructuralSeparators, planStructuralTypeTransition } from './blockInsertionBoundaries';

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

/** One source normalization entry point. First resolve the approved
 * incoming-source interpretation of legacy quote exits; then isolate
 * eligible media; finally enforce the shared directional gap policy on
 * the resulting canonical source. Scratch states are never dispatched.
 * A null changed range is explicit admitted incoming source, never raw sync/history.
 */
export function planStructuralNormalization(state: EditorState, changed: ChangeSet | null, spaceExit?: number,
  options: { readonly affectedRootPrefixes?: boolean } = {}): ChangeSet {
  if (state.readOnly) return state.changes([]);
  const quotes = changed === null ? planImportedQuoteExits(state) : state.changes([]);
  const afterQuotes = quotes.empty ? state : state.update({ changes: quotes, filter: false }).state;
  const listExits = planListProseExits(afterQuotes, changed === null ? null : changed.compose(quotes));
  const exits = quotes.compose(listExits);
  const afterExits = listExits.empty ? afterQuotes : afterQuotes.update({ changes: listExits, filter: false }).state;
  const media = planEmbedBlockBoundaries(afterExits, changed === null ? null : changed.compose(exits),
    spaceExit === undefined ? undefined : exits.mapPos(spaceExit, 1));
  const isolated = exits.compose(media);
  const afterMedia = media.empty ? afterExits : afterExits.update({ changes: media, filter: false }).state;
  const prefixes = changed && options.affectedRootPrefixes
    ? planAffectedRootPrefixes(afterMedia, changed.compose(isolated)) : afterMedia.changes([]);
  const normalized = isolated.compose(prefixes);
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
    const changes = planStructuralNormalization(tr.state, tr.changes, spaceExit, { affectedRootPrefixes });
    return changes.empty ? tr : [tr, { changes, sequential: true }];
  });
}
