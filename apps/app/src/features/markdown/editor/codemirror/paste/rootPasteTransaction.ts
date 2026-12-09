import { isolateHistory } from '@codemirror/commands';
import { EditorSelection, Transaction, type EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { insertedEmbedEffects } from '../embed/insertedEmbedEffects';
import { normalizeEmbedInsertion } from '../embed/embedBlockBoundaries';
import { syncEmbedObjectSelection } from '../embed/embedObjectSelection';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { preservesUnselectedBlocks } from '../semanticBlockSelection/semanticBlockOperations';
import { intersectsSemanticFold } from '../semanticBlockSelection/semanticBlockRanges';
import { findEnclosingTable } from '../table/tableGeometry';
import { isBlockMarkdown, normalizeExternalPaste } from './externalPaste';
import { pasteContextAt } from './pasteContext';
import type { HtmlPiece } from './htmlToMarkdown';

/**
 * Where block content converted from HTML lands in ordinary text: in a block of its own, so it never glues to the text on
 * the caret's line or turns the next line into part of its last block (a list, a table, a quote). Text before the caret on
 * its line, or after it, is separated by a blank line; a following line gets a blank line too. Inline content (one
 * paragraph's text, `**bold** word`) stays inline, and inside a list item, a quote or code nothing is added — the same
 * contexts `classifyPaste` keeps blocks out of.
 */
function blockBoundaries(state: EditorState, at: { readonly from: number; readonly to: number }, insert: string): { leading: string; body: string; trailing: string } {
  const body = insert.replace(/^\n+|\n+$/g, '');
  if (!isBlockMarkdown(body) || pasteContextAt(state, at.from) !== null) {
    return { leading: '', body: insert, trailing: '' };
  }

  const lineTo = state.doc.lineAt(at.to);
  const textBefore = state.sliceDoc(state.doc.lineAt(at.from).from, at.from).trim() !== '';
  const textAfter = state.sliceDoc(at.to, lineTo.to).trim() !== '';
  const nextLineFilled = !textAfter && lineTo.number < state.doc.lines && state.doc.line(lineTo.number + 1).text.trim() !== '';

  return { leading: textBefore ? '\n\n' : '', body, trailing: textAfter ? '\n\n' : nextLineFilled ? '\n' : '' };
}

export interface RootPastePlan {
  readonly at: { readonly from: number; readonly to: number };
  readonly insert: string;
  readonly block: boolean;
  readonly insertedEmbeds?: ReadonlySet<string>;
}

/** Custom clipboard producers use the existing filtered root transaction.
 * Native clipboard text stays with CM6. Never dispatch a scratch state. */
export function planRootPaste(state: EditorState, plan: RootPastePlan): Transaction | null {
  const { at, insert } = plan;
  if (!insert || state.readOnly || state.selection.ranges.length !== 1 ||
      at.from < 0 || at.to > state.doc.length || at.to < at.from) return null;
  const semantic = inSemanticBlockMode(state);
  if (semantic && (at.from !== state.selection.main.from || at.to !== state.selection.main.to ||
      intersectsSemanticFold(state, at.from, at.to))) return null;
  // A whole table block is a document replacement, not a cell target.
  // Preserve the legacy root-table fallback only for non-semantic input.
  const inTable = !semantic && findEnclosingTable(state, at.from) !== null;
  let { leading, body, trailing } = plan.block && !inTable
    ? blockBoundaries(state, at, insert) : { leading: '', body: insert, trailing: '' };
  if (semantic) {
    // A replacement is an independent structural unit even for a single
    // inline paragraph. Add only missing separators; do not consume the
    // unselected source on either side.
    const before = state.sliceDoc(0, at.from);
    const after = state.sliceDoc(at.to);
    leading = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    trailing = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    body = insert.replace(/^\n+|\n+$/g, '');
    if (!body) return null;
  }
  const text = leading + body + trailing;
  const original = state.changes({ ...at, insert: text });
  const normalized = inTable ? null : normalizeEmbedInsertion(state, original);
  const changes = normalized?.changes ?? original;
  const map = (pos: number, assoc: -1 | 1) => normalized?.boundaries.mapPos(pos, assoc) ?? pos;
  const selection = EditorSelection.cursor(map(at.from + leading.length + body.length, -1));
  const inserted = plan.insertedEmbeds;
  // Only used to resolve post-change occurrence ranges. The real
  // transaction below always runs the host's structural filters.
  const effects = !inTable && inserted?.size
    ? insertedEmbedEffects(state.update({ changes, selection, filter: false }).state,
        map(at.from, -1), map(at.from + text.length, 1), raw => inserted.has(raw))
    : [];
  const tr = state.update({ changes, selection, effects, scrollIntoView: true,
    annotations: isolateHistory.of('full'), userEvent: 'input.paste' });
  if (!tr.docChanged || !tr.isUserEvent('input.paste') ||
      tr.annotation(Transaction.addToHistory) === false ||
      tr.annotation(isolateHistory) !== 'full' ||
      (semantic && !preservesUnselectedBlocks(tr))) return null;
  return tr;
}

/** A host can refuse even a valid CM6 transaction. A consumed event is
 * not evidence of acceptance. Do not bypass the host or retry a writer. */
export function dispatchClipboardTransaction(view: EditorView, tr: Transaction): boolean {
  if (view.state !== tr.startState || view.state.readOnly || !view.state.facet(EditorView.editable)) return false;
  view.dispatch(tr);
  return view.state !== tr.startState && view.state.doc.eq(tr.newDoc);
}

export function insertRootPaste(view: EditorView, plan: RootPastePlan): boolean {
  if (view.composing || !view.dom.isConnected) return false;
  const tr = planRootPaste(view.state, plan);
  if (!tr || !dispatchClipboardTransaction(view, tr)) return false;
  syncEmbedObjectSelection(view);
  return true;
}

/** Synchronous rich text shares the exact same root admission as
 * resolved assets, but never enters the asynchronous asset lifecycle. */
export function insertRichMarkdown(view: EditorView, pieces: readonly HtmlPiece[]): boolean {
  if (!pieces.length || pieces.some(piece => piece.kind !== 'markdown')) return false;
  const insert = normalizeExternalPaste(pieces.map(piece => piece.kind === 'markdown' ? piece.text : '').join('\n\n'), { origin: 'html' });
  const { from, to } = view.state.selection.main;
  return insertRootPaste(view, { at: { from, to }, insert, block: true });
}
