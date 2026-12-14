import type { EditorState } from '@codemirror/state';
import { blockIndexAt, blankRunEnd, nestedStructuralSeparatorAt, sourceBoundaryRoles, sourceScopeAt, structuralSeparatorSide, type SemanticBlockRange } from './sourceBlockPartition';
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
  // Removing an entire local sequence also removes one separating
  // newline, not the neighbouring unit or its literal whitespace.
  if (siblings !== undefined && !parts.length) {
    const hasFollowingLine = roles.to < state.doc.length;
    const from = hasFollowingLine ? roles.from : Math.max(0, roles.from - 1);
    const to = hasFollowingLine ? roles.to + 1 : roles.to;
    return { expected, change: from === to ? null : { from, to, insert: '' }, placements };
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
  return { expected, change: { from, to, insert }, placements };
}
