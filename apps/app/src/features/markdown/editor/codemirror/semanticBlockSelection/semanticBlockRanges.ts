import { foldedRanges, syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { EditorSelection, type EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import type { EditorView } from '@codemirror/view';
import { isStandaloneEmbed } from '../embed/embedBlockBoundaries';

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
const blockCache = new WeakMap<ReturnType<typeof syntaxTree>, { doc: EditorState['doc']; blocks: readonly SemanticBlockRange[] }>();

export function semanticBlocks(state: EditorState): readonly SemanticBlockRange[] | null {
  if (!syntaxTreeAvailable(state, state.doc.length)) return null;
  const tree = syntaxTree(state);
  const cached = blockCache.get(tree);
  if (cached?.doc === state.doc) return cached.blocks;
  const root = tree.topNode;
  if (root.name !== 'Document' || root.to !== state.doc.length) return null;
  const result: SemanticBlockRange[] = [];
  function push(unit: SemanticBlockRange): boolean {
    if (unit.from >= unit.to || (result.length && result[result.length - 1].to >= unit.from)) return false;
    result.push(unit);
    return true;
  }
  function append(node: SyntaxNode): boolean {
    if (!ROOT_KINDS.has(node.name)) return false;
    const unit = wholeLines(state, node);
    if (!unit) return false;
    if (node.name !== 'Paragraph') return push(unit);

    // A CommonMark paragraph can contain several standalone media
    // lines with no blank separators. The existing standalone predicate
    // establishes physical ownership; mixed-line source stays within
    // the paragraph. Never split nested inline constructs.
    let start = unit.from;
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if ((child.name !== 'Embed' && child.name !== 'Image') ||
          !isStandaloneEmbed(state, child)) continue;
      const line = wholeLines(state, child);
      if (!line || line.from < start || line.to > unit.to) return false;
      if (start < line.from &&
          !push({ from: start, to: line.from - 1, kind: 'Paragraph' })) return false;
      if (!push(line)) return false;
      start = line.to + 1;
    }
    return start > unit.to || push({ from: start, to: unit.to, kind: 'Paragraph' });
  }
  for (let node = root.firstChild; node; node = node.nextSibling) {
    if (node.name === 'BulletList' || node.name === 'OrderedList' || node.name === 'EmojiList') {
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
  if (!/^[ \t\n]*$/.test(state.doc.sliceString(cursor))) return null;
  blockCache.set(tree, { doc: state.doc, blocks: result });
  return result;
}

function blockIndexAt(blocks: readonly SemanticBlockRange[], pos: number): number {
  return blocks.findIndex(block => pos >= block.from && pos <= block.to);
}

export function intersectsSemanticFold(state: EditorState, from: number, to: number): boolean {
  let result = false;
  foldedRanges(state).between(from, Math.min(state.doc.length, to + 1), (foldFrom, foldTo) => {
    if (foldFrom <= to && foldTo > from) result = true;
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
  if (intersectsSemanticFold(state, from, to)) return null;
  return first <= last ? EditorSelection.single(from, to) : EditorSelection.single(to, from);
}

/** Exact native range validation, not an independent selected-block list. */
export function selectedSemanticBlocks(state: EditorState): readonly SemanticBlockRange[] | null {
  const { ranges, main } = state.selection;
  if (ranges.length !== 1 || main.empty || intersectsSemanticFold(state, main.from, main.to)) return null;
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
