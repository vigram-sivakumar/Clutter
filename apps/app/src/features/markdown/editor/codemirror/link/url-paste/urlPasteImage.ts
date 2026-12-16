import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { pasteContextAt } from '../../paste/pasteContext';
import { inSemanticBlockMode } from '../../semantic-block-selection/semanticBlockMode';
import { findEnclosingTable } from '../../table/integration/tableGeometry';
import type { EditorState, TransactionSpec } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { clearUrlPasteEntry, findUrlPasteEntryById } from './urlPasteChoiceState';

const IMAGE_PATH = /\.(?:png|jpe?g|webp|gif|svg|avif|bmp|ico)$/i;

/** No speculative network request: only recognise a safe, image-like remote
 * path. Query strings and fragments are preserved, not used as evidence. */
function imageDestination(raw: string): string | null {
  const destination = /^https:\/\//i.test(raw)
    ? raw
    : /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\//i.test(raw) ? 'https://' + raw : null;
  if (!destination || /[\s<>\\]/.test(destination)) return null;
  // CommonMark's bare destination must have balanced parentheses.
  let depth = 0;
  for (const char of destination) {
    if (char === '(') depth++;
    if (char === ')' && --depth < 0) return null;
  }
  if (depth !== 0) return null;
  try {
    const url = new URL(destination);
    return url.protocol === 'https:' && !url.username && !url.password &&
      IMAGE_PATH.test(url.pathname) ? destination : null;
  } catch {
    return null;
  }
}

/** A block insertion only owns ordinary top-level paragraphs. Never split
 * headings, lists, quotes, code, tables or nested inline formatting. The
 * caller additionally excludes nested table-cell editors. */
function paragraphDestination(state: EditorState, from: number, to: number): string | null {
  let node: SyntaxNode | null = syntaxTree(state).resolve(from, 1);
  if (node.name !== 'Paragraph') {
    while (node && (node.from !== from || node.to !== to)) node = node.parent;
    if (!node || node.name === 'Paragraph') return null;
  }
  const paragraph = node.name === 'Paragraph' ? node : node.parent;
  if (paragraph?.name !== 'Paragraph' || paragraph.parent?.name !== 'Document') return null;
  if (node.name === 'Link') {
    // The paste field has already admitted only URL-labelled Link nodes.
    // A URL in the label is also a child. Select the destination, not the label.
    const urls = node.getChildren('URL');
    const last = urls.at(-1);
    if (!last || urls.length < 2) return null;
    return imageDestination(state.sliceDoc(last.from, last.to));
  }
  if (node.name !== 'URL' && node.name !== 'Paragraph') return null;
  return imageDestination(state.sliceDoc(from, to));
}

/** Admit a bare image URL using the very same destination and paragraph
 * rules as the existing explicit paste choice. The scratch transaction
 * only proves context: it is never dispatched or recorded in history. */
export function directImagePasteDestination(state: EditorState, raw: string): string | null {
  if (!imageDestination(raw) || state.readOnly || state.selection.ranges.length !== 1 ||
      inSemanticBlockMode(state)) return null;
  const { from, to } = state.selection.main;
  if (state.doc.lineAt(from).number !== state.doc.lineAt(to).number ||
      pasteContextAt(state, from) !== null || findEnclosingTable(state, from)) return null;
  const candidate = state.update({ changes: { from, to, insert: raw }, filter: false }).state;
  if (!ensureSyntaxTree(candidate, from + raw.length, 100)) return null;
  return paragraphDestination(candidate, from, from + raw.length);
}

/** The same plan is used for menu eligibility and the actual live choice.
 * Render the native Image node at rest by putting the caret on the following
 * line in the very same transaction. Do not modify the image lifecycle. */
export function planUrlPasteImage(state: EditorState, id: number): TransactionSpec | null {
  if (state.readOnly) return null;
  const entry = findUrlPasteEntryById(state, id);
  if (!entry) return null;
  const line = state.doc.lineAt(entry.from);
  if (entry.to > line.to) return null;
  const url = paragraphDestination(state, entry.from, entry.to);
  if (!url) return null;

  const image = '![](' + url + ')';
  const before = state.sliceDoc(line.from, entry.from);
  const after = state.sliceDoc(entry.to, line.to);
  const previous = line.number > 1 ? state.doc.line(line.number - 1).text : '';
  const leading = before.length ? '\n\n' : previous.trim() ? '\n' : '';
  // A suffix stays intact on its own paragraph. If an existing line break
  // follows the URL, insert only the additional break needed for separation.
  const trailing = after.length ? '\n\n'
    : line.number === state.doc.lines ? '\n'
    : state.doc.line(line.number + 1).text.trim() ? '\n' : '';
  return {
    changes: { from: entry.from, to: entry.to, insert: leading + image + trailing },
    selection: { anchor: entry.from + leading.length + image.length + 1 },
    effects: clearUrlPasteEntry.of(id),
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  };
}
