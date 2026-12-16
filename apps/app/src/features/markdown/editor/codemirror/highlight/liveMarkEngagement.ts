import type { EditorState } from '@codemirror/state';
import type { WidgetType } from '@codemirror/view';
import type { SyntaxNodeRef } from '@lezer/common';
import { isTokenEngaged, type TokenNodeRange } from '../semantic-token/tokenEngagement';

/** Shared engagement decisions for marker decoration and selection snapping. */
export type MarkRange = TokenNodeRange & { readonly widget?: WidgetType };

export type MarkRangeSelector = (
  node: SyntaxNodeRef,
  state: EditorState
) => readonly MarkRange[];

/**
 * `'node-range'` (default): engaged iff the selection is contained by the
 * construct's own enclosing node — the original, still-correct rule for
 * every genuinely single-line-or-truly-atomic construct routed through
 * this mechanism (emphasis, strong, strikethrough, highlight, inline
 * code, ATX headings). These can validly span a soft line-wrap within one
 * paragraph's inline content, so collapsing to a line check would
 * under-engage them.
 *
 * `'physical-line'`: engaged iff the selection sits on the same physical
 * document line as one of the construct's own marker ranges (whatever
 * `getMarkRanges` actually returns) — never merely because the selection
 * falls somewhere within the enclosing node's full span. For block
 * markers (`ListMark`, `QuoteMark`, Setext `HeaderMark`), that enclosing
 * span is not a reliable engagement boundary: CommonMark lazy
 * continuation can extend a `ListItem`/`Blockquote`/`SetextHeading` node
 * across a later physical line that carries no marker of its own at all
 * (confirmed empirically — a bare line with no `>`/`-` prefix, or a
 * `SetextHeading`'s own text line, both fall inside the enclosing node's
 * range without containing any of `getMarkRanges`' own marks), and a
 * `ListItem` containing a nested list extends across its nested child's
 * lines the same way. Keying engagement to the marker's own line instead
 * fixes both without inventing a construct-specific check: a multi-line
 * Blockquote's own several `QuoteMark`s (one per continuation line it
 * genuinely owns) still engage together, since `getMarkRanges` already
 * only returns marks that really belong to this construct — lazy
 * continuation and nested children are already excluded there, for their
 * own, independent construct-specific reasons.
 *
 * A function value is the escape hatch for the one case neither built-in
 * mode covers: a construct whose engagement genuinely depends on a
 * *different* node's own engagement, not this one's line or range at all
 * (`listMarkerDecoration.ts`'s Task-owned `ListMark` — see its own doc
 * comment). It receives the same `(state, node, getMarkRanges)` the two
 * built-in modes already compute from, so a construct can still fall back
 * to `isPhysicalLineEngaged` for the cases that genuinely are ordinary
 * physical-line engagement, reusing it rather than reimplementing it.
 */
export type MarkEngagementPredicate = (
  state: EditorState,
  node: SyntaxNodeRef,
  getMarkRanges: MarkRangeSelector
) => boolean;

export type MarkEngagementMode =
  'node-range' | 'physical-line' | MarkEngagementPredicate;

export function isPhysicalLineEngaged(
  state: EditorState,
  ranges: readonly TokenNodeRange[]
): boolean {
  // Same read-only guard as `isTokenEngaged` (semantic-token/tokenEngagement.ts)
  // — a permanently read-only view (a note embed's nested `EditorView`)
  // must never reveal a construct's markers just because a click landed
  // on its line. See that function's own doc comment for the full
  // rationale; this is the line-granularity sibling of the same rule.
  if (state.readOnly) {
    return false;
  }

  if (ranges.length === 0) {
    return false;
  }

  const selection = state.selection.main;
  const selFromLine = state.doc.lineAt(selection.from).number;
  const selToLine = state.doc.lineAt(selection.to).number;

  return ranges.some((range) => {
    const markLine = state.doc.lineAt(range.from).number;
    return markLine === selFromLine || markLine === selToLine;
  });
}

export function isConstructEngaged(
  state: EditorState,
  node: SyntaxNodeRef,
  getMarkRanges: MarkRangeSelector,
  mode: MarkEngagementMode
): boolean {
  if (typeof mode === 'function') {
    return mode(state, node, getMarkRanges);
  }

  if (mode === 'node-range') {
    return isTokenEngaged(state, { from: node.from, to: node.to });
  }

  return isPhysicalLineEngaged(state, getMarkRanges(node, state));
}

/**
 * Per-mark engagement — the fix for a real cross-physical-line leak found
 * in `'physical-line'` mode (2026-08-26): `isConstructEngaged` decides
 * engagement once for a *whole node's* mark set, then every caller applied
 * that single boolean to every mark in the set uniformly. That's correct
 * for `'node-range'`/function modes, where a node's own marks are always
 * confined to one physical line by construction (an ATX `HeaderMark`, an
 * inline emphasis delimiter — CommonMark doesn't let those span a real
 * newline). It's wrong for blockquote: a `Blockquote` node's *own*
 * `getMarkRanges` can legitimately span multiple physical lines, because
 * CommonMark's lazy continuation nests a later line's `QuoteMark` one
 * level inside the same `Paragraph` an earlier line's own direct-child
 * `QuoteMark` also belongs to (confirmed directly against the parser —
 * see `blockquoteMarkerDecoration.ts`'s doc comment). Engaging the node
 * because the cursor sits on *one* of those lines revealed *every* mark
 * in the set, including ones on a different, uninvolved physical line —
 * observed concretely: caret on `>> Man` (the third line of `> hey\n>>
 * come on\n>> Man`) revealed the `>>` on the `>> come on` line above it,
 * because both lines' `QuoteMark`s are collected into the same inner
 * `Blockquote` node's mark set.
 *
 * The fix: for `'physical-line'` mode, ask whether *this one mark*
 * (`isPhysicalLineEngaged` given a single-element array) sits on the
 * selection's line — not whether *any* mark belonging to the same node
 * does. `'node-range'` and function modes are unchanged, byte-for-byte:
 * they still ask the node-level question via `isConstructEngaged`
 * (which doesn't depend on `mark` at all), so heading/emphasis behavior
 * is untouched.
 */
export function isMarkEngaged(
  state: EditorState,
  node: SyntaxNodeRef,
  getMarkRanges: MarkRangeSelector,
  mode: MarkEngagementMode,
  mark: TokenNodeRange
): boolean {
  if (mode === 'physical-line') {
    return isPhysicalLineEngaged(state, [mark]);
  }

  return isConstructEngaged(state, node, getMarkRanges, mode);
}

