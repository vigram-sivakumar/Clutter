import { ensureSyntaxTree, foldedRanges, syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { EditorSelection, type EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { isStandaloneEmbed } from '../embed/embedBlockBoundaries';
import { lineOwnsListIndent } from '../list/listLineOwnership';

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
    if (unit.from >= unit.to || (result.length && result[result.length - 1]!.to >= unit.from)) return false;
    result.push(unit);
    return true;
  }
  function append(node: SyntaxNode): boolean {
    if (!ROOT_KINDS.has(node.name)) return false;
    const unit = wholeLines(state, node);
    if (!unit) return false;
    if (node.name === 'ListItem') {
      // CommonMark may lazily absorb the next unindented rendered embed
      // into the preceding task/list item's paragraph. Visual ownership
      // follows the established list-indent and standalone-media rules,
      // not merely that parse ancestry. Preserve every genuinely owned
      // continuation/descendant; split only a detached trailing suffix.
      const first = state.doc.lineAt(unit.from);
      const last = state.doc.lineAt(unit.to - 1);
      let lastOwned = first.number;
      for (let n = first.number + 1; n <= last.number; n++) {
        const line = state.doc.line(n);
        if (line.text.trim() && lineOwnsListIndent(state, node, line)) lastOwned = n;
      }
      const media: SemanticBlockRange[] = [];
      if (lastOwned < last.number) {
        const from = state.doc.line(lastOwned + 1).from;
        tree.iterate({ from, to: unit.to, enter(child) {
          if (child.name !== 'Embed' && child.name !== 'Image') return;
          if (child.from < from || child.to > unit.to || !isStandaloneEmbed(state, child)) return;
          const line = wholeLines(state, child.node);
          if (line) media.push(line);
          return false;
        } });
      }
      if (!media.length) return push(unit);
      // Ignore only separator whitespace at the edges; the final global
      // coverage check still requires every non-whitespace byte.
      const pushText = (from: number, to: number, kind: string): boolean => {
        if (from >= to) return true;
        let start = state.doc.lineAt(from).number;
        let end = state.doc.lineAt(to - 1).number;
        while (start <= end && !state.doc.line(start).text.trim()) start++;
        while (end >= start && !state.doc.line(end).text.trim()) end--;
        return start > end || push({ from: state.doc.line(start).from,
          to: state.doc.line(end).to, kind });
      };
      let start = unit.from;
      for (const line of media) {
        if (line.from < start || !pushText(start, line.from - 1,
            start === unit.from ? 'ListItem' : 'Paragraph') || !push(line)) return false;
        start = line.to + 1;
      }
      return pushText(start, unit.to, 'Paragraph');
    }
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

export function blockIndexAt(blocks: readonly SemanticBlockRange[], pos: number): number {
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
  const from = blocks[Math.min(first, last)]!.from;
  const to = blocks[Math.max(first, last)]!.to;
  if (intersectsSemanticFold(state, from, to)) return null;
  return first <= last ? EditorSelection.single(from, to) : EditorSelection.single(to, from);
}

/** Validate every native range, including non-contiguous selection. */
export function selectedSemanticBlocks(state: EditorState, selection = state.selection): readonly SemanticBlockRange[] | null {
  const blocks = semanticBlocks(state);
  if (!blocks) return null;
  const result: SemanticBlockRange[] = [];
  for (const range of selection.ranges) {
    if (range.empty || intersectsSemanticFold(state, range.from, range.to)) return null;
    const first = blocks.findIndex(block => block.from === range.from);
    const last = blocks.findIndex(block => block.to === range.to);
    if (first < 0 || last < first) return null;
    result.push(...blocks.slice(first, last + 1));
  }
  return result.length ? result : null;
}

/** Canonical contiguous runs preserve intervening source separators.
 * Disjoint runs never select a skipped block or a parked caret.
 */
export function selectionForBlocks(
  state: EditorState, members: readonly SemanticBlockRange[], head: SemanticBlockRange,
): EditorSelection | null {
  const blocks = semanticBlocks(state);
  if (!blocks || !members.length) return null;
  const selected = new Set(members.map(block => block.from));
  const ranges: ReturnType<typeof EditorSelection.range>[] = [];
  let main = 0;
  for (let index = 0; index < blocks.length; index++) {
    const first = blocks[index]!;
    if (!selected.has(first.from)) continue;
    let last = first;
    while (index + 1 < blocks.length && selected.has(blocks[index + 1]!.from)) last = blocks[++index]!;
    if (intersectsSemanticFold(state, first.from, last.to)) return null;
    if (head.from >= first.from && head.to <= last.to) main = ranges.length;
    ranges.push(head.from === first.from && first !== last
      ? EditorSelection.range(last.to, first.from)
      : EditorSelection.range(first.from, last.to));
  }
  return ranges.length ? EditorSelection.create(ranges, main) : null;
}

export function toggleSemanticBlock(state: EditorState, position: number): EditorSelection | null {
  const blocks = semanticBlocks(state);
  const selected = selectedSemanticBlocks(state);
  if (!blocks || !selected) return null;
  const target = blocks[blockIndexAt(blocks, position)];
  if (!target) return null;
  const next = selected.includes(target) ? selected.filter(block => block !== target) : [...selected, target];
  // The view-level toggle owner handles final-member dismissal; this
  // resolver never manufactures an empty semantic range.
  if (!next.length) return null;
  return selectionForBlocks(state, next, next.includes(target) ? target : next[next.length - 1]!);
}

/** The canonical source-ownership check, shared by pointer, keyboard
 * and widget admission. No widening into a containing paragraph/list.
 * Whitespace may belong to the same physical line, not a separator. */
export function atomicBlockOwnsSource(state: EditorState, block: SemanticBlockRange,
  source: { from: number; to: number }): boolean {
  return ['Embed', 'Image', 'Table', 'FencedCode'].includes(block.kind) &&
    Number.isInteger(source.from) && Number.isInteger(source.to) &&
    source.from < source.to && block.from <= source.from && block.to >= source.to &&
    /^[ \t]*$/.test(state.sliceDoc(block.from, source.from)) &&
    /^[ \t]*$/.test(state.sliceDoc(source.to, block.to));
}

export function atomicBlockForSource(state: EditorState, source: { from: number; to: number }): SemanticBlockRange | null {
  return semanticBlocks(state)?.find(block => atomicBlockOwnsSource(state, block, source)) ?? null;
}

/** Translate a widget or insertion producer's exact source ranges to
 * canonical root units. Never widen a nested object to its parent item,
 * or a mixed inline image to its enclosing paragraph. */
export function selectionForAtomicSources(state: EditorState,
  sources: readonly { from: number; to: number }[]): EditorSelection | null {
  if (!sources.length || !ensureSyntaxTree(state, state.doc.length, 100)) return null;
  const blocks = semanticBlocks(state);
  if (!blocks) return null;
  const units: SemanticBlockRange[] = [];
  for (const source of sources) {
    const unit = blocks.find(block => atomicBlockOwnsSource(state, block, source));
    if (!unit) return null;
    units.push(unit);
  }
  return selectionForBlocks(state, units, units[units.length - 1]!);
}
