import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { EditorSelection, EditorState, findClusterBreak, Transaction, type StateCommand, type Text, type TransactionSpec } from '@codemirror/state';
import { isQuoteNodeName, quotePrefixOf, quoteIndentPrefixEnd } from '@core/vault/ingest/grammar/quoteNodes';
import { classifyMarkerNode, listItemMarker, separatorRangeAfter, taskContentBoundaryAfter } from '../blockOwnership/listMarkerSource';
import { nextOrderedMarker, type RenumberEdit } from '../list/orderedListRenumbering';
import { taskMarkerOfListItem } from '../task/taskEngagement';
import { hardBreakBackslashEndingLine, isPendingBreak } from './hardBreakEditingContext';

/** Ancestors inside which a `\` + newline is not a hard break (or the position is not paragraph text). */
const NON_HARD_BREAK_ANCESTORS = new Set(['FencedCode', 'CodeBlock', 'Table', 'InlineCode', 'HTMLBlock']);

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
      if (isQuoteNodeName(node.name) || NON_HARD_BREAK_ANCESTORS.has(node.name)) {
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
export const continueHardBreak: StateCommand = (target) => {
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

/**
 * Backspace around a hidden hard break. At the end of such a line the caret sits after the invisible
 * backslash, so it deletes the character before it (what the user sees); at the start of the next line's
 * text it removes the break itself — backslash, newline and the continuation indentation — joining the
 * lines. Anything else is not ours.
 */
export const deleteAroundHardBreakBackward: StateCommand = ({ state, dispatch }) => {
  if (state.selection.ranges.length !== 1 || !state.selection.main.empty) {
    return false;
  }

  const pos = state.selection.main.head;
  const line = state.doc.lineAt(pos);

  const own = hardBreakBackslashEndingLine(state, line.from, line.to);
  if (own && pos === line.to) {
    const textBefore = state.doc.sliceString(line.from, own.from);
    const from = textBefore.trim() === '' ? own.from : findClusterBreak(textBefore, textBefore.length, false) + line.from;
    dispatch(state.update({ changes: { from, to: from === own.from ? own.to : own.from }, scrollIntoView: true, userEvent: 'delete.backward' }));
    return true;
  }

  if (line.number > 1) {
    const prev = state.doc.line(line.number - 1);
    const hidden = hardBreakBackslashEndingLine(state, prev.from, prev.to);
    const indentEnd = quoteIndentPrefixEnd(line.text);
    if (hidden && pos === line.from + indentEnd) {
      dispatch(state.update({ changes: { from: hidden.from, to: pos }, selection: { anchor: hidden.from }, scrollIntoView: true, userEvent: 'delete.backward' }));
      return true;
    }
  }

  return false;
};

/** Delete at the end of a line with a hidden hard break: removes the break and joins the next line. */
export const deleteAroundHardBreakForward: StateCommand = ({ state, dispatch }) => {
  if (state.selection.ranges.length !== 1 || !state.selection.main.empty) {
    return false;
  }

  const pos = state.selection.main.head;
  const line = state.doc.lineAt(pos);
  const hidden = hardBreakBackslashEndingLine(state, line.from, line.to);
  if (!hidden || pos < hidden.from || line.number === state.doc.lines) {
    return false;
  }

  const next = state.doc.line(line.number + 1);
  const indentEnd = quoteIndentPrefixEnd(next.text);
  dispatch(state.update({ changes: { from: hidden.from, to: next.from + indentEnd }, selection: { anchor: hidden.from }, scrollIntoView: true, userEvent: 'delete.forward' }));
  return true;
};

/**
 * The caret may rest after the hidden backslash (the visual end of the line is both edges of the atomic
 * range), so text typed or pasted there would land after it — `one\Hello` — leaving the backslash mid-line
 * where it is no longer a break and turns visible. Plain insertions at that spot go before the backslash
 * instead. Newlines are left alone: Enter after the break is a different edit.
 */
export const keepBackslashLast = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged) {
    return tr;
  }

  const { startState } = tr;
  const changes: { from: number; to: number; insert: Text }[] = [];
  let moved = false;
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    let from = fromA;
    if (fromA === toA && inserted.length > 0 && inserted.lines === 1) {
      const line = startState.doc.lineAt(fromA);
      const hidden = fromA === line.to ? hardBreakBackslashEndingLine(startState, line.from, line.to) : null;
      if (hidden) {
        from = hidden.from;
        moved = true;
      }
    }
    changes.push({ from, to: from === fromA ? toA : from, insert: inserted });
  });
  if (!moved) {
    return tr;
  }

  const spec: TransactionSpec = {
    changes,
    selection: tr.selection,
    effects: tr.effects,
    annotations: [
      Transaction.userEvent.of(tr.annotation(Transaction.userEvent) ?? ''),
      Transaction.addToHistory.of(tr.annotation(Transaction.addToHistory) ?? true),
    ],
    scrollIntoView: tr.scrollIntoView,
  };
  return spec;
});

