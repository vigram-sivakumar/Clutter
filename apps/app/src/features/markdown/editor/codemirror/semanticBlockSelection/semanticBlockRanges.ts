import { foldedRanges, syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { EditorSelection, type EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import type { EditorView } from '@codemirror/view';

/**
 * Experimental source-range resolver. Root Markdown remains the sole
 * authority; these ranges are disposable reads of the current parse.
 * No view state, DOM, block IDs, mutation or second selection owner.
 */
export interface SemanticBlockRange {
  readonly from: number;
  readonly to: number;
  readonly kind: string;
}

const ROOT_KINDS = new Set([
  'Paragraph', 'ATXHeading1', 'ATXHeading2', 'ATXHeading3',
  'ATXHeading4', 'ATXHeading5', 'ATXHeading6', 'SetextHeading1',
  'SetextHeading2', 'Blockquote', 'ClutterQuote', 'FencedCode',
  'CodeBlock', 'HorizontalRule', 'LabeledHorizontalRule',
  'WavyHorizontalRule', 'DoubleHorizontalRule', 'DottedHorizontalRule',
  'Table', 'EmojiList', 'HTMLBlock', 'LinkReference', 'ListItem',
]);

/**
 * A source unit owns indentation/trailing spaces on its own physical
 * lines, but not the separator newline after its last line. Do not
 * expand across a sibling or guess ownership of mixed-line syntax.
 */
function wholeLines(state: EditorState, node: SyntaxNode): SemanticBlockRange | null {
  if (node.from >= node.to || node.to > state.doc.length) return null;
  const first = state.doc.lineAt(node.from);
  const last = state.doc.lineAt(node.to - 1);
  if (!/^[ \t]*$/.test(state.doc.sliceString(first.from, node.from))) return null;
  if (node.to < last.to && !/^[ \t]*$/.test(state.doc.sliceString(node.to, last.to))) return null;
  if (first.from >= last.to) return null;
  return { from: first.from, to: last.to, kind: node.name };
}

/** Null is an unavailable/ambiguous parse, not an empty document. */
export function semanticBlocks(state: EditorState): readonly SemanticBlockRange[] | null {
  if (!syntaxTreeAvailable(state, state.doc.length)) return null;
  const root = syntaxTree(state).topNode;
  if (root.name !== 'Document' || root.to !== state.doc.length) return null;
  const result: SemanticBlockRange[] = [];
  function append(node: SyntaxNode): boolean {
    if (!ROOT_KINDS.has(node.name)) return false;
    const unit = wholeLines(state, node);
    if (!unit || (result.length && result[result.length - 1].to >= unit.from)) return false;
    result.push(unit);
    return true;
  }
  for (let node = root.firstChild; node; node = node.nextSibling) {
    if (node.name === 'BulletList' || node.name === 'OrderedList') {
      // Each top-level item owns its continuation and descendants.
      // Never independently include a nested item inside that range.
      let count = 0;
      for (let item = node.firstChild; item; item = item.nextSibling) {
        if (item.name !== 'ListItem' || !append(item)) return null;
        count++;
      }
      if (!count) return null;
    } else if (!append(node)) return null;
  }
  // Every non-whitespace byte outside the returned units must be owned
  // by a recognized unit. A partial/novel tree must fail closed.
  let cursor = 0;
  for (const unit of result) {
    if (!/^[ \t\n]*$/.test(state.doc.sliceString(cursor, unit.from))) return null;
    cursor = unit.to;
  }
  return /^[ \t\n]*$/.test(state.doc.sliceString(cursor)) ? result : null;
}

function blockIndexAt(blocks: readonly SemanticBlockRange[], pos: number): number {
  return blocks.findIndex(block => pos >= block.from && pos <= block.to);
}

function intersectsFold(state: EditorState, from: number, to: number): boolean {
  let result = false;
  foldedRanges(state).between(from, to, (foldFrom, foldTo) => {
    if (foldFrom < to && foldTo > from) result = true;
  });
  return result;
}

/**
 * Source-backed single/contiguous selection. Direction is preserved and
 * inter-block separators are included only when spanning blocks.
 * Reject folds until their destructive-command policy is established.
 */
export function semanticBlockSpan(
  state: EditorState, anchor: number, head: number,
): EditorSelection | null {
  const blocks = semanticBlocks(state);
  if (!blocks) return null;
  const first = blockIndexAt(blocks, anchor);
  const last = blockIndexAt(blocks, head);
  if (first < 0 || last < 0) return null;
  const from = blocks[Math.min(first, last)].from;
  const to = blocks[Math.max(first, last)].to;
  if (intersectsFold(state, from, to)) return null;
  return first <= last ? EditorSelection.single(from, to) : EditorSelection.single(to, from);
}

/** Exact native range validation, not an independent selected-block list. */
export function selectedSemanticBlocks(state: EditorState): readonly SemanticBlockRange[] | null {
  const { ranges, main } = state.selection;
  if (ranges.length !== 1 || main.empty || intersectsFold(state, main.from, main.to)) return null;
  const blocks = semanticBlocks(state);
  if (!blocks) return null;
  const first = blocks.findIndex(block => block.from === main.from);
  const last = blocks.findIndex(block => block.to === main.to);
  return first >= 0 && last >= first ? blocks.slice(first, last + 1) : null;
}

/**
 * Explicit experiment entry point. Native root selection and admission
 * remain authoritative. No keymap, pointer handler, UI or production
 * extension registration until the existing owner integration is proven.
 */
export function selectSemanticBlockSpan(view: EditorView, anchor: number, head: number): boolean {
  if (view.state.readOnly || view.composing) return false;
  const selection = semanticBlockSpan(view.state, anchor, head);
  if (!selection) return false;
  view.dispatch({ selection, userEvent: 'select.semanticBlock', scrollIntoView: true });
  return view.state.selection.eq(selection);
}
