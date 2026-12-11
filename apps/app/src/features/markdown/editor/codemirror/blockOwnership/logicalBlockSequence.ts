import type { EditorState } from '@codemirror/state';
import { blankRunEnd, sourceBoundaryRoles, structuralSeparatorSide, type SemanticBlockRange } from './sourceBlockPartition';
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
  readonly expected: string;
  /** At most one contiguous source edit, bounded by unchanged physical
   * units. The caller must validate the parsed result and relocate any
   * occurrence/fold state before dispatching. */
  readonly change: { from: number; to: number; insert: string } | null;
  /** Indexed by requested logical occurrence, including repeated copies. */
  readonly placements: readonly LogicalBlockPlacement[];
}

/** Recompose existing logical source units, preserving the precise
 * whitespace of unchanged gaps and reserving one separator in new
 * boundary-sensitive gaps. No editor state mutation or second
 * document model. Intentionally supports only existing canonical units;
 * an insertion command still uses the separate source insertion planner.
 *
 * A compact imported boundary remains compact if its entire logical gap
 * is unchanged. Structural whitespace in a changed gap may be removed
 * or replaced; intentional whitespace is always carried as its own unit.
 */
export function planLogicalBlockSequence(state: EditorState,
  desired: readonly SemanticBlockRange[]): LogicalBlockSequencePlan | null {
  const roles = sourceBoundaryRoles(state);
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
    const side = structuralSeparatorSide(left?.kind, right?.kind, editable.length > 0, right && text(right));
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
  let offset = 0;
  for (const part of parts) {
    if (part.logicalIndex !== null && part.original) {
      placements[part.logicalIndex] = { original: part.original, from: offset, to: offset + part.text.length };
    }
    offset += part.text.length + 1;
  }
  const expected = parts.map(part => part.text).join('\n');
  if (expected === state.doc.toString()) return { expected, change: null, placements };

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

  const from = prefix ? roles.raw[prefix - 1]!.to : 0;
  const to = suffix ? roles.raw[roles.raw.length - suffix]!.from : state.doc.length;
  const tailLength = suffix ? state.doc.length - to : 0;
  const insert = expected.slice(from, expected.length - tailLength);
  // Fail closed if the exact proposed source cannot be reconstructed.
  if (state.sliceDoc(0, from) + insert + state.sliceDoc(to) !== expected) return null;
  return { expected, change: { from, to, insert }, placements };
}
