import { ensureSyntaxTree, foldedRanges } from '@codemirror/language';
import { EditorSelection, type EditorState } from '@codemirror/state';
import { isHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import { isRestorableFold, type FoldRange } from '../fold/foldSemantics';
import { blockIndexAt, completeSourceMembers, isAtomicSourceBlockKind, sourceBlockScopes,
  sourceBoundaryRoles, sourceScopeAt, sourceUnitsAdjacent, type SemanticBlockRange } from '../block-ownership/sourceBlockPartition';

// Live selection uses the canonical laminar scope projection. Root
// sequence reconstruction can still explicitly ask for root members;
// it is a source-operation boundary, not a separate selection mode.
export type SelectionProjection = 'root' | 'hierarchical';

export function logicalSemanticBlocks(state: EditorState,
  projection: SelectionProjection = 'hierarchical'): readonly SemanticBlockRange[] | null {
  return projection === 'root' ? sourceBoundaryRoles(state)?.selectable ?? null
    : sourceBlockScopes(state)?.map(scope => scope.range) ?? null;
}

function blockAt(state: EditorState, blocks: readonly SemanticBlockRange[],
  position: number, projection: SelectionProjection): SemanticBlockRange | undefined {
  return projection === 'root' ? blocks[blockIndexAt(blocks, position)]
    : sourceScopeAt(state, position)?.range;
}
export { blockIndexAt, semanticBlocks, type SemanticBlockRange } from '../block-ownership/sourceBlockPartition';

export function intersectsSemanticFold(state: EditorState, from: number, to: number): boolean {
  let result = false;
  foldedRanges(state).between(from, Math.min(state.doc.length, to + 1), (foldFrom, foldTo) => {
    if (foldFrom <= to && foldTo > from) result = true;
  });
  return result;
}

/** Exact original source members belonging to one actual native fold.
 * A heading can own several siblings; a fence owns its single complete
 * source block. Never invent a synthetic source block or a second tree.
 * A native range must still be eligible under the existing fold owner,
 * end on a proven source edge, and remain in the same sibling scope.
 */
export function semanticFoldMembers(state: EditorState, fold: FoldRange): readonly SemanticBlockRange[] | null {
  if (!isRestorableFold(state, fold.from, fold.to)) return null;
  const opening = state.doc.lineAt(fold.from).from;
  const scope = sourceScopeAt(state, opening);
  const scopes = sourceBlockScopes(state);
  const owner = scope?.range;
  if (!scope || !scopes || !owner || owner.from !== opening ||
      (!isHeadingNode(owner.kind) && owner.kind !== 'FencedCode') ||
      fold.from < owner.from || fold.from > owner.to) return null;
  // The actual opening owner determines the sibling scope, regardless
  // of which containing source sequence a caller is reconstructing.
  const siblings = scopes.filter(candidate => candidate.parent === scope.parent).map(candidate => candidate.range);
  const end = Math.max(owner.to, fold.to);
  const last = siblings.find(unit => unit.from <= end && unit.to >= end);
  if (!last || last.from < owner.from ||
      (last.to !== end && (state.doc.lineAt(end).to !== last.to ||
        !/^[ \t]*$/.test(state.sliceDoc(end, last.to))))) return null;
  const members = completeSourceMembers(state, siblings, owner.from, last.to);
  if (!members || members[0] !== owner ||
      (owner.kind === 'FencedCode' && (members.length !== 1 || fold.to > owner.to))) return null;
  return members;
}

/** Enumerate native occurrences touching a proposed range. Restricted
 * commands may require entirely unfolded source; ordinary semantic
 * membership admits only complete, currently eligible native folds.
 */
export function foldsTouching(state: EditorState, from: number, to: number): FoldRange[] {
  const result: FoldRange[] = [];
  foldedRanges(state).between(from, Math.min(state.doc.length, to + 1), (a, b) => {
    if (a <= to && b > from) result.push({ from: a, to: b });
  });
  return result;
}

export function selectionTouchesFold(state: EditorState, selection = state.selection): boolean {
  return selection.ranges.some(range => intersectsSemanticFold(state, range.from, range.to));
}

function admitsFoldCoverage(state: EditorState, from: number, to: number,
  wholeFolds: boolean): boolean {
  if (!wholeFolds) return !intersectsSemanticFold(state, from, to);
  return foldsTouching(state, from, to).every(fold => {
    // Fold ownership is always the actual independent sibling scope.
    // A root operation may own that scope through a selected ancestor.
    const members = semanticFoldMembers(state, fold);
    return !!members && from <= members[0]!.from && to >= members[members.length - 1]!.to;
  });
}

/** Resolve the outermost proven group containing a canonical member.
 * Fold groups contain original sibling occurrences, not replacement
 * nodes; the same resolver is used by keyboard and native range building.
 */
function outermostFoldGroup(groups: readonly (readonly SemanticBlockRange[])[],
  member: SemanticBlockRange): readonly SemanticBlockRange[] | undefined {
  let outer: readonly SemanticBlockRange[] | undefined;
  for (const group of groups) {
    if (!group.includes(member)) continue;
    if (!outer || group[0]!.from < outer[0]!.from ||
        (group[0]!.from === outer[0]!.from &&
          group[group.length - 1]!.to > outer[outer.length - 1]!.to)) outer = group;
  }
  return outer;
}

/**
 * Source-backed selection across an interval of logical hit targets.
 * The union may be disjoint when an unselected own surface intervenes.
 * Whole native fold coverage is resolved before selection is published.
 */
export function semanticBlockSpan(
  state: EditorState, anchor: number, head: number,
  projection: SelectionProjection = 'hierarchical', wholeFolds = true,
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
    headBlock, projection, wholeFolds);
}

/** Traverse complete selected units, never descend into an already
 * selected subtree. The native main range is the only anchor/head
 * authority: when a child expands to its parent, the parent is now
 * the selected unit. Up selects the previous actual sibling (or the
 * parent when there is none); down passes the entire subtree.
 * The root projection retains its existing flat traversal. */
export function planSemanticNavigation(state: EditorState, direction: -1 | 1, extend: boolean,
  projection: SelectionProjection = 'hierarchical', wholeFolds = true): EditorSelection | null {
  const blocks = logicalSemanticBlocks(state, projection);
  const selected = selectedSemanticBlocks(state, state.selection, projection, wholeFolds);
  if (!blocks || !selected?.length) return null;
  const main = state.selection.main;
  const first = selected.find(block => block.from === main.from);
  const last = selected.find(block => block.to === main.to);
  if (!first || !last) return null;
  const forward = main.head >= main.anchor;
  const anchor = forward ? first : last;
  let head = forward ? last : first;
  let headEnd = head.to;
  if (wholeFolds) {
    // The native endpoints can lie on a hidden member of an already
    // proven fold. Navigate from its visible owner and complete extent,
    // not from the final concealed sibling. Nested folds are subsumed.
    const groups: (readonly SemanticBlockRange[])[] = [];
    for (const fold of foldsTouching(state, head.from, head.to)) {
      const members = semanticFoldMembers(state, fold);
      if (!members) return null;
      groups.push(members);
    }
    const group = outermostFoldGroup(groups, head);
    if (group) {
      head = group[0]!;
      headEnd = group[group.length - 1]!.to;
    }
  }
  const index = blocks.indexOf(head);
  if (index < 0) return null;
  let next: SemanticBlockRange | undefined;
  if (direction > 0) {
    next = projection === 'root' && !wholeFolds ? blocks[index + 1]
      : blocks.slice(index + 1).find(block => block.from > headEnd);
  } else if (projection === 'root') {
    next = blocks[index - 1];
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
  return next ? semanticBlockSpan(state, extend ? anchor.from : next.from, next.from, projection, wholeFolds) : null;
}

/** Validate every native range, including non-contiguous selection. */
export function selectedSemanticBlocks(state: EditorState, selection = state.selection,
  projection: SelectionProjection = 'hierarchical', wholeFolds = true): readonly SemanticBlockRange[] | null {
  const blocks = logicalSemanticBlocks(state, projection);
  if (!blocks) return null;
  const result: SemanticBlockRange[] = [];
  for (const range of selection.ranges) {
    if (!admitsFoldCoverage(state, range.from, range.to, wholeFolds)) return null;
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
  projection: SelectionProjection = 'hierarchical', wholeFolds = true,
): EditorSelection | null {
  const blocks = logicalSemanticBlocks(state, projection);
  if (!blocks || !members.length) return null;
  const requested = new Set(members);
  if (!requested.has(head) || members.some(member =>
    blockAt(state, blocks, member.from, projection) !== member)) return null;
  if (wholeFolds) {
    // Explicit hit/keyboard selection may expand to the complete
    // collapsed occurrence; passive selection validation never does.
    // Visit each native range once, rather than per hidden member.
    const touched = new Map<number, FoldRange>();
    for (const member of members) {
      for (const fold of foldsTouching(state, member.from, member.to)) {
        const known = touched.get(fold.from);
        // Native folds may be nested but cannot provide two competing
        // extents at the same start. Refuse an ambiguous projection.
        if (known && known.to !== fold.to) return null;
        touched.set(fold.from, fold);
      }
    }
    const groups: (readonly SemanticBlockRange[])[] = [];
    for (const fold of touched.values()) {
      const group = semanticFoldMembers(state, fold);
      if (!group) return null;
      // Root-only reconstruction does not add independently addressable
      // descendants to its occurrence list. An already requested root
      // must cover the entire nested fold.
      if (projection === 'root' && group.some(unit => !blocks.includes(unit))) {
        if (!members.some(unit => unit.from <= group[0]!.from &&
            group[group.length - 1]!.to <= unit.to)) return null;
        continue;
      }
      groups.push(group);
      for (const unit of group) requested.add(unit);
    }
    // Choose the moving edge of the whole selected group without
    // retaining a hidden child anchor or separate gesture state.
    const group = outermostFoldGroup(groups, head);
    if (group) {
      const first = group[0]!, last = group[group.length - 1]!;
      let before = false, after = false;
      for (const unit of requested) {
        before ||= unit.from < first.from;
        after ||= unit.from > last.to;
      }
      head = before || !after ? last : first;
    }
  }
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
    if (!admitsFoldCoverage(state, first.from, last.to, wholeFolds)) return null;
    if (mainRoot.from >= first.from && mainRoot.to <= last.to) main = ranges.length;
    ranges.push(mainRoot === first && first !== last
      ? EditorSelection.range(last.to, first.from)
      : EditorSelection.range(first.from, last.to));
    start = end;
  }
  const selection = EditorSelection.create(ranges, main);
  // Native selection normalization must not widen or erase membership.
  const actual = selectedSemanticBlocks(state, selection, projection, wholeFolds);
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
 * canonical independent units. Never widen a nested object to its parent
 * item or a mixed inline image to its enclosing paragraph. */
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
  // Insertion/widget provenance is exact source intent, not a
  // deliberate hit on an enclosing native fold surface. Never expand
  // a concealed occurrence into its heading or hidden siblings.
  return selectionForBlocks(state, units, units[units.length - 1]!, 'hierarchical', false);
}
