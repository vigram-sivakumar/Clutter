import { deleteMarkupBackward } from '@codemirror/lang-markdown';
import { deleteCharBackward } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { EditorSelection, type EditorState, type StateCommand } from '@codemirror/state';
import type { Command } from '@codemirror/view';
import { resolveLineIndentContext } from '../indent/markdownIndentContext';
import { ownedListEndLine } from '../blockOwnership/sourceLineBoundaries';
import { firstSameLineListMark, listItemMarker } from '../list/listMarkerDecoration';
import { renumberSequentialTail } from '../list/orderedListRenumbering';
import { taskMarkerOfListItem } from '../task/taskEngagement';
import { isListContinuationLine, listMarkAt, taskContentBoundaryAfter } from './markdownListContinuationCommands';

/**
 * Clutter's own Backspace policy at a list item's marker/separator
 * boundary — bullet or ordered alike (2026-08-29, ordered-list extension;
 * originally bullet-only, see below). Two shapes, both source-local and
 * both resolved purely from the current tree/cursor position — never from
 * what command last ran:
 *
 * - **Non-empty item** (`- |Text`/`1. |Text`): removes only the separator
 *   whitespace, leaving the marker intact — `-|Text`/`1.|Text` —
 *   regardless of separator width (`-   |Text` collapses to `-|Text` in
 *   one press) and regardless of list position (first/later/nested all
 *   identical).
 * - **Empty item** (`- |`/`1. |` with nothing following the marker at
 *   all): removes the marker *and* its separator together, in one press —
 *   `- |` → `|` (blank line) — rather than leaving a bare marker behind.
 *   Locked product decision (2026-08-28, bullets; extended unchanged to
 *   ordered markers 2026-08-29 — the reasoning is marker-shape-agnostic):
 *   a bare marker (`-`/`1.`) is rendered by `listMarkerDecoration.ts` as
 *   the exact same undecorated text as a marker that still has a
 *   concealed separator after it, so a bare-marker end state is visually
 *   indistinguishable from "nothing happened yet" — the empty case
 *   removes the whole construct instead, matching the same principle from
 *   the other direction: never leave state on screen that looks identical
 *   to a different, unintended state.
 *
 * **Empty *task* item** (`- [ ] |`/`- [x] |`, checkbox with nothing real
 * after its own separator — 2026-08-31, follow-up fix): the exact same
 * "empty item" branch above, not a third shape — a task's own `content`
 * (the `Task` node) is never `null` even when its checkbox has no
 * trailing text, so without `isEmptyTask` this command's plain
 * `content === null` check never recognized it, and the position fell
 * through to upstream `deleteMarkupBackward`'s own quirky space-blanking
 * behavior (see below) for the one case — an empty task *after* a
 * sibling item — where that quirk doesn't coincidentally look clean
 * (confirmed live: `"- [ ] A\n- [ ] |"` left `"- [ ] A\n      |"`, six
 * stray spaces, instead of `"- [ ] A\n|"`). `isEmptyTask` treats this
 * shape as equivalent to the plain empty-item case: `boundary` becomes
 * `line.to` and `from` becomes `marker.from`, so the *entire* marker plus
 * the *entire* `Task`/`TaskMarker` construct is removed together, in one
 * press — reusing this branch's own existing removal wholesale, never a
 * task-specific rewrite of it.
 *
 * Both shapes replace CM6's own `deleteMarkupBackward` behavior at this
 * one position (verified via `node_modules/@codemirror/lang-markdown`,
 * empirically for top-level/non-first/nested items, both marker kinds):
 * CM6 blanks a later item's marker to matching-width spaces and fully
 * deletes a first item's — both are replaced here by one pair of uniform
 * rules keyed only on "does content follow the marker," never on list
 * position or marker kind.
 *
 * Leading indentation is untouched in both shapes — the deleted range
 * never starts before `marker.from` (empty case) or `marker.to`
 * (non-empty case), so indentation belonging to the line/container
 * (everything before the marker itself) is never part of what either
 * branch removes.
 *
 * Verified against the installed `@lezer/markdown` grammar: the
 * resulting `-Text`/`1.Text` (non-empty case) does not parse as a list
 * construct at all — CommonMark requires at least one separator space
 * after a marker with content following it — while the resulting blank
 * line (empty case) is simply not a `ListItem` any more, by construction
 * (nothing of the marker remains). Both are the intended, parser-driven
 * consequence of the smallest source edit this command performs; it does
 * not decide, repair, or compensate for the resulting structure, and does
 * not renumber any sibling item — no other line is part of this change.
 * No rendering change is needed or was made: list-marker rendering is
 * keyed entirely off the parser's own `ListMark` node, so it stops being
 * drawn on its own once the parser stops emitting one.
 *
 * Why ordered lists are no longer excluded (this was a deliberate,
 * explicitly-recorded not-yet-made decision — see
 * docs/editor/list-item-contract.md §8): nothing about either shape's
 * reasoning above is bullet-specific — `classifyMarkerText` (shared with
 * `listMarkerDecoration.ts`) accepts either kind, and the marker/parent
 * check below now accepts `OrderedList` alongside `BulletList`.
 *
 * Deliberately excludes:
 * - **Any non-collapsed selection or multi-range selection** — this is a
 *   single-cursor, single-position rule; everything else is `false`.
 *
 * Every other Backspace press (before the marker, mid-separator, inside
 * content, on paragraphs/blockquotes/code, or on any selection) returns
 * `false` and reaches `deleteMarkupBackward` exactly as before.
 */

/**
 * Closes the numbering gap left behind when Backspace deletes one or more
 * empty/whole ordered-list item(s) — matching CM6's own upstream behavior
 * for the *symmetric* case (Enter on an empty item, which already calls
 * `renumberList(inner.item, doc, changes, -2)`). Delegates directly to
 * `renumberSequentialTail` (`../list/orderedListRenumbering`, shared with
 * Tab/Shift-Tab's own numbering normalizer): the departed item(s)' own
 * *last* member seeds the sequential-run check, and every kept sibling
 * shifts down by exactly the departed count (`shift = -deletedItems.length`)
 * — the negative-shift instance of that shared function's general
 * "anchor plus signed shift" shape. See that module for the full
 * reasoning (irregular-sequence preservation, width-safety gating, zero-
 * padding loss); docs/editor/list-item-contract.md §15/§19/§20 records
 * the original evidence this call site's own behavior is unchanged from.
 */
function renumberAfterEmptyItemDeletion(
  state: EditorState,
  deletedItems: readonly SyntaxNode[]
) {
  return renumberSequentialTail(state, deletedItems[deletedItems.length - 1]!, -deletedItems.length);
}

export const deleteBulletMarkerSeparator: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }

  const pos = selection.main.head;
  const line = state.doc.lineAt(pos);
  const context = resolveLineIndentContext(state, line);
  if (context.kind !== 'list') {
    return false;
  }

  const marker = listMarkAt(state, context.markerFrom);
  const listItem = marker?.parent;
  const listParentName = listItem?.parent?.name;
  if (
    !marker ||
    (listParentName !== 'BulletList' && listParentName !== 'OrderedList' && listParentName !== 'EmojiList')
  ) {
    return false;
  }

  const content = marker.nextSibling;
  // A task item's own `content` is always the `Task` node — never `null`,
  // even when the checkbox has no real text after it — so the plain
  // `content === null` check below (correct for an ordinary empty bullet/
  // ordered item, which truly has no content sibling at all) never
  // recognizes an "empty" *task* as empty. `isEmptyTask` closes that one
  // gap: a task item counts as empty here exactly when its own content
  // (everything after the checkbox's own separator) is empty on this
  // line — reusing `taskMarkerOfListItem`/`taskContentBoundaryAfter`
  // (`../task/taskEngagement.ts`, this file's own local helper), the
  // identical structural facts `preserveTaskContentOnContentStartSplit`
  // already uses, not a second definition of "is
  // this task empty."
  const taskMarker = listItem ? taskMarkerOfListItem(listItem, state) : null;
  const isEmptyTask =
    taskMarker !== null && !/\S/.test(state.sliceDoc(taskContentBoundaryAfter(state, taskMarker), line.to));
  const boundary = !content || isEmptyTask ? line.to : content.from;
  if (pos !== boundary || boundary <= marker.to) {
    return false;
  }

  // Non-empty: remove only the separator, keeping the marker. Empty
  // (including an empty task, per `isEmptyTask` above): remove the
  // marker — and, for a task, its own `Task`/`TaskMarker` content too,
  // since `boundary` is `line.to` in that case — together, preserving
  // whatever leading indentation sits before `marker.from`. This is the
  // *same* branch and the *same* reasoning as the plain-list empty-item
  // case, not a task-specific rewrite: a task item with an empty checkbox
  // is simply one more shape of "empty," reusing this command's own
  // existing empty-item removal wholesale.
  const from = !content || isEmptyTask ? marker.from : marker.to;

  // Empty-item deletion in an OrderedList: close the numbering gap left
  // behind, matching Enter's own symmetric behavior on the same empty
  // item (see `renumberAfterEmptyItemDeletion`'s own doc comment). The
  // non-empty (separator-only) branch is deliberately unaffected — only
  // removing an item can leave a gap to close. Applies identically to an
  // empty ordered *task* item (`isEmptyTask`), for the same reason.
  const renumbers =
    (!content || isEmptyTask) && listParentName === 'OrderedList' && listItem
      ? renumberAfterEmptyItemDeletion(state, [listItem])
      : [];

  dispatch(
    state.update({
      changes: [{ from, to: boundary }, ...renumbers],
      selection: EditorSelection.cursor(from),
      scrollIntoView: true,
      userEvent: 'delete',
    })
  );
  return true;
};

/**
 * The `ListItem` starting *exactly* at `pos`, or `null` — used only by
 * `exactListItemSelectionRun` below to anchor a selection's `from` to a
 * real item boundary. `resolveInner(pos, 1)` at a position that is a
 * `ListItem`'s own start resolves into that item's `ListMark` (its first
 * child, always co-located with the item's own start), so the first
 * `ListItem` ancestor found while walking up is the item actually
 * starting there — never a shallower one, since any enclosing ancestor
 * necessarily starts at or before `pos`, and this returns as soon as the
 * innermost `ListItem` is reached rather than continuing upward.
 */
function listItemStartingAt(state: EditorState, pos: number): SyntaxNode | null {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
    node;
    node = node.parent
  ) {
    if (node.name === 'ListItem') {
      return node.from === pos ? node : null;
    }
  }
  return null;
}

/**
 * Whether `[from, to)` is *exactly* one or more complete, consecutive
 * sibling `ListItem`s of the same list — the precondition
 * `deleteCompleteListItemSelection` requires before it will touch
 * anything. Two, and only two, shapes of `to` count as "exact":
 *
 * 1. `to` lands on some item in the run's own `.to` — the selection is
 *    the item(s)' own content only, no trailing line break included.
 * 2. `to` lands exactly on the *next* sibling's `.from` — the selection
 *    also swallows the single line break separating the run from
 *    whatever follows (what a ranged selection from one item's start to
 *    the next item's start naturally produces — e.g. Home, Shift+Down
 *    across item boundaries).
 *
 * Anything else — a selection ending mid-item, mid-nested-content, or
 * spanning into a different list/construct entirely — returns `null`,
 * which is what keeps this from ever touching a partial-content
 * selection: `next.from` is a real tree boundary, and an item's own end
 * (check 1) is `correctedListItemEnd`'s *corrected* boundary, not the raw
 * node's own `.to` — see that function's own doc comment for why the raw
 * boundary can't be trusted here either — so a selection that merely
 * *looks* like it covers whole items but actually clips into one, or
 * accidentally reaches exactly as far as a lazy-continuation-absorbed
 * sibling's own end, can never satisfy either check.
 *
 * A gap in the walk (the next node after `from`'s own item isn't a
 * sibling `ListItem` — e.g. the selection would have to cross into a
 * different list or construct to reach `to`) also returns `null` before
 * either check is reached, which is what keeps this from ever crossing
 * into an unrelated list or a different marker kind (§ audit finding:
 * different marker kinds are always separate sibling nodes at the
 * `Document`/container level, never reachable via one `ListItem`'s own
 * `nextSibling` chain, so this is a structural guarantee, not merely an
 * untested assumption).
 */
/**
 * `item`'s genuine content end — never its raw `.to` directly. A
 * `ListItem`/`Task` node's own `.to` can extend past its real, visible
 * content via CommonMark lazy continuation (an unrelated, zero-indent
 * sibling line with no blank line before it, silently absorbed as more of
 * the same node), the identical boundary problem `listItemDescendantRange.ts`
 * exists to correct for structural list editing. Use the shared protected
 * source endpoint for this exact parsed item; do not resolve a different
 * nested item through its physical line's indentation.
 */
function correctedListItemEnd(state: EditorState, item: SyntaxNode): number {
  return state.doc.line(ownedListEndLine(state, item)).to;
}

function exactListItemSelectionRun(
  state: EditorState,
  from: number,
  to: number
): { readonly items: readonly SyntaxNode[]; readonly listParentName: string } | null {
  const firstItem = listItemStartingAt(state, from);
  if (!firstItem) {
    return null;
  }
  const listParentName = firstItem.parent?.name;
  if (listParentName !== 'BulletList' && listParentName !== 'OrderedList') {
    return null;
  }

  const items: SyntaxNode[] = [firstItem];
  let cur = firstItem;
  for (;;) {
    if (correctedListItemEnd(state, cur) === to) {
      return { items, listParentName };
    }
    const next = cur.nextSibling;
    if (next && next.from === to) {
      // A raw list sibling may follow detached prose that is no longer
      // owned by this item. Only separator whitespace can complete the run.
      return /^[ \t\n]*$/.test(state.sliceDoc(correctedListItemEnd(state, cur), to))
        ? { items, listParentName } : null;
    }
    if (next && !/^[ \t\n]*$/.test(state.sliceDoc(correctedListItemEnd(state, cur), next.from))) return null;
    // `to` isn't a boundary at `cur` yet — only worth continuing the walk
    // if `next` is a sibling `ListItem` that `to` still reaches *past*
    // (`next.from < to`); otherwise `to` either lands strictly inside
    // `cur`'s own corrected range (checked and rejected above) or
    // strictly inside `next`'s (caught on the following iteration's own
    // `correctedListItemEnd(state, cur) === to` check, since a boundary a
    // further sibling ahead is `>= next`'s own corrected end).
    if (!next || next.name !== 'ListItem' || next.from > to) {
      return null;
    }
    items.push(next);
    cur = next;
  }
}

/**
 * Backspace/Delete with a non-collapsed selection that exactly covers one
 * or more complete ordered/bullet-list items — the gap
 * `deleteBulletMarkerSeparator` structurally cannot see, since that
 * command (and CM6's own `deleteMarkupBackward`) both require a collapsed
 * cursor. A selection spanning, say, the whole of `"2. B"` (including or
 * excluding its own trailing line break — see `exactListItemSelectionRun`)
 * falls through both of those straight to generic `deleteCharBackward`/
 * `deleteCharForward`, which deletes the range with zero renumbering,
 * reproducing the identical `"1. A / 2. B / 3. C"` → `"1. A / 3. C"` gap
 * the collapsed-cursor case was already fixed for.
 *
 * Deliberately narrow, matching that fix's own scope exactly: fires only
 * when `exactListItemSelectionRun` confirms the selection's `[from, to)`
 * is *precisely* a run of complete sibling items — never a selection that
 * merely overlaps list content. Any other selection (partial content,
 * spanning into a different construct, multi-range) returns `false` and
 * reaches the same fallback chain as before this command existed.
 *
 * One atomic transaction: the item-range deletion and every renumbering
 * rewrite for the surviving siblings after it are dispatched together
 * (`renumberAfterEmptyItemDeletion`, reused unchanged in shape from the
 * collapsed-cursor fix, just given the *whole* deleted run so it can
 * shift survivors down by the run's own length rather than a hardcoded
 * one) — a single undo step restores the pre-deletion document exactly,
 * the same guarantee already verified for the collapsed-cursor case.
 * Bullet runs never renumber (no digits), matching every other call site
 * in this file.
 */
export const deleteCompleteListItemSelection: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (selection.ranges.length !== 1 || selection.main.empty) {
    return false;
  }

  const { from, to } = selection.main;
  const run = exactListItemSelectionRun(state, from, to);
  if (!run) {
    return false;
  }

  const renumbers =
    run.listParentName === 'OrderedList'
      ? renumberAfterEmptyItemDeletion(state, run.items)
      : [];

  dispatch(
    state.update({
      changes: [{ from, to }, ...renumbers],
      selection: EditorSelection.cursor(from),
      scrollIntoView: true,
      userEvent: 'delete',
    })
  );
  return true;
};

/**
 * Whether `pos` is past the start of a task item's own checkbox on its marker line (`- [ ] |Text`, `- [|x] Text`,
 * `- [x]| Text`). `deleteMarkupBackward` treats `- [ ] ` as one block of markup and removes all of it; the
 * checkbox is revealed raw while the caret touches it (`taskCheckboxDecoration`), so Backspace there is the
 * ordinary character delete instead.
 */
function isInsideTaskMarkerOrContent(state: EditorState, pos: number): boolean {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      const taskMarker = taskMarkerOfListItem(node, state);
      return taskMarker !== null && pos > taskMarker.from && state.doc.lineAt(taskMarker.from).from === state.doc.lineAt(pos).from;
    }
  }
  return false;
}

/**
 * Backspace after the first marker of a same-line chain (`4. - [ ] x`, `- - x`) is an ordinary one-character delete.
 * Everything past the first marker's separator is literal text there, so neither CodeMirror's `deleteMarkupBackward`
 * nor `deleteBulletMarkerSeparator` may treat the inner `- ` or `- [ ] ` as a marker to remove whole. The cursor at
 * the first separator's end (`4. |- [ ]`) is the outer item's own content start and stays with those commands.
 */
export const deleteCharInSameLineChain: Command = (target) => {
  const { state } = target;
  const { selection } = state;
  if (selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }
  const pos = selection.main.head;
  const first = firstSameLineListMark(state, pos);
  return first !== null && pos > first.to && deleteCharBackward(target);
};

/**
 * Backspace's Markdown-aware step. On a list continuation line (`isListContinuationLine`), or inside a task's own
 * checkbox and content (`isInsideTaskMarkerOrContent`), it declines, so the chain
 * falls through to `deleteCharBackward`, which removes one `indentUnit` (four spaces) from leading whitespace and
 * one character anywhere else: the line's own source indentation, never the parent marker's width. Everywhere
 * else — marker lines, blockquote prefixes — CodeMirror's `deleteMarkupBackward` still runs unchanged.
 */
export const deleteMarkupBackwardOnMarkerLines: StateCommand = (target) => {
  const { state } = target;
  const { selection } = state;
  if (selection.ranges.length === 1 && selection.main.empty) {
    const pos = selection.main.head;
    if (isListContinuationLine(state, pos) || isInsideTaskMarkerOrContent(state, pos)) {
      return false;
    }
  }
  return deleteMarkupBackward(target);
};

