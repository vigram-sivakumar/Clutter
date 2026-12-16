import { markdownLanguage } from '@codemirror/lang-markdown';
import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree, getIndentUnit, indentString, syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { countColumn, EditorSelection, type EditorState, type StateCommand } from '@codemirror/state';
import { quoteExitLine } from '../block-ownership/blockInsertionBoundaries';
import { quotePrefixOf } from '@core/vault/ingest/grammar/quoteNodes';
import { isHeadingNode, isAtxHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import { hasAtxClosingDelimiter } from '../block-ownership/sourceLineBoundaries';
import { isStructuralSeparatorAt } from '../block-ownership/sourceBlockPartition';
import { intersectsSemanticFold } from '../semantic-block-selection/semanticBlockRanges';
import { explicitRootCaretLanding } from '../semantic-block-selection/semanticHistoryIntent';

/** Native Enter already splits ordinary ATX text and creates prose at
 * its end. Adapt only the visible start/empty marker and the paired
 * underline of a simple independent Setext title. Raw marker editing,
 * nested/multiline headings and folded source retain their owners. */
export const continueHeadingText: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection;
  if (state.readOnly || ranges.length !== 1) return false;
  const selected = !main.empty;
  const line = state.doc.lineAt(main.from);
  if (main.to > line.to) return false;
  const tree = ensureSyntaxTree(state, state.doc.length, 100);
  if (!tree) return false;
  const start = line.from + line.text.length - line.text.trimStart().length;
  let heading: SyntaxNode | null = tree.resolveInner(start, 1);
  while (heading && !isHeadingNode(heading.name)) heading = heading.parent;
  if (!heading || heading.parent?.name !== 'Document' ||
      state.doc.lineAt(heading.from).from !== line.from ||
      intersectsSemanticFold(state, line.from, heading.to)) return false;
  const head = main.from;
  const end = main.to;
  let headingAt: number | undefined;
  let edit: { from: number; to: number; insert: string };
  let caret: number;
  let clearsHeading = false;
  if (isAtxHeadingNode(heading.name)) {
    const mark = heading.firstChild;
    if (mark?.name !== 'HeaderMark' || hasAtxClosingDelimiter(heading, line.text.slice(mark.to - line.from))) return false;
    const textStart = mark.to + (/^[ \t]*/.exec(state.sliceDoc(mark.to, line.to))![0].length);
    if (head !== textStart) return false;
    if (selected && heading.getChildren('TaskCompletionMetadata').length) return true;
    if (textStart === line.to) {
      edit = { from: mark.from, to: line.to, insert: '' };
      caret = mark.from;
      clearsHeading = true;
    } else {
      edit = selected
        ? { from: line.from, to: end, insert: state.lineBreak + state.sliceDoc(line.from, head) }
        : { from: line.from, to: line.from, insert: state.lineBreak };
      caret = head + state.lineBreak.length;
      headingAt = heading.from + state.lineBreak.length;
    }
  } else {
    const mark = heading.lastChild;
    if (mark?.name !== 'HeaderMark' || line.number === state.doc.lines) return false;
    const underline = state.doc.line(line.number + 1);
    if (state.doc.lineAt(mark.from).number !== underline.number ||
        heading.to > underline.to || head < start || head > line.to) return false;
    if (selected && heading.getChildren('TaskCompletionMetadata').length) return true;
    if (head === start && selected && end === line.to) {
      // An empty Setext title cannot retain its underline as heading
      // syntax. Remove the paired delimiter as part of the same
      // replacement, retaining the two editable lines.
      edit = { from: head, to: underline.to, insert: state.lineBreak };
      caret = head + state.lineBreak.length;
      clearsHeading = true;
    } else if (head === start) {
      edit = selected
        ? { from: line.from, to: end, insert: state.lineBreak + state.sliceDoc(line.from, head) }
        : { from: line.from, to: line.from, insert: state.lineBreak };
      caret = head + state.lineBreak.length;
      headingAt = heading.from + state.lineBreak.length;
    } else if (head === line.to) {
      edit = { from: underline.to, to: underline.to, insert: state.lineBreak };
      caret = underline.to + state.lineBreak.length;
    } else {
      const left = state.sliceDoc(line.from, head);
      if (!left.trim()) return false;
      const prefix = state.lineBreak + underline.text + state.lineBreak;
      edit = { from: head, to: underline.to, insert: prefix + state.sliceDoc(end, line.to) };
      caret = head + prefix.length;
    }
  }
  const changes = state.changes(edit);
  const tr = state.update({ changes, selection: EditorSelection.cursor(caret),
    annotations: [isolateHistory.of('full'), explicitRootCaretLanding.of(true)],
    userEvent: 'input', scrollIntoView: true });
  // The existing root admission may refuse an unsafe transition. Do
  // not retry it as a different native split or publish a partial edit.
  if (!tr.newDoc.eq(changes.apply(state.doc)) || tr.newSelection.ranges.length !== 1 ||
      !tr.newSelection.main.empty || tr.newSelection.main.head !== caret) return true;
  const final = ensureSyntaxTree(tr.state, tr.newDoc.length, 100);
  if (!final || isStructuralSeparatorAt(tr.state, caret)) return true;
  if (clearsHeading) {
    const landing = tr.newDoc.lineAt(caret);
    if (landing.text.trim()) return true;
    // The selected full Setext title must leave two writing lines,
    // not an underline, a newly reserved gap or a retained heading.
    if (selected && (!isAtxHeadingNode(heading.name))) {
      if (landing.number < 2) return true;
      const previous = tr.newDoc.line(landing.number - 1);
      if (previous.text.trim() || isStructuralSeparatorAt(tr.state, previous.from)) return true;
      for (let node: SyntaxNode | null = final.resolveInner(landing.from, -1); node; node = node.parent) {
        if (isHeadingNode(node.name)) return true;
      }
    }
  } else {
    const mapped = headingAt ?? changes.mapPos(heading.from, 1);
    let actual: SyntaxNode | null = final.resolveInner(mapped, 1);
    while (actual && !isHeadingNode(actual.name)) actual = actual.parent;
    if (!actual || actual.name !== heading.name || actual.from !== mapped ||
        actual.parent?.name !== 'Document') return true;
  }
  dispatch(tr);
  return true;
};

/** Native Markdown continuation declines nonempty selections. Preserve
 * the explicit quote prefix when replacing selected paragraph text on a
 * single marked line. Ordinary collapsed Enter remains native; list,
 * code, cross-line and marker-spanning selections retain their owners. */
export const continueSelectedQuoteText: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection;
  if (state.readOnly || ranges.length !== 1 || main.empty) return false;
  const line = state.doc.lineAt(main.from);
  if (main.to > line.to) return false;
  const prefix = quotePrefixOf(line.text);
  if (!prefix.count || main.from < line.from + prefix.end ||
      !ensureSyntaxTree(state, state.doc.length, 100)) return false;

  let paragraph: SyntaxNode | null = syntaxTree(state).resolveInner(main.from, 1);
  while (paragraph && paragraph.name !== 'Paragraph') paragraph = paragraph.parent;
  if (!paragraph || main.from < paragraph.from || main.to > paragraph.to) return false;
  let depth = 0;
  for (let owner = paragraph.parent; owner; owner = owner.parent) {
    if (owner.name === 'Blockquote') depth++;
    else if (owner.name !== 'Document') return false;
  }
  if (depth !== prefix.count) return false;

  const insert = state.lineBreak + line.text.slice(0, prefix.end);
  dispatch(state.update({
    changes: { from: main.from, to: main.to, insert },
    selection: EditorSelection.cursor(main.from + insert.length),
    annotations: isolateHistory.of('full'),
    userEvent: 'input.quote.continuation', scrollIntoView: true,
  }));
  return true;
};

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
 * Indented code shares this candidate query; its interior blank lines
 * must remain native code editing, while trailing writing lines may exit.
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

/** Request the smallest marker deletion for a proven quote continuation.
 * Enter on an empty continuation and Backspace at its content boundary
 * share this producer. The structural transaction filter alone owns
 * the split and its required gap. Inapplicable contexts stay native. */
export const removeQuoteContinuationMarker: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection;
  if (state.readOnly || ranges.length !== 1 || !main.empty) return false;
  const line = state.doc.lineAt(main.head);
  const prefix = quotePrefixOf(line.text);
  const from = line.from + /^[ \t]*/.exec(line.text)![0].length;
  const end = line.from + prefix.end;
  if (prefix.count !== 1 || (main.head !== from + 1 && main.head !== end &&
      (main.head < end || line.text.slice(prefix.end).trim()))) return false;
  const exit = quoteExitLine(state, Math.max(end, main.head));
  if (!exit) return false;
  dispatch(state.update({ changes: { from, to: Math.max(end, main.head) },
    selection: EditorSelection.cursor(from), scrollIntoView: true, userEvent: 'delete' }));
  return true;
};

/** Empty quote Enter requests the same marker removal as Backspace.
 * Independently owned root and nested quotes use structural admission.
 * Remaining container-local exits retain their existing prefix handling. */
export const exitEmptyBlockquoteContinuation: StateCommand = ({ state, dispatch }) => {
  const context = emptyContinuationAt(state);
  if (
    !context ||
    !QUOTE_MARKUP_ONLY.test(context.before) ||
    !hasAncestor(state, context.pos, 'Blockquote')
  ) {
    return false;
  }

  if (removeQuoteContinuationMarker({ state, dispatch })) return true;

  const lastMark = context.before.lastIndexOf('>');
  const previous = context.lineFrom > 0 ? state.doc.lineAt(context.lineFrom - 1) : null;
  const previousClosesParagraph = !previous || !/\S/.test(previous.text.replace(/^[ \t>]*/, ''));

  const outer = context.before.slice(0, lastMark);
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
  // Only a real parsed indented-code interior is protected. Trailing
  // whitespace outside that owner retains the existing one-unit exit.
  const line = state.doc.lineAt(context.pos);
  if (line.number < state.doc.lines) {
    const tree = ensureSyntaxTree(state, state.doc.length, 100);
    if (!tree) return false;
    for (let node: SyntaxNode | null = tree.resolveInner(context.pos, -1); node; node = node.parent) {
      if (node.name === 'CodeBlock' && node.from < line.from && node.to > line.to) return false;
    }
  }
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

