import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, Transaction, type EditorState, type StateEffect } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { planLogicalBlockSequence } from '../blockOwnership/logicalBlockSequence';
import { dispatchEditorTransaction } from '../editorTransactionAdmission';
import { captureImageUiRelocations } from '../image/occurrenceRelocation';
import { relocateImageUiState, validImageUiRelocations } from '../image/imageUiState';
import { inSemanticBlockMode, safeTextPosition, setSemanticBlockMode } from './semanticBlockMode';
import { semanticSelectionTransition } from './semanticBlockHistory';
import { intersectsSemanticFold, selectedSemanticBlocks } from './semanticBlockRanges';
import { blockOwnsMutationSource, type OwnedBlockSource } from './ownedBlockMutation';

/** Targeted widget/menu deletion is NOT Delete/Cut of the whole
 * selection. Recompose the existing logical sequence minus exactly
 * the proven atomic target, preserve all intentional blank units and
 * rebuild only the surviving selection runs. */
export function planTargetedBlockRemoval(state: EditorState, source: OwnedBlockSource,
  kind: 'Image' | 'Embed' | 'Table' | 'FencedCode', effects: readonly StateEffect<unknown>[] = []): Transaction | null {
  if (state.readOnly || !inSemanticBlockMode(state) ||
      !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const roles = sourceBoundaryRoles(state), selected = selectedSemanticBlocks(state);
  const target = roles?.editable.find(unit => unit.kind === kind && blockOwnsMutationSource(state, unit, source, 'atomic'));
  if (!roles || !selected || !target || intersectsSemanticFold(state, target.from, target.to)) return null;
  const remaining = roles.editable.filter(unit => unit !== target);
  const plan = planLogicalBlockSequence(state, remaining);
  if (!plan?.change || intersectsSemanticFold(state, plan.change.from, plan.change.to)) return null;
  // The entirely empty document has no source-backed blank unit.
  const desired = !plan.expected.length && remaining.length === 1 && remaining[0]!.kind === 'BlankLine' ? [] : remaining;
  const survivors = new Set(selected.filter(unit => unit !== target && desired.includes(unit)));
  const oldMain = state.selection.main;
  const mainMember = [...survivors].sort((a, b) =>
    Math.min(Math.abs(a.from - oldMain.head), Math.abs(a.to - oldMain.head)) -
    Math.min(Math.abs(b.from - oldMain.head), Math.abs(b.to - oldMain.head)) || a.from - b.from)[0];
  const ranges: ReturnType<typeof EditorSelection.range>[] = [];
  let mainIndex = 0;
  for (let i = 0; i < desired.length;) {
    if (!survivors.has(desired[i]!)) { i++; continue; }
    const first = i;
    while (i < desired.length && survivors.has(desired[i]!)) i++;
    const run = desired.slice(first, i);
    const isMain = mainMember !== undefined && run.includes(mainMember);
    const owner = isMain && run.some(unit => unit.from >= oldMain.from && unit.to <= oldMain.to) ? oldMain :
      state.selection.ranges.find(range => run.some(unit => unit.from >= range.from && unit.to <= range.to));
    if (isMain) mainIndex = ranges.length;
    const from = plan.placements[first]!.from, to = plan.placements[i - 1]!.to;
    ranges.push(owner && owner.anchor > owner.head ? EditorSelection.range(to, from) : EditorSelection.range(from, to));
  }
  // No surviving selected units: use the nearest surviving safe text
  // edge, or the existing neutral caret convention for atom-only notes.
  const edges = desired.flatMap((unit, i) => {
    const place = plan.placements[i]!;
    return [{ old: unit.from, pos: place.from }, { old: unit.to, pos: place.to }];
  }).filter(edge => safeTextPosition(state, edge.old) && !intersectsSemanticFold(state, edge.old, edge.old));
  edges.sort((a, b) => Math.abs(a.old - target.from) - Math.abs(b.old - target.from));
  const selection = ranges.length ? EditorSelection.create(ranges, mainIndex) :
    EditorSelection.single(edges[0]?.pos ?? Math.min(plan.change.from, plan.expected.length));
  const relocations = plan.placements.flatMap(place =>
    place.original.from < plan.change!.to && place.original.to > plan.change!.from
      ? captureImageUiRelocations(state, place.original, place.from) : []);
  const tr = state.update({
    changes: plan.change, selection, userEvent: 'delete.semanticBlock.target',
    annotations: isolateHistory.of('full'), scrollIntoView: false,
    effects: [...effects, setSemanticBlockMode.of(ranges.length > 0),
      ...(relocations.length ? [relocateImageUiState.of(relocations)] : [])],
  });
  if (!tr.docChanged || tr.newDoc.toString() !== plan.expected ||
      !ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
      tr.annotation(Transaction.addToHistory) === false ||
      tr.annotation(isolateHistory) !== 'full' || tr.scrollIntoView ||
      effects.some(effect => !tr.effects.includes(effect)) ||
      (relocations.length && validImageUiRelocations(tr).length !== relocations.length)) return null;
  const next = sourceBoundaryRoles(tr.state)?.editable;
  if (!next || next.length !== desired.length || next.some((unit, i) => {
    const old = desired[i]!, place = plan.placements[i]!;
    return unit.kind !== old.kind || unit.from !== place.from || unit.to !== place.to ||
      tr.state.sliceDoc(unit.from, unit.to) !== state.sliceDoc(old.from, old.to);
  })) return null;
  const transition = tr.effects.find(effect => effect.is(semanticSelectionTransition));
  if (!transition?.is(semanticSelectionTransition) || !transition.value.before?.eq(state.selection)) return null;
  if (ranges.length) {
    const actual = selectedSemanticBlocks(tr.state);
    const expected = next.filter((_unit, i) => survivors.has(desired[i]!));
    if (!inSemanticBlockMode(tr.state) || !tr.newSelection.eq(selection) ||
        !transition.value.after?.eq(selection) || !actual || actual.length !== expected.length ||
        actual.some((unit, i) => unit !== expected[i])) return null;
  } else if (inSemanticBlockMode(tr.state) || transition.value.after !== null ||
      tr.newSelection.ranges.length !== 1 || !tr.newSelection.main.empty ||
      (edges.length > 0 && !safeTextPosition(tr.state, tr.newSelection.main.head))) return null;
  return tr;
}

export function commitTargetedBlockRemoval(view: EditorView, source: OwnedBlockSource,
  kind: 'Image' | 'Embed' | 'Table' | 'FencedCode'): boolean {
  const tr = planTargetedBlockRemoval(view.state, source, kind);
  if (!tr || !dispatchEditorTransaction(view, tr)) return false;
  if (!inSemanticBlockMode(view.state) && view.hasFocus &&
      !safeTextPosition(view.state, view.state.selection.main.head)) view.contentDOM.blur();
  return true;
}
