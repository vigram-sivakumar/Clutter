import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree, foldedRanges, foldEffect, syntaxTree } from '@codemirror/language';
import { EditorSelection, type EditorState, type SelectionRange, type Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { inSemanticBlockMode, setSemanticBlockMode } from './semanticBlockMode';
import { semanticSelectionTransition } from './semanticHistoryIntent';
import { captureImageUiRelocations } from '../image/occurrenceRelocation';
import { relocateImageUiState, validImageUiRelocations, type ImageUiRelocation } from '../image/imageUiState';
import { contiguousMemberRuns, intersectsSemanticFold, semanticBlocks, selectedSemanticBlocks, type SemanticBlockRange } from './semanticBlockRanges';
import { blockIndexAt, blankRunStart, blankRunEnd, isAtomicSourceBlockKind, requiresStructuralSeparator, sourceBoundaryRoles, structuralSeparatorSide } from '../blockOwnership/sourceBlockPartition';
import { planLogicalBlockSequence } from '../blockOwnership/logicalBlockSequence';
import { planStructuralBoundaryMerge } from '../blockOwnership/blockInsertionBoundaries';
import { isSafeDeletionCaret, planSemanticDeletionLanding } from './semanticDeletionLanding';
import { displacesRequiredTerminalLine, planTerminalEditableLine, requiredTerminalEditableLine } from '../blockOwnership/terminalEditableLine';

export type SemanticBlockOperation = 'delete' | 'duplicate' | 'moveUp' | 'moveDown';

/** Compare exact source except numeric list-marker renumbering, which
 * is the responsibility of the already-installed structural filter.
 * Read actual ListMark nodes; digits in prose/code are never ignored. */
function blockIdentity(state: EditorState, block: SemanticBlockRange): string {
  if (block.kind !== 'ListItem') return state.sliceDoc(block.from, block.to);
  let source = '', cursor = block.from;
  syntaxTree(state).iterate({
    from: block.from, to: block.to,
    enter(node) {
      if (node.name !== 'ListMark' || node.from < cursor || node.to > block.to) return;
      const mark = state.sliceDoc(node.from, node.to);
      if (!/^\d+[.)]$/.test(mark)) return;
      source += state.sliceDoc(cursor, node.from) + '#' + mark.slice(-1);
      cursor = node.to;
    },
  });
  return source + state.sliceDoc(cursor, block.to);
}

function matches(state: EditorState, original: SemanticBlockRange, next: EditorState, candidate: SemanticBlockRange): boolean {
  return original.kind === candidate.kind && blockIdentity(state, original) === blockIdentity(next, candidate);
}

/** Validate the same ordered canonical source identities after a filtered
 * operation. The caller chooses the raw or editable projection and still
 * owns all operation-specific selection, history and relocation proof. */
function matchesBlockSequence(state: EditorState, expected: readonly SemanticBlockRange[],
  next: EditorState, actual: readonly SemanticBlockRange[]): boolean {
  return actual.length === expected.length &&
    actual.every((unit, index) => matches(state, expected[index]!, next, unit));
}

/** Native clipboard paste must preserve every unselected unit, including
 * its boundaries. Do not allow a newly pasted unclosed fence or lazy
 * continuation to consume a neighbor. */
export function preservesUnselectedBlocks(tr: Transaction): boolean {
  const previous = sourceBoundaryRoles(tr.startState)?.editable;
  const selected = selectedSemanticBlocks(tr.startState);
  if (!previous || !selected || !ensureSyntaxTree(tr.state, tr.newDoc.length, 50)) return false;
  // Preserve the physical source of every unselected editable unit.
  const next = sourceBoundaryRoles(tr.state)?.editable;
  if (!next) return false;
  const removed = new Set(selected.map(block => block.from));
  const byStart = new Map(next.map(unit => [unit.from, unit]));
  return previous.every(block => {
    if (removed.has(block.from)) return true;
    const from = tr.changes.mapPos(block.from, 1);
    const to = tr.changes.mapPos(block.to, block.from === block.to ? 1 : -1);
    const candidate = byStart.get(from);
    return !!candidate && candidate.to === to && matches(tr.startState, block, tr.state, candidate);
  });
}

/** Remove exactly one adjacent editable blank unit in the same root
 * transaction. Atomic neighbours retain selection-on-delete; editable
 * boundary owners retain an ordinary caret. Validate the final filtered
 * source partition, just as move/delete/duplicate do.
 */
export function planBoundaryBlankRemoval(
  state: EditorState, blank: SemanticBlockRange, block: SemanticBlockRange, direction: -1 | 1,
): Transaction | null {
  const roles = sourceBoundaryRoles(state);
  const original = roles?.raw;
  const atomic = isAtomicSourceBlockKind(block.kind);
  if (state.readOnly || !roles || !original || blank.kind !== 'BlankLine' ||
      roles.structural.has(blank) || requiredTerminalEditableLine(state) === blank) return null;

  const blankIndex = original.indexOf(blank);
  if (blankIndex < 0) return null;
  const first = blankRunStart(original, blankIndex);
  const end = blankRunEnd(original, blankIndex);
  const left = original[first - 1];
  const right = original[end];
  const side = structuralSeparatorSide(left?.kind, right?.kind, end - first > 1,
    right && state.sliceDoc(right.from, right.to));
  if (!atomic && side === null) return null;
  const structural = side !== null || requiresStructuralSeparator(block.kind);
  const units = structural ? roles.editable : original;
  const index = units.indexOf(blank);
  if (index < 0 || units[index + direction] !== block ||
      intersectsSemanticFold(state, block.from, block.to)) return null;

  // Additional editable blanks remain removable even at EOF. The sole
  // writing destination beside an editable owner is governed by its
  // boundary merge policy; this ordinary blank path must not bypass it.
  if (!atomic && blank === units[units.length - 1] && block.kind !== 'BlankLine') return null;
  const expected = units.filter(unit => unit !== blank);
  let changes: ReturnType<EditorState['changes']>;
  let selection: EditorSelection;
  if (structural) {
    const plan = planLogicalBlockSequence(state, expected);
    if (!plan?.change || intersectsSemanticFold(state, plan.change.from, plan.change.to)) return null;
    const target = plan.placements[expected.indexOf(block)];
    if (!target) return null;
    changes = state.changes(plan.change);
    selection = atomic ? EditorSelection.single(target.from, target.to)
      : EditorSelection.single(direction < 0 ? target.to : target.from);
  } else {
    const from = direction < 0 ? block.to : blank.from;
    const to = direction < 0 ? blank.to : block.from;
    if (from >= to || !/^[ \t\n]+$/.test(state.sliceDoc(from, to)) ||
        intersectsSemanticFold(state, from, to)) return null;
    changes = state.changes({ from, to });
    selection = EditorSelection.single(changes.mapPos(block.from, 1), changes.mapPos(block.to, -1));
  }

  const terminal = planTerminalEditableLine(state, changes);
  if (!terminal) return null;
  const tr = state.update({
    changes: terminal.changes, selection,
    effects: atomic ? [setSemanticBlockMode.of(true), semanticSelectionTransition.of({ before: null, after: selection })] : [],
    annotations: isolateHistory.of('full'), userEvent: atomic ? 'delete.semanticBlock.boundary' : 'delete', scrollIntoView: true,
  });
  // No normalizer may introduce additional changes in this particular edit.
  // Retain the ordinary path's explicit changed-document requirement.
  if ((!structural && !tr.docChanged) || !tr.newDoc.eq(terminal.preview.doc) ||
      !ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
      inSemanticBlockMode(tr.state) !== atomic || !tr.newSelection.eq(selection)) return null;
  const next = structural ? sourceBoundaryRoles(tr.state)?.editable : semanticBlocks(tr.state);
  if (terminal.addedTrailingLine) expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
  if (!next || !matchesBlockSequence(state, expected, tr.state, next)) return null;
  if (!atomic) return isSafeDeletionCaret(tr.state, tr.newSelection.main.head) ? tr : null;
  const actual = selectedSemanticBlocks(tr.state);
  return actual?.length === 1 && actual[0] === next[expected.indexOf(block)] ? tr : null;
}

/** Admit a policy-driven text join through the existing root transaction. */
export function planBoundaryMerge(state: EditorState, left: SemanticBlockRange,
  right: SemanticBlockRange): Transaction | null | undefined {
  const plan = planStructuralBoundaryMerge(state, left, right);
  if (!plan) return plan;
  if (inSemanticBlockMode(state) || state.selection.ranges.length !== 1 ||
      !state.selection.main.empty || state.selection.main.head !== right.from ||
      intersectsSemanticFold(state, left.from, right.to)) return null;
  let folded = false;
  plan.changes.iterChangedRanges((from, to) => {
    if (intersectsSemanticFold(state, from, to)) folded = true;
  });
  if (folded) return null;
  const terminal = planTerminalEditableLine(state, plan.changes);
  if (!terminal) return null;
  const selection = EditorSelection.single(plan.caret);
  const tr = state.update({
    changes: terminal.changes, selection, annotations: isolateHistory.of('full'),
    userEvent: 'delete.boundary.merge', scrollIntoView: true,
  });
  if (!tr.docChanged || !tr.newDoc.eq(terminal.preview.doc) ||
      !tr.newSelection.eq(selection) || inSemanticBlockMode(tr.state) ||
      !isSafeDeletionCaret(tr.state, plan.caret)) return null;
  return tr;
}

/** Swap one proven contiguous run with its adjacent member. The physical
 * planner supplies original units; the logical planner supplies its current
 * destination occurrences. Neither policy is inferred from equal text. */
function swapAdjacentRun<T>(sequence: T[], start: number, run: readonly T[], neighbor: T,
  direction: -1 | 1): void {
  sequence.splice(direction < 0 ? start - 1 : start, run.length + 1,
    ...(direction < 0 ? [...run, neighbor] : [neighbor, ...run]));
}

function planMove(state: EditorState, direction: -1 | 1): Transaction | null {
  const blocks = semanticBlocks(state);
  if (!blocks) return null;
  const selected = selectedSemanticBlocks(state);
  if (!selected?.length) return null;
  const members = new Set(selected);
  const expected = [...blocks];
  const changes: { from: number; to: number; insert: string }[] = [];
  const relocations: ImageUiRelocation[] = [];
  const mapped: { anchor: number; head: number; editFrom: number; offset: number; length: number }[] = [];
  for (const range of state.selection.ranges) {
    const first = blocks.findIndex(block => block.from === range.from);
    const last = blocks.findIndex(block => block.to === range.to);
    const neighbor = blocks[direction < 0 ? first - 1 : last + 1];
    if (first < 0 || last < first || !neighbor) return null;
    const from = direction < 0 ? neighbor.from : range.from;
    const to = direction < 0 ? range.to : neighbor.to;
    if (intersectsSemanticFold(state, from, to)) return null;
    const units = blocks.slice(first, last + 1);
    const region = direction < 0 ? [neighbor, ...units] : [...units, neighbor];
    const desired = [...region];
    swapAdjacentRun(desired, direction < 0 ? 1 : 0, units, neighbor, direction);
    const plan = planLogicalBlockSequence(state, desired, region);
    // The ordinary route preserves the same local length; boundary
    // changes belong to the existing structural sequence route. This
    // keeps disjoint swaps independent without rewriting intervening
    // unselected source or relocating an unrelated fold.
    if (!plan || plan.expected.length !== to - from) return null;
    const firstMoved = plan.placements[direction < 0 ? 0 : 1];
    const lastMoved = plan.placements[direction < 0 ? units.length - 1 : units.length];
    const adjacent = plan.placements[direction < 0 ? units.length : 0];
    if (!firstMoved || !lastMoved || !adjacent ||
        lastMoved.to - firstMoved.from !== range.to - range.from ||
        plan.expected.slice(firstMoved.from - from, lastMoved.to - from) !== state.sliceDoc(range.from, range.to)) return null;
    const offset = firstMoved.from - from;
    changes.push({ from, to, insert: plan.expected });
    relocations.push(...captureImageUiRelocations(state, range, firstMoved.from),
      ...captureImageUiRelocations(state, neighbor, adjacent.from));
    swapAdjacentRun(expected, first, units, neighbor, direction);
    mapped.push({ anchor: range.anchor, head: range.head, editFrom: from, offset, length: range.to - range.from });
  }
  if (displacesRequiredTerminalLine(state, expected)) return null;
  const changeSet = state.changes(changes);
  const terminal = planTerminalEditableLine(state, changeSet);
  if (!terminal) return null;
  const selection = EditorSelection.create(mapped.map(range => {
    const start = changeSet.mapPos(range.editFrom, -1) + range.offset;
    return range.anchor <= range.head ? EditorSelection.range(start, start + range.length)
      : EditorSelection.range(start + range.length, start);
  }), state.selection.mainIndex);
  const tr = state.update({
    changes: terminal.changes, selection, effects: [setSemanticBlockMode.of(true),
      ...(relocations.length ? [relocateImageUiState.of(relocations)] : [])],
    annotations: isolateHistory.of('full'), userEvent: 'input.semanticBlock.move', scrollIntoView: true,
  });
  if (!tr.docChanged || !ensureSyntaxTree(tr.state, tr.newDoc.length, 50)) return null;
  if (relocations.length && validImageUiRelocations(tr).length !== relocations.length) return null;
  if (terminal.addedTrailingLine) expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
  const next = semanticBlocks(tr.state);
  if (!next || !matchesBlockSequence(state, expected, tr.state, next) ||
      !inSemanticBlockMode(tr.state)) return null;
  const actual = selectedSemanticBlocks(tr.state);
  const intended = next.filter((_unit, index) => members.has(expected[index]!));
  if (!actual || actual.length !== intended.length ||
      actual.some((unit, index) => unit !== intended[index])) return null;
  return tr;
}

/** Table-boundary mutations use the shared logical sequence planner.
 * Selection members now exclude derived structural separators but
 * their native source ranges retain any interior separator bytes.
 * Return undefined when the command does not touch a table boundary,
 * retaining existing non-table policy.
 * Null means the logical command was refused; never fall through to an
 * unsafe physical-line operation in that case. */
function planTableBoundaryOperation(state: EditorState, operation: SemanticBlockOperation,
  nativeMove?: { members: readonly SemanticBlockRange[]; range: SelectionRange }): Transaction | null | undefined {
  const roles = sourceBoundaryRoles(state);
  if (!roles || !roles.raw.some(unit => requiresStructuralSeparator(unit.kind))) return undefined;
  const selected = nativeMove?.members ?? selectedSemanticBlocks(state);
  if (!selected?.length) return null;
  const members = new Set(selected);
  if (!members.size) return null;
  const records = roles.editable.map(unit => ({ unit, selected: members.has(unit), copy: false }));
  const runs = contiguousMemberRuns(records, record => record.selected);
  const desired = [...records];
  if (operation === 'delete') {
    desired.splice(0, desired.length, ...records.filter(record => !record.selected));
  } else if (operation === 'duplicate') {
    for (const { start, end } of [...runs].reverse()) {
      const copies = records.slice(start, end).map(record => ({ ...record, copy: true }));
      desired.splice(end, 0, ...copies);
    }
  } else {
    const up = operation === 'moveUp';
    if (runs.some(run => up ? run.start === 0 : run.end === records.length)) return null;
    for (const { start, end } of up ? runs : [...runs].reverse()) {
      const neighbor = desired[up ? start - 1 : end]!;
      swapAdjacentRun(desired, start, desired.slice(start, end), neighbor, up ? -1 : 1);
    }
  }

  if ((operation === 'moveUp' || operation === 'moveDown') &&
      displacesRequiredTerminalLine(state, desired.map(record => record.unit))) return null;
  const plan = planLogicalBlockSequence(state, desired.map(record => record.unit));
  if (!plan?.change) return null;
  const change = plan.change;
  const touchesBoundary = roles.raw.some(unit =>
    (requiresStructuralSeparator(unit.kind) || roles.structural.has(unit)) && unit.from <= change.to && unit.to >= change.from);
  if (!touchesBoundary) return undefined;
  // Semantic operations keep their established protected-fold contract.
  // Ordinary line movement may relocate an entire existing fold, but only
  // when every source unit of that fold moves together without alteration.
  const relocatedFolds: { from: number; to: number }[] = [];
  if (intersectsSemanticFold(state, change.from, change.to)) {
    if (!nativeMove) return null;
    let valid = true;
    foldedRanges(state).between(change.from, change.to, (from, to) => {
      if (!valid) return;
      const owner = roles.editable.find(unit => unit.from <= from && unit.to >= from);
      const endOwner = roles.editable.find(unit => unit.from <= to && unit.to >= to);
      if (!owner || !endOwner || owner.from < change.from || endOwner.to > change.to) {
        valid = false; return;
      }
      const first = plan.placements.find(place => place.original === owner);
      const last = plan.placements.find(place => place.original === endOwner);
      if (!first || !last) { valid = false; return; }
      const mappedFrom = first.from + from - owner.from;
      const mappedTo = last.from + to - endOwner.from;
      if (mappedFrom >= mappedTo || plan.expected.slice(mappedFrom, mappedTo) !== state.sliceDoc(from, to)) {
        valid = false; return;
      }
      // Equal text alone is not proof of identity when duplicates exist.
      const originals = roles.editable.filter(unit => unit.from >= owner.from && unit.to <= endOwner.to);
      const moved = plan.placements.filter(place => place.from >= first.from && place.to <= last.to);
      if (moved.length !== originals.length || moved.some((place, i) => place.original !== originals[i])) {
        valid = false; return;
      }
      relocatedFolds.push({ from: mappedFrom, to: mappedTo });
    });
    if (!valid) return null;
  }

  // Rewritten source spans may contain unchanged occurrences as well as
  // moved ones. Relocate each surviving original exactly once; a copy
  // starts with default transient UI, as with existing duplication.
  const relocations: ImageUiRelocation[] = [];
  desired.forEach((record, index) => {
    const unit = record.unit;
    if (!record.copy && unit.from < change.to && unit.to > change.from) {
      relocations.push(...captureImageUiRelocations(state, unit, plan.placements[index]!.from));
    }
  });

  const selecting = !nativeMove && operation !== 'delete';
  const intendedIndices: number[] = [];
  const ranges: ReturnType<typeof EditorSelection.range>[] = [];
  let mainIndex = 0;
  const oldMain = state.selection.main;
  const isIntended = (record: typeof records[number]) => selecting && record.selected &&
    (operation !== 'duplicate' || record.copy);
  for (const { start, end } of contiguousMemberRuns(desired, isIntended)) {
    for (let i = start; i < end; i++) intendedIndices.push(i);
    const from = plan.placements[start]!.from;
    const to = plan.placements[end - 1]!.to;
    const original = desired[start]!.unit;
    const oldRange = state.selection.ranges.find(range => original.from >= range.from && original.to <= range.to);
    if (desired.slice(start, end).some(record => record.unit.from >= oldMain.from && record.unit.to <= oldMain.to)) mainIndex = ranges.length;
    ranges.push(oldRange && oldRange.head < oldRange.anchor ? EditorSelection.range(to, from) : EditorSelection.range(from, to));
  }
  if (selecting && !ranges.length) return null;
  const deletionLanding = !nativeMove && operation === 'delete'
    ? planSemanticDeletionLanding(state, state.changes(change), Math.min(change.from, plan.expected.length))
    : undefined;
  if (deletionLanding === null) return null;
  const terminal = selecting || nativeMove ? planTerminalEditableLine(state, state.changes(change)) : undefined;
  if (terminal === null) return null;
  let selection = selecting
    ? EditorSelection.create(ranges, mainIndex)
    : EditorSelection.single(deletionLanding?.caret ?? Math.min(change.from, plan.expected.length));
  if (nativeMove) {
    // Preserve the native selection's direction and offset within the
    // moved source occurrence, not its old absolute position.
    const mapEndpoint = (position: number) => {
      const unit = nativeMove.members.find(member => member.from <= position && member.to >= position);
      const placement = plan.placements.find(place => place.original === unit);
      return unit && placement ? placement.from + position - unit.from : null;
    };
    const anchor = mapEndpoint(nativeMove.range.anchor), head = mapEndpoint(nativeMove.range.head);
    if (anchor === null || head === null) return null;
    selection = EditorSelection.single(anchor, head);
  }
  const tr = state.update({
    changes: deletionLanding?.changes ?? terminal?.changes ?? change, selection,
    effects: [setSemanticBlockMode.of(selecting),
      ...relocatedFolds.map(range => foldEffect.of(range)),
      ...(relocations.length ? [relocateImageUiState.of(relocations)] : [])],
    annotations: isolateHistory.of('full'),
    userEvent: nativeMove ? 'move.line' : operation === 'delete' ? 'delete.semanticBlock' :
      operation === 'duplicate' ? 'input.semanticBlock.duplicate' : 'input.semanticBlock.move',
    scrollIntoView: true,
  });
  if (!tr.docChanged || !ensureSyntaxTree(tr.state, tr.newDoc.length, 100)) return null;
  if (relocations.length && validImageUiRelocations(tr).length !== relocations.length) return null;
  const next = sourceBoundaryRoles(tr.state);
  if (!next) return null;
  const expected = desired.map(record => record.unit);
  if (deletionLanding?.addedTrailingLine || terminal?.addedTrailingLine) {
    expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
  }
  if (deletionLanding && (!tr.newSelection.main.empty || inSemanticBlockMode(tr.state) ||
      !isSafeDeletionCaret(tr.state, tr.newSelection.main.head))) return null;
  // An entirely empty document has no source-backed unit.
  if (!tr.newDoc.length && expected.length === 1 && expected[0]!.kind === 'BlankLine') expected.pop();
  if (!matchesBlockSequence(state, expected, tr.state, next.editable)) return null;
  if (nativeMove) {
    if (!tr.newSelection.eq(selection) || inSemanticBlockMode(tr.state)) return null;
    // Existing fold state must be present at every relocated address.
    for (const range of relocatedFolds) {
      let found = false;
      foldedRanges(tr.state).between(range.from, range.to, (from, to) => {
        if (from === range.from && to === range.to) found = true;
      });
      if (!found) return null;
    }
  }
  if (selecting) {
    const actual = selectedSemanticBlocks(tr.state);
    if (!inSemanticBlockMode(tr.state) || !actual || actual.length !== intendedIndices.length ||
        actual.some((unit, index) => unit !== next.editable[intendedIndices[index]!])) return null;
  }
  return tr;
}

/** Entry point for the existing ordinary Alt+Arrow command. Only claim
 * moves that can affect a table or one of its structural separators.
 * Preserve the physical line/fold span provided by the existing owner;
 * never let a partial canonical unit fall through and split a table.
 *
 * undefined = not a table-boundary move, existing command continues.
 * null = claimed but unsafe, consume without mutating.
 */
export function planNativeTableBoundaryMove(state: EditorState, direction: -1 | 1,
  span: { from: number; to: number }): Transaction | null | undefined {
  if (state.readOnly || inSemanticBlockMode(state)) return undefined;
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  const firstLine = state.doc.lineAt(span.from);
  const lastLine = state.doc.lineAt(span.to);
  const adjacentNumber = direction < 0 ? firstLine.number - 1 : lastLine.number + 1;
  const adjacent = adjacentNumber >= 1 && adjacentNumber <= state.doc.lines
    ? state.doc.line(adjacentNumber) : null;
  const from = Math.min(span.from, adjacent?.from ?? span.from);
  const to = Math.max(span.to, adjacent?.to ?? span.to);
  // A physical-line reorder wholly inside one editable boundary owner
  // cannot move its root boundary. Preserve native quote line editing.
  if (roles.raw.some(unit => requiresStructuralSeparator(unit.kind) &&
      !isAtomicSourceBlockKind(unit.kind) && unit.from <= from && unit.to >= to)) return undefined;
  if (!roles.raw.some(unit => (requiresStructuralSeparator(unit.kind) || roles.structural.has(unit)) &&
      unit.from <= to && unit.to >= from)) return undefined;

  const blocks = roles.selectable;
  const first = blockIndexAt(blocks, span.from);
  const last = blockIndexAt(blocks, span.to);
  if (state.selection.ranges.length !== 1 || first < 0 || last < first ||
      blocks[first]!.from !== span.from || blocks[last]!.to !== span.to ||
      blocks.slice(first, last + 1).some(unit => unit.kind === 'Table')) return null;
  const members = blocks.slice(first, last + 1);
  return planTableBoundaryOperation(state, direction < 0 ? 'moveUp' : 'moveDown',
    { members, range: state.selection.main }) ?? null;
}

/**
 * Build one ordinary, filtered root transaction. No replacement document,
 * separate undo stack, clipboard writer, or bypass of the host's admission
 * callback. Keep outside separators intact rather than joining neighbors.
 *
 * Duplicate prefers one physical-line boundary, with a validated
 * blank separator fallback for structures that need it. The shared normalization filters still
 * own list numbering and embed boundary rules. Reject if the copied
 * structure cannot be resolved into the same sequence of block kinds.
 */
export function planSemanticBlockOperation(
  state: EditorState, operation: SemanticBlockOperation,
): Transaction | null {
  if (state.readOnly || !inSemanticBlockMode(state)) return null;
  const selected = selectedSemanticBlocks(state);
  if (!selected?.length) return null;
  const logical = planTableBoundaryOperation(state, operation);
  if (logical !== undefined) return logical;
  if (operation === 'moveUp' || operation === 'moveDown') return planMove(state, operation === 'moveUp' ? -1 : 1);
  return planDeleteOrDuplicate(state, operation, false) ??
    (operation === 'duplicate' ? planDeleteOrDuplicate(state, operation, true) : null);
}

function planDeleteOrDuplicate(state: EditorState, operation: 'delete' | 'duplicate', structuralGap: boolean): Transaction | null {
  const selected = selectedSemanticBlocks(state);
  if (!selected?.length) return null;
  const { ranges, main } = state.selection;
  const { from } = main;
  const original = semanticBlocks(state);
  if (!original) return null;
  const members = new Set(selected);
  const planned: {
    range: SelectionRange;
    units: readonly SemanticBlockRange[];
    change: { from: number; to: number; insert: string };
    copyOffset: number;
    extraGap: boolean;
  }[] = [];
  for (const range of ranges) {
    const first = blockIndexAt(original, range.from), last = blockIndexAt(original, range.to);
    if (first < 0 || last < first || original[first]!.from !== range.from ||
        original[last]!.to !== range.to) return null;
    const units = original.slice(first, last + 1);
    if (units.some(unit => !members.has(unit))) return null;
    const desired = operation === 'delete' ? [] : [...units, ...units];
    const plan = planLogicalBlockSequence(state, desired, units);
    if (!plan?.change) return null;
    if (operation === 'delete') {
      planned.push({ range, units, change: plan.change, copyOffset: 0, extraGap: false });
      continue;
    }
    const firstCopy = plan.placements[units.length];
    const lastCopy = plan.placements[plan.placements.length - 1];
    // This route is a local insertion only. Changes to a surrounding
    // structural boundary are owned by the existing structural route.
    if (!firstCopy || !lastCopy || plan.change.from !== range.to || plan.change.to !== range.to ||
        firstCopy.from !== range.to + 1 || lastCopy.to !== range.to + plan.change.insert.length ||
        lastCopy.to - firstCopy.from !== range.to - range.from) return null;
    // Retain the existing proof-gated alternate boundary for an
    // imported construct whose copy cannot parse independently with
    // one newline. It adjusts only the planner's new insertion.
    const extraGap = structuralGap && units[0]?.kind !== 'BlankLine' &&
      units[units.length - 1]?.kind !== 'BlankLine' &&
      units.some(unit => unit.kind !== 'Paragraph' && unit.kind !== 'BlankLine');
    planned.push({ range, units, change: { ...plan.change,
      insert: extraGap ? '\n' + plan.change.insert : plan.change.insert },
      copyOffset: firstCopy.from - range.to + Number(extraGap), extraGap });
  }
  const changes = state.changes(planned.map(plan => plan.change));
  const deletionLanding = operation === 'delete'
    ? planSemanticDeletionLanding(state, changes, changes.mapPos(from, -1))
    : undefined;
  if (deletionLanding === null) return null;
  const terminal = operation === 'duplicate' ? planTerminalEditableLine(state, changes) : undefined;
  if (terminal === null) return null;
  const selection = operation === 'delete'
    ? EditorSelection.single(deletionLanding!.caret)
    : EditorSelection.create(planned.map(({ range, copyOffset }) => {
        const start = changes.mapPos(range.to, -1) + copyOffset;
        const end = changes.mapPos(range.to, 1);
        return range.anchor <= range.head ? EditorSelection.range(start, end) : EditorSelection.range(end, start);
      }), state.selection.mainIndex);
  const tr = state.update({
    changes: deletionLanding?.changes ?? terminal?.changes ?? changes, selection,
    // Keep the newly created copies selected, including disjoint runs.
    effects: setSemanticBlockMode.of(operation === 'duplicate'),
    annotations: isolateHistory.of('full'),
    userEvent: operation === 'delete' ? 'delete.semanticBlock' : 'input.semanticBlock.duplicate',
    scrollIntoView: true,
  });
  if (!tr.docChanged || !ensureSyntaxTree(tr.state, tr.newDoc.length, 50)) return null;
  const next = semanticBlocks(tr.state);
  if (!next) return null;

  // Validate the whole sequence, including the two neighboring units.
  // In particular an unclosed fence or a lazy continuation must not
  // absorb a duplicated block or change a neighbor's ownership.
  const copiesAtEnd = new Map(planned.map(plan => [plan.units[plan.units.length - 1]!, plan]));
  const expected: typeof original[number][] = [];
  const copiedIndices: number[] = [];
  for (const block of original) {
    const member = members.has(block);
    if (operation !== 'delete' || !member) expected.push(block);
    if (operation === 'duplicate') {
      const plan = copiesAtEnd.get(block);
      if (plan) {
        // The proof-gated extra delimiter is not a copied member.
        if (plan.extraGap) expected.push({ from: block.to, to: block.to, kind: 'BlankLine' });
        for (const unit of plan.units) {
          copiedIndices.push(expected.length);
          expected.push(unit);
        }
      }
    }
  }
  if (deletionLanding?.addedTrailingLine || terminal?.addedTrailingLine) {
    expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
  }
  if (deletionLanding && (!tr.newSelection.main.empty || inSemanticBlockMode(tr.state) ||
      !isSafeDeletionCaret(tr.state, tr.newSelection.main.head))) return null;
  // An empty document's implicit caret line has no source unit.
  if (!tr.newDoc.length && operation === 'delete' && expected.length === 1 &&
      expected[0]!.kind === 'BlankLine' && expected[0]!.from === expected[0]!.to) expected.pop();
  if (!matchesBlockSequence(state, expected, tr.state, next)) return null;
  if (operation === 'duplicate') {
    const copies = selectedSemanticBlocks(tr.state);
    if (!inSemanticBlockMode(tr.state) || !copies ||
        copies.length !== copiedIndices.length ||
        copies.some((unit, index) => unit !== next[copiedIndices[index]!])) return null;
  }
  // Outside the explicit edit, only the existing shared structural
  // normalizers may change source. Their behavior is covered by their
  // own contracts; this planner doesn't implement renumbering.
  return tr;
}

export function runSemanticBlockOperation(view: EditorView, operation: SemanticBlockOperation): boolean {
  if (view.composing || !inSemanticBlockMode(view.state)) return false;
  const tr = planSemanticBlockOperation(view.state, operation);
  if (tr) view.dispatch(tr);
  // Even a rejected plan must consume this semantic-mode command;
  // default text deletion/duplication would bypass its validation.
  return true;
}
