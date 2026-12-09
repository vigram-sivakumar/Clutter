import { ensureSyntaxTree, foldedRanges, syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { EditorSelection, type EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { ownedListEndLine, sourceLineBoundaries, type SourceLineBoundaries } from '../blockOwnership/sourceLineBoundaries';

/**
 * Canonical source-range resolver. Root Markdown remains the sole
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
const blockCache = new WeakMap<ReturnType<typeof syntaxTree>, { doc: EditorState['doc']; blocks: readonly SemanticBlockRange[] | null }>();

export function semanticBlocks(state: EditorState): readonly SemanticBlockRange[] | null {
  if (!syntaxTreeAvailable(state, state.doc.length)) return null;
  const tree = syntaxTree(state);
  const cached = blockCache.get(tree);
  if (cached?.doc === state.doc) return cached.blocks;
  // Cache completed but unsupported partitions as well. Spacing asks
  // repeatedly during a full-document layout pass, and a failed
  // partition must not trigger a fresh scan for every physical line.
  const blocks = buildSemanticBlocks(state, tree.topNode);
  blockCache.set(tree, { doc: state.doc, blocks });
  return blocks;
}

function buildSemanticBlocks(state: EditorState, root: SyntaxNode): readonly SemanticBlockRange[] | null {
  if (root.name !== 'Document' || root.to !== state.doc.length) return null;
  const result: SemanticBlockRange[] = [];
  function push(unit: SemanticBlockRange): boolean {
    if (unit.from >= unit.to || (result.length && result[result.length - 1]!.to >= unit.from)) return false;
    result.push(unit);
    return true;
  }
  /** Emit the ordinary physical-line units of a parsed text span.
   * Explicit hard breaks and syntax spanning the boundary join lines.
   * Empty physical lines are added by the final source coverage pass.
   * Standalone media are atomic only when no protected join owns them.
   */
  function appendText(first: number, last: number, facts: SourceLineBoundaries): boolean {
    for (let n = first; n <= last;) {
      const line = state.doc.line(n);
      let end = n;
      while (end < last && facts.joinedAfter.has(end)) end++;
      if (line.text.trim() || end > n) {
        const kind = end === n ? facts.standaloneMedia.get(n) ?? 'Paragraph' : 'Paragraph';
        if (!push({ from: line.from, to: state.doc.line(end).to, kind })) return false;
      }
      n = end + 1;
    }
    return true;
  }
  function append(node: SyntaxNode): boolean {
    if (!ROOT_KINDS.has(node.name)) return false;
    const unit = wholeLines(state, node);
    if (!unit) return false;
    if (node.name !== 'ListItem' && node.name !== 'Paragraph') return push(unit);
    const first = state.doc.lineAt(unit.from).number;
    const last = state.doc.lineAt(unit.to - 1).number;
    const facts = sourceLineBoundaries(state, node);
    if (node.name === 'Paragraph') return appendText(first, last, facts);

    // The parsed ListItem is an upper bound. Preserve its genuine
    // continuation/descendants and any protected cross-line syntax.
    // Its detached trailing prose no longer inherits list ownership
    // simply because CommonMark's lazy continuation admits it.
    const owned = ownedListEndLine(state, node, facts);
    if (!push({ from: unit.from, to: state.doc.line(owned).to, kind: 'ListItem' })) return false;
    return appendText(owned + 1, last, facts);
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
  // Fill only actual unowned physical whitespace lines. Do not split
  // blank lines inside an atomic/structural unit. A zero-width line is
  // represented by a native cursor plus explicit semantic intent.
  // The one implicit line of an entirely empty document is not source.
  const complete: SemanticBlockRange[] = [];
  let index = 0;
  for (let n = 1; n <= state.doc.lines;) {
    const line = state.doc.line(n);
    const unit = result[index];
    if (unit?.from === line.from) {
      complete.push(unit);
      index++;
      n = state.doc.lineAt(unit.to - 1).number + 1;
      continue;
    }
    if (!/^[ \t]*$/.test(line.text)) return null;
    if (state.doc.length) complete.push({ from: line.from, to: line.to, kind: 'BlankLine' });
    n++;
  }
  return index === result.length ? complete : null;
}

export function blockIndexAt(blocks: readonly SemanticBlockRange[], pos: number): number {
  // Canonical units are ordered and disjoint. Spacing, navigation and
  // pointer consumers can query them without a full linear scan.
  let low = 0, high = blocks.length - 1;
  while (low <= high) {
    const index = (low + high) >>> 1;
    const block = blocks[index]!;
    if (pos < block.from) high = index - 1;
    else if (pos > block.to) low = index + 1;
    else return index;
  }
  return -1;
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
    if (intersectsSemanticFold(state, range.from, range.to)) return null;
    if (range.empty && !blocks.some(block => block.kind === 'BlankLine' &&
        block.from === range.from && block.to === range.to)) return null;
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
