import {
  deleteMarkupBackward,
  insertNewlineContinueMarkupCommand,
  markdownLanguage,
} from '@codemirror/lang-markdown';
import { deleteCharBackward, insertNewlineAndIndent } from '@codemirror/commands';
import { getIndentUnit, indentString, syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import {
  countColumn,
  EditorSelection,
  Prec,
  type EditorState,
  type Extension,
  type StateCommand,
  type Transaction,
} from '@codemirror/state';
import { keymap, type Command } from '@codemirror/view';

import {
  deleteAroundHardBreakBackward,
  deleteAroundHardBreakForward,
  hardBreakBackslashEndingLine,
  isPendingBreak,
} from '../highlight/hardBreakMarkerDecoration';
import { resolveLineIndentContext } from '../indent/markdownIndentContext';
import { computeListItemDescendantRange } from '../list/listItemDescendantRange';
import { emojiMarkerSize } from '../../../../../core/vault/ingest/grammar/emojiListSyntax';
import { isQuoteNodeName, quotePrefixOf, type QuoteToken } from '../../../../../core/vault/ingest/grammar/quoteNodes';
import { classifyMarkerNode, classifyMarkerText, firstSameLineListMark, listItemMarker, separatorRangeAfter } from '../list/listMarkerDecoration';
import { insertOrderedListMarkerSeparator } from '../list/orderedListMarkerCreation';
import {
  isRiskyRenumberRewrite,
  nestedContentSurvivesGrowth,
  renumberSequentialTail,
  type RenumberEdit,
} from '../list/orderedListRenumbering';
import { taskMarkerOfListItem } from '../task/taskEngagement';
import { insertTableOnShortcutSpace } from './tableCreateSpaceShortcut';
import { insertTaskMarkerOnSpace, taskMarkerCreationExtensions } from '../task/taskMarkerCreation';

/**
 * The one Markdown editing policy Clutter adds on top of CodeMirror:
 *
 *     CONTENT + Enter            -> continue the Markdown structure (CM6)
 *     EMPTY CONTINUATION + Enter -> remove one structural level of
 *                                   continuation markup/indentation
 *     NORMAL LINE + Enter        -> plain newline (CM6)
 *
 * "One structural level" is deliberate: an empty nested item unwinds to its
 * parent level, an empty `>>` line drops to `>`, and an empty item inside a
 * quote drops to the bare quote — never straight to column 0. That matches
 * `@codemirror/lang-markdown`'s own model (and Obsidian/Typora), and is the
 * only way to leave a nested construct without destroying its parent.
 *
 * Almost all of this is CM6's already. Measured against
 * `@codemirror/lang-markdown@6.5.2`, exactly three gaps exist:
 *
 * 1. Lists (ordered, bullet, `*`/`+`, task lists, nested, mixed) — CM6
 *    implements the desired policy *behind a flag*: on the blank second item
 *    of a tight list the default command inserts a blank line and keeps the
 *    marker (making the list non-tight) instead of removing the marker, and
 *    only clears it on a third press. `nonTightLists: false` is upstream's
 *    own switch for precisely that; from the third item on, the default
 *    already behaves this way. The flag touches *only* that branch — a
 *    genuinely non-tight list still gets its blank line before a new item.
 *    So: configure the command, do not reimplement list parsing,
 *    renumbering, or task-list normalization.
 * 2. Blockquotes — the default exits a quote only after two blank quoted
 *    lines (`> Text` / `>` / `> |`), by design (see the package CHANGELOG).
 *    `deleteMarkupBackward`, CM6's own Backspace command, already performs
 *    the exact single-press collapse we want, so the handler below detects
 *    the case and delegates to it rather than writing quote-prefix deletion.
 * 3. Indentation-only continuation lines — `insertNewlineContinueMarkup`
 *    returns false for these, so they fall through to `insertNewlineAndIndent`,
 *    which re-indents the fresh line every press and therefore never
 *    converges on an unindented line. This is the only case with no CM6
 *    primitive at all, and the only place below that edits the document
 *    directly.
 *
 * Both custom handlers are strictly narrower than CM6's own command: they
 * fire only on an empty continuation line and return false otherwise, so
 * every other Enter press reaches exactly the code that handled it before.
 */

/** CM6's Markdown Enter command, configured per gap (1) above. */
const continueMarkup = insertNewlineContinueMarkupCommand({
  nonTightLists: false,
});

/** A line whose text before the cursor is nothing but blockquote markup. */
const QUOTE_MARKUP_ONLY = /^[ \t]*>[ \t>]*$/;

interface EmptyContinuation {
  readonly pos: number;
  readonly lineFrom: number;
  /** Line text before the cursor — the candidate continuation markup. */
  readonly before: string;
}

/**
 * The shared guard: a single collapsed cursor sitting on a Markdown line
 * with nothing but whitespace after it, outside fenced code. Returns null
 * (meaning "not our case, let CM6 have it") for everything else.
 *
 * Fenced code is excluded explicitly rather than via `isActiveAt`: with no
 * `codeLanguages` configured, a fence's contents are not reparsed into
 * another language, so Markdown is still "active" inside one.
 * `getContext` in lang-markdown bails on `FencedCode` for the same reason.
 * Indented code blocks are deliberately *not* excluded — an indentation-only
 * line inside one is precisely case (3).
 */
function emptyContinuationAt(state: EditorState): EmptyContinuation | null {
  const { selection } = state;
  if (selection.ranges.length !== 1 || !selection.main.empty) {
    return null;
  }

  const pos = selection.main.head;
  if (
    !markdownLanguage.isActiveAt(state, pos, -1) &&
    !markdownLanguage.isActiveAt(state, pos, 1)
  ) {
    return null;
  }

  const line = state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);
  const after = line.text.slice(pos - line.from);
  if (/\S/.test(after) || hasAncestor(state, pos, 'FencedCode')) {
    return null;
  }

  return { pos, lineFrom: line.from, before };
}

function hasAncestor(state: EditorState, pos: number, name: string): boolean {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
    node;
    node = node.parent
  ) {
    if (node.name === name) {
      return true;
    }
  }
  return false;
}

/**
 * Empty blockquote continuation (`> Text` / `> |`, `>> Text` / `>> |`,
 * `> - Text` / `> |`): drop one quote level in one press, and leave the source
 * so the quote really ends there.
 *
 * Markdown only ends a quoted paragraph at a blank line: text on the line
 * straight after `> Text` is a *lazy continuation* of that quote (confirmed:
 * `> Text⏎this i` is one blockquote in the editor and the read-only renderer
 * alike). So when the line above has content, the empty quoted line becomes
 * the blank separator and the caret moves to a fresh line after it
 * (`> Text⏎|` becomes `> Text⏎⏎|`); for a nested level the separator is a
 * blank line at the *outer* level (`>> Text⏎>> |` becomes `>> Text⏎>⏎>|`), which
 * ends the inner quote and leaves the caret in the outer one.
 * When the line above is already blank or quote-only (`> Text⏎>⏎> |`) the
 * paragraph is already closed, so dropping the innermost `>` level is enough.
 */
const exitEmptyBlockquoteContinuation: StateCommand = ({ state, dispatch }) => {
  const context = emptyContinuationAt(state);
  if (
    !context ||
    !QUOTE_MARKUP_ONLY.test(context.before) ||
    !hasAncestor(state, context.pos, 'Blockquote')
  ) {
    return false;
  }

  const lastMark = context.before.lastIndexOf('>');
  const previous = context.lineFrom > 0 ? state.doc.lineAt(context.lineFrom - 1) : null;
  const previousClosesParagraph = !previous || !/\S/.test(previous.text.replace(/^[ \t>]*/, ''));

  if (previousClosesParagraph) {
    const from = context.lineFrom + lastMark;
    dispatch(
      state.update({
        changes: { from, to: context.pos },
        selection: EditorSelection.cursor(from),
        scrollIntoView: true,
        userEvent: 'delete',
      })
    );
    return true;
  }

  const outer = context.before.slice(0, lastMark);
  const insert = outer.trimEnd() + state.lineBreak + outer;
  dispatch(
    state.update({
      changes: { from: context.lineFrom, to: context.pos, insert },
      selection: EditorSelection.cursor(context.lineFrom + insert.length),
      scrollIntoView: true,
      userEvent: 'input',
    })
  );
  return true;
};

/**
 * Enter inside a Clutter-native quote (`" text`). CodeMirror's own Markdown Enter reads quote context with a
 * `>`-only pattern, so it never sees these; this is the native counterpart of what it (and
 * `exitEmptyBlockquoteContinuation`) do for `>`:
 *
 * - On an empty quote line (`" |`, `" " |`, `> " |`) it drops the innermost marker and nothing else. Every native
 *   quote line carries its own marker and an unmarked line is never a lazy continuation, so leaving a quote needs
 *   no blank line: `" a⏎" |` becomes `" a⏎|`, and what is typed next is a plain paragraph.
 * - Anywhere else on a quote line it starts a new line with the same markers (`" a|bc` becomes `" a⏎" |bc`),
 *   which at the very start of the text leaves an empty quote line above it, as `>` does. A cursor inside the
 *   markers (including at the very start of the line) just pushes the line down.
 *
 * Declines (returning false) for several cursors, a selection across lines, a selection that starts inside the
 * markers, fenced code, and a line whose text starts a list item: those stay with the commands that own them, which
 * do not know about `" ` quotes, so a list inside a native quote does not auto-continue (a known limitation).
 */
const continueClutterQuote: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (selection.ranges.length !== 1) {
    return false;
  }
  const { from, to } = selection.main;
  const line = state.doc.lineAt(from);
  if (to > line.to) {
    return false;
  }
  const prefix = quotePrefixOf(line.text);
  if (!prefix.tokens.some((token) => token.kind === '"')) {
    return false;
  }
  const contentFrom = line.from + prefix.end;
  if (!hasAncestor(state, contentFrom, 'ClutterQuote') || hasAncestor(state, contentFrom, 'FencedCode')) {
    return false;
  }
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(contentFrom, 1); node; node = node.parent) {
    if (node.name === 'ListItem' && node.from >= line.from) {
      return false;
    }
  }

  const rest = line.text.slice(prefix.end);
  const atEnd = from === to && from === line.to;

  if (atEnd && !/\S/.test(rest)) {
    const last = prefix.tokens[prefix.tokens.length - 1] as QuoteToken;
    const keep = line.from + last.at;
    dispatch(
      state.update({
        changes: { from: keep, to: line.to },
        selection: EditorSelection.cursor(keep),
        scrollIntoView: true,
        userEvent: 'delete',
      })
    );
    return true;
  }

  if (from < contentFrom) {
    if (from !== to) {
      return false;
    }
    dispatch(
      state.update({
        changes: { from: line.from, insert: state.lineBreak },
        selection: EditorSelection.cursor(from + state.lineBreak.length),
        scrollIntoView: true,
        userEvent: 'input',
      })
    );
    return true;
  }

  const insert = state.lineBreak + line.text.slice(0, prefix.end);
  dispatch(
    state.update({
      changes: { from, to, insert },
      selection: EditorSelection.cursor(from + insert.length),
      scrollIntoView: true,
      userEvent: 'input',
    })
  );
  return true;
};

/**
 * Backspace right after a Clutter-native quote marker removes that marker and its space in one press — the native
 * counterpart of `deleteMarkupBackward`'s `>` handling (`> |abc` becomes `|abc`, `>> |` becomes `>|`):
 * `" |abc` becomes `|abc` (the line leaves the quote), `" " |abc` becomes `" |abc`, and an empty `" |` line
 * becomes an empty line. Without it the plain character delete would take only the space and leave a stray `"`.
 *
 * Only when the *innermost* marker is a `"` and the cursor is past its quotation mark, at most at the text start;
 * a `>` marker stays with CodeMirror. The markers' text is never rewritten, only removed, so undo restores it.
 */
export const deleteClutterQuoteMarker: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }
  const pos = selection.main.head;
  const line = state.doc.lineAt(pos);
  const prefix = quotePrefixOf(line.text);
  const last = prefix.tokens[prefix.tokens.length - 1];
  if (!last || last.kind !== '"') {
    return false;
  }
  const column = pos - line.from;
  if (column <= last.mark || column > prefix.end) {
    return false;
  }
  if (!hasAncestor(state, line.from + prefix.end, 'ClutterQuote') || hasAncestor(state, line.from + prefix.end, 'FencedCode')) {
    return false;
  }

  const from = line.from + last.at;
  dispatch(
    state.update({
      changes: { from, to: line.from + last.end },
      selection: EditorSelection.cursor(from),
      scrollIntoView: true,
      userEvent: 'delete.backward',
    })
  );
  return true;
};

/**
 * Indentation-only continuation (`    Text` / `    |`): remove one
 * indentation unit, not the whole leading-whitespace run — repeated Enter
 * presses step down to column 0 the same way `indentLess` (Shift-Tab) steps
 * up, one unit per press, before falling through to a genuinely empty line.
 *
 * Reuses `indentLess`'s own column math (`countColumn`, `getIndentUnit`,
 * `indentString`) rather than a bespoke calculation, so this stays in sync
 * with whatever `indentUnit`/`tabSize` the editor is actually configured
 * with — but never calls `indentLess`/`indentMore`/`indentWithTab`
 * themselves, and never touches their keybindings; those commands operate
 * over the full selection across every selected line, which is broader than
 * this single-line, empty-continuation case.
 *
 * Ordered last in the chain, so it can only ever see presses CM6's own
 * Markdown command has already declined. That ordering is what keeps it
 * narrow: any indentation that belongs to a list or quote context is
 * consumed upstream and never reaches here.
 */
const exitEmptyIndentContinuation: StateCommand = (target) => {
  const context = emptyContinuationAt(target.state);
  if (
    !context ||
    context.before.length === 0 ||
    /[^ \t]/.test(context.before)
  ) {
    return false;
  }

  const { state } = target;
  const column = countColumn(context.before, state.tabSize);
  const insert = indentString(state, Math.max(0, column - getIndentUnit(state)));

  target.dispatch(
    state.update({
      changes: { from: context.lineFrom, to: context.pos, insert },
      selection: EditorSelection.cursor(context.lineFrom + insert.length),
      scrollIntoView: true,
      userEvent: 'delete',
    })
  );
  return true;
};

/**
 * The marker text for the item that follows an ordered item (`4.` -> `5.`) and the edits that shift the later
 * siblings, shared by every Enter command that continues an ordered list itself. Falls back to the unchanged marker,
 * with no sibling edits, when the marker is not `<digits><. or )>` or when growing the number (`9.` -> `10.`) could
 * break nested content.
 */
function nextOrderedMarker(
  state: EditorState,
  listItem: SyntaxNode,
  markerText: string,
  markerFrom: number,
  contentStart: number
): { insertMarkerText: string; tailShiftEdits: RenumberEdit[] } {
  const digitMatch = /^(\d+)([.)])$/.exec(markerText);
  if (!digitMatch) {
    return { insertMarkerText: markerText, tailShiftEdits: [] };
  }
  const digits = digitMatch[1]!;
  const newDigits = String(Number(digits) + 1);
  const widthDelta = newDigits.length - digits.length;
  const oldContentColumn = countColumn(
    state.sliceDoc(state.doc.lineAt(markerFrom).from, contentStart),
    state.tabSize
  );
  const growthSafe =
    nestedContentSurvivesGrowth(state, listItem, oldContentColumn, widthDelta) ||
    !isRiskyRenumberRewrite(state, markerFrom, markerFrom + digits.length, newDigits.length);
  if (!growthSafe) {
    return { insertMarkerText: markerText, tailShiftEdits: [] };
  }
  return {
    insertMarkerText: newDigits + digitMatch[2]!,
    tailShiftEdits: renumberSequentialTail(state, listItem, 1),
  };
}

/**
 * Continues the *first* same-line marker, not the deepest, at end-of-line
 * on a CommonMark same-line-collapsed chain (`- - - - Text`, `1. 1. 1.
 * Text`, or a chain mixing both kinds, e.g. `- 1. - Text`).
 *
 * Root cause this works around: `- - - - Text` is a genuinely valid parse
 * — each `- ` after the first is an empty list item whose own content is
 * *another* list, four levels deep, all on one physical line (confirmed
 * against the installed parser; see this session's own investigation).
 * `listMarkerDecoration.ts`'s "first `ListMark` per physical line" render
 * rule visually collapses that to one marker, but
 * `insertNewlineContinueMarkupCommand`'s own `getContext` walk has no
 * concept of physical lines at all — it collects every `ListItem`
 * ancestor regardless of which line it starts on and always continues the
 * *last* (deepest) one, so Enter here produced a heavily-indented new
 * marker at the invisible 4th level, matching nothing on screen. Confirmed
 * (2026-08-29, ordered-list extension) that the identical ambiguity
 * reproduces across marker kinds, not just within one — `"1. 1. 1. Text"`
 * and `"- 1. - Text"` are both genuinely nested, same-line parses too.
 *
 * `firstSameLineListMark` (`listMarkerDecoration.ts`) is the exact same
 * "first marker per line" fact already governing rendering — kind-agnostic
 * since the same 2026-08-29 extension, so this command needs no bullet/
 * ordered distinction of its own — queried for this one cursor position,
 * reused, not re-derived. It returns `null` for a genuine, different-line-
 * nested item (Parent/Child) or a plain single-level item, so this command
 * only ever fires on the specific same-line-collapsed shape it exists for.
 *
 * Guard, all required to fire:
 * 1. Single collapsed cursor (mirrors every sibling command's own guard).
 * 2. Cursor is at the exact end of the physical line — narrows this to
 *    the one reported shape; a mid-line Enter (splitting text) falls
 *    through to `continueMarkup`'s own default splitting behavior instead
 *    of this command attempting to replicate it for a rare case.
 * 3. `firstSameLineListMark` finds a real same-line-collapsed marker.
 *
 * When all three hold, this is a pure *insertion* at the cursor of a newline, the first marker's own real leading
 * indentation, and that marker plus its separator. An ordered first marker is numbered like any ordered item
 * (`4. - [ ] x` -> `5. `, later siblings shifted) via `nextOrderedMarker`, so bullet and ordered chains continue the
 * same way; a bullet marker is copied as is. The original line is never modified. Every other case (mid-line Enter,
 * no same-line collapse, genuine multi-line nesting, single-level lists) returns `false` and reaches `continueMarkup`
 * exactly as before.
 */
const continueFirstSameLineListLevel: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }

  const pos = selection.main.head;
  const line = state.doc.lineAt(pos);
  if (pos !== line.to) {
    return false;
  }

  const first = firstSameLineListMark(state, pos);
  if (!first) {
    return false;
  }

  const marker = listMarkAt(state, first.from);
  const listItem = marker?.parent;
  if (!marker || !listItem) {
    return false;
  }

  const indent = state.sliceDoc(line.from, first.from);
  const markerText = state.sliceDoc(marker.from, marker.to);
  const separator = state.sliceDoc(marker.to, first.to);
  const { insertMarkerText, tailShiftEdits } =
    classifyMarkerText(markerText) === 'ordered'
      ? nextOrderedMarker(state, listItem, markerText, marker.from, first.to)
      : { insertMarkerText: markerText, tailShiftEdits: [] as RenumberEdit[] };
  const insert = state.lineBreak + indent + insertMarkerText + separator;
  const changes = [{ from: pos, to: pos, insert }, ...tailShiftEdits].sort((a, b) => a.from - b.from);

  dispatch(
    state.update({
      changes,
      selection: EditorSelection.cursor(pos + insert.length),
      scrollIntoView: true,
      userEvent: 'input',
    })
  );
  return true;
};

/**
 * Preserves the complete `marker + separator` (e.g. `"- "`/`"1. "`) on the
 * *original* line when Enter splits a list item exactly at content-start
 * (`- |Text`/`1. |Text`).
 *
 * Root cause this works around: `insertNewlineContinueMarkupCommand`
 * (`@codemirror/lang-markdown`) computes the *new* line's marker correctly,
 * but derives the deleted range's `from` by walking backward over any
 * whitespace immediately before the cursor — which, at content-start, is
 * exactly the marker's own separator. The resulting change deletes that
 * separator and never re-emits it on the old line, so `- Text` becomes
 * `-` / `- Text` instead of `- ` / `- Text`. Confirmed this is entirely
 * upstream and decoration-independent: identical with `listMarkerDecoration()`
 * present, absent, and under a from-scratch `Decoration.mark` probe — see
 * `listMarkerDecoration.ts`'s own doc comment for that investigation.
 *
 * **Bullet markers** (`-`/`*`/`+`): the marker+separator is copied verbatim
 * onto both resulting lines — there is no numbering concept, so "preserve
 * exactly what the user typed" has no alternative.
 *
 * **Ordered markers** (2026-08-31, locked product decision superseding the
 * original 2026-08-29 "copy verbatim, never invent a number" choice —
 * confirmed via direct reproduction that the verbatim-copy choice does not
 * generalize past a *single* Enter press: repeating the press from the
 * freshly-created, still-content-start-positioned empty line re-triggers
 * this same command again, compounding one duplicate literal into an
 * unbounded stack of them, e.g. `3.` five times in a row before `3. Three`
 * — never a valid product state): splitting an ordered-list item creates a
 * new sibling **at** the split position and shifts the original item and
 * its sequential tail forward by one. `"3. |Three"` + Enter produces
 * `"3.\n4. Three"` — the item *before* the cursor (newly created from
 * nothing) keeps the split point's own literal number; the item *after*
 * the cursor (the original line's own content, now on its own line) and
 * every item after it in the existing sequential run shift forward by one,
 * reusing `renumberSequentialTail` (`orderedListRenumbering.ts`) completely
 * unmodified — the *exact* same shared primitive Tab/Backspace already use
 * for their own "anchor plus signed shift" renumbering, not a second
 * numbering algorithm. `listItem` (the original, pre-edit `ListItem`) is
 * passed as `renumberSequentialTail`'s own anchor with `shift = 1`: its own
 * literal seeds the sequential-run check and is never itself rewritten by
 * that call (the split-point's own new number is instead baked directly
 * into the freshly *inserted* text below, not a separate rewrite of
 * existing text) — irregular runs still stop shifting at the first break,
 * exactly as every other `renumberSequentialTail` call site already
 * guarantees, so a manually-authored, non-sequential number later in the
 * list (e.g. `1. One / 99. Two / 100. |Three`, nothing after `100`) is
 * left completely untouched beyond the split point itself. The digit-width
 * growth on the split point's own new number (e.g. a `9.`→`10.` transition
 * moving into two digits) is gated through `isRiskyRenumberRewrite`
 * exactly like every other digit-rewrite in this codebase — **except**
 * when `nestedContentSurvivesGrowth` (`orderedListRenumbering.ts`) proves
 * growth is safe for that specific item's own content shape and actual
 * indentation margin, which `isRiskyRenumberRewrite`'s own coarser,
 * width-only heuristic cannot see (it declines *any* growth on *any*
 * multi-line item, whether or not that item's own content actually has
 * enough margin to survive it — see that function's own doc comment for
 * the full investigation/proof, including why a genuine nested list/quote/
 * code child with sufficient margin is *also* safe, not only plain
 * wrapped paragraph text). When neither check clears the growth (a
 * genuine nested block whose own indentation sits at or below the old
 * content column, with no margin to spare), this
 * falls back to the original verbatim-copy behavior for *that specific
 * split* rather than growing unsafely — matching this file's own
 * risk-gating pattern everywhere else, not a new fallback rule invented
 * for this call site. `isRiskyRenumberRewrite` itself is never modified;
 * every other call site (Tab, Backspace, the ordinary end-of-line Enter
 * tail-shift) is completely unaffected by this refinement.
 *
 * This is a *within-list* edit — the resulting new item and the shifted
 * tail all remain direct children of the exact same `OrderedList` node
 * before and after, confirmed directly (with `orderedListStructuralNormalization()`
 * present and absent, byte-identical output either way) — so the
 * transaction-level structural normalizer (`list/orderedListStructuralNormalization.ts`)
 * never sees this as a membership change and is not, and should not
 * become, involved in producing this result.
 *
 * Guard, all required to fire:
 * 1. Single collapsed cursor (mirrors every sibling command's own guard).
 * 2. Cursor's nearest `ListItem` ancestor exists, and its `firstChild` is a
 *    `ListMark` matching `classifyMarkerText` (bullet or ordered; task
 *    items are separately excluded — this only inspects a `ListItem`'s own
 *    `ListMark` text, which is never itself a `TaskMarker`).
 * 3. A real, same-physical-line, whitespace-only separator exists after
 *    the marker (never crossing into a nested list starting on a later
 *    line — the same boundary `separatorRangeAfter` in
 *    `listMarkerDecoration.ts` already establishes).
 * 4. The cursor sits exactly at content-start (`separator.to`) — not
 *    before the marker, not mid-marker, not mid-word, not at end-of-line.
 * 5. Real (non-whitespace) content actually follows on this line — an
 *    empty item (`- |` with nothing after) is `continueMarkup`'s own
 *    "exit the list" gesture, untouched here.
 *
 * When all five hold, this dispatches one atomic transaction: an
 * *insertion* (no deletion) of `"\n" + indent + marker + separator` at the
 * cursor — the original line's own `marker + separator` is never part of
 * this insertion, so its own text is never directly rewritten — composed,
 * for ordered markers only, with the tail-shift edits above into the same
 * `changes` array/single dispatch, matching the one-atomic-transaction
 * guarantee every other list-editing fix in this codebase already
 * provides. Every other case (before the marker, mid-marker, mid-word,
 * end-of-line, empty item, non-list constructs) returns `false` and
 * reaches `continueMarkup` exactly as before.
 */
const preserveListMarkerOnContentStartSplit: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }

  const pos = selection.main.head;
  let listItem: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      listItem = node;
      break;
    }
  }
  if (!listItem) {
    return false;
  }

  const marker = listItem.firstChild;
  if (!marker || marker.name !== 'ListMark') {
    return false;
  }

  const markerText = state.sliceDoc(marker.from, marker.to);
  const markerKind = classifyMarkerText(markerText);
  if (!markerKind) {
    return false;
  }

  const line = state.doc.lineAt(pos);
  const separatorFrom = marker.to;
  const nextSibling = marker.nextSibling;
  const separatorTo = Math.min(nextSibling ? nextSibling.from : separatorFrom + 1, line.to, state.doc.length);
  if (separatorTo <= separatorFrom) {
    return false;
  }

  const gap = state.sliceDoc(separatorFrom, separatorTo);
  if (gap.trim() !== '') {
    return false;
  }

  if (pos !== separatorTo) {
    return false;
  }

  if (!/\S/.test(state.doc.sliceString(separatorTo, line.to))) {
    return false;
  }

  const indent = state.sliceDoc(line.from, marker.from);

  let insertMarkerText = markerText;
  let tailShiftEdits: RenumberEdit[] = [];

  if (markerKind === 'ordered') {
    const digitMatch = /^(\d+)([.)])$/.exec(markerText);
    if (digitMatch) {
      const digits = digitMatch[1]!;
      const delimiter = digitMatch[2]!;
      const newDigits = String(Number(digits) + 1);
      const digitFrom = marker.from;
      const digitTo = marker.from + digits.length;
      const widthDelta = newDigits.length - digits.length;
      const oldContentColumn = countColumn(state.sliceDoc(line.from, pos), state.tabSize);
      // `nestedContentSurvivesGrowth` proves growth safe for this specific
      // item's own content shape and actual indentation margin, regardless
      // of what `isRiskyRenumberRewrite`'s own coarser, width-only
      // heuristic would say — see that function's own doc comment. A
      // genuine nested block *without* enough margin still falls through
      // to the existing, unmodified `isRiskyRenumberRewrite` gate below.
      const growthSafe =
        nestedContentSurvivesGrowth(state, listItem, oldContentColumn, widthDelta) ||
        !isRiskyRenumberRewrite(state, digitFrom, digitTo, newDigits.length);
      if (growthSafe) {
        insertMarkerText = newDigits + delimiter;
        tailShiftEdits = renumberSequentialTail(state, listItem, 1);
      }
    }
  }

  const insert = state.lineBreak + indent + insertMarkerText + gap;
  const changes = [{ from: pos, to: pos, insert }, ...tailShiftEdits].sort((a, b) => a.from - b.from);

  dispatch(
    state.update({
      changes,
      selection: EditorSelection.cursor(pos + insert.length),
      scrollIntoView: true,
      userEvent: 'input',
    })
  );
  return true;
};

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
function taskContentBoundaryAfter(state: EditorState, taskMarker: SyntaxNode): number {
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
 * Fixes the two confirmed Enter defects at a task item's checkbox
 * boundary (2026-08-31 task-list investigation): neither of upstream
 * `insertNewlineContinueMarkupCommand` nor
 * `preserveListMarkerOnContentStartSplit` above knows `Task`/`TaskMarker`
 * exists — the former treats the checkbox as ordinary paragraph text and
 * computes its split point by walking backward over whitespace
 * immediately before the cursor (the *checkbox's own* separator, one
 * level deeper than the case that command's doc comment already
 * describes for plain markers), stripping it from the line left behind
 * and de-parsing that line's `Task` back into a plain `Paragraph`
 * (confirmed live: `"- [ ] |Task"` -> `"- [ ]\n- [ ] Task"`, first line's
 * own `[ ]` no longer parses as a checkbox at all once its trailing
 * space is gone); the latter's own boundary is `marker.nextSibling.from`
 * — the position *before* `[`, a real and already-correct boundary for a
 * different case (splitting the whole item, checkbox included, onto a
 * fresh line — see that command's own doc comment) — so it never even
 * looks at content-start *inside* the checkbox.
 *
 * **The `TaskMarker` is treated as one atomic, non-splittable unit for
 * Enter**:
 * a press anywhere from just inside its `from` through its `to`
 * (`- [|] Task`, `- [ |]Task`, `- [ ]|Task` — right up to but not
 * including the checkbox's own separator) is treated identically to a
 * press at the real content-start (right after
 * the checkbox's own separator) — there is no meaningful "split the
 * checkbox in half" gesture, so every position touching it collapses to
 * the one well-defined split point. `pos === taskMarker.from` (the
 * position immediately *before* `[`) is deliberately excluded — that is
 * the different, already-correct `preserveListMarkerOnContentStartSplit`
 * boundary, and this command must never compete with it for the same
 * position.
 *
 * On a genuine empty task (`- [ ] |`, nothing after the checkbox's own
 * separator) this declines and falls through to `continueMarkup`'s own
 * established empty-item list-exit behavior, unchanged — splitting an
 * empty task into two empty tasks would invent behavior no other empty-
 * list-item case in this file produces.
 *
 * Once both conditions hold, this dispatches one atomic, insertion-only
 * transaction (no deletion — mirrors `preserveListMarkerOnContentStartSplit`'s
 * own shape): the original line's own checkbox and everything up to
 * content-start is left completely untouched (so a `- [x] |Task` keeps
 * *its own* checked box, now an empty checked task on the first line —
 * see this command's own product-decision note below), and a new line is
 * inserted at content-start carrying the same indent, a byte-for-byte
 * copy of the outer marker + its own separator, and a **fresh, always-
 * unchecked** `"[ ] "` — never the original box's checked state.
 * Confirmed against the unmodified upstream grammar/commands (this
 * session's own investigation): Enter at the *end* of an already-checked
 * task (`"- [x] Task|"`) already produces a fresh unchecked `"- [ ] "` on
 * the new item, never inheriting `checked`, for bullet and ordered
 * markers alike — this command follows that same, already-established
 * product behavior rather than inventing a new one; it does not need
 * `isTaskMarkerChecked` (`../task/taskEngagement.ts`) at all, precisely
 * because the answer is "always unchecked," not "read and mirror the
 * original state."
 *
 * Ordered markers renumber exactly like
 * `preserveListMarkerOnContentStartSplit`'s own ordered branch — same
 * shared primitives (`isRiskyRenumberRewrite`, `nestedContentSurvivesGrowth`,
 * `renumberSequentialTail`), same anchor-plus-shift-1 shape, not a second
 * numbering algorithm: the split point (line one) keeps its own literal
 * number, the newly created item (line two, carrying the moved content)
 * takes `old + 1`, and the sequential tail shifts by 1 to make room.
 * Bullet items never renumber (no digits), matching every other call
 * site in this file.
 */
const preserveTaskContentOnContentStartSplit: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }

  const pos = selection.main.head;
  let listItem: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      listItem = node;
      break;
    }
  }
  if (!listItem) {
    return false;
  }

  const taskMarker = taskMarkerOfListItem(listItem, state);
  if (!taskMarker) {
    return false;
  }

  const contentStart = taskContentBoundaryAfter(state, taskMarker);
  const insideCheckbox = pos > taskMarker.from && pos <= taskMarker.to;
  if (!insideCheckbox && pos !== contentStart) {
    return false;
  }

  const line = state.doc.lineAt(taskMarker.from);
  if (!/\S/.test(state.doc.sliceString(contentStart, line.to))) {
    // Empty task: defer to continueMarkup's own established list-exit behavior.
    return false;
  }

  const marker = listItem.firstChild!; // validated by taskMarkerOfListItem
  const markerText = state.sliceDoc(marker.from, marker.to);
  const markerKind = classifyMarkerText(markerText);
  const indent = state.sliceDoc(line.from, marker.from);
  const markerSeparator = state.sliceDoc(marker.to, taskMarker.from);

  const { insertMarkerText, tailShiftEdits } =
    markerKind === 'ordered'
      ? nextOrderedMarker(state, listItem, markerText, marker.from, contentStart)
      : { insertMarkerText: markerText, tailShiftEdits: [] as RenumberEdit[] };

  const insert = state.lineBreak + indent + insertMarkerText + markerSeparator + '[ ] ';
  const changes = [{ from: contentStart, to: contentStart, insert }, ...tailShiftEdits].sort(
    (a, b) => a.from - b.from
  );

  dispatch(
    state.update({
      changes,
      selection: EditorSelection.cursor(contentStart + insert.length),
      scrollIntoView: true,
      userEvent: 'input',
    })
  );
  return true;
};

/**
 * `isRiskyRenumberRewrite` and `renumberSequentialTail` moved to the
 * neutral `../list/orderedListRenumbering` module (2026-08-30, Tab/
 * Shift-Tab numbering normalization) — Tab/Shift-Tab's own membership-
 * change normalizer needs the identical width-safety check and sibling-
 * shift walk this file already built for Enter/Backspace, and per
 * explicit product decision this file should not be the owner of
 * functionality three different commands now share. Both are imported
 * above, unchanged in behavior — see that module for their full
 * documentation; docs/editor/list-item-contract.md §15/§19/§20 still
 * record the original reasoning and evidence.
 */

/**
 * Guards `continueMarkup`'s own upstream ordered-list renumbering
 * (`renumberList`, `@codemirror/lang-markdown`) against a confirmed
 * structural-corruption defect — recorded in full in
 * docs/editor/list-item-contract.md §15, not re-derived here:
 * renumbering a sibling's digit run to keep a sequence consistent is a
 * pure text rewrite with zero awareness of that sibling's own descendant
 * content. When the rewrite changes the digit run's *width* — crossing
 * `9`→`10`, `99`→`100`, `999`→`1000`, or simply stripping a leading-
 * zero-padded marker's own padding (`"008."`→`"9."`, confirmed live:
 * `renumberList` converts through a bare `Number`, which never
 * round-trips zero-padding) — the sibling's own content column shifts,
 * and any already-correctly-nested child whose indentation was
 * calibrated to the *old* width falls out of that item's tolerance
 * window on the next reparse: either flattened into a top-level sibling
 * `ListItem` (the new indentation now reads as CommonMark's own 0-3-
 * space "new marker" tolerance) or silently absorbed as lazy-
 * continuation text of the renumbered item's own paragraph (the new
 * indentation now lands in neither-sibling-nor-nested territory — this
 * document's own §14.9 already measured and named that same gap for a
 * different, Tab-driven case). Confirmed live against the installed
 * `@codemirror/lang-markdown@6.5.2`/`@lezer/markdown@1.7.2`: `"8.
 * A\n9. B\n   1. Child"` + Enter at the end of `A` renumbers `"9."`→
 * `"10."` and destroys the nested list under `B`.
 *
 * This does **not** reimplement, replace, or second-guess
 * `renumberList` — it only inspects the transaction `continueMarkup`
 * *already computed* and would have dispatched unchanged, and drops
 * *only* the specific renumbering edits that would corrupt structure —
 * every other edit in the same transaction, including a later, otherwise-
 * unrelated sibling's own safe renumber that happens to come after a
 * declined one in document order, is kept byte-identical to what
 * upstream produced. This was verified, not assumed: an earlier version
 * of this guard truncated *every* edit from the first risky one onward,
 * which silently left later, independently-safe siblings un-renumbered
 * too (confirmed via direct transaction inspection — `9. A / 9. B[risky]
 * / 10. C[safe] / 11. D[safe]` — the risky-only version keeps C and D's
 * own correct renumbers; the truncating version dropped them for no
 * reason, which is exactly the "more aggressive than necessary" failure
 * mode this design explicitly avoids). Each renumbering edit targets an
 * independent, non-overlapping digit-run position, and upstream's own
 * `renumberList` already computes every rewritten value from each
 * sibling's own *original* literal number (not from any other rewrite in
 * the same walk) — so declining one specific rewrite has no bearing on
 * whether any other rewrite in the same transaction remains correct on
 * its own.
 *
 * Every case that doesn't hit this specific hazard (the overwhelming
 * majority: no ordered-list renumbering at all, or renumbering that
 * never crosses a digit-width boundary, or a boundary crossing where the
 * affected item has no descendant content to break) dispatches exactly
 * as `continueMarkup` alone would — nothing about this wrapper changes
 * any already-correct Enter behavior, and it never touches Tab/Shift-Tab
 * or Backspace.
 *
 * Declining a would-be-corrupting rewrite leaves that one item
 * numerically out of sequence rather than structurally broken —
 * deliberately: this document's own standing principle (§1, §7, §13.6)
 * is "never silently author a document shape the user didn't ask for,"
 * and a non-sequential number is a far smaller, purely cosmetic
 * consequence than a destroyed nested list. This wrapper does not
 * attempt to *repair* the resulting gap (e.g. by compensating
 * whitespace) — that would be exactly the kind of new, invented editing
 * behavior this codebase's Tab/Enter architecture treats as requiring
 * its own deliberate design pass (see the ordered-list-normalization
 * addendum tracked in §9/§14), not something to fold into a narrow
 * corruption guard.
 */
/**
 * A run of one or more digits and nothing else — exactly upstream
 * `renumberList`'s own rewrite shape (`insert: String(prev + 2 + offset)`,
 * always a bare numeric string, always replacing another bare digit run —
 * the `ListMark`'s own `\d+` portion, never the delimiter). Used only to
 * *identify* which of `continueMarkup`'s own changes are `renumberList`
 * output, never to compute or validate a number itself.
 */
const BARE_DIGIT_RUN = /^\d+$/;

/** A list marker (bullet or ordered) immediately followed by its separator, matched anywhere in a string — the same shape `LIST_MARKER_LINE`/`classifyMarkerText` already recognize elsewhere in this codebase, searched unanchored here since a genuinely new item's own `insert` text can be preceded by blockquote/blank-line padding. */
const LIST_MARKER_WITH_SEPARATOR = /(?:[-+*]|\d{1,9}[.)])[ \t]/;

/**
 * Detects and drops a confirmed defect in upstream `@codemirror/lang-
 * markdown`'s own `insertNewlineContinueMarkupCommand`: whenever the
 * innermost context is an `OrderedList`, it calls its private
 * `renumberList(inner.item, doc, changes)` *unconditionally* — before
 * checking whether this exact Enter press is actually going to insert a
 * new item's marker at all. When the cursor sits inside a `ListItem`'s own
 * multi-line lazy-continuation `Paragraph` (a later physical line than the
 * item's own marker, with no marker-eligible prefix on that line —
 * confirmed via direct tree/transaction inspection, not inferred), the
 * marker-insertion branch correctly produces no new marker text at all —
 * but `renumberList` still runs, shifting every subsequent sibling's
 * literal number up by one to make room for an item that was never
 * created. Reproduced identically against the completely unmodified
 * upstream grammar (no Clutter extensions registered at all), confirming
 * this predates and is unrelated to `listMarkerParagraphInterrupt` or
 * `insertOrderedListMarkerSeparator`.
 *
 * **Identifying the "no new marker" shape, from the transaction alone,
 * without duplicating any of `continueMarkup`'s own internal branching
 * logic**: `continueMarkup` always emits its own primary split-edit with
 * `to` equal to the pre-Enter cursor position, in every branch (confirmed
 * by direct inspection of the installed `@codemirror/lang-markdown`
 * source: `changes.push({from, to: pos, insert: ...})` in the general
 * continuation branch, `{from: delTo, to: pos, insert}` in the
 * empty-line-exit branch — `pos` is always the original cursor). That
 * edit is "no new marker" when the text it *replaces* is whitespace-only
 * (confirmed empirically: Bug 1's own main edit is a zero-width `""`→`"\n"`
 * insertion; a version with trailing whitespace before the cursor
 * produces the same shape, just non-zero-width) and its own *inserted*
 * text contains no list-marker-plus-separator substring anywhere.
 *
 * **Why this cannot collide with the legitimate empty-line-exit
 * gap-closing renumber** (confirmed via direct transaction inspection of
 * `"1. One\n2. |\n3. Three"`, cursor at the end of the empty second item):
 * that branch's own primary edit *deletes* the departing item's real
 * marker text (`"2. "`, not whitespace) to remove it from the list
 * entirely — so it never satisfies "replaces whitespace-only text," and
 * its own accompanying `renumberList(..., -2)` gap-closing rewrite is
 * correctly left untouched. The two hazards are structurally
 * distinguishable by what the primary edit *replaces*, not by what it
 * inserts, which is why both conditions (whitespace-only replacement *and*
 * no marker in the insertion) are checked on the *same* edit.
 *
 * **Only a change whose own replaced-and-inserted text are both bare
 * digit runs is ever dropped** (`BARE_DIGIT_RUN`) — the exact, unmistakable
 * shape of a `renumberList` rewrite and nothing else `continueMarkup`
 * produces (e.g. the separate, unrelated "two aligned empty quoted lines"
 * blockquote-joining branch deletes real `>`/whitespace text, never a bare
 * digit run, so it can never be mistaken for this).
 */
function isSpuriousTailRenumber(
  state: EditorState,
  originalPos: number,
  transaction: Transaction
): boolean {
  let mainEditIsMarkerless = false;

  transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    if (toA !== originalPos) {
      return;
    }
    const replaced = state.doc.sliceString(fromA, toA);
    if (!/^\s*$/.test(replaced)) {
      return;
    }
    mainEditIsMarkerless = !LIST_MARKER_WITH_SEPARATOR.test(inserted.toString());
  }, true);

  return mainEditIsMarkerless;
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
function isListContinuationLine(state: EditorState, pos: number): boolean {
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

const continueMarkupPreservingStructure: StateCommand = ({ state, dispatch }) => {
  if (state.selection.ranges.length === 1 && isListContinuationLine(state, state.selection.main.head)) {
    return false;
  }
  let captured: Transaction | null = null;
  const handled = continueMarkup({
    state,
    dispatch: (tr) => {
      captured = tr;
    },
  });
  if (!handled || !captured) {
    return handled;
  }

  const transaction: Transaction = captured;
  const originalPos = state.selection.main.head;
  const suppressTailRenumber = isSpuriousTailRenumber(state, originalPos, transaction);

  const kept: { from: number; to: number; insert: string }[] = [];
  let declinedAny = false;

  transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    const insertedText = inserted.toString();
    const isDigitRunRewrite = toA !== originalPos && BARE_DIGIT_RUN.test(insertedText) && BARE_DIGIT_RUN.test(state.doc.sliceString(fromA, toA));
    if (suppressTailRenumber && isDigitRunRewrite) {
      declinedAny = true;
      return;
    }
    if (isRiskyRenumberRewrite(state, fromA, toA, inserted.length)) {
      declinedAny = true;
      return;
    }
    kept.push({ from: fromA, to: toA, insert: insertedText });
  }, true);

  if (!declinedAny) {
    dispatch(transaction);
    return true;
  }

  dispatch(
    state.update({
      changes: kept,
      selection: EditorSelection.cursor(transaction.state.selection.main.head),
      scrollIntoView: true,
      userEvent: 'input',
    })
  );
  return true;
};

/**
 * Enter inside an emoji list item (`🍒 Item`) — CM6's own
 * `insertNewlineContinueMarkup` only knows `BulletList`/`OrderedList`
 * parents, so this is the one emoji-specific Enter rule; everything else
 * (nested bullets, continuation paragraphs, blockquotes) still goes through
 * the commands below.
 *
 * Fires only on the item's own marker line, with the cursor past the
 * marker (a cursor in front of the emoji is plain text, left to Enter's
 * default):
 *
 * - **Empty item** (nothing after the marker and its separator): the marker
 *   and its indentation are removed and the line becomes a plain empty
 *   paragraph — only a blockquote prefix survives. The same "empty item
 *   exits" rule bullets and ordered items follow, so a second Enter never
 *   makes another emoji item.
 * - **Otherwise**: a new item is inserted at the cursor carrying the *same*
 *   emoji, separator and leading indentation, so the text after the cursor
 *   moves into it. At content-start this leaves an empty item above the
 *   moved text, the same shape bullets produce. The cursor lands right
 *   after the new item's separator.
 *
 * Only source text is rewritten: no list structure is tracked, and the new
 * item's nesting is whatever its indentation parses to, exactly like Tab.
 */
const continueEmojiListItem: StateCommand = ({ state, dispatch }) => {
  const { selection } = state;
  if (selection.ranges.length !== 1) {
    return false;
  }
  const { from, to } = selection.main;
  const line = state.doc.lineAt(from);
  if (to > line.to) {
    return false;
  }

  let item: SyntaxNode | null = null;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, -1); node; node = node.parent) {
    if (node.name === 'ListItem') {
      item = node;
      break;
    }
  }
  const marker = item && listItemMarker(item);
  if (!item || !marker || marker.name !== 'EmojiListMark' || state.doc.lineAt(marker.from).from !== line.from) {
    return false;
  }

  if (from <= marker.from) {
    return false;
  }

  const separatorEnd = marker.to + /^[ \t]*/.exec(line.text.slice(marker.to - line.from))![0].length;
  const beforeMarker = line.text.slice(0, marker.from - line.from);

  if (from >= marker.to && !/\S/.test(state.sliceDoc(marker.to, line.to))) {
    const quote = /^(?:[ \t]*>[ \t]?)*/.exec(beforeMarker)![0];
    dispatch(
      state.update({
        changes: { from: line.from, to: line.to, insert: quote },
        selection: EditorSelection.cursor(line.from + quote.length),
        scrollIntoView: true,
        userEvent: 'input',
      })
    );
    return true;
  }

  // Only `>` survives from what precedes the marker: any other list marker on the same line
  // (`- 🍎 Text`) would otherwise be copied and start a second nested item.
  const prefix = beforeMarker.replace(/[^>\s]/g, ' ');
  const insert = state.lineBreak + prefix + state.sliceDoc(marker.from, marker.to) + (state.sliceDoc(marker.to, separatorEnd) || ' ');
  // Never split inside the marker's own separator: a cursor there behaves as content-start.
  const at = Math.max(from, separatorEnd);
  dispatch(
    state.update({
      changes: { from: at, to: Math.max(to, at), insert },
      selection: EditorSelection.cursor(at + insert.length),
      scrollIntoView: true,
      userEvent: 'input',
    })
  );
  return true;
};

/**
 * The single Enter binding. Exported for tests; wire it through
 * `markdownEnterKeymap()`, never as a second Enter binding of its own.
 * Returning false delegates to whatever sits below — in the real editor,
 * `defaultKeymap`'s `insertNewlineAndIndent`.
 */
/**
 * The single Enter boundary for backslash hard breaks. Use the existing
 * parser-backed marker owner, not a literal trailing-backslash scan.
 * Only a single collapsed caret on the following physical line qualifies.
 */
function hardBreakContinuationAt(state: EditorState) {
  const { selection, doc } = state;
  if (selection.ranges.length !== 1 || !selection.main.empty) {
    return false;
  }
  const pos = selection.main.head;
  const line = doc.lineAt(pos);
  if (line.number <= 1) {
    return false;
  }
  const previous = doc.line(line.number - 1);
  const hardBreak = hardBreakBackslashEndingLine(state, previous.from, previous.to);
  if (!hardBreak) {
    return false;
  }
  const pending = isPendingBreak(state, previous.from, previous.to);
  const offset = pos - line.from;
  const quoteEnd = quotePrefixOf(line.text).end;
  const atContentStart = offset >= quoteEnd &&
    /^[ \t]*$/.test(line.text.slice(quoteEnd, offset));
  return { pos, line, previous, hardBreak, pending, atContentStart };
}

type HardBreakContinuation = Exclude<ReturnType<typeof hardBreakContinuationAt>, false>;

/**
 * Explicit hard-break continuations are part of the list item's text, unlike
 * ordinary source-indented continuation paragraphs. Split through the same
 * marker and ordered-tail policy as before, replacing the old boundary if
 * no continuation text belongs to the original item.
 */
function continueHardBreakListItem(
  { state, dispatch }: Parameters<StateCommand>[0],
  { pos, line, previous, hardBreak, pending, atContentStart }: HardBreakContinuation
): boolean {
  const { doc } = state;

  // A break within a quote/code child of a list belongs to that child,
  // not to the enclosing list. A list inside a quote still owns its text.
  const itemAt = (at: number, side: -1 | 1): SyntaxNode | null => {
    for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(at, side); node; node = node.parent) {
      if (isQuoteNodeName(node.name) || NO_SOFT_BREAK_ANCESTORS.has(node.name)) {
        return null;
      }
      if (node.name === 'ListItem') {
        return node;
      }
    }
    return null;
  };
  const item = itemAt(previous.to, -1);
  const marker = item && listItemMarker(item);
  if (!item || !marker) {
    return false;
  }
  const markerLine = doc.lineAt(marker.from);
  if (markerLine.number >= line.number) {
    return false;
  }
  if (!pending) {
    const current = itemAt(pos, pos === line.from ? 1 : -1) ?? itemAt(pos, 1);
    if (!current || current.from !== item.from || current.to !== item.to) {
      return false;
    }
  }

  const markerKind = classifyMarkerNode(marker, state);
  const separator = separatorRangeAfter(state, marker);
  if (!markerKind || !separator) {
    return false;
  }
  const indent = doc.sliceString(markerLine.from, marker.from);
  // Same-line collapsed marker chains have a separate, first-marker policy.
  // Do not copy an earlier invisible list marker as indentation.
  if (quotePrefixOf(indent).end !== indent.length && /\S/.test(indent)) {
    return false;
  }
  const task = taskMarkerOfListItem(item, state);
  const contentStart = task ? taskContentBoundaryAfter(state, task) : separator.to;
  const markerText = doc.sliceString(marker.from, marker.to);
  const { insertMarkerText, tailShiftEdits } = markerKind === 'ordered'
    ? nextOrderedMarker(state, item, markerText, marker.from, contentStart)
    : { insertMarkerText: markerText, tailShiftEdits: [] as RenumberEdit[] };
  const insert = state.lineBreak + indent + insertMarkerText
    + doc.sliceString(separator.from, separator.to) + (task ? '[ ] ' : '');
  // At the continuation's text start, the existing break is the split
  // point. Consume it and its prefix, rather than leaving an empty line
  // and a now-literal backslash behind. A mid/end split keeps the earlier
  // hard break because its left-hand continuation still belongs to the item.
  const from = pending || atContentStart ? hardBreak.from : pos;
  const to = pending ? line.to : pos;
  const changes = [{ from, to, insert }, ...tailShiftEdits].sort((a, b) => a.from - b.from);
  dispatch(state.update({
    changes,
    selection: EditorSelection.cursor(from + insert.length),
    scrollIntoView: true,
    userEvent: 'input',
  }));
  return true;
}

/**
 * A populated prose/quote continuation at its start is the same split as
 * ordinary Enter on the original, unsplit line. Its newline and prefix
 * already exist: convert the boundary by consuming only the hard-break
 * marker. Keep the existing empty-quote/list exit rules and ordinary
 * mid-line Enter behavior.
 */
const continueHardBreak: StateCommand = (target) => {
  const continuation = hardBreakContinuationAt(target.state);
  if (!continuation) return false;
  if (continueHardBreakListItem(target, continuation)) return true;
  const { hardBreak, pending, atContentStart, pos, line } = continuation;
  if (pending || !atContentStart || !/\S/.test(target.state.doc.sliceString(pos, line.to))) return false;

  target.dispatch(target.state.update({
    changes: { from: hardBreak.from, to: hardBreak.to },
    selection: EditorSelection.cursor(pos - (hardBreak.to - hardBreak.from)),
    scrollIntoView: true,
    userEvent: 'input',
  }));
  return true;
};

export const markdownEnterCommand: StateCommand = (target) =>
  continueHardBreak(target) ||
  exitEmptyBlockquoteContinuation(target) ||
  continueClutterQuote(target) ||
  continueEmojiListItem(target) ||
  preserveListMarkerOnContentStartSplit(target) ||
  preserveTaskContentOnContentStartSplit(target) ||
  continueFirstSameLineListLevel(target) ||
  continueMarkupPreservingStructure(target) ||
  exitEmptyIndentContinuation(target);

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
function listMarkAt(state: EditorState, markerFrom: number): SyntaxNode | null {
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
 * exists to correct for structural list editing. `computeListItemDescendantRange` re-derives the
 * true boundary via the same physical-line indentation scan; `null` means
 * no genuine descendant past the marker's own line, so that line's own
 * end is the item's real content end either way.
 */
function correctedListItemEnd(state: EditorState, item: SyntaxNode): number {
  const markerLine = state.doc.lineAt(item.from);
  return computeListItemDescendantRange(state, markerLine)?.to ?? markerLine.to;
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
      return { items, listParentName };
    }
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

/** Ancestors inside which a `\` + newline is not a hard break (or the position is not paragraph text). */
const NO_SOFT_BREAK_ANCESTORS = new Set(['FencedCode', 'CodeBlock', 'Table', 'InlineCode', 'HTMLBlock']);

/** A line's leading quote markers (`>` or `" `) and indentation, then an optional list marker (with its trailing spaces). */
const CONTINUATION_PREFIX = /^((?:[ \t]*(?:>[ \t]?|" ))*[ \t]*)(?:([-*+]|\d{1,9}[.)])([ \t]+))?/;

/**
 * What a Shift+Enter inserts at `[from, to)`, or null when the position is not ordinary paragraph text
 * (a heading, fenced code, a table, a code span, several cursors …), which the caller hands to Enter.
 *
 * `\` + newline is the CommonMark backslash hard break: one Paragraph, two lines. Then the structure the
 * line sits in is continued without starting anything new: a quote line repeats its `>` markers, a list
 * item's first line becomes indentation as wide as its marker (so the text stays in the item, not a new
 * item), and later lines of a paragraph repeat their own indentation. A backslash already right before
 * the cursor is reused when it is an unescaped one — adding another would turn the pair into a literal.
 */
function softBreakInsert(state: EditorState): { from: number; to: number; insert: string } | null {
  const { selection } = state;
  if (selection.ranges.length !== 1) {
    return null;
  }

  let { from, to } = selection.main;
  // Both caret positions around a concealed existing hard-break marker mean
  // the same visual end of line. Split before it so it remains on the moved
  // continuation, rather than reusing it and producing a normal blank line.
  if (from === to) {
    const line = state.doc.lineAt(from);
    const existing = hardBreakBackslashEndingLine(state, line.from, line.to);
    if (existing && from === existing.to) {
      from = to = existing.from;
    }
  }
  // The text on either side of the cursor: at the start of a line only the following side is paragraph text.
  const sides = [-1, 1] as const;
  const inParagraph = sides.some((side) => {
    let paragraph = false;
    for (
      let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, side);
      node;
      node = node.parent
    ) {
      if (NO_SOFT_BREAK_ANCESTORS.has(node.name)) {
        return false;
      }
      if (node.name === 'Task') {
        const marker = node.getChild('TaskMarker');
        paragraph ||= marker !== null && from >= taskContentBoundaryAfter(state, marker);
      }
      paragraph ||= node.name === 'Paragraph';
    }
    return paragraph;
  });
  if (!inParagraph) {
    return null;
  }

  const line = state.doc.lineAt(from);
  const before = line.text.slice(0, from - line.from);
  const trailingBackslashes = /\\*$/.exec(before)?.[0].length ?? 0;
  const prefix = CONTINUATION_PREFIX.exec(line.text.slice(0, Math.max(0, from - line.from)));
  const quoteAndIndent = prefix?.[1] ?? '';
  // Only a marker the cursor is past counts as this line's marker.
  let markerWidth = prefix?.[2] ? prefix[2].length + (prefix[3]?.length ?? 0) : 0;
  if (!prefix?.[2]) {
    // An emoji marker (not a `CONTINUATION_PREFIX` alternative: its pattern lives with the grammar) counts the same way.
    const afterIndent = line.text.slice(quoteAndIndent.length, Math.max(0, from - line.from));
    const size = emojiMarkerSize(afterIndent);
    if (size > 0 && size < afterIndent.length) {
      markerWidth = size + /^[ \t]*/.exec(afterIndent.slice(size))![0].length;
    }
  }

  return {
    from,
    to,
    insert: `${trailingBackslashes % 2 === 1 ? '' : '\\'}\n${quoteAndIndent}${' '.repeat(markerWidth)}`,
  };
}

/**
 * Shift+Enter: a line break inside the current block — no new paragraph, list item or quote. Anywhere a
 * hard break cannot live it behaves exactly like Enter, so the key is never dead. Never touches an
 * IME composition (the composition owns Enter/Shift+Enter until it commits).
 */
export const insertSoftLineBreak: Command = (view) => {
  if (view.composing) {
    return false;
  }

  const change = softBreakInsert(view.state);
  if (!change) {
    // Enter's own chain: Clutter's Markdown Enter, then — as `defaultKeymap` does — the generic newline.
    return markdownEnterCommand(view) || insertNewlineAndIndent(view);
  }

  view.dispatch({
    changes: change,
    selection: EditorSelection.cursor(change.from + change.insert.length),
    scrollIntoView: true,
    userEvent: 'input',
  });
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
const deleteCharInSameLineChain: Command = (target) => {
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

/**
 * Replaces `markdownKeymap`, which `markdownLanguageExtension()` no longer
 * installs (`addKeymap: false`). Same precedence (`Prec.high`) as
 * lang-markdown's own Backspace binding — Enter differs by the policy
 * documented at the top of this file, Backspace is CM6's own
 * `deleteMarkupBackward` with two narrower rules shadowing it first
 * (`deleteBulletMarkerSeparator` for the collapsed-cursor case,
 * `deleteCompleteListItemSelection` for the exact-selection case), and
 * Delete has no CM6 Markdown-specific command of its own to defer to at
 * all — `deleteCompleteListItemSelection` is the only Markdown-aware
 * behavior Delete gets; every other Delete press reaches
 * `defaultKeymap`'s plain `deleteCharForward` exactly as before this
 * binding existed (unaffected: Delete's general lack of Markdown
 * awareness — mid-marker, mid-content, forward-deleting a marker
 * character — remains its own separate, not-yet-scoped future phase, per
 * existing project notes). `Space` is the newest addition (2026-08-30,
 * marker-creation numbering): `insertOrderedListMarkerSeparator`
 * (`../list/orderedListMarkerCreation.ts`) completes a bare ordered
 * marker into a correctly-numbered item when its own Space is the one
 * that creates it, and returns `false` for every other Space press
 * (bullets, mid-content, manual digit edits, anything not shaped exactly
 * like marker-creation), falling through to CM6's ordinary default Space
 * handling unchanged. `insertTaskMarkerOnSpace` (`../task/taskMarkerCreation.ts`)
 * shares the entry, after it: a bare `[]` at the start of a line plus Space
 * becomes an unchecked task (`- [ ] `), and it too declines for everything else.
 * `insertTableOnShortcutSpace` (`./tableCreateSpaceShortcut.ts`) runs after
 * both: `|-|` or `| - |` at the end of an otherwise empty trigger line plus
 * Space becomes a 3-column table, and declines for everything else.
 * Anything using `markdownLanguageExtension()` for
 * real editing must wire this alongside it, or it gets no Markdown-aware
 * Enter/Backspace/Delete/Space at all.
 */
export function markdownEnterKeymap(): Extension {
  return [
    // Typing the closing `]` of a line-start `[]` before existing whitespace (no Space is pressed there); an input
    // handler, so it also has to run before `closeBrackets()`.
    Prec.high(taskMarkerCreationExtensions),
    Prec.high(
    keymap.of([
      { key: 'Enter', run: markdownEnterCommand },
      { key: 'Shift-Enter', run: insertSoftLineBreak },
      {
        key: 'Backspace',
        run: (target) =>
          deleteAroundHardBreakBackward(target) ||
          deleteCharInSameLineChain(target) ||
          deleteBulletMarkerSeparator(target) ||
          deleteCompleteListItemSelection(target) ||
          deleteClutterQuoteMarker(target) ||
          deleteMarkupBackwardOnMarkerLines(target),
      },
      {
        key: 'Delete',
        run: (target) =>
          deleteAroundHardBreakForward(target) ||
          deleteCompleteListItemSelection(target),
      },
      {
        key: 'Space',
        run: (target) =>
          insertOrderedListMarkerSeparator(target) ||
          insertTaskMarkerOnSpace(target) ||
          insertTableOnShortcutSpace(target),
      },
    ])
    ),
  ];
}
