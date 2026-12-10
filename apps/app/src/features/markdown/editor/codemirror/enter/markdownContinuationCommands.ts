import { markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, getIndentUnit, indentString, syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { countColumn, EditorSelection, type EditorState, type StateCommand } from '@codemirror/state';
import { quotePrefixOf, type QuoteToken } from '../../../../../core/vault/ingest/grammar/quoteNodes';
import { semanticBlocks, structuralSeparatorSide } from '../blockOwnership/sourceBlockPartition';

/** An outer quote exit with preceding root content needs a source gap
 * and a separate writing line. Nested container exits keep their own
 * prefix rules; never insert a raw root blank inside a list or quote. */
function rootQuoteExitNeedsSeparator(state: EditorState, lineFrom: number): boolean {
  if (!ensureSyntaxTree(state, state.doc.length, 100)) return false;
  return semanticBlocks(state)?.some(unit => unit.from < lineFrom && lineFrom <= unit.to &&
    structuralSeparatorSide(unit.kind, undefined, true) === 'after') ?? false;
}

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
export const exitEmptyBlockquoteContinuation: StateCommand = ({ state, dispatch }) => {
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

  const outer = context.before.slice(0, lastMark);
  if (previousClosesParagraph && (outer.includes('>') || !rootQuoteExitNeedsSeparator(state, context.lineFrom))) {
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
 * - On an empty quote line it drops the innermost marker. A populated
 *   root native quote has the same source-only separator and writing
 *   line as a standard quote; an inner level retains its outer prefix.
 * - Anywhere else on a quote line it starts a new line with the same markers (`" a|bc` becomes `" a⏎" |bc`),
 *   which at the very start of the text leaves an empty quote line above it, as `>` does. A cursor inside the
 *   markers (including at the very start of the line) just pushes the line down.
 *
 * Declines (returning false) for several cursors, a selection across lines, a selection that starts inside the
 * markers, fenced code, and a line whose text starts a list item: those stay with the commands that own them, which
 * do not know about `" ` quotes, so a list inside a native quote does not auto-continue (a known limitation).
 */
export const continueClutterQuote: StateCommand = ({ state, dispatch }) => {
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
    const rootExit = prefix.tokens.length === 1 && rootQuoteExitNeedsSeparator(state, line.from);
    const outer = line.text.slice(0, last.at);
    const insert = rootExit ? state.lineBreak + outer : '';
    dispatch(
      state.update({
        changes: { from: keep, to: line.to, insert },
        selection: EditorSelection.cursor(keep + insert.length),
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
export const exitEmptyIndentContinuation: StateCommand = (target) => {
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

