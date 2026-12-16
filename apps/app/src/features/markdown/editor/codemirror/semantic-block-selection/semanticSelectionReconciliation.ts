import { ensureSyntaxTree, foldEffect, unfoldEffect } from '@codemirror/language';
import { EditorSelection, Transaction, type TransactionSpec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { externalSync, externalSyncAmbiguousRange } from '../externalMarkdownSync';
import { planStructuralNormalization } from '../block-ownership/structuralNormalization';
import { inSemanticBlockMode, nearestSemanticTextEdge, safeTextPosition, setSemanticBlockMode } from './semanticBlockMode';
import { sourceAncestorMarkers, sourceUnitsAdjacent } from '../block-ownership/sourceBlockPartition';
import { semanticHistoryProof } from './semanticHistoryIntent';
import { intersectsSemanticFold, logicalSemanticBlocks, selectedSemanticBlocks, type SemanticBlockRange, type SelectionProjection } from './semanticBlockRanges';

/** Only trusted external source sync and effects-only fold commands
 * reconcile surviving identity. Other document edits must still pass
 * their existing explicit admission owner; a fold plus an explicit
 * caret move is a deliberate ownership transfer, not reconciliation. */
function isReconciliation(tr: Transaction): boolean {
  return (tr.docChanged && tr.annotation(externalSync) === true) ||
    (!tr.docChanged && tr.selection === undefined &&
      tr.effects.some(effect => effect.is(foldEffect) || effect.is(unfoldEffect)));
}

function mappedUnchangedMember(tr: Transaction, unit: SemanticBlockRange,
  next: readonly SemanticBlockRange[], projection: SelectionProjection, wholeFolds: boolean): SemanticBlockRange | undefined {
  const ambiguous = tr.annotation(externalSyncAmbiguousRange);
  if (ambiguous && unit.from <= ambiguous.to && unit.to >= ambiguous.from) return;
  let touched = false;
  tr.changes.iterChangedRanges((from, to) => {
    // A blank unit has no bytes of its own. Require the surrounding
    // line boundary to remain intact as well as the mapped position.
    if (unit.from === unit.to) {
      if (from <= unit.from && to >= unit.from) touched = true;
      else if (from < to && from < unit.from + 1 && to > unit.from - 1) touched = true;
    } else if (from === to ? from > unit.from && from < unit.to :
      from < unit.to && to > unit.from) touched = true;
  });
  if (touched) return;
  const from = tr.changes.mapPos(unit.from, 1), to = tr.changes.mapPos(unit.to, -1);
  if (to < from) return;
  const member = next.find(candidate => candidate.from === from && candidate.to === to &&
    candidate.kind === unit.kind);
  if (!member || (!wholeFolds && intersectsSemanticFold(tr.state, from, to)) ||
      tr.startState.sliceDoc(unit.from, unit.to) !== tr.state.sliceDoc(from, to)) return;
  if (projection === 'hierarchical') {
    // Equal child bytes are insufficient if a changed marker reparents
    // them. Prove each actual enclosing marker, not the parent's full
    // subtree (another child may legitimately have changed).
    const before = sourceAncestorMarkers(tr.startState, unit);
    const after = sourceAncestorMarkers(tr.state, member);
    if (!before || !after || before.length !== after.length ||
        before.some((marker, i) => {
          const nextMarker = after[i]!;
          return marker.kind !== nextMarker.kind ||
            (ambiguous && marker.from <= ambiguous.to && marker.to >= ambiguous.from) ||
            tr.changes.mapPos(marker.from, 1) !== nextMarker.from ||
            tr.changes.mapPos(marker.to, -1) !== nextMarker.to ||
            marker.source !== nextMarker.source;
        })) return;
  }
  return member;
}

interface Survivor {
  readonly old: SemanticBlockRange;
  readonly next: SemanticBlockRange;
  readonly rangeIndex: number;
}

/** Build exact contiguous runs of surviving units in the new canonical
 * partition. Inserted or newly visible units are never implicitly added.
 * Preserve range direction; if old ranges become adjacent after sync,
 * the run containing the surviving main head takes precedence. */
export function survivingSelection(tr: Transaction, old: readonly SemanticBlockRange[],
  next: readonly SemanticBlockRange[], projection: SelectionProjection = 'hierarchical', wholeFolds = true): EditorSelection | null {
  const previous = tr.startState.selection;
  // A passive fold command must never promote a previously expanded
  // selection into a whole collapsed group. Preserve ordinary visible
  // survivors exactly as before. If the selection already owned native
  // folds, require the recorded whole-fold membership to survive.
  wholeFolds = wholeFolds && previous.ranges.some(range =>
    intersectsSemanticFold(tr.startState, range.from, range.to));
  const survivors: Survivor[] = [];
  const used = new Set<SemanticBlockRange>();
  for (const unit of old) {
    const member = mappedUnchangedMember(tr, unit, next, projection, wholeFolds);
    if (!member || used.has(member)) continue;
    const rangeIndex = previous.ranges.findIndex(range => unit.from >= range.from && unit.to <= range.to);
    if (rangeIndex < 0) continue;
    survivors.push({ old: unit, next: member, rangeIndex });
    used.add(member);
  }
  if (!survivors.length) return null;
  const main = previous.main;
  const distance = (unit: SemanticBlockRange) => Math.min(Math.abs(unit.from - main.head), Math.abs(unit.to - main.head));
  const mainSurvivor = [...survivors].sort((a, b) =>
    Number(b.rangeIndex === previous.mainIndex) - Number(a.rangeIndex === previous.mainIndex) ||
    distance(a.old) - distance(b.old) || a.old.from - b.old.from)[0]!;
  // Walk only proven surviving occurrences. A preorder of all scopes
  // contains descendants between siblings; those are not independent
  // selected members when their ancestor already owns them. Physical
  // adjacency (including proven gaps), not projection index adjacency,
  // decides whether their native ranges may be joined.
  survivors.sort((a, b) => a.next.from - b.next.from);
  const ranges: ReturnType<typeof EditorSelection.range>[] = [];
  let mainIndex = 0;
  for (let i = 0; i < survivors.length;) {
    const first = survivors[i]!.next;
    let last = first;
    const run = [survivors[i++]!];
    while (i < survivors.length && sourceUnitsAdjacent(tr.state, last, survivors[i]!.next) &&
        (wholeFolds || !intersectsSemanticFold(tr.state, first.from, survivors[i]!.next.to))) {
      last = survivors[i]!.next;
      run.push(survivors[i++]!);
    }
    const isMain = run.includes(mainSurvivor);
    const owner = previous.ranges[isMain ? mainSurvivor.rangeIndex : run[0]!.rangeIndex]!;
    if (isMain) mainIndex = ranges.length;
    ranges.push(owner.anchor > owner.head ? EditorSelection.range(last.to, first.from) :
      EditorSelection.range(first.from, last.to));
  }
  const selection = EditorSelection.create(ranges, mainIndex);
  const actual = selectedSemanticBlocks(tr.state, selection, projection, wholeFolds);
  const expected = survivors.map(survivor => survivor.next);
  if (actual?.length !== expected.length || !actual.every((unit, index) => unit === expected[index])) return null;
  if (wholeFolds) {
    // Reuse the existing exact native fold evidence, mapped through
    // the actual sync changes. Never expand a passive selection to
    // include new hidden bytes or reselect exposed members on unfold.
    const before = semanticHistoryProof(tr.startState, previous, projection, true);
    const after = semanticHistoryProof(tr.state, selection, projection, true);
    if (!before || !after) return null;
    const oldFolds = before.flatMap(member => member.folds ?? []);
    const newFolds = after.flatMap(member => member.folds ?? []);
    if (oldFolds.length !== newFolds.length || oldFolds.some((fold, i) =>
      tr.changes.mapPos(fold.from, 1) !== newFolds[i]!.from ||
      tr.changes.mapPos(fold.to, -1) !== newFolds[i]!.to)) return null;
  }
  return selection;
}


/** Incoming normalization is an ordinary undoable edit, not trusted
 * external sync. Admit only the exact approved source plan, outside
 * folds, and only if EVERY selected occurrence survives unchanged.
 * Unlike external sync, this optional edit may be refused altogether.
 * Undefined means a validated native (non-semantic) transaction. */
export function selectionAfterIncomingNormalization(tr: Transaction): EditorSelection | null | undefined {
  const old = tr.startState;
  if (old.readOnly || !tr.docChanged) return null;
  const expected = planStructuralNormalization(old, null);
  if (expected.empty || JSON.stringify(expected.toJSON()) !== JSON.stringify(tr.changes.toJSON())) return null;
  let folded = false;
  tr.changes.iterChangedRanges((from, to) => {
    if (intersectsSemanticFold(old, from, to)) folded = true;
  });
  if (folded) return null;
  if (!inSemanticBlockMode(old)) return undefined;
  const selected = selectedSemanticBlocks(old);
  const next = ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ? logicalSemanticBlocks(tr.state) : null;
  if (!selected || !next) return null;
  const selection = survivingSelection(tr, selected, next);
  if (!selection || selectedSemanticBlocks(tr.state, selection)?.length !== selected.length) return null;
  return selection;
}

/** Host sync must not be refused merely because selection identity is
 * unprovable. Drop ambiguous/hidden members and use an ordinary safe
 * caret if no members remain. No extra history or scroll request. */
export function reconcileSemanticSelection(tr: Transaction): TransactionSpec | undefined {
  if (!isReconciliation(tr) || !inSemanticBlockMode(tr.startState)) return;
  const old = selectedSemanticBlocks(tr.startState);
  const next = ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ? logicalSemanticBlocks(tr.state) : null;
  const selection = old && next ? survivingSelection(tr, old, next) : null;
  if (selection) return {
    selection, effects: setSemanticBlockMode.of(true),
    annotations: Transaction.addToHistory.of(false), sequential: true,
  };
  const head = tr.changes.mapPos(tr.startState.selection.main.head,
    tr.startState.selection.main.anchor <= tr.startState.selection.main.head ? 1 : -1);
  const position = nearestSemanticTextEdge(tr.state, head);
  return {
    selection: EditorSelection.cursor(position ?? head),
    effects: setSemanticBlockMode.of(false), annotations: Transaction.addToHistory.of(false), sequential: true,
  };
}

/** If a reconciliation leaves an atom-only or fully folded document
 * with no real text edge, park focus instead of allowing a hidden caret
 * to become a typing target. Never restore/steal a newer focus owner. */
export const semanticReconciliationFocus = EditorView.updateListener.of(update => {
  if (!update.transactions.some(tr => isReconciliation(tr) && inSemanticBlockMode(tr.startState)) ||
      inSemanticBlockMode(update.state) || !update.state.selection.main.empty ||
      safeTextPosition(update.state, update.state.selection.main.head)) return;
  const { view, state } = update;
  queueMicrotask(() => {
    if (view.dom.isConnected && view.state === state && view.root.activeElement === view.contentDOM &&
        !safeTextPosition(state, state.selection.main.head)) view.contentDOM.blur();
  });
});
