import { syntaxTree } from '@codemirror/language';
import { ChangeSet, type EditorState } from '@codemirror/state';
import { planSequenceOrderedListNormalization } from '../list/orderedListStructuralNormalization';
import { createMarkdownProofState } from '../markdownLanguage';
import { blockIndexAt, blankRunEnd, nestedStructuralSeparatorAt, sourceBlockScopes, sourceBoundaryRoles, sourceScopeAt, structuralSeparatorSide, type SemanticBlockRange } from './sourceBlockPartition';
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

/** Prove the entire derived hierarchy after one bounded nested sequence.
 * The candidate document must match the exact planned edit, or its
 * explicitly requested existing ordered-list normalization. No arbitrary
 * digit edits, separator repair or guessed occurrence mapping is admitted.
 * No new grammar, persistent identity, selection or transaction owner.
 * Retained ancestors keep their original own source; the source mapping
 * adjusts their extent. Every other occurrence must remain at its
 * mapped position, or at an explicit planned placement for a copy/move.
 */
export function provesNestedLogicalSequence(state: EditorState, next: EditorState,
  siblings: readonly SemanticBlockRange[], plan: LogicalBlockSequencePlan,
  stage: 'planned' | 'numbered' = 'planned'): boolean {
  const region = sequenceRegion(state, siblings);
  if (!region?.nested || !plan.change) return false;
  const { from, to, insert } = plan.change;
  const completeRemoval = plan.placements.length === 0;
  if (completeRemoval) {
    const following = region.to < state.doc.length;
    if (from !== (following ? region.from : Math.max(0, region.from - 1)) ||
        to !== (following ? region.to + 1 : region.to) || insert || plan.expected) return false;
  } else if (from < region.from || to > region.to || from > to) return false;
  const changes = state.changes(plan.change);
  const plannedDoc = changes.apply(state.doc);
  if (!completeRemoval &&
      plannedDoc.sliceString(region.from, region.to + changes.newLength - state.doc.length) !== plan.expected) return false;
  // Replay only the existing source-only numbering owner. The proof
  // never invokes filters, invents numbering, or accepts arbitrary
  // numeric ListMark changes because their non-numeric bytes match.
  const provisional = stage === 'numbered' ? createMarkdownProofState(state, changes) : null;
  if (stage === 'numbered' && !provisional) return false;
  const edits = provisional ? planSequenceOrderedListNormalization(state, changes, provisional, siblings, plan.placements) : [];
  if (!edits) return false;
  const numbering = ChangeSet.of(edits, plannedDoc.length);
  if (!numbering.apply(plannedDoc).eq(next.doc)) return false;
  const before = sourceBlockScopes(state), after = sourceBlockScopes(next);
  if (!before || !after) return false;
  const parent = sourceScopeAt(state, siblings[0]!.from)?.parent;
  if (!parent) return false;

  // Partition only the existing projected occurrences by the admitted
  // sibling roots. An ancestor must not be mistaken for a moved member.
  const roots = new Set(siblings);
  const containing = new Map<number, SemanticBlockRange>();
  const subtrees = new Map<SemanticBlockRange, typeof before[number][]>();
  const ancestors = new Set<SemanticBlockRange>();
  for (let scope: typeof parent | null = parent; scope; scope = scope.parent) ancestors.add(scope.range);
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
    if (completeRemoval && region.to < state.doc.length &&
        ancestors.has(unit) && unit.to === region.to) plannedEnd--;
    const to = numbering.mapPos(plannedEnd, 1);
    expected.push({ range: { from, to, kind: unit.kind },
      parentFrom: scope.parent ? startOf(scope.parent.range) : null });
  }
  for (const place of plan.placements) {
    const subtree = subtrees.get(place.original);
    if (!subtree || !Number.isInteger(place.from) || !Number.isInteger(place.to) ||
        place.from < region.from || place.to > region.from + plan.expected.length ||
        place.to - place.from !== place.original.to - place.original.from) return false;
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
        parentFrom: unit === place.original ? startOf(parent.range)
          : numbering.mapPos(scope.parent!.range.from + shift, -1) });
    }
  }
  expected.sort((a, b) => a.range.from - b.range.from);
  return after.length === expected.length && after.every((scope, index) => {
    const member = expected[index]!;
    const { from, to, kind } = member.range;
    return scope.range.from === from && scope.range.to === to && scope.range.kind === kind &&
      (scope.parent?.range.from ?? null) === member.parentFrom;
  });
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
