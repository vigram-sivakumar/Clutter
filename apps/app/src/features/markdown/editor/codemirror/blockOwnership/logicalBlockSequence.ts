import { syntaxTree } from '@codemirror/language';
import { ChangeSet, type EditorState } from '@codemirror/state';
import { planSequenceOrderedListNormalization } from '../list/orderedListStructuralNormalization';
import { createMarkdownProofState } from '../markdownLanguage';
import { blockIndexAt, blankRunEnd, isStructuralSeparatorAt, nestedStructuralSeparatorAt, sourceBlockScopes, sourceBoundaryRoles, sourceScopeAt, structuralSeparatorSide, type SemanticBlockRange } from './sourceBlockPartition';
import { reconcileStructuralGap } from './structuralGapReconciliation';

interface SourcePart {
  readonly text: string;
  readonly original: SemanticBlockRange | null;
  readonly structural: boolean;
  readonly logicalIndex: number | null;
}

export interface LogicalBlockPlacement {
  readonly original: SemanticBlockRange;
  readonly from: number;
  readonly to: number;
}

export interface LogicalBlockSequencePlan {
  /** Reconstructed source of the supplied region (the whole document by default). */
  readonly expected: string;
  /** At most one contiguous source edit, bounded by unchanged physical
   * units. The caller must validate the parsed result and relocate any
   * occurrence/fold state before dispatching. */
  readonly change: { from: number; to: number; insert: string } | null;
  /** Indexed by requested logical occurrence, including repeated copies. */
  readonly placements: readonly LogicalBlockPlacement[];
}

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

export function matchesBlockIdentity(state: EditorState, original: SemanticBlockRange, next: EditorState, candidate: SemanticBlockRange): boolean {
  return original.kind === candidate.kind && blockIdentity(state, original) === blockIdentity(next, candidate);
}

/** Validate the same ordered canonical source identities after a filtered
 * operation. The caller chooses the raw or editable projection and still
 * owns all operation-specific selection, history and relocation proof. */
export function matchesBlockSequence(state: EditorState, expected: readonly SemanticBlockRange[],
  next: EditorState, actual: readonly SemanticBlockRange[]): boolean {
  return actual.length === expected.length &&
    actual.every((unit, index) => matchesBlockIdentity(state, expected[index]!, next, unit));
}

/** Exact placement proof for operations that do not admit downstream
 * renumbering. Distinct copies are compared by destination occurrence,
 * not searched by equal source text. */
export function matchesLogicalBlockPlacement(state: EditorState, next: EditorState,
  placement: LogicalBlockPlacement, unit: SemanticBlockRange): boolean {
  const original = placement.original;
  return unit.kind === original.kind && unit.from === placement.from && unit.to === placement.to &&
    next.sliceDoc(unit.from, unit.to) === state.sliceDoc(original.from, original.to);
}

export interface BoundedLogicalSequence {
  readonly siblings: readonly SemanticBlockRange[];
  readonly plan: LogicalBlockSequencePlan;
}

/** Compose only disjoint bounded sibling regions of the original source.
 * Map each local placement into one provisional coordinate space. The
 * same exact scope proof below admits a single nested region or a batch.
 * No mutation, persistent identity or independent normalization owner. */
function composeBoundedRegions(state: EditorState, sequences: readonly BoundedLogicalSequence[]) {
  if (!sequences.length) return null;
  const regions = [];
  for (const { siblings, plan } of sequences) {
    const region = sequenceRegion(state, siblings);
    if (!region || !plan.change) return null;
    const { from, to, insert } = plan.change;
    const completeRemoval = plan.placements.length === 0;
    if (completeRemoval) {
      const following = region.to < state.doc.length;
      if (from !== (following ? region.from : Math.max(0, region.from - 1)) ||
          to !== (following ? region.to + 1 : region.to) || insert || plan.expected) return null;
    } else if (from < region.from || to > region.to || from > to) return null;
    if (!completeRemoval && state.sliceDoc(region.from, from) + insert +
        state.sliceDoc(to, region.to) !== plan.expected) return null;
    const scope = sourceScopeAt(state, siblings[0]!.from);
    if (!scope || scope.range !== siblings[0]) return null;
    regions.push({ ...region, siblings, plan, change: plan.change, completeRemoval, parent: scope.parent });
  }
  regions.sort((a, b) => a.from - b.from);
  const placements: LogicalBlockPlacement[] = [];
  const originals: SemanticBlockRange[] = [];
  let shift = 0;
  for (let i = 0; i < regions.length; i++) {
    const region = regions[i]!, previous = regions[i - 1];
    // Reject overlapping ownership even if the narrow text edits do not
    // overlap (for example copying an ancestor and editing its child).
    if (previous && (previous.to >= region.from || previous.change.to > region.change.from)) return null;
    const members = new Set(region.siblings);
    originals.push(...region.siblings);
    for (const place of region.plan.placements) {
      if (!members.has(place.original) || !Number.isInteger(place.from) || !Number.isInteger(place.to) ||
          place.from < region.from || place.to > region.from + region.plan.expected.length ||
          place.to - place.from !== place.original.to - place.original.from) return null;
      placements.push({ original: place.original, from: place.from + shift, to: place.to + shift });
    }
    shift += region.change.insert.length - (region.change.to - region.change.from);
  }
  const changes = state.changes(regions.map(region => region.change));
  return { changes, regions, originals, placements };
}

/** Prove the entire derived hierarchy after bounded sibling edits.
 * Replay only the existing numbering owner once against the combined
 * provisional document. No unrelated byte, scope or parent change is
 * admitted. Retained ancestors keep their own source; their endpoints
 * follow the exact edit. Every copied occurrence has a known placement.
 */
export function provesBoundedLogicalSequences(state: EditorState, next: EditorState,
  sequences: readonly BoundedLogicalSequence[], stage: 'planned' | 'numbered' = 'planned'): boolean {
  const composed = composeBoundedRegions(state, sequences);
  if (!composed) return false;
  const { changes, originals, placements } = composed;
  const provisional = stage === 'numbered' ? createMarkdownProofState(state, changes) : null;
  if (stage === 'numbered' && !provisional) return false;
  const edits = provisional ? planSequenceOrderedListNormalization(state, changes, provisional, originals, placements) : [];
  return edits !== null && provesComposedHierarchy(state, next, composed, ChangeSet.of(edits, changes.newLength));
}

/** Internal exact proof shared by explicit replay and a newly calculated
 * plan, without re-parsing or recomputing the same numbering proposal. */
function provesComposedHierarchy(state: EditorState, next: EditorState,
  composed: NonNullable<ReturnType<typeof composeBoundedRegions>>, numbering: ChangeSet): boolean {
  const { changes, regions, originals, placements } = composed;
  const plannedDoc = changes.apply(state.doc);
  if (!numbering.apply(plannedDoc).eq(next.doc)) return false;
  const before = sourceBlockScopes(state), after = sourceBlockScopes(next);
  if (!before || !after) return false;

  // Partition only the existing projected occurrences by the admitted
  // sibling roots. An ancestor must not be mistaken for a moved member.
  const roots = new Set(originals);
  const containing = new Map<number, SemanticBlockRange>();
  const subtrees = new Map<SemanticBlockRange, typeof before[number][]>();
  const ancestors = new Set<SemanticBlockRange>();
  const shortenedAncestors = new Set<SemanticBlockRange>();
  const parentByRoot = new Map<SemanticBlockRange, SemanticBlockRange | null>();
  for (const region of regions) {
    for (const root of region.siblings) parentByRoot.set(root, region.parent?.range ?? null);
    for (let scope = region.parent; scope; scope = scope.parent) {
      ancestors.add(scope.range);
      if (region.completeRemoval && region.to < state.doc.length && scope.range.to === region.to) {
        shortenedAncestors.add(scope.range);
      }
    }
  }
  for (const scope of before) {
    const root = roots.has(scope.range) ? scope.range
      : scope.parent ? containing.get(scope.parent.range.from) : undefined;
    if (!root) continue;
    containing.set(scope.range.from, root);
    const group = subtrees.get(root);
    if (group) group.push(scope);
    else subtrees.set(root, [scope]);
  }
  if (subtrees.size !== roots.size) return false;
  type ExpectedScope = { range: SemanticBlockRange; parentFrom: number | null };
  const expected: ExpectedScope[] = [];
  const startOf = (unit: SemanticBlockRange) =>
    numbering.mapPos(changes.mapPos(unit.from, ancestors.has(unit) ? -1 : 1), -1);
  for (const scope of before) {
    if (containing.has(scope.range.from)) continue;
    const unit = scope.range;
    const from = startOf(unit);
    let plannedEnd = changes.mapPos(unit.to, ancestors.has(unit) || unit.from === unit.to ? 1 : -1);
    // Complete local deletion before a following line removes the
    // newline after the selected children. For an ancestor ending at
    // that deleted region, its surviving source ends at the preceding
    // newline, not the beginning of the following independent line.
    // At EOF the plan already removes the preceding newline.
    if (shortenedAncestors.has(unit)) plannedEnd--;
    const to = numbering.mapPos(plannedEnd, 1);
    expected.push({ range: { from, to, kind: unit.kind },
      parentFrom: scope.parent ? startOf(scope.parent.range) : null });
  }
  for (const place of placements) {
    const subtree = subtrees.get(place.original);
    if (!subtree || !parentByRoot.has(place.original)) return false;
    const parent = parentByRoot.get(place.original);
    const shift = place.from - place.original.from;
    for (const scope of subtree) {
      const unit = scope.range;
      const from = unit.from + shift, to = unit.to + shift;
      // Compare actual copied source to the *pre-numbering* plan.
      // Then map the entire subtree through the exact admitted digit
      // edits, including changes of width. Final tree identity below
      // still rejects a width change that detaches any descendant.
      if (state.sliceDoc(unit.from, unit.to) !== plannedDoc.sliceString(from, to)) return false;
      expected.push({ range: { from: numbering.mapPos(from, -1), to: numbering.mapPos(to, 1), kind: unit.kind },
        parentFrom: unit === place.original ? (parent ? startOf(parent) : null)
          : numbering.mapPos(scope.parent!.range.from + shift, -1) });
    }
  }
  // Interior editable blanks are independent scopes only while
  // bounded by actual children. Removing an edge child can leave a
  // surviving blank at the parent's leading/trailing edge. Its bytes
  // must survive exactly, but it no longer has an independent target.
  // Admit only a single retained (not copied) old blank at that exact
  // physical position, still owned by the original mapped parent.
  const retained = expected.filter(member => {
    const { range, parentFrom } = member;
    if (range.kind !== 'BlankLine' || parentFrom === null ||
        after.some(scope => scope.range.from === range.from)) return true;
    const parent = sourceScopeAt(next, range.from);
    if (!parent || parent.range.kind !== 'ListItem' || parent.range.from !== parentFrom ||
        parent.range.to < range.to || isStructuralSeparatorAt(next, range.from)) return true;
    const line = next.doc.lineAt(range.from);
    if (line.from !== range.from || line.to !== range.to || line.text.trim()) return true;
    const old = placements.find(place =>
      place.original.kind === 'BlankLine' && numbering.mapPos(place.from, -1) === range.from &&
      numbering.mapPos(place.to, 1) === range.to);
    if (!old || placements.filter(place => place.original === old.original).length !== 1 ||
        parentByRoot.get(old.original) === null ||
        next.sliceDoc(range.from, range.to) !== state.sliceDoc(old.original.from, old.original.to)) return true;
    const siblings = after.filter(scope => scope.parent === parent);
    const hasEarlier = siblings.some(scope => scope.range.to < range.from);
    const hasLater = siblings.some(scope => scope.range.from > range.to);
    return hasEarlier && hasLater;
  });
  retained.sort((a, b) => a.range.from - b.range.from);
  return after.length === retained.length && after.every((scope, index) => {
    const member = retained[index]!;
    const { from, to, kind } = member.range;
    return scope.range.from === from && scope.range.to === to && scope.range.kind === kind &&
      (scope.parent?.range.from ?? null) === member.parentFrom;
  });
}

/** Single-region compatibility entry point delegates to the same proof.
 * Root-only callers still retain their existing root admission route. */
export function provesNestedLogicalSequence(state: EditorState, next: EditorState,
  siblings: readonly SemanticBlockRange[], plan: LogicalBlockSequencePlan,
  stage: 'planned' | 'numbered' = 'planned'): boolean {
  return sequenceRegion(state, siblings)?.nested === true &&
    provesBoundedLogicalSequences(state, next, [{ siblings, plan }], stage);
}

/** Compose and admit multiple bounded plans as one source proposal.
 * Selection/history remain with the eventual root command. Returned
 * placements are in final numbered coordinates, in source-region order.
 * A failed combined proof must never dispatch a partial batch. */
export function planBoundedLogicalSequences(state: EditorState, sequences: readonly BoundedLogicalSequence[]) {
  const composed = composeBoundedRegions(state, sequences);
  if (!composed) return null;
  const { changes, originals, placements } = composed;
  const provisional = createMarkdownProofState(state, changes);
  if (!provisional || !provesComposedHierarchy(state, provisional, composed, ChangeSet.empty(changes.newLength))) return null;
  const edits = planSequenceOrderedListNormalization(state, changes, provisional, originals, placements);
  if (!edits) return null;
  const numbering = provisional.changes(edits);
  const finalChanges = changes.compose(numbering);
  const next = edits.length ? createMarkdownProofState(state, finalChanges) : provisional;
  if (!next || (edits.length && !provesComposedHierarchy(state, next, composed, numbering))) return null;
  return { changes: finalChanges, rawChanges: changes, originals, rawPlacements: placements, numbering,
    placements: placements.map(place => ({
    ...place, from: numbering.mapPos(place.from, -1), to: numbering.mapPos(place.to, 1),
  })) };
}

/** Resolve an exact contiguous physical region of independently owned
 * siblings. Root roles remain authoritative; nested units must have
 * the same actual source parent. Unknown inner gaps are not yet given
 * separator/blank roles and cannot silently be swallowed by a plan.
 * Root structural separators are handled by the whole-root route.
 */
function sequenceRegion(state: EditorState, siblings?: readonly SemanticBlockRange[]) {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return null;
  if (siblings === undefined) return { ...roles, from: 0, to: state.doc.length, nested: false };
  const first = siblings[0], last = siblings[siblings.length - 1];
  if (!first || !last || siblings.some((unit, index) =>
    index > 0 && siblings[index - 1]!.to >= unit.from)) return null;
  const rootIndex = blockIndexAt(roles.raw, first.from);
  const nested = roles.raw[rootIndex] !== first;
  const raw: SemanticBlockRange[] = [];
  const structural = new Set<SemanticBlockRange>();
  if (!nested) {
    // Root bounded route preserves the established ordinary-run guard.
    if (siblings.some((unit, i) => roles.raw[rootIndex + i] !== unit || roles.structural.has(unit))) return null;
    raw.push(...siblings);
  } else {
    const scope = sourceScopeAt(state, first.from);
    if (!scope?.parent || scope.range !== first) return null;
    for (const unit of siblings) {
      const actual = sourceScopeAt(state, unit.from);
      if (!actual || actual.range !== unit || actual.parent !== scope.parent) return null;
      const previous = raw[raw.length - 1];
      if (previous) {
        for (let n = state.doc.lineAt(previous.to).number + 1; n < state.doc.lineAt(unit.from).number; n++) {
          const separator = nestedStructuralSeparatorAt(state, state.doc.line(n).from);
          if (!separator) return null;
          raw.push(separator);
          structural.add(separator);
        }
      }
      raw.push(unit);
    }
  }
  return { raw, editable: siblings, structural, from: first.from, to: last.to, nested };
}

/** Recompose existing logical source units, preserving the precise
 * whitespace of unchanged gaps and reserving one separator in new
 * boundary-sensitive gaps. No editor state mutation or second
 * document model. The optional region is an exact sibling sequence;
 * the same reconstruction handles roots and nested source. An insertion
 * command still uses the separate source insertion planner. The caller
 * must prove final ownership, including the containing parent.
 *
 * A compact imported boundary remains compact if its entire logical gap
 * is unchanged. Structural whitespace in a changed gap may be removed
 * or replaced; intentional whitespace is always carried as its own unit.
 */
export function planLogicalBlockSequence(state: EditorState,
  desired: readonly SemanticBlockRange[],
  siblings?: readonly SemanticBlockRange[]): LogicalBlockSequencePlan | null {
  const roles = sequenceRegion(state, siblings);
  if (!roles) return null;
  const eligible = new Set(roles.editable);
  if (desired.some(unit => !eligible.has(unit))) return null;
  const text = (unit: SemanticBlockRange) => state.sliceDoc(unit.from, unit.to);

  // Record original interior gaps by the actual left and right unit
  // identities. Reuse a structural part only once even when duplicating.
  interface Gap {
    readonly after: SemanticBlockRange | undefined;
    readonly blanks: readonly SemanticBlockRange[];
    readonly separator: SemanticBlockRange | null;
    readonly separatorIndex: number;
  }
  const gaps = new Map<SemanticBlockRange, Gap>();
  let previous: SemanticBlockRange | undefined;
  let blanks: SemanticBlockRange[] = [];
  let separator: SemanticBlockRange | null = null;
  let separatorIndex = 0;
  for (const unit of roles.raw) {
    if (unit.kind === 'BlankLine') {
      if (roles.structural.has(unit)) {
        separator = unit;
        separatorIndex = blanks.length;
      } else blanks.push(unit);
      continue;
    }
    if (previous) gaps.set(previous, { after: unit, blanks, separator, separatorIndex });
    previous = unit;
    blanks = [];
    separator = null;
    separatorIndex = 0;
  }
  // Retain the identity of a trailing gap too. An unchanged legacy EOF
  // with a single editable line stays compact; a new writing gap follows
  // the same directional policy as classification.
  if (previous) gaps.set(previous, { after: undefined, blanks, separator, separatorIndex });

  const parts: SourcePart[] = [];
  const used = new Set<SemanticBlockRange>();
  const append = (unit: SemanticBlockRange, logicalIndex: number) =>
    parts.push({ text: text(unit), original: unit, structural: false, logicalIndex });
  const appendSeparator = (unit: SemanticBlockRange | null) => {
    const reusable = unit && !used.has(unit) ? unit : null;
    if (reusable) used.add(reusable);
    parts.push({ text: reusable ? text(reusable) : '', original: reusable, structural: true, logicalIndex: null });
  };

  let left: SemanticBlockRange | undefined;
  for (let i = 0; i <= desired.length;) {
    const start = i;
    i = blankRunEnd(desired, i);
    const right = desired[i];
    const editable = desired.slice(start, i);
    const side = structuralSeparatorSide(left?.kind, right?.kind, !roles.nested && editable.length > 0,
      right && text(right), roles.nested);
    const old = left ? gaps.get(left) : undefined;
    const samePair = old !== undefined && old.after === right;
    const unchanged = samePair && old!.blanks.length === editable.length &&
      old!.blanks.every((blank, index) => blank === editable[index]);
    const reusable = samePair && old!.separator && !used.has(old!.separator) ? old!.separator : null;
    const physical = [...editable];
    if (reusable) physical.splice(Math.min(old!.separatorIndex, physical.length), 0, reusable);
    const gap = reconcileStructuralGap(physical, new Set(reusable ? [reusable] : []), side,
      unchanged && !old!.separator);
    // Reuse original structural text where possible, even when the
    // sequence puts it at the other edge. Never duplicate its identity.
    const reserve = gap.retained !== undefined || gap.insertSide !== null;
    if (reserve && side === 'after') appendSeparator(reusable);
    for (let n = start; n < i; n++) append(desired[n]!, n);
    if (reserve && side === 'before') appendSeparator(reusable);
    if (!right) break;
    append(right, i++);
    left = right;
  }

  const placements: LogicalBlockPlacement[] = [];
  let offset = roles.from;
  for (const part of parts) {
    if (part.logicalIndex !== null && part.original) {
      placements[part.logicalIndex] = { original: part.original, from: offset, to: offset + part.text.length };
    }
    offset += part.text.length + 1;
  }
  const expected = parts.map(part => part.text).join('\n');
  const admit = (plan: LogicalBlockSequencePlan): LogicalBlockSequencePlan | null => {
    if (!roles.nested || !plan.change || !siblings) return plan;
    const next = createMarkdownProofState(state, state.changes(plan.change));
    if (!next || !provesNestedLogicalSequence(state, next, siblings, plan)) return null;
    const changes = state.changes(plan.change);
    const digits = planSequenceOrderedListNormalization(state, changes, next, siblings, plan.placements);
    if (!digits) return null;
    if (!digits.length) return plan;
    const numbering = next.changes(digits);
    const numbered = createMarkdownProofState(state, changes.compose(numbering));
    return numbered && provesNestedLogicalSequence(state, numbered, siblings, plan, 'numbered') ? plan : null;
  };
  // Removing an entire local sequence also removes one separating
  // newline, not the neighbouring unit or its literal whitespace.
  if (siblings !== undefined && !parts.length) {
    const hasFollowingLine = roles.to < state.doc.length;
    const from = hasFollowingLine ? roles.from : Math.max(0, roles.from - 1);
    const to = hasFollowingLine ? roles.to + 1 : roles.to;
    return admit({ expected, change: from === to ? null : { from, to, insert: '' }, placements });
  }
  if (expected === state.sliceDoc(roles.from, roles.to)) return { expected, change: null, placements };

  // Match unchanged physical units by identity and role, not by
  // equal-looking text. This keeps the source edit local without a
  // character diff through the interior of a moved block.
  const same = (old: SemanticBlockRange, part: SourcePart) =>
    old === part.original && roles.structural.has(old) === part.structural;
  let prefix = 0;
  while (prefix < roles.raw.length && prefix < parts.length &&
      same(roles.raw[prefix]!, parts[prefix]!)) prefix++;
  let suffix = 0;
  while (suffix < roles.raw.length - prefix && suffix < parts.length - prefix &&
      same(roles.raw[roles.raw.length - 1 - suffix]!, parts[parts.length - 1 - suffix]!)) suffix++;

  const from = prefix ? roles.raw[prefix - 1]!.to : roles.from;
  const to = suffix ? roles.raw[roles.raw.length - suffix]!.from : roles.to;
  const tailLength = roles.to - to;
  const insert = expected.slice(from - roles.from, expected.length - tailLength);
  // Fail closed if the exact proposed region cannot be reconstructed.
  if (state.sliceDoc(roles.from, from) + insert + state.sliceDoc(to, roles.to) !== expected) return null;
  return admit({ expected, change: { from, to, insert }, placements });
}
