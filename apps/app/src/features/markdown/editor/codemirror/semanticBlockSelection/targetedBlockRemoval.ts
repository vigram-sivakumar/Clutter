import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, Transaction, type EditorState, type StateEffect } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { planLogicalBlockSequence } from '../blockOwnership/logicalBlockSequence';
import { planTerminalEditableLine } from '../blockOwnership/terminalEditableLine';
import { isSafeDeletionCaret, planSemanticDeletionLanding } from './semanticDeletionLanding';
import { dispatchEditorTransaction } from '../editorTransactionAdmission';
import { captureImageUiRelocations } from '../image/occurrenceRelocation';
import { relocateImageUiState, validImageUiRelocations } from '../image/imageUiState';
import { inSemanticBlockMode, safeTextPosition, setSemanticBlockMode } from './semanticBlockMode';
import { semanticSelectionTransition } from './semanticHistoryIntent';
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
  const changes = state.changes(plan.change);
  const preferred = Math.min(plan.change.from, plan.expected.length);
  const terminal = ranges.length ? planTerminalEditableLine(state, changes) : null;
  const landing = ranges.length ? null : planSemanticDeletionLanding(state, changes, preferred);
  if (ranges.length ? !terminal : !landing) return null;
  const finalChanges = terminal?.changes ?? landing!.changes;
  const addedTrailingLine = terminal?.addedTrailingLine ?? landing!.addedTrailingLine;
  const selection = ranges.length ? EditorSelection.create(ranges, mainIndex) :
    EditorSelection.single(landing!.caret);
  const relocations = plan.placements.flatMap(place =>
    place.original.from < plan.change!.to && place.original.to > plan.change!.from
      ? captureImageUiRelocations(state, place.original, place.from) : []);
  const tr = state.update({
    changes: finalChanges, selection, userEvent: 'delete.semanticBlock.target',
    annotations: isolateHistory.of('full'), scrollIntoView: false,
    effects: [...effects, setSemanticBlockMode.of(ranges.length > 0),
      ...(relocations.length ? [relocateImageUiState.of(relocations)] : [])],
  });
  if (!tr.docChanged || !tr.newDoc.eq(finalChanges.apply(state.doc)) ||
      !ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
      tr.annotation(Transaction.addToHistory) === false ||
      tr.annotation(isolateHistory) !== 'full' || tr.scrollIntoView ||
      effects.some(effect => !tr.effects.includes(effect)) ||
      (relocations.length && validImageUiRelocations(tr).length !== relocations.length)) return null;
  const next = sourceBoundaryRoles(tr.state)?.editable;
  if (!next || next.length !== desired.length + Number(addedTrailingLine) || next.some((unit, i) => {
    if (i === desired.length) return unit.kind !== 'BlankLine' || unit.from !== tr.newDoc.length || unit.to !== unit.from;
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
      !isSafeDeletionCaret(tr.state, tr.newSelection.main.head)) return null;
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
