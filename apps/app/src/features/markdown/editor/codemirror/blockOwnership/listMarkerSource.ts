import { syntaxTree } from '@codemirror/language';
import { isQuoteNodeName } from '@core/vault/ingest/grammar/quoteNodes';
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


/**
 * A bare marker with nothing after it on its own physical line (`-`,
 * cursor still mid-keystroke before the separator space is typed) is a
 * syntactically valid, complete, empty `ListItem` per CommonMark — the
 * parser is right to produce a `ListMark` for it (confirmed directly
 * against the installed `@lezer/markdown`: `ListMark[0,1)` for `"-"` is
 * byte-identical to `ListMark[0,1)` for `"- "`). But this construct's own
 * marker class should not apply until the marker actually *has* a real
 * separator after it — the same bare-marker gate as before, unchanged by
 * the widget-to-mark migration.
 */
export interface ListMarkRange {
  readonly from: number;
  readonly to: number;
  readonly kind: ListItemMarkerKind;
}

/**
 * `includeTasks` is for `firstSameLineListMark` only. A task item is normally left out here because the checkbox
 * widget owns its marker (`taskCheckboxDecoration.ts`), but for "which marker is first on this line" a task's
 * marker still counts: `* - [ ] Text` has two markers on one line, the second being a task's.
 */
export function getListMarkRange(
  node: SyntaxNode,
  state: EditorState,
  includeTasks = false
): ListMarkRange | null {
  const marker = listItemMarker(node);
  if (!marker) {
    return null;
  }

  const kind = classifyMarkerNode(marker, state);
  if (!kind || (!includeTasks && hasTaskChild(node))) {
    return null;
  }

  const separator = separatorRangeAfter(state, marker);
  if (!separator) {
    return null;
  }

  return { from: marker.from, to: separator.to, kind };
}

/**
 * Shared with `markdownEnterKeymap.ts` — the same "first `ListMark` per
 * physical line" fact `buildDecorations` below establishes for rendering
 * (a same-line CommonMark empty-item chain like `- - - - Text` is visually
 * collapsed to one marker), queried here for a single position instead of
 * accumulated across a whole rebuild. Reuses `isListItemNode`/
 * `getListMarkRange` — the exact same node-matching and range rules the
 * decoration itself uses — rather than re-deriving "what counts as a list
 * marker" a second time.
 *
 * **Kind-agnostic (2026-08-29, ordered-list extension)**: the same-line
 * collapse ambiguity is not bullet-specific — confirmed against the
 * installed parser that `"1. - 1. Text"` (ordered/bullet/ordered, all one
 * physical line) is exactly as valid and exactly as nested as an all-bullet
 * chain. This walk collects `ListMark` ranges of *either* kind and returns
 * whichever starts first, regardless of kind — a caller that needs to know
 * which kind won reads `.kind` off the result, same as `buildDecorations`
 * does.
 *
 * Walks every `ListItem` ancestor of `pos` (not just the innermost one),
 * keeping only the ones whose own marker starts on `pos`'s exact physical
 * line, then returns the smallest-`.from` (outermost/first) of those.
 * Returns `null` whenever fewer than two such markers exist on the line —
 * meaning there is nothing "collapsed" here at all: a single-level item,
 * or an ancestor whose marker is genuine different-line nesting (e.g.
 * `- Parent` / `  - Child` — Parent's own marker sits on a different
 * physical line than Child's, so only Child's counts, length stays 1).
 */
export function firstSameLineListMark(
  state: EditorState,
  pos: number
): ListMarkRange | null {
  const line = state.doc.lineAt(pos);
  const sameLine: ListMarkRange[] = [];

  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
    node;
    node = node.parent
  ) {
    if (!isListItemNode(node.name)) {
      continue;
    }
    const range = getListMarkRange(node, state, true);
    if (range && state.doc.lineAt(range.from).from === line.from) {
      sameLine.push(range);
    }
  }

  if (sameLine.length < 2) {
    return null;
  }

  return sameLine.reduce((a, b) => (a.from < b.from ? a : b));
}

/**
 * Finds the `ListMark` node for a `list`-classified line, given the
 * `markerFrom` `resolveLineIndentContext` already resolved for it. Mirrors
 * that function's own internal walk (`ListItem`'s `firstChild`) rather
 * than importing anything private from it — `resolveLineIndentContext`
 * intentionally exposes only the classification (`kind`/`markerFrom`),
 * never node identity, since Tab/Shift-Tab (its only other caller) never
 * needs more than an offset. This function needs the actual node to read
 * its parent (`BulletList` vs. `OrderedList`) and its next sibling (the
 * boundary this command cares about) — a different concern from line
 * classification, not a duplication of it.
 */
export function listMarkAt(state: EditorState, markerFrom: number): SyntaxNode | null {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(markerFrom, 1);
    node;
    node = node.parent
  ) {
    if (node.name === 'ListItem') {
      return listItemMarker(node);
    }
  }
  return null;
}


/** Exact parsed marker occurrence, never an enclosing item at another offset. */
export function listItemAtMarker(state: EditorState, markerFrom: number): SyntaxNode | null {
  const marker = listMarkAt(state, markerFrom);
  return marker?.from === markerFrom ? marker.parent : null;
}


/**
 * The real content-start of a task item — after the `TaskMarker` *and*
 * its own separator whitespace, not merely `marker.nextSibling.from`
 * (which is where the *outer* `ListMark`'s content starts, i.e. the
 * position of `[` itself — already handled correctly by
 * `preserveListMarkerOnContentStartSplit` above, a different boundary
 * from this one).
 *
 * `TaskMarker`'s remaining line content is raw text with no wrapping
 * `Paragraph` node, and its next sibling may be an inline node (Date, Tag,
 * WikiLink, `**Bold**`) anywhere later on the line — so the boundary is the
 * whitespace run after `TaskMarker.to`, measured from the text, not a node
 * start.
 */
export function taskContentBoundaryAfter(state: EditorState, taskMarker: SyntaxNode): number {
  // Always the real whitespace run after `]`, never `taskMarker.nextSibling.from`: that sibling is the first inline
  // node *anywhere later on the line* (a Date, Tag, WikiLink after some plain text), not the start of the content.
  // Using it made `- [ ] |Talk … @2026-09-30` look like it had no content start at the caret, so Enter and Backspace
  // fell through to native commands that trim the separator and turn the line above into `- [ ]`.
  const from = taskMarker.to;
  const line = state.doc.lineAt(from);
  const rest = state.doc.sliceString(from, line.to);
  return from + /^[ \t]*/.exec(rest)![0].length;
}


/**
 * Whether the line at `pos` continues a list item without being the item's marker line: a second paragraph,
 * an indented follow-on line, or an indentation-only line under an item. Clutter indents these by source
 * (the line's own leading whitespace, four spaces per unit), while CodeMirror's Markdown list commands
 * (`insertNewlineContinueMarkup`, `deleteMarkupBackward`) model them from the *parent marker's width* (2 under
 * `- `, 3 under `1. `, 6 under a nested bullet). So on these lines Enter and Backspace skip those commands and
 * the generic newline-and-indent / character-deletion take over, which copy and remove the line's own
 * indentation. A line of an indented code block counts too (it is source-indented text, even inside a list item).
 * Marker lines, blockquote lines and fenced code are never continuation lines: the Markdown commands still own them.
 */
export function isListContinuationLine(state: EditorState, pos: number): boolean {
  const line = state.doc.lineAt(pos);
  if (pos > line.from && !/\S/.test(line.text)) {
    return true;
  }
  const side = pos === line.from ? 1 : -1;
  let item: SyntaxNode | null = null;
  let indentedCode = false;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, side); node; node = node.parent) {
    // A quote prefix is the Markdown commands' to continue, and fenced code is not list text: never ours,
    // however deep the list item sits inside them.
    if (isQuoteNodeName(node.name) || node.name === 'FencedCode') {
      return false;
    }
    // An indented code block is source-indented text too: its own indentation is what Enter must keep and
    // Backspace must remove, never a list marker's width (inside a list item, the native command would use it).
    if (node.name === 'CodeBlock') {
      indentedCode = true;
    }
    if (node.name === 'ListItem' && item === null) {
      item = node;
    }
  }
  if (indentedCode) {
    return true;
  }
  const marker = item && listItemMarker(item);
  return marker !== null && marker !== undefined && state.doc.lineAt(marker.from).from !== line.from;
}

