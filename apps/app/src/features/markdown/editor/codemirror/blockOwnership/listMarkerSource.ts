import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

/** Parsed list-marker facts, shared by source ownership and presentation. */
export function isListItemNode(nodeName: string): boolean {
  return nodeName === 'ListItem';
}

const BULLET_MARKER_CHARACTERS: ReadonlySet<string> = new Set(['-', '*', '+']);

/**
 * CommonMark's own ordered-marker shape: 1-9 digits (its own start-number
 * limit — a 10th digit and the line stops parsing as a list at all,
 * confirmed against the installed parser) followed by `.` or `)`. Matched
 * against the raw `ListMark` text, never against the surrounding line —
 * this is a classification of an already-parsed node's own text, not a
 * second, parser-duplicating regex scan of raw source.
 */
const ORDERED_MARKER_PATTERN = /^\d{1,9}[.)]$/;

export type ListMarkerKind = 'bullet' | 'ordered';

/**
 * Every kind of marker a `ListItem` can carry: the two `classifyMarkerText`
 * kinds plus `emoji`, whose node (`EmojiListMark`, `emojiListSyntax.ts`) is
 * classified by node name — an emoji is never a `ListMark`'s text.
 */
export type ListItemMarkerKind = ListMarkerKind | 'emoji';

/**
 * A `ListItem`'s own marker node: `ListMark` (bullet/ordered/task) or
 * `EmojiListMark`. The one place that decides which node names count, so
 * hanging indent, Backspace and indentation context reuse it instead of
 * each testing `name === 'ListMark'` and silently skipping emoji items.
 */
export function listItemMarker(item: SyntaxNode): SyntaxNode | null {
  const marker = item.firstChild;
  return marker && (marker.name === 'ListMark' || marker.name === 'EmojiListMark') ? marker : null;
}

/** The kind of an already-found marker node, or null for unrecognized `ListMark` text. */
export function classifyMarkerNode(marker: SyntaxNode, state: EditorState): ListItemMarkerKind | null {
  return marker.name === 'EmojiListMark'
    ? 'emoji'
    : classifyMarkerText(state.sliceDoc(marker.from, marker.to));
}

/**
 * Exported so `markdownEnterKeymap.ts`'s marker-kind guards (content-start
 * split preservation, Backspace) classify a `ListMark`'s raw text via the
 * identical rule this file's own rendering uses, rather than keeping a
 * second `BULLET_MARKER_CHARACTERS`-style set nearby "because it's easier
 * than importing it" (the exact duplication `ARCHITECTURE_RULES.md` rule 5
 * warns about, applied to this file's own business rule).
 */
export function classifyMarkerText(raw: string): ListMarkerKind | null {
  if (BULLET_MARKER_CHARACTERS.has(raw)) {
    return 'bullet';
  }
  return ORDERED_MARKER_PATTERN.test(raw) ? 'ordered' : null;
}

/**
 * Exported for `listLineDecoration.ts`'s reuse — the hanging-indent
 * calculation needs to know a line's own item is a task *without*
 * inheriting this file's own "don't decorate task markers" exclusion
 * (`getListMarkRange` below returns `null` for task items on purpose;
 * `listLineDecoration.ts` needs the opposite answer, since
 * `taskCheckboxDecoration.ts`'s checkbox widget still reserves a real,
 * fixed-width column that wrapped lines must hang under).
 */
export function hasTaskChild(listItem: SyntaxNode): boolean {
  for (let child = listItem.firstChild; child; child = child.nextSibling) {
    if (child.name === 'Task') {
      return true;
    }
  }
  return false;
}

/**
 * The delimiter whitespace between a marker and its content is never its
 * own syntax node (confirmed directly against the installed
 * `@lezer/markdown@1.7.2`: `ListMark`'s sibling is whichever real content
 * node follows — `Paragraph`, a nested `BulletList`, etc. — with an
 * unclaimed gap of raw whitespace between them). CommonMark allows 1-4
 * spaces there before the marker "gives up" and the line stops being that
 * item's own first line at all, so this walks the actual gap up to
 * whatever node comes next, rather than assuming exactly one space —
 * `-  Text`/`-   Text` (2/3-space separators) are valid, non-canonical
 * Markdown this must still mark correctly, extending the decoration to
 * cover the full real separator rather than assuming a fixed width.
 *
 * Bounded to the marker's own physical line (`Math.min(to, line.to)`):
 * confirmed by direct inspection of a real parsed tree (`"-\n  - nested"`)
 * that `ListMark`'s next sibling can be a nested list starting on a
 * *later* line, with only whitespace (including the intervening `\n`)
 * physically between them — an ungated "whitespace-only gap" check would
 * misidentify that real line break as separator whitespace and try to
 * extend this same-line decoration across it. A separator span, by
 * definition, is CommonMark's own same-line marker-to-content gap only.
 */
/**
 * Exported for `listLineDecoration.ts`'s reuse — the same real,
 * CommonMark-correct (1-4 space, same-physical-line-bounded) separator-gap
 * rule this file's own marker rendering already solved, needed again to
 * gate the hanging-indent calculation on "does this item's marker
 * actually have real separator+content yet" rather than re-deriving the
 * gap logic a second time.
 */
export function separatorRangeAfter(
  state: EditorState,
  marker: SyntaxNode
): { from: number; to: number } | null {
  const from = marker.to;
  const lineEnd = state.doc.lineAt(from).to;
  const to = Math.min(
    marker.nextSibling ? marker.nextSibling.from : from + 1,
    lineEnd,
    state.doc.length
  );

  if (to <= from) {
    return null;
  }

  const gapText = state.sliceDoc(from, to);
  return gapText.trim() === '' ? { from, to } : null;
}

