import { history, undo, redo, undoDepth, isolateHistory } from '@codemirror/commands';
import { codeFolding, ensureSyntaxTree, foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language';
import { getFoldRange } from '../fold/foldSemantics';
import { EditorSelection, EditorState, StateEffect } from '@codemirror/state';
import { ownedBlockMutation, selectionAfterOwnedBlockMutation, type OwnedBlockMutationIntent } from './ownedBlockMutation';
import { resolveSelectionLifecycle, selectionLifecycleDecision, unclaimedMutationPolicy } from './semanticSelectionLifecycle';
import { describe, expect, it } from 'vitest';
import { markdownLanguageExtension } from '../markdownLanguage';
import {
  allSemanticSelection, inSemanticBlockMode, nextSemanticSelection,
  semanticBlockMode, setSemanticBlockMode,
} from './semanticBlockMode';
import { contiguousMemberRuns, logicalSemanticBlocks, semanticBlocks, semanticBlockSpan, selectedSemanticBlocks, selectionForBlocks, planSemanticNavigation } from './semanticBlockRanges';
import { planBoundaryBlankRemoval, planSelectedBlockSequence, planSelectedHierarchyEdit, planSelectedHierarchyTransaction, planSemanticBlockOperation, preservesFoldsAfterReplacement, preservesRetainedFolds, preservesUnselectedBlocks } from './semanticBlockOperations';
import { semanticHistoryProof, matchesSemanticHistoryProof, semanticSelectionTransition, semanticReplayIntent } from './semanticHistoryIntent';
import { survivingSelection } from './semanticSelectionReconciliation';
import { externalSync } from '../externalMarkdownSync';
import { selectionAfterIndentation } from '../indent/markdownIndentAdmission';
import { sourceBlockScopes, sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { provesNestedLogicalSequence } from '../blockOwnership/logicalBlockSequence';
import { orderedListStructuralNormalization, planSequenceOrderedListNormalization } from '../list/orderedListStructuralNormalization';
import { affectsTerminalOwner, planTerminalEditableLine, requiredTerminalEditableLine } from '../blockOwnership/terminalEditableLine';

function parsed(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdownLanguageExtension({ emojiLists: true }), EditorState.allowMultipleSelections.of(true), semanticBlockMode],
  });
  expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
  return state;
}

function select(state: EditorState, anchor: number, head = anchor) {
  const selection = semanticBlockSpan(state, anchor, head);
  expect(selection).not.toBeNull();
  return state.update({ selection: selection!, effects: setSemanticBlockMode.of(true) }).state;
}

describe('semantic block mode and operation contracts (portable candidate)', () => {
  it('splits compact standalone media and emoji list items using the shared grammar', () => {
    const state = parsed('Before\n![[A]]\n![[B]]\nAfter\n\n🍎 Apple\n🍊 Orange');
    expect(semanticBlocks(state)?.map(b => state.sliceDoc(b.from, b.to))).toEqual([
      'Before', '![[A]]', '![[B]]', 'After', '', '🍎 Apple', '🍊 Orange',
    ]);
  });

  it('does not infer block intent from an ordinary whole-paragraph selection', () => {
    const state = parsed('First\n\nSecond');
    const ordinary = state.update({ selection: { anchor: 0, head: 5 } }).state;
    expect(inSemanticBlockMode(ordinary)).toBe(false);
    expect(planSemanticBlockOperation(ordinary, 'delete')).toBeNull();
  });

  it('extends, shrinks and reverses around a stable block anchor', () => {
    const state = parsed('A\n\nB\n\nC');
    let active = select(state, 3);
    const extend = (direction: -1 | 1) => {
      const selection = nextSemanticSelection(active, direction, true);
      expect(selection).not.toBeNull();
      active = active.update({ selection: selection!, effects: setSemanticBlockMode.of(true) }).state;
    };
    extend(1);
    expect(active.selection.main.from).toBe(3);
    expect(active.selection.main.to).toBe(5);
    extend(-1);
    expect(active.selection.main.from).toBe(3);
    expect(active.selection.main.to).toBe(4);
    extend(-1);
    expect(active.selection.main.anchor).toBe(4);
    expect(active.selection.main.head).toBe(2);
    expect(allSemanticSelection(active)?.main.to).toBe(7);
  });

  it('clears intent on an unrelated selection or document revision', () => {
    const active = select(parsed('One\n\nTwo'), 1);
    expect(inSemanticBlockMode(active)).toBe(true);
    expect(inSemanticBlockMode(active.update({ selection: { anchor: 0 } }).state)).toBe(false);
    expect(inSemanticBlockMode(active.update({ changes: { from: 0, insert: 'x' } }).state)).toBe(false);
  });

  it('duplicates and removes one complete source unit without joining neighbors', () => {
    const active = select(parsed('One\n\nTwo\n\nThree'), 6);
    const duplicate = planSemanticBlockOperation(active, 'duplicate');
    expect(duplicate?.newDoc.toString()).toBe('One\n\nTwo\nTwo\n\nThree');
    expect(duplicate && inSemanticBlockMode(duplicate.state)).toBe(true);
    expect(duplicate?.state.selection.main.from).toBe(9);
    expect(duplicate?.state.selection.main.to).toBe(12);
    const deletion = planSemanticBlockOperation(active, 'delete');
    expect(deletion?.newDoc.toString()).toBe('One\n\n\nThree');
  });

  it('edits independent physical prose blocks without absorbing neighbouring lines', () => {
    const active = select(parsed('One\nTwo\nThree'), 4);
    const duplicate = planSemanticBlockOperation(active, 'duplicate');
    expect(duplicate?.newDoc.toString()).toBe('One\nTwo\nTwo\nThree');
    expect(duplicate && selectedSemanticBlocks(duplicate.state)?.map(b => duplicate.state.sliceDoc(b.from, b.to))).toEqual(['Two']);
    expect(planSemanticBlockOperation(active, 'delete')?.newDoc.toString()).toBe('One\nThree');
  });

  it('leaves detached prose intact when deleting its former parser list owner', () => {
    const active = select(parsed('- Parent\nDetached\nLast'), 2);
    expect(planSemanticBlockOperation(active, 'delete')?.newDoc.toString()).toBe('Detached\nLast');
  });

  it('adds only a necessary Markdown separator to duplicate a table', () => {
    const table = '| A | B |\n| --- | --- |\n| x | y |';
    const duplicate = planSemanticBlockOperation(select(parsed(table), 0), 'duplicate');
    expect(duplicate?.newDoc.toString()).toBe(table + '\n\n' + table + '\n');
    expect(duplicate && selectedSemanticBlocks(duplicate.state)?.map(unit => unit.kind)).toEqual(['Table']);
  });

  it('declines duplication of an unclosed fence that absorbs the proposed copy', () => {
    const active = select(parsed('```js\nconst a = 1'), 6);
    expect(planSemanticBlockOperation(active, 'duplicate')).toBeNull();
  });
});

describe('whole-fold root operations through the shared sequence transaction', () => {
  function folded(doc: string, lines: readonly number[]) {
    let state = EditorState.create({ doc, extensions: [markdownLanguageExtension({ emojiLists: true }),
      EditorState.allowMultipleSelections.of(true), codeFolding(), history(), semanticBlockMode,
      orderedListStructuralNormalization()] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    for (const line of lines) {
      const fold = getFoldRange(state, state.doc.line(line));
      expect(fold).not.toBeNull();
      state = state.update({ effects: foldEffect.of(fold!) }).state;
    }
    return state;
  }
  function command(state: EditorState, operation: 'delete' | 'duplicate', selection: EditorSelection) {
    const active = state.update({ selection, effects: setSemanticBlockMode.of(true) }).state;
    return planSemanticBlockOperation(active, operation);
  }
  it('distinguishes retaining a selected fold from replacing it', () => {
    const doc = '# Section\nHidden\n# Next\nVisible';
    const state = folded(doc, [1]);
    const selection = semanticBlockSpan(state, 0, 0)!;
    const active = state.update({ selection, effects: setSemanticBlockMode.of(true) }).state;
    const append = active.update({ changes: { from: doc.length, insert: '\nAfter' },
      selection: EditorSelection.cursor(doc.length + 6), filter: false });
    expect(preservesRetainedFolds(append)).toBe(true);
    expect(preservesFoldsAfterReplacement(append, selection)).toBe(false);
    const fold = getFoldRange(active, active.doc.line(1))!;
    const unfold = active.update({ changes: { from: doc.length, insert: '\nAfter' },
      effects: unfoldEffect.of(fold), filter: false });
    expect(preservesRetainedFolds(unfold)).toBe(false);
    const replace = active.update({ changes: { from: selection.main.from, to: selection.main.to, insert: 'New' },
      selection: EditorSelection.cursor(3), filter: false });
    expect(preservesRetainedFolds(replace)).toBe(false);
    expect(preservesFoldsAfterReplacement(replace, selection)).toBe(true);
  });

  it('removes a complete collapsed section while retaining an unrelated collapsed occurrence', () => {
    const doc = '# Remove\nHidden\n# Keep\nRetained\n# Next\nVisible';
    const state = folded(doc, [1, 3]);
    const selection = semanticBlockSpan(state, 0, 0, 'root', true)!;
    const tr = command(state, 'delete', selection);
    expect(tr).not.toBeNull();
    expect(tr?.newDoc.toString()).toBe('# Keep\nRetained\n# Next\nVisible');
    expect(tr?.newSelection.main.empty).toBe(true);
    expect(foldedRanges(tr!.state).size).toBe(1);
    const kept = getFoldRange(tr!.state, tr!.state.doc.line(1))!;
    let actual: { from: number; to: number } | null = null;
    foldedRanges(tr!.state).between(0, tr!.state.doc.length, (from, to) => { actual = { from, to }; });
    expect(actual).toEqual(kept);
    expect(undoDepth(tr!.state)).toBe(1);
    expect(inSemanticBlockMode(state)).toBe(false); // the proposal does not dispatch
  });

  it('deletes a complete collapsed fence, not only its visible opening line', () => {
    const doc = 'Before\n```js\nconst a = 1;\n```\nAfter';
    const state = folded(doc, [2]);
    const selection = semanticBlockSpan(state, state.doc.line(2).from, state.doc.line(2).from, 'root', true)!;
    const tr = command(state, 'delete', selection);
    expect(tr?.newDoc.toString()).toBe('Before\nAfter');
    expect(foldedRanges(tr!.state).size).toBe(0);
    expect(undoDepth(tr!.state)).toBe(1);
  });

  it('refuses partial folded source and a proposed edit that silently unfolds an unselected section', () => {
    const doc = '# Keep\nHidden\n# Remove\nRemove body\n# Next';
    const state = folded(doc, [1, 3]);
    const partial = EditorSelection.single(state.doc.line(3).from, state.doc.line(3).to);
    expect(command(state, 'delete', partial)).toBeNull();
    const selection = semanticBlockSpan(state, state.doc.line(3).from, state.doc.line(3).from, 'root', true)!;
    const bad = state.update({ changes: { from: 0, to: state.doc.line(2).to + 1 },
      userEvent: 'delete.semanticBlock' });
    expect(preservesFoldsAfterReplacement(bad, selection)).toBe(false);
    const fold = getFoldRange(state, state.doc.line(3))!;
    const onlyUnfold = state.update({ effects: unfoldEffect.of(fold) });
    expect(preservesFoldsAfterReplacement(onlyUnfold, selection)).toBe(false);
    const opening = state.doc.line(3);
    const markerOnly = state.update({ changes: { from: opening.from, to: opening.to },
      userEvent: 'delete.semanticBlock' });
    expect(preservesFoldsAfterReplacement(markerOnly, selection)).toBe(false);
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(2);
  });

  it('refuses deleting a section boundary if an unselected heading fold would acquire unrelated source', () => {
    const doc = '# Keep\nHidden\n# Boundary\nNew body\n# Next';
    const state = folded(doc, [1]);
    const selection = semanticBlockSpan(state, state.doc.line(3).from, state.doc.line(3).from, 'root', true)!;
    expect(command(state, 'delete', selection)).toBeNull();
    expect(foldedRanges(state).size).toBe(1);
  });

  it('admits folded replacement only with complete source consumption and unchanged unrelated native folds', () => {
    const doc = '# Keep\nHidden\n# Old\nBody\n# Next\nVisible';
    const initial = folded(doc, [1, 3]);
    const selection = semanticBlockSpan(initial, initial.doc.line(3).from, initial.doc.line(3).from, 'root', true);
    expect(selection).not.toBeNull();
    const state = initial.update({ selection: selection! }).state;
    expect(foldedRanges(state).size).toBe(2);
    const kept = getFoldRange(state, state.doc.line(1))!;
    const replaced = getFoldRange(state, state.doc.line(3))!;
    const changes = { from: selection!.main.from, to: selection!.main.to, insert: '# New\nText' };
    const tr = state.update({ changes, selection: EditorSelection.cursor(changes.from),
      effects: unfoldEffect.of(replaced), userEvent: 'input.paste' });
    expect(tr.newDoc.toString()).toBe('# Keep\nHidden\n# New\nText\n# Next\nVisible');
    expect(foldedRanges(tr.state).size).toBe(1);
    expect(preservesUnselectedBlocks(tr, 'root', true)).toBe(true);
    expect(preservesUnselectedBlocks(tr, 'root', false)).toBe(false);
    expect(preservesUnselectedBlocks(tr)).toBe(true);

    // The same final Markdown with different native presentation is
    // insufficient: do not unfold an unrelated occurrence or import
    // a new collapse from the clipboard.
    const unfolded = state.update({ changes, selection: EditorSelection.cursor(changes.from),
      effects: [unfoldEffect.of(replaced), unfoldEffect.of(kept)], userEvent: 'input.paste' });
    expect(unfolded.newDoc.eq(tr.newDoc)).toBe(true);
    expect(preservesUnselectedBlocks(unfolded, 'root', true)).toBe(false);
    const newlyFolded = state.update({ changes, selection: EditorSelection.cursor(changes.from),
      effects: [unfoldEffect.of(replaced), foldEffect.of(replaced)], userEvent: 'input.paste' });
    expect(newlyFolded.newDoc.eq(tr.newDoc)).toBe(true);
    expect(preservesUnselectedBlocks(newlyFolded, 'root', true)).toBe(false);

    const opening = state.doc.line(3);
    const partial = state.update({ changes: { from: opening.from, to: opening.to, insert: '# New' },
      userEvent: 'input.paste' });
    expect(preservesUnselectedBlocks(partial, 'root', true)).toBe(false);
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(2);
  });

  it('replays semantic fold intent only against exact retained native collapse coverage', () => {
    const doc = '# Section\nBody\n## Child\nHidden\n# Next\nVisible';
    const state = folded(doc, [3, 1]);
    const selection = semanticBlockSpan(state, 0, 0, 'root', true);
    expect(selection).not.toBeNull();
    const reverse = EditorSelection.single(selection!.main.to, selection!.main.from);
    const proof = semanticHistoryProof(state, reverse, 'root', true);
    expect(proof?.flatMap(member => member.folds ?? [])).toEqual([
      getFoldRange(state, state.doc.line(1)), getFoldRange(state, state.doc.line(3)),
    ]);
    expect(semanticHistoryProof(state, reverse, 'root', false)).toBeUndefined();
    expect(semanticHistoryProof(state, reverse)).toEqual(proof);
    expect(semanticHistoryProof(state, EditorSelection.single(0, state.doc.line(1).to), 'root', true)).toBeUndefined();

    const record = semanticSelectionTransition.of({ before: null, after: reverse, afterProof: proof });
    const replay = (source: EditorState) => source.update({ selection: reverse, effects: record,
      userEvent: 'undo', filter: false });
    const exact = replay(state);
    expect(semanticReplayIntent(exact, 'root', true)).toEqual({ kind: 'semantic', selection: reverse });
    expect(resolveSelectionLifecycle(false, exact, 'root', true)).toBe(true);
    expect(resolveSelectionLifecycle(false, exact, 'root', false)).toBe(false);
    expect(resolveSelectionLifecycle(false, exact)).toBe(true);
    expect(inSemanticBlockMode(exact.state)).toBe(true);
    expect(foldedRanges(exact.state).size).toBe(2);
    const lost = state.update({ effects: unfoldEffect.of(getFoldRange(state, state.doc.line(3))!) }).state;
    expect(lost.doc.eq(state.doc)).toBe(true);
    const invalid = replay(lost);
    expect(semanticReplayIntent(invalid, 'root', true).kind).toBe('invalid');
    expect(resolveSelectionLifecycle(false, invalid, 'root', true)).toBe(false);
    expect(foldedRanges(invalid.state).size).toBe(1);
    // A newly collapsed range also changes the recorded selection meaning.
    const expanded = state.update({ effects: [unfoldEffect.of(getFoldRange(state, state.doc.line(1))!),
      unfoldEffect.of(getFoldRange(state, state.doc.line(3))!)] }).state;
    const ordinaryProof = semanticHistoryProof(expanded, reverse, 'root', true);
    expect(ordinaryProof?.length).toBe(proof?.length);
    expect(matchesSemanticHistoryProof(state, reverse, ordinaryProof, 'root', true)).toBe(false);
    expect(matchesSemanticHistoryProof(expanded, reverse, proof, 'root', true)).toBe(false);
  });

  it('uses native undo and redo for complete folded deletion without synthesizing lost collapse state', () => {
    const doc = '# Remove\nHidden\n# Keep\nRetained\n# Next\nVisible';
    let state = folded(doc, [1, 3]);
    const selection = semanticBlockSpan(state, 0, 0, 'root', true)!;
    const proof = semanticHistoryProof(state, selection, 'root', true);
    expect(proof?.length).toBeGreaterThan(0);
    const deletion = command(state, 'delete', selection);
    expect(deletion).not.toBeNull();
    state = deletion!.state;
    expect(undoDepth(state)).toBe(1);
    expect(undo({ state, dispatch: tr => { state = tr.state; } })).toBe(true);
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(1);
    expect(matchesSemanticHistoryProof(state, selection, proof, 'root', true)).toBe(false);
    // This grammar-only fixture does not install the history capture
    // extension. Exercise its exact recorded side against real replay;
    // the mounted editor tests cover the live history owner.
    const replay = state.update({ selection, userEvent: 'undo', filter: false,
      effects: semanticSelectionTransition.of({ before: null, after: selection, afterProof: proof }) });
    expect(semanticReplayIntent(replay, 'root', true).kind).toBe('invalid');
    expect(resolveSelectionLifecycle(false, replay, 'root', true)).toBe(false);
    expect(foldedRanges(replay.state).size).toBe(1);
    expect(redo({ state, dispatch: tr => { state = tr.state; } })).toBe(true);
    expect(state.doc.toString()).toBe('# Keep\nRetained\n# Next\nVisible');
    expect(undoDepth(state)).toBe(1);
  });

  it('reconciles an unchanged folded selection across authoritative sync without selecting new source', () => {
    const initial = folded('Before\n# Section\nBody\n## Child\nHidden\n# Next\nVisible', [4, 2]);
    const selection = semanticBlockSpan(initial, initial.doc.line(2).from, initial.doc.line(2).from, 'root', true)!;
    const state = initial.update({ selection }).state;
    const old = selectedSemanticBlocks(state, selection, 'root', true)!;
    const sync = state.update({ changes: { from: 0, insert: 'New\n' },
      annotations: externalSync.of(true), filter: false });
    const next = logicalSemanticBlocks(sync.state)!;
    const kept = survivingSelection(sync, old, next, 'root', true);
    expect(kept?.main.from).toBe(selection.main.from + 4);
    expect(kept?.main.to).toBe(selection.main.to + 4);
    expect(foldedRanges(sync.state).size).toBe(2);
    expect(sync.state.sliceDoc(kept!.main.from, kept!.main.to)).toBe(state.sliceDoc(selection.main.from, selection.main.to));
    const lost = state.update({ effects: unfoldEffect.of(getFoldRange(state, state.doc.line(4))!), filter: false });
    expect(survivingSelection(lost, old, logicalSemanticBlocks(lost.state)!, 'root', true)).toBeNull();
    expect(lost.state.doc.eq(state.doc)).toBe(true);
    const modified = state.update({ changes: { from: state.doc.line(3).from, to: state.doc.line(3).to, insert: 'Edit' },
      annotations: externalSync.of(true), filter: false });
    expect(survivingSelection(modified, old, logicalSemanticBlocks(modified.state)!, 'root', true)).toBeNull();
  });

  it('duplicates the exact collapsed heading section and selects only the collapsed copy', () => {
    const section = '# Section\nBody';
    const doc = section + '\n# Next\nVisible';
    const state = folded(doc, [1]);
    const selection = semanticBlockSpan(state, 0, 0, 'root', true)!;
    const tr = command(state, 'duplicate', selection);
    expect(tr).not.toBeNull();
    expect(tr?.newDoc.toString()).toBe(section + '\n' + doc);
    expect(tr?.newSelection.main.from).toBe(section.length + 1);
    expect(tr?.newSelection.main.to).toBe(section.length * 2 + 1);
    expect(selectedSemanticBlocks(tr!.state, tr!.newSelection, 'root', true)
      ?.map(unit => tr!.state.sliceDoc(unit.from, unit.to))).toEqual(['# Section', 'Body']);
    const actual: { from: number; to: number }[] = [];
    foldedRanges(tr!.state).between(0, tr!.state.doc.length, (from, to) => { actual.push({ from, to }); });
    expect(actual).toEqual([getFoldRange(tr!.state, tr!.state.doc.line(1)),
      getFoldRange(tr!.state, tr!.state.doc.line(3))]);
    expect(undoDepth(tr!.state)).toBe(1);
    expect(inSemanticBlockMode(tr!.state)).toBe(true);
  });

  it('duplicates an enclosing section and its nested fold without importing an extra fold', () => {
    const section = '# Section\nBody\n## Child\nHidden';
    const doc = section + '\n# Next\nVisible';
    const state = folded(doc, [3, 1]);
    const selection = semanticBlockSpan(state, 0, 0, 'root', true)!;
    const tr = command(state, 'duplicate', selection);
    expect(tr?.newDoc.toString()).toBe(section + '\n' + doc);
    expect(foldedRanges(tr!.state).size).toBe(4);
    expect(tr?.newSelection.main.from).toBe(section.length + 1);
    const actual: { from: number; to: number }[] = [];
    foldedRanges(tr!.state).between(0, tr!.state.doc.length, (from, to) => { actual.push({ from, to }); });
    // RangeSet iteration is not a global order across overlapping
    // native folds. Compare the exact occurrence set, not iteration order.
    expect(actual.sort((a, b) => a.from - b.from || a.to - b.to))
      .toEqual([1, 3, 5, 7].map(line => getFoldRange(tr!.state, tr!.state.doc.line(line))));
  });

  it('duplicates folded code with the native collapse on both exact occurrences', () => {
    const fence = '```js\nconst a = 1;\n```';
    const state = folded(fence + '\nAfter', [1]);
    const selection = semanticBlockSpan(state, 0, 0, 'root', true)!;
    const tr = command(state, 'duplicate', selection);
    expect(tr).not.toBeNull();
    expect(tr?.newDoc.toString()).toMatch(/^```js\nconst a = 1;\n```\n+```js\nconst a = 1;\n```\n+After$/);
    expect(tr?.state.sliceDoc(tr.newSelection.main.from, tr.newSelection.main.to)).toBe(fence);
    expect(foldedRanges(tr!.state).size).toBe(2);
    expect(undoDepth(tr!.state)).toBe(1);
  });

  it('refuses a copy whose leading prose would expand the original collapsed section', () => {
    const doc = 'Intro\n# Section\nBody\n# Next\nVisible';
    const state = folded(doc, [2]);
    const selection = semanticBlockSpan(state, 0, state.doc.line(2).from, 'root', true)!;
    expect(selection.main.to).toBe(state.doc.line(3).to);
    expect(command(state, 'duplicate', selection)).toBeNull();
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(1);
  });

  it('retains the exact unselected heading fold when duplicating the following section', () => {
    const state = folded('# Keep\nBody\n# Boundary\nAfter', [1]);
    const selection = semanticBlockSpan(state, state.doc.line(3).from, state.doc.line(4).to, 'root', true)!;
    // The copied boundary itself is still a heading, so the preceding
    // fold remains exactly eligible. A normal duplicate must work.
    const tr = command(state, 'duplicate', selection);
    expect(tr?.newDoc.toString()).toBe('# Keep\nBody\n# Boundary\nAfter\n# Boundary\nAfter');
    expect(foldedRanges(tr!.state).size).toBe(1);
  });

  it.each(['delete', 'duplicate'] as const)('admits a complete nested collapsed fence for %s through the bounded command', operation => {
    const fence = '    ~~~js\n    literal\n    ~~~';
    const doc = '- Parent\n\n' + fence + '\n\n    - Sibling\n- Outside';
    const state = folded(doc, [3]);
    const opening = state.doc.line(3).from;
    const selection = semanticBlockSpan(state, opening, opening)!;
    expect(selection).not.toBeNull();
    expect(selectedSemanticBlocks(state, selection)?.map(unit => state.sliceDoc(unit.from, unit.to))).toEqual([fence]);
    const tr = command(state, operation, selection);
    expect(tr).not.toBeNull();
    expect(tr!.newDoc.line(1).text).toBe('- Parent');
    expect(tr!.newDoc.toString().endsWith('    - Sibling\n- Outside')).toBe(true);
    expect(tr!.newDoc.toString().split(fence).length - 1).toBe(operation === 'duplicate' ? 2 : 0);
    expect(foldedRanges(tr!.state).size).toBe(operation === 'duplicate' ? 2 : 0);
    expect(inSemanticBlockMode(tr!.state)).toBe(operation === 'duplicate');
    if (operation === 'duplicate') {
      const selected = selectedSemanticBlocks(tr!.state)!;
      expect(selected.map(unit => tr!.state.sliceDoc(unit.from, unit.to))).toEqual([fence]);
      expect(selected[0]!.from).toBeGreaterThan(opening);
    }
    expect(undoDepth(tr!.state)).toBe(1);
    expect(state.doc.toString()).toBe(doc);
  });

  it.each([
    ['# Section\nBody\n# Outside', 1],
    ['- Parent\n\n    ~~~js\n    literal\n    ~~~\n\n    - Sibling\n- Outside', 3],
  ] as const)('keeps reverse copy selection and both native fold occurrences in the actual transaction: %s', (doc, line) => {
    const state = folded(doc, [line]);
    const opening = state.doc.line(line).from;
    const forward = semanticBlockSpan(state, opening, opening)!;
    const selection = EditorSelection.single(forward.main.to, forward.main.from);
    const tr = command(state, 'duplicate', selection);
    expect(tr).not.toBeNull();
    expect(tr!.newSelection.main.anchor).toBeGreaterThan(tr!.newSelection.main.head);
    expect(tr!.newSelection.main.from).toBeGreaterThan(opening);
    expect(tr!.state.sliceDoc(tr!.newSelection.main.from, tr!.newSelection.main.to)).toBe(
      state.sliceDoc(selection.main.from, selection.main.to));
    expect(foldedRanges(tr!.state).size).toBe(2);
    expect(undoDepth(tr!.state)).toBe(1);
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(1);
  });

  it('preserves an unrelated eligible fold and refuses a hostile filtered nested edit', () => {
    const fence = '    ~~~js\n    literal\n    ~~~';
    const doc = '- Parent\n\n' + fence + '\n\n    - Sibling\n- Outside\n# Keep\nHidden\n# Next';
    const state = folded(doc, [3, 9]);
    const opening = state.doc.line(3).from;
    const selection = semanticBlockSpan(state, opening, opening)!;
    const tr = command(state, 'duplicate', selection);
    expect(tr).not.toBeNull();
    expect(foldedRanges(tr!.state).size).toBe(3);
    const keep = tr!.state.doc.lineAt(tr!.newDoc.toString().indexOf('# Keep'));
    const expected = getFoldRange(tr!.state, keep)!;
    let actual = false;
    foldedRanges(tr!.state).between(expected.from, expected.to, (from, to) => {
      if (from === expected.from && to === expected.to) actual = true;
    });
    expect(actual).toBe(true);

    // Append a filter that returns the intended source but changes
    // the unrelated native fold in the same filtered transaction.
    const hostile = state.update({ effects: StateEffect.appendConfig.of(EditorState.transactionFilter.of(edit => {
      if (!edit.isUserEvent('input.semanticBlock.duplicate')) return edit;
      const previous = getFoldRange(edit.startState, edit.startState.doc.line(9))!;
      const mapped = { from: edit.changes.mapPos(previous.from, 1), to: edit.changes.mapPos(previous.to, -1) };
      return [edit, { effects: unfoldEffect.of(mapped), sequential: true }];
    })) }).state;
    expect(command(hostile, 'duplicate', selection)).toBeNull();
    expect(hostile.doc.toString()).toBe(doc);
    expect(foldedRanges(hostile).size).toBe(2);
    expect(undoDepth(hostile)).toBe(0);
  });

  it('duplicates a complete root parent with the native fold inside each exact nested occurrence', () => {
    const fence = '    ~~~js\n    literal\n    ~~~';
    const parent = '- Parent\n\n' + fence + '\n\n    - Child';
    const state = folded(parent + '\n- Outside', [3]);
    const selection = semanticBlockSpan(state, 0, 0)!;
    expect(selectedSemanticBlocks(state, selection)?.map(unit => state.sliceDoc(unit.from, unit.to))).toEqual([parent]);
    const tr = command(state, 'duplicate', selection);
    expect(tr?.newDoc.toString()).toBe(parent + '\n' + parent + '\n- Outside');
    expect(foldedRanges(tr!.state).size).toBe(2);
    expect(selectedSemanticBlocks(tr!.state)?.map(unit => tr!.state.sliceDoc(unit.from, unit.to))).toEqual([parent]);
    expect(undoDepth(tr!.state)).toBe(1);
    const removed = command(state, 'delete', selection);
    expect(removed?.newDoc.toString()).toBe('- Outside');
    expect(foldedRanges(removed!.state).size).toBe(0);
  });

  it('refuses a broad disjoint rewrite that would clear an intervening unselected fold', () => {
    const doc = '# Remove A\nA body\n# Keep\nHidden\n# Remove B\nB body\n# Next';
    const state = folded(doc, [1, 3, 5]);
    const a = semanticBlockSpan(state, 0, 0, 'root', true)!;
    const b = semanticBlockSpan(state, state.doc.line(5).from, state.doc.line(5).from, 'root', true)!;
    const selection = EditorSelection.create([a.main, b.main], 1);
    expect(command(state, 'delete', selection)).toBeNull();
    expect(state.doc.toString()).toBe(doc);
    expect(foldedRanges(state).size).toBe(3);
  });
});

describe('first-class empty source lines', () => {
  it('selects, duplicates and deletes a real empty line with native semantic intent', () => {
    const state = parsed('One\n\nTwo');
    const blank = state.doc.line(2).from;
    expect(inSemanticBlockMode(state.update({ selection: { anchor: blank } }).state)).toBe(false);
    const active = select(state, blank);
    expect(inSemanticBlockMode(active)).toBe(true);
    expect(selectedSemanticBlocks(active)?.map(block => block.kind)).toEqual(['BlankLine']);
    expect(planSemanticBlockOperation(active, 'delete')?.newDoc.toString()).toBe('One\nTwo');
    expect(planSemanticBlockOperation(active, 'duplicate')?.newDoc.toString()).toBe('One\n\n\nTwo');
  });
});

describe('canonical member runs', () => {
  it('finds maximal half-open runs for empty, complete and disjoint membership', () => {
    expect(contiguousMemberRuns([], () => true)).toEqual([]);
    expect(contiguousMemberRuns([1, 2, 3], () => false)).toEqual([]);
    expect(contiguousMemberRuns([1, 2, 3], () => true)).toEqual([{ start: 0, end: 3 }]);
    expect(contiguousMemberRuns([true, true, false, true, false, true, true], value => value))
      .toEqual([{ start: 0, end: 2 }, { start: 3, end: 4 }, { start: 5, end: 7 }]);
  });

  it('distinguishes equal-looking occurrences using caller membership', () => {
    const first = { text: 'Same' }, second = { text: 'Same' };
    expect(contiguousMemberRuns([first, second, first], value => value === first))
      .toEqual([{ start: 0, end: 1 }, { start: 2, end: 3 }]);
  });
});

describe('shared selected sequence planning for actual hierarchy', () => {
  function selectChild(state: EditorState, line: number) {
    const from = state.doc.line(line).from;
    const selection = semanticBlockSpan(state, from, from, 'hierarchical')!;
    return selectedSemanticBlocks(state, selection, 'hierarchical')!;
  }

  it.each([
    ['delete', '- A\n    - D\n- E', []],
    ['duplicate', '- A\n    - B\n        - C\n    - B\n        - C\n    - D\n- E', ['    - B\n        - C']],
  ] as const)('plans nested %s through the same selected occurrence owner', (operation, expected, copies) => {
    const state = parsed('- A\n    - B\n        - C\n    - D\n- E');
    const selected = selectChild(state, 2);
    expect(selected).toHaveLength(1);
    const result = planSelectedBlockSequence(state, operation, selected)!;
    expect(result).not.toBeNull();
    expect(result.region?.map(unit => state.sliceDoc(unit.from, unit.to))).toEqual(['    - B\n        - C', '    - D']);
    const next = parsed(state.changes(result.plan.change!).apply(state.doc).toString());
    expect(next.doc.toString()).toBe(expected);
    expect(provesNestedLogicalSequence(state, next, result.region!, result.plan)).toBe(true);
    expect(result.plan.placements.filter((_, index) => result.desired[index]!.copy)
      .map(place => next.sliceDoc(place.from, place.to))).toEqual(copies);
    expect(sourceBlockScopes(next)?.filter(scope => !scope.parent).map(scope => next.doc.lineAt(scope.range.from).text))
      .toEqual(['- A', '- E']);
  });

  it('includes both surviving neighbours for the existing sequential list numbering owner', () => {
    const state = parsed('- Parent\n\n    5. Apple\n    6. Orange\n    7. Banana\n- Outside');
    const selected = selectChild(state, 4);
    const result = planSelectedBlockSequence(state, 'duplicate', selected)!;
    expect(result).not.toBeNull();
    expect(result.region).toHaveLength(3);
    const changes = state.changes(result.plan.change!);
    const provisional = parsed(changes.apply(state.doc).toString());
    const digits = planSequenceOrderedListNormalization(state, changes, provisional, result.region!, result.plan.placements);
    expect(digits).not.toBeNull();
    const next = parsed(provisional.changes(digits!).apply(provisional.doc).toString());
    expect(next.doc.toString()).toBe('- Parent\n\n    5. Apple\n    6. Orange\n    7. Orange\n    8. Banana\n- Outside');
    expect(provesNestedLogicalSequence(state, next, result.region!, result.plan, 'numbered')).toBe(true);
  });

  it('does not widen a cross-parent, overlapping or stale selection into a single sibling edit', () => {
    const state = parsed('- A\n    - B\n- C\n    - D');
    const [b] = selectChild(state, 2), [d] = selectChild(state, 4);
    const a = sourceBoundaryRoles(state)!.selectable[0]!;
    for (const operation of ['delete', 'duplicate'] as const) {
      expect(planSelectedBlockSequence(state, operation, [b!, d!])).toBeNull();
      expect(planSelectedBlockSequence(state, operation, [a, b!])).toBeNull();
      expect(planSelectedBlockSequence(state, operation, [{ ...b! }])).toBeNull();
    }
  });
});

describe('selected hierarchy edit and existing numbering transaction', () => {
  function mounted(source: string) {
    const state = EditorState.create({ doc: source,
      extensions: [markdownLanguageExtension({ emojiLists: true }), EditorState.allowMultipleSelections.of(true),
        orderedListStructuralNormalization(), history(), semanticBlockMode] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    return state;
  }

  it.each([
    ['delete', '- A\n    - B\n- E'],
    ['duplicate', '- A\n    - B\n    - C\n    - C\n- D\n- D\n- E'],
  ] as const)('prepares one native selection-spanning %s proposal without selecting its unselected parent', (operation, expected) => {
    const state = mounted('- A\n    - B\n    - C\n- D\n- E');
    const selection = semanticBlockSpan(state, state.doc.line(3).from, state.doc.line(4).from, 'hierarchical')!;
    expect(selectedSemanticBlocks(state, selection, 'hierarchical')?.map(unit => state.sliceDoc(unit.from, unit.to)))
      .toEqual(['    - C', '- D']);
    const plan = planSelectedHierarchyEdit(state, operation, selection)!;
    expect(plan).not.toBeNull();
    const tr = state.update({ changes: plan.changes, selection: plan.selection, annotations: [isolateHistory.of('full'), ...plan.annotations],
      userEvent: operation === 'delete' ? 'delete.semanticBlock' : 'input.semanticBlock.duplicate' });
    expect(tr.newDoc.toString()).toBe(expected);
    expect(tr.newDoc.eq(plan.changes.apply(state.doc))).toBe(true);
    expect(undoDepth(tr.state)).toBe(1);
    expect(tr.newSelection.eq(plan.selection)).toBe(true);
    if (operation === 'delete') expect(tr.newSelection.main.empty).toBe(true);
    else {
      expect(tr.newSelection.ranges).toHaveLength(2);
      expect(tr.newDoc.sliceString(tr.newSelection.main.from, tr.newSelection.main.to)).toBe('- D');
      const reverse = semanticBlockSpan(state, state.doc.line(4).from, state.doc.line(3).from, 'hierarchical')!;
      const reversePlan = planSelectedHierarchyEdit(state, 'duplicate', reverse)!;
      expect(reversePlan).not.toBeNull();
      expect(reversePlan.selection.main.anchor).toBeGreaterThan(reversePlan.selection.main.head);
      expect(reversePlan.changes.apply(state.doc).sliceString(reversePlan.selection.main.from, reversePlan.selection.main.to))
        .toBe('    - C');
    }
    expect(plan.copies.map(place => tr.newDoc.sliceString(place.from, place.to)))
      .toEqual(operation === 'delete' ? [] : ['    - C', '- D']);
  });

  it('admits the exact pre-numbered edit without a second numbering pass or effect mapping', () => {
    const state = mounted('- Parent\n\n    8. First\n    9. Last\n- Outside');
    const selection = semanticBlockSpan(state, state.doc.line(3).from, state.doc.line(3).from, 'hierarchical')!;
    const plan = planSelectedHierarchyEdit(state, 'duplicate', selection)!;
    expect(plan).not.toBeNull();
    const tr = state.update({ changes: plan.changes, selection: plan.selection,
      annotations: [isolateHistory.of('full'), ...plan.annotations], userEvent: 'input.semanticBlock.duplicate' });
    expect(tr.newDoc.toString()).toBe('- Parent\n\n    8. First\n    9. First\n    10. Last\n- Outside');
    expect(tr.newDoc.eq(plan.changes.apply(state.doc))).toBe(true);
    expect(tr.newSelection.main.from).toBe(plan.copies[0]!.from);
    expect(tr.newSelection.main.to).toBe(plan.copies[0]!.to);
    expect(undoDepth(tr.state)).toBe(1);
    const invalid = state.update({ changes: { from: state.doc.length, insert: '\nOther' }, annotations: plan.annotations });
    expect(invalid.docChanged).toBe(false);
  });
});

describe('final bounded semantic transaction', () => {
  it.each(['delete', 'duplicate'] as const)('uses the existing semantic mode and a single native history event for %s', operation => {
    const initial = EditorState.create({ doc: '- Parent\n    - Child\n- Outside',
      extensions: [markdownLanguageExtension(), EditorState.allowMultipleSelections.of(true),
        orderedListStructuralNormalization(), history(), semanticBlockMode] });
    expect(ensureSyntaxTree(initial, initial.doc.length, 1000)).not.toBeNull();
    const state = select(initial, 0);
    const tr = planSelectedHierarchyTransaction(state, operation);
    expect(tr).not.toBeNull();
    expect(tr!.newDoc.toString()).toBe(operation === 'delete' ? '- Outside' :
      '- Parent\n    - Child\n- Parent\n    - Child\n- Outside');
    expect(inSemanticBlockMode(tr!.state)).toBe(operation === 'duplicate');
    expect(undoDepth(tr!.state)).toBe(1);
    if (operation === 'duplicate') expect(selectedSemanticBlocks(tr!.state)?.map(unit => tr!.newDoc.sliceString(unit.from, unit.to)))
      .toEqual(['- Parent\n    - Child']);
  });
});

describe('indentation source-scope selection handoff', () => {
  it('maps the exact independently selected item under its new parent and back without adding the parent', () => {
    const old = parsed('- Parent\n- Child\n- Outside');
    const selection = semanticBlockSpan(old, old.doc.line(2).from, old.doc.line(2).from, 'hierarchical')!;
    const changes = old.changes({ from: old.doc.line(2).from, insert: '    ' });
    const next = parsed(changes.apply(old.doc).toString());
    const mapped = selectionAfterIndentation(old, next, changes, selection, 'hierarchical')!;
    expect(mapped).not.toBeNull();
    expect(selectedSemanticBlocks(next, mapped, 'hierarchical')?.map(unit => next.sliceDoc(unit.from, unit.to)))
      .toEqual(['    - Child']);
    expect(selectionAfterIndentation(old, next, changes, selection, 'root')).toBeNull();
    expect(selectionAfterIndentation(old, next, changes, selection)?.eq(mapped)).toBe(true);
    const reverse = next.changes({ from: next.doc.line(2).from, to: next.doc.line(2).from + 4 });
    expect(selectionAfterIndentation(next, old, reverse, mapped, 'hierarchical')?.eq(selection)).toBe(true);
  });

  it('refuses a mapped child if an unselected sibling has become part of its owned extent', () => {
    const old = parsed('- Parent\n- Child\n- Outside');
    const selection = semanticBlockSpan(old, old.doc.line(2).from, old.doc.line(2).from, 'hierarchical')!;
    const changes = old.changes({ from: old.doc.line(3).from, insert: '    ' });
    const next = parsed(changes.apply(old.doc).toString());
    expect(selectionAfterIndentation(old, next, changes, selection, 'hierarchical')).toBeNull();
  });
});

describe('shared hierarchy selection history and reconciliation proof', () => {
  function nestedSelection(state: EditorState, first: number, last = first) {
    return semanticBlockSpan(state, state.doc.line(first).from, state.doc.line(last).from, 'hierarchical')!;
  }

  it('admits exact nested membership through the existing live history proof', () => {
    const state = parsed('- Parent\n    - First\n        - Child\n    - Last\n- Outside');
    const selection = nestedSelection(state, 4, 2);
    const proof = semanticHistoryProof(state, selection, 'hierarchical');
    expect(proof?.map(member => member.source)).toEqual(['    - First\n        - Child', '    - Last']);
    expect(matchesSemanticHistoryProof(state, selection, proof, 'hierarchical')).toBe(true);
    expect(semanticHistoryProof(state, selection, 'root')).toBeUndefined();
    expect(semanticHistoryProof(state, selection)).toEqual(proof);
    const changed = parsed(state.doc.toString().replace('Child', 'Other'));
    expect(matchesSemanticHistoryProof(changed, selection, proof, 'hierarchical')).toBe(false);
    const replay = state.update({ selection, userEvent: 'undo', filter: false,
      effects: semanticSelectionTransition.of({ before: null, after: selection, afterProof: proof }) });
    // Root sequence membership must not claim a child, but the live
    // mode and native history now share the exact hierarchy proof.
    expect(semanticReplayIntent(replay, 'root').kind).toBe('invalid');
    expect(resolveSelectionLifecycle(false, replay, 'root')).toBe(false);
    expect(semanticReplayIntent(replay)).toEqual({ kind: 'semantic', selection });
    expect(resolveSelectionLifecycle(false, replay)).toBe(true);
    expect(inSemanticBlockMode(replay.state)).toBe(true);
  });

  it('requires the exact enclosing marker chain even when selected child bytes and coordinates match', () => {
    const state = parsed('- Parent\n    - First\n        - Child\n    - Last\n- Outside');
    const selection = nestedSelection(state, 3);
    const proof = semanticHistoryProof(state, selection, 'hierarchical')!;
    expect(proof).toHaveLength(1);
    expect(proof[0]?.ancestors?.map(marker => marker.source)).toEqual(['    - First', '- Parent']);
    for (const [before, after] of [['Parent', 'Former'], ['First', 'Other']] as const) {
      const changed = parsed(state.doc.toString().replace(before, after));
      expect(changed.sliceDoc(selection.main.from, selection.main.to))
        .toBe(state.sliceDoc(selection.main.from, selection.main.to));
      expect(matchesSemanticHistoryProof(changed, selection, proof, 'hierarchical')).toBe(false);
      const replay = changed.update({ selection, userEvent: 'undo', filter: false,
        effects: semanticSelectionTransition.of({ before: null, after: selection, afterProof: proof }) });
      expect(semanticReplayIntent(replay, 'hierarchical').kind).toBe('invalid');
      expect(resolveSelectionLifecycle(false, replay, 'hierarchical')).toBe(false);
    }
    const elsewhere = parsed(state.doc.toString().replace('Last', 'Next'));
    expect(matchesSemanticHistoryProof(elsewhere, selection, proof, 'hierarchical')).toBe(true);
    const withoutAncestors = proof.map(({ ancestors: _ancestors, ...member }) => member);
    expect(matchesSemanticHistoryProof(state, selection, withoutAncestors, 'hierarchical')).toBe(false);
  });

  it('keeps explicit entry, passive preservation and replay range admission on the same hierarchy proof', () => {
    const state = parsed('- Parent\n    - Child\n- Outside');
    const selection = nestedSelection(state, 2);
    const entry = state.update({ selection, effects: setSemanticBlockMode.of(true), filter: false });
    expect(resolveSelectionLifecycle(false, entry, 'hierarchical')).toBe(true);
    expect(inSemanticBlockMode(entry.state)).toBe(true);
    expect(resolveSelectionLifecycle(true, entry.state.update({ selection }), 'hierarchical')).toBe(true);
    const partial = state.update({ selection: { anchor: selection.main.from + 1, head: selection.main.to },
      effects: setSemanticBlockMode.of(true), filter: false });
    expect(resolveSelectionLifecycle(false, partial, 'hierarchical')).toBe(false);
    const proof = semanticHistoryProof(state, selection, 'hierarchical');
    const mismatched = state.update({ selection: { anchor: 0 }, userEvent: 'redo', filter: false,
      effects: semanticSelectionTransition.of({ before: null, after: selection, afterProof: proof }) });
    // The exact recorded selection is recoverable by the existing view
    // repair path, but a different native range cannot activate intent.
    expect(semanticReplayIntent(mismatched, 'hierarchical')).toEqual({ kind: 'semantic', selection });
    expect(resolveSelectionLifecycle(false, mismatched, 'hierarchical')).toBe(false);
  });

  it('preserves a reverse sibling selection across unrelated source changes and ancestor expansion', () => {
    const initial = parsed('- Parent\n    - First\n        - Child\n    - Last\n- Outside');
    const state = initial.update({ selection: nestedSelection(initial, 4, 2) }).state;
    const old = selectedSemanticBlocks(state, state.selection, 'hierarchical')!;
    const tr = state.update({ changes: { from: state.doc.line(5).to, insert: ' changed' },
      annotations: externalSync.of(true), filter: false });
    const next = logicalSemanticBlocks(tr.state, 'hierarchical')!;
    const selection = survivingSelection(tr, old, next, 'hierarchical');
    expect(selection?.eq(state.selection)).toBe(true);
    expect(selection?.main.anchor).toBe(tr.state.doc.line(4).to);
    expect(selection?.main.head).toBe(tr.state.doc.line(2).from);
    expect(selectedSemanticBlocks(tr.state, selection!, 'hierarchical')?.map(unit => tr.state.sliceDoc(unit.from, unit.to)))
      .toEqual(['    - First\n        - Child', '    - Last']);
  });

  it('does not widen a surviving child to its parent or select inserted source', () => {
    const initial = parsed('- Parent\n    - First\n    - Last\n- Outside');
    const state = initial.update({ selection: nestedSelection(initial, 2, 3) }).state;
    const old = selectedSemanticBlocks(state, state.selection, 'hierarchical')!;
    const tr = state.update({ changes: { from: state.doc.line(3).from, insert: '    - New\n' },
      annotations: externalSync.of(true), filter: false });
    const selection = survivingSelection(tr, old, logicalSemanticBlocks(tr.state, 'hierarchical')!, 'hierarchical');
    expect(selection?.ranges).toHaveLength(2);
    expect(selectedSemanticBlocks(tr.state, selection!, 'hierarchical')?.map(unit => tr.state.sliceDoc(unit.from, unit.to)))
      .toEqual(['    - First', '    - Last']);
    expect(selection?.main.from).toBe(tr.state.doc.line(4).from);
  });

  it('drops unchanged child bytes when their enclosing marker identity cannot be proved', () => {
    const initial = parsed('- Parent\n    - Child\n- Outside');
    const state = initial.update({ selection: nestedSelection(initial, 2) }).state;
    const old = selectedSemanticBlocks(state, state.selection, 'hierarchical')!;
    const tr = state.update({ changes: { from: 2, to: state.doc.line(1).to, insert: 'Other' },
      annotations: externalSync.of(true), filter: false });
    expect(survivingSelection(tr, old, logicalSemanticBlocks(tr.state, 'hierarchical')!, 'hierarchical')).toBeNull();
  });
});

describe('whole-subtree keyboard navigation without saved child anchors', () => {
  const source = 'Before\n- Parent\n    - Child A\n        - Grandchild\n    - Child B\n- Next\nAfter';
  function at(state: EditorState, line: number) {
    const from = state.doc.line(line).from;
    return state.update({ selection: semanticBlockSpan(state, from, from, 'hierarchical')! }).state;
  }
  function step(state: EditorState, direction: -1 | 1, extend: boolean) {
    const selection = planSemanticNavigation(state, direction, extend, 'hierarchical');
    expect(selection).not.toBeNull();
    const tr = state.update({ selection: selection! });
    expect(tr.docChanged).toBe(false);
    return tr.state;
  }
  function members(state: EditorState) {
    return selectedSemanticBlocks(state, state.selection, 'hierarchical')?.map(unit => state.sliceDoc(unit.from, unit.to));
  }
  const parentSource = '- Parent\n    - Child A\n        - Grandchild\n    - Child B';

  it('selects the complete parent from its first child, then extends outside it instead of restoring the child', () => {
    const initial = parsed(source);
    const child = at(initial, 3);
    expect(members(child)).toEqual(['    - Child A\n        - Grandchild']);
    const parent = step(child, -1, true);
    expect(members(parent)).toEqual([parentSource]);
    const down = step(parent, 1, true);
    expect(members(down)).toEqual([parentSource, '- Next']);
    expect(members(step(down, -1, true))).toEqual([parentSource]);
    expect(members(step(parent, -1, true))).toEqual(['Before', parentSource]);
    expect(members(step(step(parent, -1, true), 1, true))).toEqual([parentSource]);
    expect(down.doc.toString()).toBe(source);
  });

  it('skips descendants in both directions and retains independent child and sibling stops', () => {
    const initial = parsed(source);
    const parent = at(initial, 2);
    expect(members(step(parent, 1, false))).toEqual(['- Next']);
    expect(members(step(at(initial, 6), -1, false))).toEqual([parentSource]);
    const a = at(initial, 3), b = at(initial, 5);
    expect(members(step(a, 1, false))).toEqual(['    - Child B']);
    expect(members(step(b, -1, false))).toEqual(['    - Child A\n        - Grandchild']);
    const both = step(b, -1, true);
    expect(members(both)).toEqual(['    - Child A\n        - Grandchild', '    - Child B']);
    expect(members(step(both, 1, true))).toEqual(['    - Child B']);
    expect(members(step(at(initial, 4), -1, true))).toEqual(['    - Child A\n        - Grandchild']);
  });

  it('moves out of a final child subtree and refuses beyond document edges', () => {
    const initial = parsed(source);
    expect(members(step(at(initial, 5), 1, false))).toEqual(['- Next']);
    expect(planSemanticNavigation(at(initial, 1), -1, true, 'hierarchical')).toBeNull();
    expect(planSemanticNavigation(at(initial, 7), 1, false, 'hierarchical')).toBeNull();
  });
});

describe('shared in-place mutation proof across actual source ownership', () => {
  function selectedChild(doc: string, line = 2) {
    const state = parsed(doc);
    const from = state.doc.line(line).from;
    const selection = semanticBlockSpan(state, from, from, 'hierarchical')!;
    return state.update({ selection }).state;
  }

  function proposal(state: EditorState, targetLine: number,
    edit: { from: number; to?: number; insert: string },
    policy: OwnedBlockMutationIntent['targetPolicy'] = 'selected-only',
    additionalTargetLine?: number) {
    const changes = state.changes(edit);
    const doc = changes.apply(state.doc);
    const scopes = sourceBlockScopes(state)!;
    const intent = (line: number): OwnedBlockMutationIntent => {
      const target = scopes.find(scope => scope.range.from === state.doc.line(line).from)!.range;
      const from = changes.mapPos(target.from, -1), to = changes.mapPos(target.to, 1);
      return { kind: target.kind, scope: 'canonical', targetPolicy: policy,
        before: { from: target.from, to: target.to, source: state.sliceDoc(target.from, target.to) },
        after: { from, to, source: doc.sliceString(from, to) } };
    };
    return state.update({ changes, filter: false, annotations: ownedBlockMutation.of(
      [intent(targetLine), ...(additionalTargetLine === undefined ? [] : [intent(additionalTargetLine)])]) });
  }

  it('admits an exact selected child edit, remaps its subtree and never selects its containing parent', () => {
    const state = selectedChild('- Parent\n    - Child\n        - Grandchild\n    - Sibling\n- Outside');
    const tr = proposal(state, 2, { from: state.doc.line(2).to, insert: ' edited' });
    const selection = selectionAfterOwnedBlockMutation(tr, 'hierarchical');
    expect(selection).not.toBeNull();
    expect(selectedSemanticBlocks(tr.state, selection!, 'hierarchical')?.map(unit =>
      tr.state.sliceDoc(unit.from, unit.to))).toEqual(['    - Child edited\n        - Grandchild']);
    expect(tr.newDoc.toString()).toBe('- Parent\n    - Child edited\n        - Grandchild\n    - Sibling\n- Outside');
    expect(selectionAfterOwnedBlockMutation(tr, 'root')).toBeNull();
    expect(selectionAfterOwnedBlockMutation(tr)?.eq(selection!)).toBe(true);
  });

  it('retains a child selection when a separately admitted parent or sibling changes', () => {
    const doc = '- [ ] Parent\n    - Child\n    - Sibling\n- Outside';
    const state = selectedChild(doc);
    const parent = proposal(state, 1, { from: doc.indexOf('[ ]') + 1,
      to: doc.indexOf('[ ]') + 2, insert: 'x' }, 'preserve-other-selection');
    const selection = selectionAfterOwnedBlockMutation(parent, 'hierarchical');
    expect(selection?.eq(state.selection)).toBe(true);
    const sibling = proposal(state, 3, { from: state.doc.line(3).to, insert: ' edited' }, 'preserve-other-selection');
    expect(selectionAfterOwnedBlockMutation(sibling, 'hierarchical')?.eq(state.selection)).toBe(true);
    expect(selectionAfterOwnedBlockMutation(proposal(state, 3,
      { from: state.doc.line(3).to, insert: ' edited' }), 'hierarchical')).toBeNull();
  });

  it('requires the actual child target even when a parent snapshot contains the same changed bytes', () => {
    const doc = '- Parent\n    - Child\n    - Sibling\n- Outside';
    const state = selectedChild(doc);
    const child = state.doc.line(2);
    const from = child.to - 'Child'.length;
    const edit = { from, to: child.to, insert: 'Other' };
    // Both snapshots can describe the resulting bytes and unchanged
    // topology. Only the actual independent child owns this change.
    const wrong = proposal(state, 1, edit, 'preserve-other-selection');
    expect(selectionAfterOwnedBlockMutation(wrong, 'hierarchical')).toBeNull();
    const actual = proposal(state, 2, edit);
    const selected = selectionAfterOwnedBlockMutation(actual, 'hierarchical');
    expect(selected).not.toBeNull();
    expect(selectedSemanticBlocks(actual.state, selected!, 'hierarchical')?.map(unit =>
      actual.state.sliceDoc(unit.from, unit.to))).toEqual(['    - Other']);
    const insertion = proposal(state, 1, { from: child.to, insert: ' edited' }, 'preserve-other-selection');
    expect(selectionAfterOwnedBlockMutation(insertion, 'hierarchical')).toBeNull();
    // An edit starting in the parent cannot claim a complete child,
    // even if it restores the same child source in the replacement.
    const crossing = proposal(state, 1, { from: state.doc.line(1).to - 6, to: child.to,
      insert: 'Former\n    - Child' }, 'preserve-other-selection');
    expect(selectionAfterOwnedBlockMutation(crossing, 'hierarchical')).toBeNull();
  });

  it('admits an explicitly targeted child mutation while its selected ancestor retains complete coverage', () => {
    const state = selectedChild('- Parent\n    - Child\n    - Sibling\n- Outside', 1);
    const tr = proposal(state, 2, { from: state.doc.line(2).to, insert: ' edited' }, 'preserve-other-selection');
    const selected = selectionAfterOwnedBlockMutation(tr, 'hierarchical');
    expect(selected).not.toBeNull();
    expect(selectedSemanticBlocks(tr.state, selected!, 'hierarchical')?.map(unit =>
      tr.state.sliceDoc(unit.from, unit.to))).toEqual(['- Parent\n    - Child edited\n    - Sibling']);
  });

  it('refuses new descendants, reparenting, out-of-target bytes and overlapping target intents', () => {
    const state = selectedChild('- Parent\n    - Child\n    - Sibling\n- Outside');
    const line = state.doc.line(2);
    for (const tr of [
      proposal(state, 2, { from: line.to, insert: '\n        - New' }),
      proposal(state, 2, { from: line.from, to: line.from + 4, insert: '' }),
      proposal(state, 2, { from: state.doc.line(3).to, insert: ' edited' }),
      proposal(state, 1, { from: line.to, insert: ' edited' }, 'preserve-other-selection', 2),
    ]) {
      expect(selectionAfterOwnedBlockMutation(tr, 'hierarchical')).toBeNull();
    }
  });

  it('does not let a parent-targeted in-place edit rewrite a nested reserved gap', () => {
    const state = selectedChild('- Parent\n    > Quote\n\n \\t\n    Text\n- Outside'.replace('\\t', '\t'));
    const gap = state.doc.line(3);
    const tr = proposal(state, 1, { from: gap.from, insert: ' ' }, 'preserve-other-selection');
    expect(selectionAfterOwnedBlockMutation(tr, 'hierarchical')).toBeNull();
  });
});

describe('disjoint and structural commands', () => {
  it('preserves an internally supplied disjoint source projection and its mutation integrity', () => {
    const initial = parsed('A\n\nB\n\nC');
    const units = sourceBoundaryRoles(initial)!.selectable;
    const members = [units[0]!, units[units.length - 1]!];
    const selection = selectionForBlocks(initial, members, members[1]!)!;
    const state = initial.update({ selection, effects: setSemanticBlockMode.of(true) }).state;
    expect(state.selection.ranges.length).toBe(2);
    expect(selectedSemanticBlocks(state)?.map(unit => state.sliceDoc(unit.from, unit.to))).toEqual(['A', 'C']);
    expect(planSemanticBlockOperation(state, 'delete')?.newDoc.toString()).toBe('\nB\n');
    const duplicate = planSemanticBlockOperation(state, 'duplicate');
    expect(duplicate?.newDoc.toString()).toBe('A\nA\n\nB\n\nC\nC');
    expect(duplicate && inSemanticBlockMode(duplicate.state)).toBe(true);
    expect(duplicate?.state.selection.ranges.map(range => [range.from, range.to])).toEqual([[2, 3], [10, 11]]);
  });

});

describe('central semantic selection lifecycle', () => {
  it('preserves effect-only updates and passive reassertion of the same nonempty range', () => {
    const active = select(parsed('One\n\nTwo'), 1);
    const effect = StateEffect.define<null>();
    const passive = active.update({ effects: effect.of(null) });
    expect(selectionLifecycleDecision(true, passive)).toBe('preserve');
    expect(inSemanticBlockMode(passive.state)).toBe(true);
    const unchanged = active.update({ selection: active.selection });
    expect(selectionLifecycleDecision(true, unchanged)).toBe('preserve');
    expect(inSemanticBlockMode(unchanged.state)).toBe(true);
  });
  it('does not infer intent from identical pointer selections or ambiguous blank carets', () => {
    const active = select(parsed('One\n\nTwo'), 1);
    const pointer = active.update({ selection: active.selection, userEvent: 'select.pointer' });
    expect(selectionLifecycleDecision(true, pointer)).toBe('exit');
    expect(inSemanticBlockMode(pointer.state)).toBe(false);
    const blank = select(parsed('One\n\nTwo'), 4);
    expect(blank.selection.main.empty).toBe(true);
    expect(inSemanticBlockMode(blank.update({ selection: blank.selection }).state)).toBe(false);
  });
  it('honours explicit entry, remapping and exit, with canonical validation', () => {
    const base = parsed('One\n\nTwo');
    const active = select(base, 1);
    const remap = active.update({ changes: { from: 0, to: 3, insert: 'First' },
      selection: { anchor: 0, head: 5 }, effects: setSemanticBlockMode.of(true) });
    expect(selectionLifecycleDecision(true, remap)).toBe('remap');
    expect(inSemanticBlockMode(remap.state)).toBe(true);
    expect(inSemanticBlockMode(remap.state.update({ effects: setSemanticBlockMode.of(false) }).state)).toBe(false);
    expect(inSemanticBlockMode(active.update({ selection: { anchor: 0, head: 2 },
      effects: setSemanticBlockMode.of(true) }).state)).toBe(false);
  });
  it('keeps unclaimed mutations conservative until their owner is migrated', () => {
    const active = select(parsed('One\n\nTwo'), 1);
    const external = active.update({ changes: { from: 5, to: 8, insert: 'Elsewhere' } });
    expect(selectionLifecycleDecision(true, external)).toBe('reconcile');
    expect(unclaimedMutationPolicy(external)).toBe('legacy-reconcile');
    expect(inSemanticBlockMode(external.state)).toBe(false);
    for (const userEvent of ['input.type', 'input.format', 'delete.backward']) {
      const tr = active.update({ changes: { from: 0, to: 3, insert: 'X' }, userEvent });
      expect(unclaimedMutationPolicy(tr)).toBe('refuse');
    }
  });
});

describe('shared boundary blank removal admission', () => {
  const grid = '| A | B |\n| --- | --- |\n| x | y |';
  const atoms = ['![[Missing]]', '![alt](https://example.test/a.png)', '~~~\nCode\n~~~', grid];

  it.each(atoms)('removes exactly one intentional blank before or after %s', atom => {
    const gap = atom === grid ? '\n\n' : '\n';
    const source = 'Before' + gap + '\n' + atom + gap + '\nAfter';
    for (const direction of [-1, 1] as const) {
      const state = parsed(source);
      const units = sourceBoundaryRoles(state)!.editable;
      const block = units.find(unit => state.sliceDoc(unit.from, unit.to) === atom)!;
      const blank = units[units.indexOf(block) - direction]!;
      expect(blank.kind).toBe('BlankLine');
      const tr = planBoundaryBlankRemoval(state, blank, block, direction);
      expect(tr).not.toBeNull();
      expect(tr?.newDoc.toString()).toBe('Before' + gap + (direction === -1 ? '\n' : '') +
        atom + gap + (direction === 1 ? '\n' : '') + 'After');
      expect(selectedSemanticBlocks(tr!.state)?.map(unit => tr!.state.sliceDoc(unit.from, unit.to))).toEqual([atom]);
    }
  });

  it('refuses a reserved table separator or terminal writing line', () => {
    const state = parsed('Before\n\n' + grid + '\n');
    const roles = sourceBoundaryRoles(state)!;
    const block = roles.raw.find(unit => unit.kind === 'Table')!;
    expect(planBoundaryBlankRemoval(state, [...roles.structural][0]!, block, 1)).toBeNull();
    expect(planBoundaryBlankRemoval(state, roles.terminal!, block, -1)).toBeNull();
  });
});

describe('terminal owner mutation eligibility', () => {
  const grid = '| A | B |\n| --- | --- |\n| x | y |';

  it.each(['![[Missing]]', '![alt](https://example.test/a.png)', grid, '~~~\nCode\n~~~'])(
    'distinguishes an unchanged shifted legacy atom from a newly exposed or inserted one: %s', atom => {
      const state = parsed('Before\n\n' + atom);
      const shift = state.changes({ from: 3, insert: 'x' });
      expect(affectsTerminalOwner(state, state.update({ changes: shift, filter: false }).state, shift)).toBe(false);

      const withAfter = parsed(atom + '\n\nAfter');
      const expose = withAfter.changes({ from: atom.length, to: withAfter.doc.length });
      expect(affectsTerminalOwner(withAfter, withAfter.update({ changes: expose, filter: false }).state, expose)).toBe(true);

      const empty = parsed('');
      const insert = empty.changes({ from: 0, insert: atom });
      expect(affectsTerminalOwner(empty, empty.update({ changes: insert, filter: false }).state, insert)).toBe(true);
    },
  );

  it('recognises a terminal table header edit without requiring a changed last physical line', () => {
    const state = parsed(grid);
    const changes = state.changes({ from: 2, to: 3, insert: 'Name' });
    expect(affectsTerminalOwner(state, state.update({ changes, filter: false }).state, changes)).toBe(true);
  });

  it('does not claim an ordinary or already blank-terminated destination', () => {
    const state = parsed('');
    for (const source of ['Text', '![[Missing]]\n', grid + '\n']) {
      const changes = state.changes({ from: 0, insert: source });
      expect(affectsTerminalOwner(state, state.update({ changes, filter: false }).state, changes)).toBe(false);
    }
  });
});

describe('terminal editable line ownership', () => {
  const atoms = [
    '![[Missing]]', '![[file.pdf]]', '![alt](https://example.test/a.png)',
    '```js\ncode\n```', '| A | B |\n| --- | --- |\n| x | y |',
  ];
  it.each(atoms)('adds exactly one source line after %s and is idempotent', atom => {
    const state = parsed(atom);
    const terminal = planTerminalEditableLine(state, state.changes([]));
    expect(terminal?.addedTrailingLine).toBe(true);
    expect(terminal?.preview.doc.toString()).toBe(atom + '\n');
    const next = terminal!.preview;
    const repeat = planTerminalEditableLine(next, next.changes([]));
    expect(repeat?.addedTrailingLine).toBe(false);
    expect(repeat?.changes.empty).toBe(true);
    expect(requiredTerminalEditableLine(next)?.from).toBe(next.doc.length);
  });

  it.each(atoms)('duplicates a terminal atom without selecting the generated blank: %s', atom => {
    const state = select(parsed(atom), 0);
    const tr = planSemanticBlockOperation(state, 'duplicate');
    expect(tr).not.toBeNull();
    expect(tr!.newDoc.toString().endsWith(atom + '\n')).toBe(true);
    expect(selectedSemanticBlocks(tr!.state)?.map(unit => tr!.state.sliceDoc(unit.from, unit.to))).toEqual([atom]);
    expect(requiredTerminalEditableLine(tr!.state)?.from).toBe(tr!.newDoc.length);
    expect(semanticBlockSpan(tr!.state, tr!.newDoc.length, tr!.newDoc.length)).toBeNull();
    expect(allSemanticSelection(tr!.state)?.main.to).toBe(tr!.newDoc.length - 1);
  });

  it('keeps intentional additional blanks and unfinished fences unchanged', () => {
    for (const doc of ['Text', '', '![[Missing]]\n\n', '![[Missing]]\n  ', '```js\ncode']) {
      const state = parsed(doc);
      const plan = planTerminalEditableLine(state, state.changes([]));
      expect(plan?.preview.doc.toString()).toBe(doc);
      expect(plan?.addedTrailingLine).toBe(false);
    }
    expect(requiredTerminalEditableLine(parsed('![[Missing]]\n\n'))?.from).toBe('![[Missing]]\n\n'.length);
    expect(requiredTerminalEditableLine(parsed('![[Missing]]\n  '))).not.toBeNull();
  });
});

describe('local sequence deletion and duplication admission', () => {
  it('keeps unrelated literal whitespace and a disjoint reverse selection when duplicating', () => {
    let state = select(parsed('Top  \nFirst\n \t\nSame\nSame\nEnd  '), 6);
    const second = state.doc.line(5);
    // Real source membership, not text matching: select the second Same.
    const units = sourceBoundaryRoles(state)!.selectable;
    const selection = selectionForBlocks(state, [selectedSemanticBlocks(state)![0]!, units.find(unit => unit.from === second.from)!],
      units.find(unit => unit.from === second.from)!)!;
    // Keep a backwards native main range through duplication.
    const reverse = EditorSelection.create(selection.ranges.map(range =>
      EditorSelection.range(range.to, range.from)), selection.mainIndex);
    state = state.update({ selection: reverse, effects: setSemanticBlockMode.of(true) }).state;
    const tr = planSemanticBlockOperation(state, 'duplicate');
    expect(tr?.newDoc.toString()).toBe('Top  \nFirst\nFirst\n \t\nSame\nSame\nSame\nEnd  ');
    expect(selectedSemanticBlocks(tr!.state)?.map(unit => tr!.state.sliceDoc(unit.from, unit.to)))
      .toEqual(['First', 'Same']);
    expect(tr!.newSelection.mainIndex).toBe(reverse.mainIndex);
    expect(tr!.newSelection.ranges.every(range => range.head < range.anchor)).toBe(true);
  });

  it('keeps surviving whitespace bytes when deleting separate runs including EOF', () => {
    let state = select(parsed('First\n \t\nMiddle\nLast'), 0);
    const units = sourceBoundaryRoles(state)!.selectable;
    const last = units[units.length - 1]!;
    state = state.update({ selection: selectionForBlocks(state, [units[0]!, last], last)!,
      effects: setSemanticBlockMode.of(true) }).state;
    const tr = planSemanticBlockOperation(state, 'delete');
    expect(tr?.newDoc.toString()).toBe(' \t\nMiddle');
    expect(inSemanticBlockMode(tr!.state)).toBe(false);
    expect(tr!.newSelection.main.empty).toBe(true);
  });

  it('copies and deletes a complete parent including its descendants', () => {
    const body = '- Parent\n    - Child';
    const state = select(parsed(body + '\n- Next'), 0);
    const duplicate = planSemanticBlockOperation(state, 'duplicate');
    expect(duplicate?.newDoc.toString()).toBe(body + '\n' + body + '\n- Next');
    expect(selectedSemanticBlocks(duplicate!.state)?.map(unit =>
      duplicate!.state.sliceDoc(unit.from, unit.to))).toEqual([body]);
    expect(planSemanticBlockOperation(state, 'delete')?.newDoc.toString()).toBe('- Next');
  });
});
