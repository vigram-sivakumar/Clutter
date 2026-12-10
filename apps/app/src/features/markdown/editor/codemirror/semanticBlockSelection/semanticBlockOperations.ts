import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree, foldedRanges, foldEffect, syntaxTree } from '@codemirror/language';
import { EditorSelection, type EditorState, type SelectionRange, type Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { inSemanticBlockMode, setSemanticBlockMode } from './semanticBlockMode';
import { semanticSelectionTransition } from './semanticBlockHistory';
import { captureImageUiRelocations } from '../image/occurrenceRelocation';
import { relocateImageUiState, validImageUiRelocations, type ImageUiRelocation } from '../image/imageUiState';
import { intersectsSemanticFold, semanticBlocks, logicalSemanticBlocks, selectedSemanticBlocks, type SemanticBlockRange } from './semanticBlockRanges';
import { blockIndexAt, sourceBoundaryRoles } from '../blockOwnership/sourceBlockPartition';
import { planLogicalBlockSequence } from '../blockOwnership/logicalBlockSequence';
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

/** Native clipboard paste must preserve every unselected unit, including
 * its boundaries. Do not allow a newly pasted unclosed fence or lazy
 * continuation to consume a neighbor. */
export function preservesUnselectedBlocks(tr: Transaction): boolean {
  const previous = logicalSemanticBlocks(tr.startState);
  const selected = selectedSemanticBlocks(tr.startState);
  if (!previous || !selected || !ensureSyntaxTree(tr.state, tr.newDoc.length, 50)) return false;
  const next = logicalSemanticBlocks(tr.state);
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

/** Remove exactly one adjacent editable blank unit and select the original
 * neighbour in the same root transaction. Validate the final filtered
 * source partition, just as move/delete/duplicate do. A separator needed
 * by the grammar is not disposable; the caller can select without editing.
 */
export function planBoundaryBlankRemoval(
  state: EditorState, blank: SemanticBlockRange, block: SemanticBlockRange, direction: -1 | 1,
): Transaction | null {
  const roles = sourceBoundaryRoles(state);
  const original = roles?.raw;
  if (state.readOnly || !roles || !original || blank.kind !== 'BlankLine' ||
      roles.structural.has(blank) || requiredTerminalEditableLine(state) === blank ||
      !['Embed', 'Image', 'Table', 'FencedCode'].includes(block.kind)) return null;

  if (block.kind === 'Table') {
    const logical = roles.editable;
    const index = logical.indexOf(blank);
    if (index < 0 || logical[index + direction] !== block ||
        intersectsSemanticFold(state, block.from, block.to)) return null;
    const expected = logical.filter(unit => unit !== blank);
    const plan = planLogicalBlockSequence(state, expected);
    if (!plan?.change || intersectsSemanticFold(state, plan.change.from, plan.change.to)) return null;
    const target = plan.placements[expected.indexOf(block)];
    if (!target) return null;
    const selection = EditorSelection.single(target.from, target.to);
    const terminal = planTerminalEditableLine(state, state.changes(plan.change));
    if (!terminal) return null;
    const tr = state.update({
      changes: terminal.changes, selection,
      effects: [setSemanticBlockMode.of(true), semanticSelectionTransition.of({ before: null, after: selection })],
      annotations: isolateHistory.of('full'), userEvent: 'delete.semanticBlock.boundary', scrollIntoView: true,
    });
    if (!tr.newDoc.eq(terminal.preview.doc) ||
        !ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
        !inSemanticBlockMode(tr.state) || !tr.newSelection.eq(selection)) return null;
    const next = sourceBoundaryRoles(tr.state)?.editable;
    if (terminal.addedTrailingLine) expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
    if (!next || next.length !== expected.length ||
        next.some((unit, i) => !matches(state, expected[i]!, tr.state, unit))) return null;
    const actual = selectedSemanticBlocks(tr.state);
    return actual?.length === 1 && actual[0] === next[expected.indexOf(block)] ? tr : null;
  }

  const index = original.indexOf(blank);
  if (index < 0 || original[index + direction] !== block ||
      intersectsSemanticFold(state, block.from, block.to)) return null;
  const from = direction < 0 ? block.to : blank.from;
  const to = direction < 0 ? blank.to : block.from;
  if (from >= to || !/^[ \t\n]+$/.test(state.sliceDoc(from, to)) ||
      intersectsSemanticFold(state, from, to)) return null;
  const changes = state.changes({ from, to });
  const selection = EditorSelection.single(changes.mapPos(block.from, 1), changes.mapPos(block.to, -1));
  const terminal = planTerminalEditableLine(state, changes);
  if (!terminal) return null;
  const tr = state.update({
    changes: terminal.changes, selection,
    effects: [setSemanticBlockMode.of(true), semanticSelectionTransition.of({ before: null, after: selection })],
    annotations: isolateHistory.of('full'), userEvent: 'delete.semanticBlock.boundary', scrollIntoView: true,
  });
  // No normalizer may introduce additional changes in this particular edit.
  // A changed kind, merged table, absorbed line or stale range is refused.
  if (!tr.docChanged || !tr.newDoc.eq(terminal.preview.doc) ||
      !ensureSyntaxTree(tr.state, tr.newDoc.length, 100) ||
      !inSemanticBlockMode(tr.state) || !tr.newSelection.eq(selection)) return null;
  const next = semanticBlocks(tr.state);
  const expected = original.filter(unit => unit !== blank);
  if (terminal.addedTrailingLine) expected.push({ from: state.doc.length, to: state.doc.length, kind: 'BlankLine' });
  if (!next || next.length !== expected.length ||
      next.some((unit, i) => !matches(state, expected[i]!, tr.state, unit))) return null;
  const actual = selectedSemanticBlocks(tr.state);
  if (!actual || actual.length !== 1 || actual[0] !== next[expected.indexOf(block)]) return null;
  return tr;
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
    const body = state.sliceDoc(range.from, range.to);
    const adjacent = state.sliceDoc(neighbor.from, neighbor.to);
    const gap = direction < 0 ? state.sliceDoc(neighbor.to, range.from) : state.sliceDoc(range.to, neighbor.from);
    const offset = direction < 0 ? 0 : adjacent.length + gap.length;
    changes.push({ from, to, insert: direction < 0 ? body + gap + adjacent : adjacent + gap + body });
    // Swapping contiguous spans keeps the same total length. Therefore
    // disjoint swaps do not shift one another's destination addresses.
    relocations.push(...captureImageUiRelocations(state, range, from + offset),
      ...captureImageUiRelocations(state, neighbor, direction < 0 ? from + body.length + gap.length : from));
    const units = blocks.slice(first, last + 1);
    expected.splice(direction < 0 ? first - 1 : first, units.length + 1,
      ...(direction < 0 ? [...units, neighbor] : [neighbor, ...units]));
    mapped.push({ anchor: range.anchor, head: range.head, editFrom: from, offset, length: body.length });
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
  if (!next || next.length !== expected.length ||
      next.some((unit, index) => !matches(state, expected[index]!, tr.state, unit)) ||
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
  if (!roles || !roles.raw.some(unit => unit.kind === 'Table')) return undefined;
  const selected = nativeMove?.members ?? selectedSemanticBlocks(state);
  if (!selected?.length) return null;
  const members = new Set(selected);
  if (!members.size) return null;
  const records = roles.editable.map(unit => ({ unit, selected: members.has(unit), copy: false }));
  const runs: { start: number; end: number }[] = [];
  for (let i = 0; i < records.length;) {
    if (!records[i]!.selected) { i++; continue; }
    const start = i;
    while (i < records.length && records[i]!.selected) i++;
    runs.push({ start, end: i });
  }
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
      if (up) {
        const neighbor = desired[start - 1]!;
        desired.splice(start - 1, end - start + 1, ...desired.slice(start, end), neighbor);
      } else {
        const neighbor = desired[end]!;
        desired.splice(start, end - start + 1, neighbor, ...desired.slice(start, end));
      }
    }
  }

  if (!nativeMove && (operation === 'moveUp' || operation === 'moveDown') &&
      displacesRequiredTerminalLine(state, desired.map(record => record.unit))) return null;
  const plan = planLogicalBlockSequence(state, desired.map(record => record.unit));
  if (!plan?.change) return null;
  const change = plan.change;
  const touchesBoundary = roles.raw.some(unit =>
    (unit.kind === 'Table' || roles.structural.has(unit)) && unit.from <= change.to && unit.to >= change.from);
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
  for (let i = 0; i < desired.length;) {
    if (!isIntended(desired[i]!)) { i++; continue; }
    const start = i;
    while (i < desired.length && isIntended(desired[i]!)) intendedIndices.push(i++);
    const from = plan.placements[start]!.from;
    const to = plan.placements[i - 1]!.to;
    const original = desired[start]!.unit;
    const oldRange = state.selection.ranges.find(range => original.from >= range.from && original.to <= range.to);
    if (desired.slice(start, i).some(record => record.unit.from >= oldMain.from && record.unit.to <= oldMain.to)) mainIndex = ranges.length;
    ranges.push(oldRange && oldRange.head < oldRange.anchor ? EditorSelection.range(to, from) : EditorSelection.range(from, to));
  }
  if (selecting && !ranges.length) return null;
  const deletionLanding = !nativeMove && operation === 'delete'
    ? planSemanticDeletionLanding(state, state.changes(change), Math.min(change.from, plan.expected.length))
    : undefined;
  if (deletionLanding === null) return null;
  const terminal = selecting ? planTerminalEditableLine(state, state.changes(change)) : undefined;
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
  if (next.editable.length !== expected.length ||
      next.editable.some((unit, index) => !matches(state, expected[index]!, tr.state, unit))) return null;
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
  if (!roles.raw.some(unit => (unit.kind === 'Table' || roles.structural.has(unit)) &&
      unit.from <= to && unit.to >= from)) return undefined;

  const blocks = roles.editable;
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
  // Deleting/cutting only the mandatory trailing line must not create
  // a same-source history event or remove the only editable affordance.
  if (operation === 'delete' && selected.length === 1 &&
      requiredTerminalEditableLine(state) === selected[0]) return null;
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
  // Delete whole physical units, including exactly one adjacent
  // newline. At EOF use the preceding newline instead. Disjoint
  // canonical runs always have at least one unselected intervening unit.
  const separator = (range: { from: number; to: number }) => {
    if (!structuralGap) return '\n';
    const members = selected.filter(unit => unit.from >= range.from && unit.to <= range.to);
    return members.some(unit => unit.kind !== 'Paragraph' && unit.kind !== 'BlankLine') &&
      members[0]?.kind !== 'BlankLine' && members[members.length - 1]?.kind !== 'BlankLine'
      ? '\n\n' : '\n';
  };
  const changes = state.changes(ranges.map(range => operation === 'delete'
    ? range.to < state.doc.length ? { from: range.from, to: range.to + 1 }
      : { from: Math.max(0, range.from - 1), to: range.to }
    : { from: range.to, insert: separator(range) + state.sliceDoc(range.from, range.to) }));
  const deletionLanding = operation === 'delete'
    ? planSemanticDeletionLanding(state, changes, changes.mapPos(from, -1))
    : undefined;
  if (deletionLanding === null) return null;
  const terminal = operation === 'duplicate' ? planTerminalEditableLine(state, changes) : undefined;
  if (terminal === null) return null;
  const selection = operation === 'delete'
    ? EditorSelection.single(deletionLanding!.caret)
    : EditorSelection.create(ranges.map(range => {
        const start = changes.mapPos(range.to, -1) + separator(range).length;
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
  const selectedStarts = new Set(selected.map(block => block.from));
  const expected: typeof original[number][] = [];
  const copiedIndices: number[] = [];
  for (const block of original) {
    const member = selectedStarts.has(block.from);
    if (operation !== 'delete' || !member) expected.push(block);
    if (operation === 'duplicate') {
      const range = ranges.find(range => range.to === block.to);
      if (range) {
        // The necessary Markdown delimiter is a new blank block, not
        // part of the copied run or its selected members.
        if (separator(range).length === 2) expected.push({ from: block.to, to: block.to, kind: 'BlankLine' });
        for (const unit of selected.filter(unit => unit.from >= range.from && unit.to <= range.to)) {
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
  if (next.length !== expected.length ||
      next.some((block, index) => !matches(state, expected[index]!, tr.state, block))) return null;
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
