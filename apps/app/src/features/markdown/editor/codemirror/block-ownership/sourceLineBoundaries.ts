import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { isAtxHeadingNode, isSetextHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import { isQuoteNodeName } from '@core/vault/ingest/grammar/quoteNodes';
import type { ChangeDesc, ChangeSet, EditorState, Line, Text } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { isStandaloneEmbed } from './standaloneMediaSource';
import { lineOwnsListIndent } from '../list/listLineOwnership';
import { listItemMarker } from './listMarkerSource';

/** A closing ATX delimiter is not an editable text join. Keep both
 * the parsed marks and the conservative source-suffix check. */
export function hasAtxClosingDelimiter(node: SyntaxNode, source: string): boolean {
  return node.getChildren('HeaderMark').length > 1 || /[ \t]+#+[ \t]*$/.test(source);
}

/** Exact simple paired-heading text and physical source boundaries.
 * Keep the opening/closing syntax as actual grammar facts, not a
 * spelling-based guess. Multiline Setext titles remain outside this
 * bounded admission. Open ATX headings use the ordinary text path. */
export function pairedHeadingTextRange(state: EditorState, node: SyntaxNode):
  { from: number; to: number; sourceEnd: number } | null {
  const line = state.doc.lineAt(node.from);
  const sourceEnd = state.doc.lineAt(node.to - 1).to;
  const start = line.from + line.text.length - line.text.trimStart().length;
  if (node.from !== start) return null;
  const marks = node.getChildren('HeaderMark');
  if (isAtxHeadingNode(node.name)) {
    const open = marks[0], close = marks[1];
    if (marks.length !== 2 || !open || !close || open.from !== start ||
        state.doc.lineAt(close.from).number !== line.number ||
        !/^[ \t]*$/.test(state.sliceDoc(close.to, line.to))) return null;
    const from = open.to + (/^[ \t]*/.exec(state.sliceDoc(open.to, close.from))![0].length);
    const to = close.from - (/[ \t]*$/.exec(state.sliceDoc(from, close.from))![0].length);
    return from < to && to < close.from ? { from, to, sourceEnd } : null;
  }
  if (!isSetextHeadingNode(node.name) || marks.length !== 1 || line.number >= state.doc.lines) return null;
  const underline = state.doc.line(line.number + 1);
  const mark = marks[0]!;
  if (state.doc.lineAt(mark.from).number !== underline.number || sourceEnd !== underline.to ||
      !/^[ \t]*$/.test(state.sliceDoc(mark.to, underline.to))) return null;
  return start < line.to ? { from: start, to: line.to, sourceEnd } : null;
}

/** Visible title-end to complete physical heading edge for directional
 * deletion routing only. Raw marker interiors keep their native owner. */
export function pairedHeadingBoundaryAt(state: EditorState, pos: number): number | null {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (!isAtxHeadingNode(node.name) && !isSetextHeadingNode(node.name)) continue;
    const range = pairedHeadingTextRange(state, node);
    return range?.to === pos ? range.sourceEnd : null;
  }
  return null;
}

/** Source-only fact for a native single-newline deletion. Setext title
 * lines/underlines and a departing closed ATX heading retain their
 * protected physical boundary. Explicit merge admission remains with
 * the structural planner; event and selection policy stays with its
 * transaction adapter. */
function singleDeletedNewline(old: EditorState, changes: ChangeSet, next: Text): number | null {
  if (old.doc.lines !== next.lines + 1) return null;
  let count = 0, edge = -1;
  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    count++;
    if (to === from + 1 && !inserted.length && old.sliceDoc(from, to) === '\n') edge = from;
  });
  return count === 1 && edge >= 0 ? edge : null;
}

export function deletesProtectedHeadingNewline(old: EditorState, changes: ChangeSet, next: Text): boolean {
  const edge = singleDeletedNewline(old, changes, next);
  if (edge === null) return false;
  const left = old.doc.lineAt(edge), right = old.doc.lineAt(edge + 1);
  const tree = ensureSyntaxTree(old, right.to, 100);
  const headingAt = (line: Line) => {
    const start = line.from + line.text.length - line.text.trimStart().length;
    for (let node: SyntaxNode | null = tree?.resolveInner(start, 1) ?? null; node; node = node.parent) {
      if (isAtxHeadingNode(node.name) || isSetextHeadingNode(node.name)) return node;
    }
    return null;
  };
  const a = headingAt(left), b = headingAt(right);
  return !!((a && isSetextHeadingNode(a.name)) || (b && isSetextHeadingNode(b.name)) ||
    (a && isAtxHeadingNode(a.name) && hasAtxClosingDelimiter(a, left.text)));
}

/** Protect the actual opening/closing delimiter from a native join
 * requested from the code body. Raw delimiter-line editing and literal
 * body-to-body joins remain distinct. A CodeText child may omit empty
 * body rows; use the parsed CodeMark lines rather than that text span. */
export function deletesProtectedFenceBodyNewline(old: EditorState, changes: ChangeSet, next: Text): boolean {
  const edge = singleDeletedNewline(old, changes, next);
  if (edge === null) return false;
  const head = old.selection.main.head;
  if (head !== edge && head !== edge + 1) return false;
  const left = old.doc.lineAt(edge), right = old.doc.lineAt(edge + 1);
  const tree = ensureSyntaxTree(old, right.to, 100);
  if (!tree) return false;
  let protectedEdge = false;
  tree.iterate({ from: left.from, to: right.to, enter(ref) {
    if (ref.name !== 'FencedCode') return;
    const node = ref.node;
    const open = node.firstChild, close = node.lastChild;
    if (open?.name !== 'CodeMark') return false;
    const openingLine = old.doc.lineAt(open.from).number;
    const closingLine = close?.name === 'CodeMark' && close.from !== open.from
      ? old.doc.lineAt(close.from).number : null;
    if (head === right.from && openingLine === left.number &&
        node.to > right.from && closingLine !== right.number) protectedEdge = true;
    if (head === left.to && openingLine < left.number &&
        closingLine === right.number) protectedEdge = true;
    return false;
  } });
  return protectedEdge;
}

/** A collapsed native character/line deletion cannot silently destroy
 * permanently hidden completion syntax. Check old parsed occurrences
 * in affected physical lines, including a separator whose deletion
 * would deparse the token without changing its bytes. Explicit range
 * deletion, task lifecycle, semantic deletion and host sync are not
 * governed here. The existing transaction adapter owns refusal. */
export function deletesProtectedCompletionMetadata(old: EditorState, changes: ChangeSet, next: EditorState): boolean {
  let from = old.doc.length, to = 0;
  changes.iterChangedRanges((a, b) => {
    from = Math.min(from, old.doc.lineAt(a).from);
    to = Math.max(to, old.doc.lineAt(b).to);
  });
  if (from >= to || !old.sliceDoc(from, to).includes('@completed:')) return false;
  const tree = ensureSyntaxTree(old, to, 100);
  if (!tree) return true;
  const tokens: { from: number; to: number }[] = [];
  tree.iterate({ from, to, enter(node) {
    if (node.name === 'TaskCompletionMetadata') tokens.push({ from: node.from, to: node.to });
  } });
  if (!tokens.length) return false;
  const mapped = tokens.map(token => ({
    from: changes.mapPos(token.from, 1),
    to: changes.mapPos(token.to, -1),
    raw: old.sliceDoc(token.from, token.to),
  }));
  if (mapped.some(token => token.to - token.from !== token.raw.length ||
      next.sliceDoc(token.from, token.to) !== token.raw)) return true;
  const final = ensureSyntaxTree(next, Math.max(...mapped.map(token => token.to)), 100);
  if (!final) return true;
  return mapped.some(token => {
    for (let node: SyntaxNode | null = final.resolveInner(token.from, 1); node; node = node.parent) {
      if (node.name === 'TaskCompletionMetadata') return node.from !== token.from || node.to !== token.to;
    }
    return true;
  });
}

/** A later unmarked physical row of a quote's own parsed paragraph.
 * Ordinary lazy list prose and nested literal/list blocks are not quote
 * text. This is a shared source fact for indentation and presentation,
 * not a new structural scope or a raw marker heuristic. */
export function lazyQuoteTextOwner(state: EditorState, line: Line): SyntaxNode | null {
  if (!line.text.trim()) return null;
  const probe = line.from + line.text.length - line.text.trimStart().length;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(probe, 1); node; node = node.parent) {
    if (node.name === 'QuoteMark' ||
        ((node.name === 'Embed' || node.name === 'Image') && isStandaloneEmbed(state, node))) return null;
    if (node.name === 'Paragraph') {
      const parent = node.parent;
      return node.from < line.from && parent && isQuoteNodeName(parent.name) ? parent : null;
    }
    if (node.name === 'ListItem' || node.name === 'Task' || node.name === 'FencedCode' ||
        node.name === 'CodeBlock' || node.name === 'Table' || isQuoteNodeName(node.name)) return null;
  }
  return null;
}

/** Stable facts for a parsed text/list unit. Physical lines are CM6
 * document lines, never wrapped visual rows. A boundary number refers
 * to the newline AFTER that physical line. No caret, DOM or spacing
 * tokens participate. The caller must have a complete syntax tree.
 */
export interface SourceLineBoundaries {
  readonly joinedAfter: ReadonlySet<number>;
  /** Last actual structural child line, excluding ordinary prose and inline syntax. */
  readonly structuralThrough: number;
  readonly protectedSpans: readonly { name: string; from: number; to: number }[];
  readonly standaloneMedia: ReadonlyMap<number, 'Embed' | 'Image'>;
}

/** Paragraph and Task containers describe Markdown grammar, not editor
 * ownership. Their children can carry stronger constraints: multiline
 * inline syntax or nested structural nodes. Preserve spanning children
 * conservatively, including unknown
 * extension nodes, so a block operation cannot cut that construct.
 */
export function sourceLineBoundaries(state: EditorState, owner: SyntaxNode): SourceLineBoundaries {
  const joinedAfter = new Set<number>();
  const protectedSpans: { name: string; from: number; to: number }[] = [];
  const standaloneMedia = new Map<number, 'Embed' | 'Image'>();
  let structuralThrough = state.doc.lineAt(owner.from).number;

  function visit(node: SyntaxNode, prose: boolean): void {
    if (node.from >= node.to) return;
    // List containers may themselves include lazily parsed, detached
    // prose. Descend to actual protected syntax instead of marking the
    // entire nested list's parser extent as an indivisible join.
    if (node.name === 'Paragraph' || node.name === 'Task' || node.name === 'ListItem' ||
        isListContainerNode(node.name)) {
      const text = node.name === 'Paragraph' || node.name === 'Task';
      if (node.name === 'ListItem') {
        structuralThrough = Math.max(structuralThrough, state.doc.lineAt(node.from).number);
      }
      for (let child = node.firstChild; child; child = child.nextSibling) visit(child, text);
      return;
    }
    const first = state.doc.lineAt(node.from).number;
    const end = state.doc.lineAt(node.to - 1).number;
    // Actual nested structural blocks must not be flattened into a
    // prose suffix. Ordinary inline syntax is protected by its joins,
    // not by extending a list through unrelated earlier paragraphs.
    if (!prose) structuralThrough = Math.max(structuralThrough, end);
    for (let n = first; n < end; n++) joinedAfter.add(n);
    if (end > first) {
      protectedSpans.push({ name: node.name, from: node.from, to: node.to });
    }
    if ((node.name === 'Embed' || node.name === 'Image') && isStandaloneEmbed(state, node)) {
      standaloneMedia.set(first, node.name);
    }
  }

  const prose = owner.name === 'Paragraph' || owner.name === 'Task';
  for (let child = owner.firstChild; child; child = child.nextSibling) visit(child, prose);
  return { joinedAfter, structuralThrough, protectedSpans, standaloneMedia };
}

/** Compare existing text joins using the same facts as the canonical
 * partition. A surviving paragraph name is insufficient if a multiline
 * token disappeared. Literal-code dedent can still
 * expose new inline syntax. */
export function preservesProtectedTextJoins(before: EditorState, after: EditorState, mapping: ChangeDesc): boolean {
  const collect = (state: EditorState) => {
    const spans: SourceLineBoundaries['protectedSpans'][number][] = [];
    const boundaries = new Set<number>();
    syntaxTree(state).iterate({ enter(node) {
      if (node.name === 'FencedCode' || node.name === 'CodeBlock' || node.name === 'Table') return false;
      if (node.name !== 'Paragraph' && node.name !== 'Task') return;
      const facts = sourceLineBoundaries(state, node.node);
      spans.push(...facts.protectedSpans);
      for (const line of facts.joinedAfter) boundaries.add(line);
      return false;
    } });
    return { spans, boundaries };
  };
  const original = collect(before), actual = collect(after);
  const keys = new Set(actual.spans.map(span => span.name + ':' + span.from + ':' + span.to));
  for (const span of original.spans) {
    const key = span.name + ':' + mapping.mapPos(span.from, 1) + ':' + mapping.mapPos(span.to, -1);
    if (!keys.has(key)) return false;
  }
  for (const n of original.boundaries) {
    const first = after.doc.lineAt(mapping.mapPos(before.doc.line(n).to, -1));
    const second = after.doc.lineAt(mapping.mapPos(before.doc.line(n + 1).to, -1));
    if (second.number !== first.number + 1 || !actual.boundaries.has(first.number)) return false;
  }
  return true;
}

// Spacing queries this endpoint for multiple physical lines of the
// same item. Cache by published tree and immutable source, never caret
// or view state. Nested items retain their own exact source keys.
const listEndpointCache = new WeakMap<ReturnType<typeof syntaxTree>, {
  doc: EditorState['doc']; endpoints: Map<string, number>;
}>();

/** Shared structural endpoint for selection, editing and spacing.
 * The parsed item bounds the scan. A detached prose line ends
 * ownership of the ordinary text suffix: subsequent indented prose
 * alone cannot reclaim it. Preserve actual later structural children
 * and protected cross-line joins instead of flattening parsed syntax. */
export function ownedListEndLine(state: EditorState, item: SyntaxNode,
  facts?: SourceLineBoundaries): number {
  const tree = syntaxTree(state);
  let cached = listEndpointCache.get(tree);
  if (!cached || cached.doc !== state.doc) {
    cached = { doc: state.doc, endpoints: new Map() };
    listEndpointCache.set(tree, cached);
  }
  const key = item.from + ':' + item.to;
  const previous = cached.endpoints.get(key);
  if (previous !== undefined) return previous;
  const last = state.doc.lineAt(item.to - 1).number;
  const boundaries = facts ?? sourceLineBoundaries(state, item);
  let owned = state.doc.lineAt(item.from).number;
  for (let n = owned + 1; n <= last; n++) {
    const line = state.doc.line(n);
    if (n <= boundaries.structuralThrough || boundaries.joinedAfter.has(n - 1)) {
      owned = n;
      continue;
    }
    // Blank lines bridge a genuine continuation but do not by
    // themselves extend the owned endpoint.
    if (!line.text.trim()) continue;
    if (!lineOwnsListIndent(state, item, line)) break;
    owned = n;
  }
  cached.endpoints.set(key, owned);
  return owned;
}

/** Actual continuation owner, not merely CommonMark's lazy ancestry.
 * A line must belong to the shared contiguous endpoint as well as
 * reach its content column. Detached prose cannot regain list
 * ownership by indentation alone. */
export function genuineListOwner(state: EditorState, line: Line, owner: SyntaxNode): SyntaxNode | null {
  for (let node: SyntaxNode | null = owner; node; node = node.parent) {
    if (node.name !== 'ListItem' || !lineOwnsListIndent(state, node, line) ||
        line.number > ownedListEndLine(state, node)) continue;
    return node;
  }
  return null;
}

export function genuineListParent(state: EditorState, line: Line, owner: SyntaxNode): Line | null {
  const item = genuineListOwner(state, line, owner);
  const marker = item && listItemMarker(item);
  return marker ? state.doc.lineAt(marker.from) : null;
}

/** Source extent of this exact parsed item, including its genuine
 * descendants and protected joins, but not its detached lazy suffix.
 * Nested item extents can overlap their ancestors: this is a scope
 * query, not an alternative physical partition or selection model.
 * The caller supplies an actual ListItem from the current parse. */
export function ownedListSourceRange(state: EditorState, item: SyntaxNode,
  facts?: SourceLineBoundaries): { from: number; to: number } {
  return {
    from: state.doc.lineAt(item.from).from,
    to: state.doc.line(ownedListEndLine(state, item, facts)).to,
  };
}
