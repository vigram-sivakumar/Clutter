import { ensureSyntaxTree, foldedRanges } from '@codemirror/language';
import { EditorSelection, type EditorState } from '@codemirror/state';
import { blockIndexAt, completeSourceMembers, isAtomicSourceBlockKind, sourceBlockScopes,
  sourceBoundaryRoles, sourceScopeAt, sourceUnitsAdjacent, type SemanticBlockRange } from '../blockOwnership/sourceBlockPartition';

// Native live selection still admits root units until all mutation and
// lifecycle consumers have migrated. The explicit hierarchical argument
// exercises the same range proof over the derived source scopes, not a
// separate editor, selection field or preference. Remove this migration
// boundary when the complete hierarchical route is admitted.
export type SelectionProjection = 'root' | 'hierarchical';

export function logicalSemanticBlocks(state: EditorState,
  projection: SelectionProjection = 'root'): readonly SemanticBlockRange[] | null {
  return projection === 'root' ? sourceBoundaryRoles(state)?.selectable ?? null
    : sourceBlockScopes(state)?.map(scope => scope.range) ?? null;
}

function blockAt(state: EditorState, blocks: readonly SemanticBlockRange[],
  position: number, projection: SelectionProjection): SemanticBlockRange | undefined {
  return projection === 'root' ? blocks[blockIndexAt(blocks, position)]
    : sourceScopeAt(state, position)?.range;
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
 * Source-backed selection across an interval of logical hit targets.
 * The union may be disjoint when an unselected own surface intervenes.
 * Reject folds until their destructive-command policy is established.
 */
export function semanticBlockSpan(
  state: EditorState, anchor: number, head: number,
  projection: SelectionProjection = 'root',
): EditorSelection | null {
  const blocks = logicalSemanticBlocks(state, projection);
  if (!blocks) return null;
  const anchorBlock = blockAt(state, blocks, anchor, projection);
  const headBlock = blockAt(state, blocks, head, projection);
  if (!anchorBlock || !headBlock) return null;
  const first = projection === 'root' ? blockIndexAt(blocks, anchor) : blocks.indexOf(anchorBlock);
  const last = projection === 'root' ? blockIndexAt(blocks, head) : blocks.indexOf(headBlock);
  if (first < 0 || last < 0) return null;
  return selectionForBlocks(state, blocks.slice(Math.min(first, last), Math.max(first, last) + 1),
    headBlock, projection);
}

/** Traverse complete selected units, never descend into an already
 * selected subtree. The native main range is the only anchor/head
 * authority: when a child expands to its parent, the parent is now
 * the selected unit. Up selects the previous actual sibling (or the
 * parent when there is none); down passes the entire subtree.
 * The root projection retains its existing flat traversal. */
export function planSemanticNavigation(state: EditorState, direction: -1 | 1, extend: boolean,
  projection: SelectionProjection = 'root'): EditorSelection | null {
  const blocks = logicalSemanticBlocks(state, projection);
  const selected = selectedSemanticBlocks(state, state.selection, projection);
  if (!blocks || !selected?.length) return null;
  const main = state.selection.main;
  const first = selected.find(block => block.from === main.from);
  const last = selected.find(block => block.to === main.to);
  if (!first || !last) return null;
  const forward = main.head >= main.anchor;
  const anchor = forward ? first : last;
  const head = forward ? last : first;
  const index = blocks.indexOf(head);
  if (index < 0) return null;
  let next: SemanticBlockRange | undefined;
  if (projection === 'root') {
    next = blocks[index + direction];
  } else if (direction > 0) {
    next = blocks.slice(index + 1).find(block => block.from > head.to);
  } else {
    const scopes = sourceBlockScopes(state);
    const scope = scopes?.[index];
    if (!scopes || !scope || scope.range !== head) return null;
    // Preorder includes the previous sibling's descendants. Resolve
    // the actual sibling, not its final child, as the upward stop.
    for (let i = index - 1; i >= 0; i--) {
      const candidate = scopes[i]!;
      if (candidate.parent === scope.parent || candidate === scope.parent) {
        next = candidate.range;
        break;
      }
    }
  }
  return next ? semanticBlockSpan(state, extend ? anchor.from : next.from, next.from, projection) : null;
}

/** Validate every native range, including non-contiguous selection. */
export function selectedSemanticBlocks(state: EditorState, selection = state.selection,
  projection: SelectionProjection = 'root'): readonly SemanticBlockRange[] | null {
  const blocks = logicalSemanticBlocks(state, projection);
  if (!blocks) return null;
  const result: SemanticBlockRange[] = [];
  for (const range of selection.ranges) {
    if (intersectsSemanticFold(state, range.from, range.to)) return null;
    const members = completeSourceMembers(state, blocks, range.from, range.to);
    if (!members) return null;
    result.push(...members);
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

/** Canonical union of requested source occurrences. An ancestor
 * subsumes selected descendants. The native ranges join only across
 * admitted physical gaps; no unselected own source is included.
 * Direction and main range use the existing endpoint convention.
 * Once a parent subsumes a child, only the selected parent remains;
 * there is no saved child anchor to restore on keyboard contraction.
 */
export function selectionForBlocks(
  state: EditorState, members: readonly SemanticBlockRange[], head: SemanticBlockRange,
  projection: SelectionProjection = 'root',
): EditorSelection | null {
  const blocks = logicalSemanticBlocks(state, projection);
  if (!blocks || !members.length) return null;
  const requested = new Set(members);
  if (!requested.has(head) || members.some(member =>
    blockAt(state, blocks, member.from, projection) !== member)) return null;
  const roots: SemanticBlockRange[] = [];
  for (const block of [...requested].sort((a, b) => a.from - b.from)) {
    const previous = roots[roots.length - 1];
    if (previous && block.from <= previous.to) {
      if (block.to > previous.to) return null;
      continue;
    }
    roots.push(block);
  }
  const mainRoot = roots.find(block => block.from <= head.from && block.to >= head.to);
  if (!mainRoot) return null;

  const ranges: ReturnType<typeof EditorSelection.range>[] = [];
  let main = 0;
  for (let start = 0; start < roots.length;) {
    let end = start + 1;
    while (end < roots.length && sourceUnitsAdjacent(state, roots[end - 1]!, roots[end]!)) end++;
    const first = roots[start]!, last = roots[end - 1]!;
    if (intersectsSemanticFold(state, first.from, last.to)) return null;
    if (mainRoot.from >= first.from && mainRoot.to <= last.to) main = ranges.length;
    ranges.push(mainRoot === first && first !== last
      ? EditorSelection.range(last.to, first.from)
      : EditorSelection.range(first.from, last.to));
    start = end;
  }
  const selection = EditorSelection.create(ranges, main);
  // Native selection normalization must not widen or erase membership.
  const actual = selectedSemanticBlocks(state, selection, projection);
  return actual?.length === roots.length && actual.every((block, i) => block === roots[i])
    ? selection : null;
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
