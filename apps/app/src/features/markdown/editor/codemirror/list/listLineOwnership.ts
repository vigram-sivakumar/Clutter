import { MARKDOWN_INDENT_COLUMNS, leadingIndentColumns } from '@shared/markdownIndentation';
import { countColumn, type EditorState, type Line } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { listItemMarker, separatorRangeAfter } from '../blockOwnership/listMarkerSource';

/** The actual parsed list item's content column, in Markdown tab
 * stops. Shared by physical list ownership and clipboard adaptation;
 * never infer it from a descendant's leading whitespace. */
export function listItemContentColumn(state: EditorState, item: SyntaxNode): number | null {
  const marker = listItemMarker(item);
  const separator = marker && separatorRangeAfter(state, marker);
  if (!marker || !separator) return null;
  return countColumn(state.sliceDoc(state.doc.lineAt(marker.from).from, separator.to), MARKDOWN_INDENT_COLUMNS);
}

export function firstNonWhitespaceOffset(text: string): number {
  return text.length - text.trimStart().length;
}

/**
 * **Structural membership vs. visual list-line ownership — the distinction
 * this function exists to draw.** `nearestListItem()` answers "does this
 * position resolve somewhere inside a `ListItem`'s subtree" — true for
 * *every* physical line CommonMark's own lazy-continuation and loose-list
 * rules let a single `ListItem`/`Paragraph` node span, including plain,
 * zero-indentation lines that were never actually typed as list content
 * (confirmed live: three consecutive non-blank lines — a list item's own
 * long sentence, then two ordinary unindented sentences, zero blank lines
 * anywhere — parse as one `Paragraph` node covering all three physical
 * lines, entirely inside one `ListItem`). That membership check alone is
 * not sufficient to decide whether *this specific* physical line should
 * ever have received `cm-list-line`'s hanging indent — confirmed against
 * Obsidian's own real DOM for the identical source text: only the
 * physical line that itself contains the list marker gets
 * `HyperMD-list-line`; the other two, despite being part of the same
 * lazily-continued node, get a bare `cm-line`.
 *
 * This function is the missing second check: given the `item` a probe
 * position resolved into, is the *current* physical `line` actually one
 * this item's own hanging indent should apply to?
 *
 * - **The item's own marker line** (`line.from === markerLine.from`) —
 *   always yes. This is CM6's own document-line unit, not a visual one:
 *   a long marker line that soft-*wraps* to several on-screen rows is
 *   still exactly one document line and one `.cm-line` element, so this
 *   check (and the hanging-indent CSS it enables) already covers every
 *   wrapped visual row of the marker's own line for free — nothing about
 *   soft-wrap ever reaches this function as a *separate* line to
 *   evaluate.
 * - **A later document line** genuinely indented to (or past) the
 *   marker's own content-start column — yes: this is real, intentional
 *   list-item continuation (a second loose-list paragraph, or lazy
 *   continuation the author actually indented), indistinguishable in
 *   spirit from typing more text directly onto the marker line itself.
 * - **A later document line with less indentation than that** — no, even
 *   though `nearestListItem()` still found an enclosing `ListItem` for
 *   it: this is exactly the case CommonMark's own leniency produces
 *   (zero-indent text merged into the same node purely because no blank
 *   line interrupted it), which is what real editors do not decorate.
 */
export function lineOwnsListIndent(state: EditorState, item: SyntaxNode, line: Line): boolean {
  const marker = listItemMarker(item);
  if (!marker) {
    return false;
  }

  const markerLine = state.doc.lineAt(marker.from);
  if (line.from === markerLine.from) {
    return true;
  }

  const requiredColumn = listItemContentColumn(state, item);
  return requiredColumn !== null && leadingIndentColumns(line.text) >= requiredColumn;
}

/** Last definitely owned nonblank line inside the parsed item. A
 * detached trailing suffix may be independent prose, but an intervening
 * lazy line followed by genuine descendants is ambiguous: keep that
 * prefix intact until list editing can reconcile its structural intent.
 * This is source ownership, not a fold or presentation range.
 */
export function lastOwnedListLine(state: EditorState, item: SyntaxNode): number {
  const first = state.doc.lineAt(item.from).number;
  const last = state.doc.lineAt(item.to - 1).number;
  let owned = first;
  for (let n = first + 1; n <= last; n++) {
    const line = state.doc.line(n);
    if (line.text.trim() && lineOwnsListIndent(state, item, line)) owned = n;
  }
  return owned;
}
