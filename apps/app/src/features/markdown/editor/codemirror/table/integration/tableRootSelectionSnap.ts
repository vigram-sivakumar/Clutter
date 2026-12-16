import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { ensureSyntaxTree } from '@codemirror/language';
import { adjacentNonStructuralLineEdge, isStructuralSeparatorAt } from '../../block-ownership/sourceBlockPartition';

import { findEnclosingTable } from './tableGeometry';
import { projectableTableSnapshot } from '../engine/tableModel';
import { validatesNativeReductionCommit } from '../../indent/nativeReductionCommit';

/** Final root endpoint admission for projected tables and structural
 * separators. Register before the semantic and source repair filters:
 * CM6 runs transaction filters in reverse registration order, so this
 * owner sees their final composed proposal. Do not reorder it without
 * checking the full editable/readonly/passive extension composition.
 *
 * Native atomicRanges alone cannot prevent a collapsed caret at a block
 * replacement's exact start or last hidden line end. Nonempty ranges
 * may retain exact table boundaries; a strictly interior endpoint must
 * snap out. EOF is the neutral landing when no further line exists.
 * Check the resulting document, including explicit doc-changing
 * selections and mapped whitespace candidates that acquire a reserved
 * separator role. The shared table projection decides actual eligibility.
 *
 * Intentional cell entry belongs to the existing table navigation and
 * cell controller. This filter never activates a cell, changes source,
 * reveals a fold or requests focus. snapRootSelection is also the pure
 * endpoint projection used by command-level final admission.
 */
export function tableRootSelectionSnap(): Extension {
  return EditorState.transactionFilter.of(tr => {
    // Native prefix reductions have no command-level final dispatch
    // guard. Inspect their admitted transaction after the existing
    // source/numbering owners, before publishing the normal endpoint snap.
    if (!validatesNativeReductionCommit(tr)) return [];
    const selection = tr.newSelection;
    const explicit = tr.selection !== undefined;
    // A mapped caret may acquire a structural role after a source edit
    // even if its producer did not specify a new selection.
    if (!explicit && !selection.ranges.some(range =>
      /^[ \t]*$/.test(tr.newDoc.lineAt(range.anchor).text) ||
      /^[ \t]*$/.test(tr.newDoc.lineAt(range.head).text))) return tr;
    const pointer = explicit && !tr.docChanged && !tr.startState.readOnly &&
      tr.isUserEvent('select.pointer');
    const snapped = snapRootSelection(tr.state, selection, explicit, pointer);
    return snapped === selection ? tr : [tr, { selection: snapped, sequential: true }];
  });
}

/** Shared synchronous root endpoint projection. Command admission can
 * prove its intended selection using exactly the final filter's rules,
 * without running transaction filters again or changing focus/history. */
export function snapRootSelection(state: EditorState, selection: EditorSelection,
  explicit: boolean, pointer = false): EditorSelection {
  if (!explicit && !selection.ranges.some(range =>
    /^[ \t]*$/.test(state.doc.lineAt(range.anchor).text) ||
    /^[ \t]*$/.test(state.doc.lineAt(range.head).text))) return selection;
  const ranges = selection.ranges.map(range => {
    let anchor = range.anchor, head = range.head;
    if (range.empty) {
      if (explicit) {
        const table = pointer ? tableAtCaret(state, head) : null;
        if (table) {
          const before = adjacentNonStructuralLineEdge(state, table.from, -1);
          const after = adjacentNonStructuralLineEdge(state, table.to, 1);
          const preferred = head >= table.to ? [after, before] : [before, after];
          const target = preferred.find(pos => pos !== null && !tableAtCaret(state, pos));
          head = target ?? snapPosition(state, head, true);
        } else head = snapPosition(state, head, true);
      }
      head = snapStructuralSeparatorPosition(state, head);
      return head === range.head ? range :
        EditorSelection.cursor(head, range.assoc, range.bidiLevel ?? undefined, range.goalColumn);
    }
    if (pointer) {
      const lower = tableAtCaret(state, range.from);
      const upper = tableAtCaret(state, range.to);
      const from = lower && range.from > lower.from && range.from < lower.to ? lower.from : range.from;
      const to = upper && range.to > upper.from && range.to < upper.to ? upper.to : range.to;
      [anchor, head] = range.anchor > range.head ? [to, from] : [from, to];
    }
    if (explicit) {
      anchor = snapPosition(state, anchor, false);
      head = snapPosition(state, head, false);
    }
    // Keep direction and selected bytes. Nonempty ranges may use
    // exact table boundaries without drawing a caret there.
    const forward = range.anchor < range.head;
    anchor = snapStructuralSeparatorPosition(state, anchor, forward ? -1 : 1);
    head = snapStructuralSeparatorPosition(state, head, forward ? 1 : -1);
    if (anchor === range.anchor && head === range.head) return range;
    return EditorSelection.range(anchor, head, range.goalColumn, range.bidiLevel ?? undefined);
  });
  return ranges.every((range, index) => range === selection.ranges[index])
    ? selection : EditorSelection.create(ranges, selection.mainIndex);
}

/**
 * The table whose replaced range `pos` violates the root-selection
 * invariant for — `[table.from, table.to)` in the ordinary case, plus the
 * one extra boundary position `findEnclosingTable` itself doesn't flag:
 * `pos === table.to` with a real line still following it (see this file's
 * own top doc comment for why that position isn't actually safe here,
 * unlike for an inline token). Checking `pos - 1` against `findEnclosingTable`
 * reuses that same tree-resolution rather than re-deriving "which table
 * ends here" independently — `pos - 1` is unambiguously the table's own
 * last real (hidden) character whenever `pos` is its `.to`.
 */
function findViolatedTable(state: EditorState, pos: number): SyntaxNode | null {
  const enclosing = findEnclosingTable(state, pos);
  if (enclosing) {
    return enclosing;
  }
  if (pos > 0 && pos < state.doc.length) {
    const preceding = findEnclosingTable(state, pos - 1);
    if (preceding && preceding.to === pos) {
      return preceding;
    }
  }
  return null;
}

/** Resolve a hidden root position, including the final boundary at EOF.
 * Used by pointer selection and actual root-focus repair. */
export function tableAtCaret(state: EditorState, pos: number) {
  const node = findEnclosingTable(state, pos) ??
    (pos > 0 ? findEnclosingTable(state, pos - 1) : null);
  const table = node ? projectableTableSnapshot(state.doc.toString(), node) : null;
  return table && pos >= table.from && pos <= table.to ? table : null;
}

/** Canonical separator admission. Zero-width blanks cannot be handled
 * by atomic ranges. Only request bounded parse completion for whitespace
 * candidates; an unavailable partition is never guessed. Nonempty ranges
 * can use adjacent exact table boundaries. Carets instead walk across
 * consecutive widgets to real text, or park at EOF for neutral focus.
 */
export function snapStructuralSeparatorPosition(state: EditorState, pos: number,
  rangeDirection?: -1 | 1): number {
  if (!/^[ \t]*$/.test(state.doc.lineAt(pos).text) ||
      !ensureSyntaxTree(state, state.doc.length, 50) ||
      !isStructuralSeparatorAt(state, pos)) return pos;
  if (rangeDirection !== undefined) {
    return adjacentNonStructuralLineEdge(state, pos, rangeDirection) ?? pos;
  }
  const candidate = (direction: -1 | 1): number | null => {
    let edge = adjacentNonStructuralLineEdge(state, pos, direction);
    while (edge !== null) {
      const table = tableAtCaret(state, edge);
      if (!table) return edge;
      edge = adjacentNonStructuralLineEdge(state, direction < 0 ? table.from : table.to, direction);
    }
    return null;
  };
  const before = candidate(-1), after = candidate(1);
  if (before === null) return after ?? state.doc.length;
  if (after === null) return before;
  return pos - before <= after - pos ? before : after;
}

function snapPosition(state: EditorState, pos: number, collapsed: boolean): number {
  const node = findViolatedTable(state, pos);
  const table = node ? projectableTableSnapshot(state.doc.toString(), node) : null;
  if (!table) {
    return pos;
  }

  // A non-collapsed selection may rest exactly at the table's own boundary
  // — see this file's own top doc comment for why that's safe (no caret is
  // ever drawn for a non-empty range) and why a genuinely interior position
  // is deliberately not included here.
  if (!collapsed && (pos === table.from || pos === table.to)) {
    return pos;
  }

  const after = table.to < state.doc.length ? table.to + 1 : table.to;

  // No position before the table exists when it opens the document —
  // `after` is the only valid target left.
  if (table.from === 0) {
    return after;
  }

  const before = table.from - 1;
  return pos - before <= after - pos ? before : after;
}
