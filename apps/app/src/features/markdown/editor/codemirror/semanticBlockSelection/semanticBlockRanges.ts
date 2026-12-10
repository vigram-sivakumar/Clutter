import { ensureSyntaxTree, foldedRanges } from '@codemirror/language';
import { EditorSelection, type EditorState } from '@codemirror/state';
import { blockIndexAt, isAtomicSourceBlockKind, sourceBoundaryRoles, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';

// Raw source consumers retain the canonical partition. Selection works
// on the derived selectable members of that same partition.
export function logicalSemanticBlocks(state: EditorState): readonly SemanticBlockRange[] | null {
  return sourceBoundaryRoles(state)?.selectable ?? null;
}
export { blockIndexAt, semanticBlocks, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';

export function intersectsSemanticFold(state: EditorState, from: number, to: number): boolean {
  let result = false;
  foldedRanges(state).between(from, Math.min(state.doc.length, to + 1), (foldFrom, foldTo) => {
    if (foldFrom <= to && foldTo > from) result = true;
  });
  return result;
}

/**
 * Source-backed single/contiguous selection. Direction is preserved and
 * inter-block separators are included only when spanning blocks.
 * Reject folds until their destructive-command policy is established.
 */
export function semanticBlockSpan(
  state: EditorState, anchor: number, head: number,
): EditorSelection | null {
  const blocks = logicalSemanticBlocks(state);
  if (!blocks) return null;
  const first = blockIndexAt(blocks, anchor);
  const last = blockIndexAt(blocks, head);
  if (first < 0 || last < 0) return null;
  const from = blocks[Math.min(first, last)]!.from;
  const to = blocks[Math.max(first, last)]!.to;
  if (intersectsSemanticFold(state, from, to)) return null;
  return first <= last ? EditorSelection.single(from, to) : EditorSelection.single(to, from);
}

/** Validate every native range, including non-contiguous selection. */
export function selectedSemanticBlocks(state: EditorState, selection = state.selection): readonly SemanticBlockRange[] | null {
  const blocks = logicalSemanticBlocks(state);
  if (!blocks) return null;
  const result: SemanticBlockRange[] = [];
  for (const range of selection.ranges) {
    if (intersectsSemanticFold(state, range.from, range.to)) return null;
    const first = blockIndexAt(blocks, range.from);
    const last = blockIndexAt(blocks, range.to);
    if (first < 0 || last < first || blocks[first]!.from !== range.from ||
        blocks[last]!.to !== range.to) return null;
    if (range.empty && blocks[first]!.kind !== 'BlankLine') return null;
    result.push(...blocks.slice(first, last + 1));
  }
  return result.length ? result : null;
}

/** Ordered, maximal half-open runs over the caller's canonical projection.
 * Membership is occurrence-specific; equal source bytes do not merge units. */
export function contiguousMemberRuns<T>(units: readonly T[], includes: (unit: T) => boolean):
  { start: number; end: number }[] {
  const runs: { start: number; end: number }[] = [];
  for (let i = 0; i < units.length;) {
    if (!includes(units[i]!)) { i++; continue; }
    const start = i;
    while (i < units.length && includes(units[i]!)) i++;
    runs.push({ start, end: i });
  }
  return runs;
}

/** Canonical contiguous runs preserve intervening source separators.
 * Disjoint runs never select a skipped block or a parked caret.
 */
export function selectionForBlocks(
  state: EditorState, members: readonly SemanticBlockRange[], head: SemanticBlockRange,
): EditorSelection | null {
  const blocks = logicalSemanticBlocks(state);
  if (!blocks || !members.length) return null;
  // A structural separator must never become a requested selection member.
  if (members.some(member => !blocks.includes(member)) || !members.includes(head)) return null;
  const selected = new Set(members.map(block => block.from));
  const ranges: ReturnType<typeof EditorSelection.range>[] = [];
  let main = 0;
  for (const { start, end } of contiguousMemberRuns(blocks, block => selected.has(block.from))) {
    const first = blocks[start]!, last = blocks[end - 1]!;
    if (intersectsSemanticFold(state, first.from, last.to)) return null;
    if (head.from >= first.from && head.to <= last.to) main = ranges.length;
    ranges.push(head.from === first.from && first !== last
      ? EditorSelection.range(last.to, first.from)
      : EditorSelection.range(first.from, last.to));
  }
  return ranges.length ? EditorSelection.create(ranges, main) : null;
}

export function toggleSemanticBlock(state: EditorState, position: number): EditorSelection | null {
  const blocks = logicalSemanticBlocks(state);
  const selected = selectedSemanticBlocks(state);
  if (!blocks || !selected) return null;
  const target = blocks[blockIndexAt(blocks, position)];
  if (!target) return null;
  const next = selected.includes(target) ? selected.filter(block => block !== target) : [...selected, target];
  // The view-level toggle owner handles final-member dismissal; this
  // resolver never manufactures a selection with no members.
  if (!next.length) return null;
  return selectionForBlocks(state, next, next.includes(target) ? target : next[next.length - 1]!);
}

/** The canonical source-ownership check, shared by pointer, keyboard
 * and widget admission. No widening into a containing paragraph/list.
 * Whitespace may belong to the same physical line, not a separator. */
export function atomicBlockOwnsSource(state: EditorState, block: SemanticBlockRange,
  source: { from: number; to: number }): boolean {
  return isAtomicSourceBlockKind(block.kind) &&
    Number.isInteger(source.from) && Number.isInteger(source.to) &&
    source.from < source.to && block.from <= source.from && block.to >= source.to &&
    /^[ \t]*$/.test(state.sliceDoc(block.from, source.from)) &&
    /^[ \t]*$/.test(state.sliceDoc(source.to, block.to));
}

export function atomicBlockForSource(state: EditorState, source: { from: number; to: number }): SemanticBlockRange | null {
  return logicalSemanticBlocks(state)?.find(block => atomicBlockOwnsSource(state, block, source)) ?? null;
}

/** Translate a widget or insertion producer's exact source ranges to
 * canonical root units. Never widen a nested object to its parent item,
 * or a mixed inline image to its enclosing paragraph. */
export function selectionForAtomicSources(state: EditorState,
  sources: readonly { from: number; to: number }[]): EditorSelection | null {
  if (!sources.length || !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const blocks = logicalSemanticBlocks(state);
  if (!blocks) return null;
  const units: SemanticBlockRange[] = [];
  for (const source of sources) {
    const unit = blocks.find(block => atomicBlockOwnsSource(state, block, source));
    if (!unit) return null;
    units.push(unit);
  }
  return selectionForBlocks(state, units, units[units.length - 1]!);
}
