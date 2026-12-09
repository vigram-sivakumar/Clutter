import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';

import { isQuoteNodeName, QUOTE_NODE_NAMES } from '@core/vault/ingest/grammar/quoteNodes';
import {
  firstNonWhitespaceOffset,
  isIndentedPastColumn,
  resolveLineIndentContext,
} from '../indent/markdownIndentContext';
import { isPendingBreak } from './hardBreakMarkerDecoration';
import { parsedHardBreakEndingLine } from '../blockOwnership/parsedHardBreak';
import { ownedListEndLine } from '../blockOwnership/sourceLineBoundaries';
import { blockIndexAt, semanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { isPresentedQuoteNode } from './quotePresentation';

/**
 * The one source of truth for every separator height (px) — the vertical gap between two blocks.
 * `resolveBoundaryHeight`'s rules and the `SeparatorHeight` type both read from here, so changing a
 * number changes every rule that uses it. Edit the values, never the rules, to retune spacing.
 */
export const SEPARATOR = {
  /** Ordinary spacing between independent blocks and on list dedent. */
  normal: 12,
  /** Inside a List / Blockquote and between adjacent list marker families. */
  tight: 6,
  /** After smaller document-level headings. */
  compact: 8,
  /** Inside an atomic block or across an explicit hard break. */
  none: 0,
  /** Above and below a document-level horizontal rule (every rule variant, labeled or not). */
  horizontalRule: 24,
  /** Owed above a heading's first line, by level (Setext 1/2 share h1/h2). */
  heading: { h1: 40, h2: 36, h3: 28, h4: 20, h5: 20, h6: 20 },
} as const;

/** Every height the system can produce — derived from {@link SEPARATOR}, never listed by hand. */
export type SeparatorHeight =
  | typeof SEPARATOR.normal
  | typeof SEPARATOR.tight
  | typeof SEPARATOR.compact
  | typeof SEPARATOR.none
  | typeof SEPARATOR.horizontalRule
  | (typeof SEPARATOR.heading)[keyof typeof SEPARATOR.heading];

/**
 * Node names that group their own content tightly (6px) rather than at
 * normal document-level spacing (12px).
 */
const LIST_NODE_NAMES = new Set(['BulletList', 'OrderedList', 'EmojiList']);
const GROUPING_NODE_NAMES = new Set([...LIST_NODE_NAMES, ...QUOTE_NODE_NAMES]);

/**
 * Node names whose own interior gets zero spacing from this system —
 * the construct's own rendering owns its internals completely. Both
 * `Table`, `FencedCode` and `CodeBlock` (indented code) are safe to include uniformly here: unlike an
 * earlier padding-class-based version of this system, block *widgets*
 * never touch a `.cm-line`'s own CSS properties, so there is no
 * collision with `FencedCode`'s existing `--first`/`--last` card-inset
 * padding (`fencedCodeBlockLineDecoration.ts`) — confirmed directly by
 * live-rendering comparison before this system was built this way. That
 * collision was the reason an earlier version had to special-case
 * `FencedCode`'s entry boundary; no such special-casing is needed here.
 */
const ATOMIC_NODE_NAMES = new Set(['Table', 'FencedCode', 'CodeBlock']);

/**
 * The separator height owed *above* a heading's own first physical line,
 * keyed by the exact Lezer node name — verified directly against
 * `@lezer/markdown` (not guessed) via this codebase's own existing
 * consumers of these same node names: `headingMarkerDecoration.ts` (ATX's
 * `HeaderMark` marker-hiding) and `markdownIndentContext.ts` (Tab/Shift-Tab's
 * `heading` line kind) both already enumerate exactly these eight names —
 * `ATXHeading1`–`ATXHeading6` for `#`–`######`, and `SetextHeading1`/
 * `SetextHeading2` for the `===`/`---`-underlined form. Setext headings
 * are genuine heading participants here for the same reason
 * `headingMarkerDecoration.ts` already treats them as first-class
 * headings (see that file's own doc comment): the editor already renders
 * and engages them identically to ATX, so excluding them from this rule
 * would be an inconsistency, not a simplification. Levels 4–6 share one
 * height (20) per the product requirement — there is no level 7+ in
 * CommonMark, so this map is exhaustive.
 */
const HEADING_ENTRY_HEIGHT_BY_NODE_NAME: ReadonlyMap<string, SeparatorHeight> =
  new Map([
    ['ATXHeading1', SEPARATOR.heading.h1],
    ['SetextHeading1', SEPARATOR.heading.h1],
    ['ATXHeading2', SEPARATOR.heading.h2],
    ['SetextHeading2', SEPARATOR.heading.h2],
    ['ATXHeading3', SEPARATOR.heading.h3],
    ['ATXHeading4', SEPARATOR.heading.h4],
    ['ATXHeading5', SEPARATOR.heading.h5],
    ['ATXHeading6', SEPARATOR.heading.h6],
  ]);

/** The document position used to resolve a physical line's own owning syntax nodes — its first non-whitespace character, so leading indentation never resolves into the wrong nesting level. */
export function lineProbePos(state: EditorState, lineNumber: number): number {
  const line = state.doc.line(lineNumber);
  return line.from + firstNonWhitespaceOffset(line.text);
}

/**
 * `pos`'s own chain of grouping/atomic ancestors, innermost first. Only
 * `GROUPING_NODE_NAMES`/`ATOMIC_NODE_NAMES` nodes are collected — every
 * other node (`Paragraph`, `ListItem`, headings, etc.) is transparent to
 * *this particular* chain-comparison mechanism; heading hierarchy is a
 * separate, later check ({@link headingEntryHeight}, consulted directly
 * by {@link resolveBoundaryHeight} on its *own* ancestor walk of `pos`
 * alone — headings never need the two-sided "nearest common ancestor"
 * comparison this chain exists for, since a heading's own height never
 * depends on what `prevPos` was, only on whether `pos` is entering one).
 */
function scopeChain(state: EditorState, pos: number): SyntaxNode[] {
  const chain: SyntaxNode[] = [];
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  for (; node; node = node.parent) {
    if (
      (GROUPING_NODE_NAMES.has(node.name) &&
        (!isQuoteNodeName(node.name) || isPresentedQuoteNode(state, node))) ||
      ATOMIC_NODE_NAMES.has(node.name)
    ) {
      chain.push(node);
    }
  }
  return chain;
}

function sameNode(a: SyntaxNode, b: SyntaxNode): boolean {
  return a.name === b.name && a.from === b.from && a.to === b.to;
}

/**
 * Whether `pos`'s own physical line carries `ancestorNode`'s *own* marker
 * syntax directly — a `>` for a `Blockquote`, or this exact line's own
 * `ListMark` for a `BulletList`/`OrderedList` (reusing
 * `resolveLineIndentContext`'s existing `'list'` line-kind, which is
 * already scoped to precisely the marker's own physical line — see that
 * function's own Phase 3 fold-service usage for the same distinction).
 * Deliberately imprecise about *which* list/quote in a chain of nested
 * ones a marker line belongs to (any list ancestor in `pos`'s chain
 * passed here is accepted) — harmless, since a marker line is by
 * definition genuinely part of whichever grouping construct actually
 * contains it structurally.
 */
function isOwnMarkerLine(
  state: EditorState,
  pos: number,
  ancestorNode: SyntaxNode
): boolean {
  const line = state.doc.lineAt(pos);
  if (isQuoteNodeName(ancestorNode.name)) {
    // Either marker: a quote line may carry its own `>` or `" ` (and a nested quote can be the other kind).
    const text = line.text.trimStart();
    return text.startsWith('>') || text.startsWith('" ');
  }
  return resolveLineIndentContext(state, line).kind === 'list';
}

/**
 * Whether `pos`'s line is *genuinely* part of `ancestorNode`'s own visual
 * grouping, as opposed to merely sharing that node in the raw parse tree
 * because of CommonMark's lazy-continuation rule — a plain, non-indented,
 * non-blank-line-separated line immediately following a list item
 * structurally nests inside that item's own paragraph even though it
 * reads as unrelated top-level content (see this file's own module-level
 * rationale, and `indentedParagraphFoldService.ts`'s doc comments, for the
 * same CommonMark quirk encountered independently there).
 *
 * Three ways a line counts as genuinely grouped:
 * 1. It's blank — required so a *loose* list's own internal blank lines
 *    (zero indentation, no marker) stay grouped at 6px, exactly as the
 *    existing loose-list test already asserts; a blank line can never be
 *    the lazy-continuation case this function exists to reject, since
 *    lazy continuation requires actual text.
 * 2. It's the ancestor's own marker line ({@link isOwnMarkerLine}) —
 *    **and** the physical line immediately before it (`prevPos`'s line)
 *    is itself either blank or *also* one of the ancestor's own marker
 *    lines. Without this second condition, a marker line always reported
 *    "genuinely grouped" regardless of what came before it — correct when
 *    the previous line is plain list/quote structure (a sibling item, a
 *    nested list's own last marker line), but wrong when the previous
 *    line is itself only reachable via the lazy-continuation quirk (a
 *    list item's *own* extra, non-list/quote block content: a
 *    continuation paragraph, an embedded note, a heading, fenced code —
 *    anything that isn't itself `BulletList`/`OrderedList`/`Blockquote`
 *    structure). That extra content is still the item's own genuine body
 *    (rule 3 below correctly keeps *it* at 6px, grouped with the item it
 *    belongs to) — but it is not itself list/quote *flow*, so a marker
 *    line reached only by stepping off of it is exiting that flow, not
 *    continuing it, and must not inherit rule 2's "always grouped"
 *    verdict. This is what makes `- [ ] Task\n    ![[Note]]\n- [ ] Next`
 *    resolve the embed→"Next" boundary to normal (12px) spacing while a
 *    nested list's own dedent (`- Parent\n  - Nested\n- Parent 2`, where
 *    the line before "Parent 2" *is* itself a marker line) correctly
 *    stays at 6px — one rule, not a construct-specific special case.
 * 3. Body content lies within its actual list item's protected source
 *    endpoint. Quotes keep their existing presentation-specific rule.
 */
function isGenuinelyGrouped(
  state: EditorState,
  prevPos: number,
  pos: number,
  ancestorNode: SyntaxNode
): boolean {
  const line = state.doc.lineAt(pos);
  if (line.text.trim() === '') {
    return true;
  }
  if (isOwnMarkerLine(state, pos, ancestorNode)) {
    const prevLine = state.doc.lineAt(prevPos);
    return (
      prevLine.text.trim() === '' ||
      isOwnMarkerLine(state, prevPos, ancestorNode)
    );
  }
  if (LIST_NODE_NAMES.has(ancestorNode.name)) {
    // Find the item belonging to this exact list, not simply the
    // innermost item (which may be nested). The shared protected
    // endpoint excludes a lazy suffix even when partly indented.
    for (let item: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1); item; item = item.parent) {
      if (item.name === 'ListItem' && item.parent && sameNode(item.parent, ancestorNode)) {
        return line.number <= ownedListEndLine(state, item);
      }
    }
    return false;
  }
  // Quote spacing is intentionally presentation-specific, including
  // explicit quote markers and nested quote flow.
  const ancestorColumn =
    ancestorNode.from - state.doc.lineAt(ancestorNode.from).from;
  return isIndentedPastColumn(line, ancestorColumn);
}

/** Parsed paragraph/task containing the end of a line, or null. */
function paragraphEndingLine(
  state: EditorState,
  line: { from: number; to: number }
): SyntaxNode | null {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(line.to, -1);
    node;
    node = node.parent
  ) {
    if (node.name === 'Paragraph' || node.name === 'Task') {
      return node;
    }
  }
  return null;
}

/**
 * Whether the line holding `prevPos` ends in a Markdown hard break (a `HardBreak` node — the
 * backslash form Shift+Enter writes, or two trailing spaces) and the line holding `pos` is the next
 * line of that same `Paragraph`. The tree decides, so a literal backslash the parser does not treat as
 * a break (end of block, inside inline code, escaped) never qualifies, and neither does a different
 * paragraph or a blank line. A same-line boundary (an inline image) is not a line break at all.
 */
function continuesAcrossHardBreak(
  state: EditorState,
  prevPos: number,
  pos: number
): boolean {
  const prevLine = state.doc.lineAt(prevPos);
  const line = state.doc.lineAt(pos);
  if (line.number !== prevLine.number + 1) {
    return false;
  }
  // Right after Shift+Enter the new line is still empty, so the parser ends the paragraph at the backslash
  // and finds no `HardBreak` yet; the break is already the user's intent (the marker is hidden the same way),
  // so the line must not start with a paragraph gap that the first typed character would then remove.
  if (isPendingBreak(state, prevLine.from, prevLine.to)) {
    return true;
  }
  const paragraph = paragraphEndingLine(state, prevLine);
  const next = paragraphEndingLine(state, line);
  if (!paragraph || !next || !sameNode(paragraph, next)) {
    return false;
  }
  return parsedHardBreakEndingLine(state, prevLine) !== null;
}

/**
 * Shared visual family for bullet, task, ordered and emoji lists. Only real
 * marker lines or blank lines participate across distinct list instances.
 * Body content (including an embed) and lazy continuations must not
 * bridge to another list. Same-instance grouping is resolved separately.
 */
function listFamilyMembership(state: EditorState, pos: number): SyntaxNode | null {
  const node = syntaxTree(state).resolveInner(pos, 1);
  const blank = state.doc.lineAt(pos).text.trim() === '';
  for (let ancestor: SyntaxNode | null = node; ancestor; ancestor = ancestor.parent) {
    if (LIST_NODE_NAMES.has(ancestor.name)) {
      return (blank || isOwnMarkerLine(state, pos, ancestor)) &&
        isGenuinelyGrouped(state, pos, pos, ancestor) ? ancestor : null;
    }
  }
  if (!blank) return null;
  const before = node.childBefore(pos);
  const after = node.childAfter(pos);
  return before && after && LIST_NODE_NAMES.has(before.name) &&
    LIST_NODE_NAMES.has(after.name) ? before : null;
}

/** A real marker-to-marker exit from a deeper list nesting level. Use
 * parser ancestry, not raw indentation (which also includes quote syntax,
 * continuation alignment and marker widths). Blank boundaries retain their
 * existing grouping, and leaving a list for quote/prose is not a list dedent. */
function listDedent(
  state: EditorState,
  prevPos: number,
  pos: number,
  prevChain: readonly SyntaxNode[],
  chain: readonly SyntaxNode[]
): boolean {
  const previousLists = prevChain.filter(node => LIST_NODE_NAMES.has(node.name));
  const nextLists = chain.filter(node => LIST_NODE_NAMES.has(node.name));
  const previous = previousLists[0];
  const next = nextLists[0];
  return previous !== undefined && next !== undefined &&
    previousLists.length > nextLists.length &&
    state.doc.lineAt(prevPos).number !== state.doc.lineAt(pos).number &&
    isOwnMarkerLine(state, prevPos, previous) &&
    isOwnMarkerLine(state, pos, next);
}

/**
 * The heading-specific height owed for a boundary whose *later* side
 * (`pos`) lands on a heading's own first physical line — i.e. the
 * boundary is genuinely the "entering a heading" transition the product
 * requirement describes ("the separator above a heading"), not merely
 * some other position that happens to resolve inside a heading node.
 *
 * That first-line check is what keeps a Setext heading's own internal
 * boundary (its text line → its `===`/`---` underline line, both part of
 * the *same* `SetextHeading1`/`SetextHeading2` node) from re-triggering
 * this rule a second time: `pos` for that boundary is the underline
 * line, whose `state.doc.lineAt(pos).from` differs from the heading
 * node's own `state.doc.lineAt(node.from).from` (its first line), so this
 * returns `null` and the boundary falls through to the caller's default
 * (12) — exactly the existing, unchanged behavior for that transition.
 *
 * Walks `pos`'s ancestor chain outward (innermost first) rather than
 * only checking the immediate resolved node, mirroring {@link scopeChain}'s
 * own walk — `pos` typically resolves to a heading's inline content or
 * its `HeaderMark`, never the heading node itself directly.
 */
function headingEntryHeight(
  state: EditorState,
  pos: number
): SeparatorHeight | null {
  const posLineFrom = state.doc.lineAt(pos).from;
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  for (; node; node = node.parent) {
    const height = HEADING_ENTRY_HEIGHT_BY_NODE_NAME.get(node.name);
    if (height !== undefined) {
      return state.doc.lineAt(node.from).from === posLineFrom ? height : null;
    }
  }
  return null;
}

/**
 * Every horizontal-rule node: native `---`/`***`/`___` plus Clutter's wavy, double, dotted and labeled
 * variants (see `hr/horizontalRuleDecoration.ts`).
 */
const HORIZONTAL_RULE_NODE_NAMES: ReadonlySet<string> = new Set([
  'HorizontalRule',
  'WavyHorizontalRule',
  'DoubleHorizontalRule',
  'DottedHorizontalRule',
  'LabeledHorizontalRule',
]);

/**
 * Whether `pos` is on a document-level horizontal rule (a direct child of the document, so a rule inside a
 * list or quote keeps that construct's own grouping height).
 */
function isOnHorizontalRule(state: EditorState, pos: number): boolean {
  const node = syntaxTree(state).resolveInner(pos, 1);
  return (
    HORIZONTAL_RULE_NODE_NAMES.has(node.name) &&
    node.parent?.name === 'Document' &&
    state.doc.lineAt(node.from).from === state.doc.lineAt(pos).from
  );
}

/**
 * The height owed when *either* side of the boundary is a horizontal rule — the separator immediately above
 * and the one immediately below it. A heading entered right after a rule keeps the larger of the two.
 */
function horizontalRuleHeight(
  state: EditorState,
  prevPos: number,
  pos: number
): SeparatorHeight | null {
  if (!isOnHorizontalRule(state, prevPos) && !isOnHorizontalRule(state, pos)) {
    return null;
  }
  return Math.max(
    SEPARATOR.horizontalRule,
    headingEntryHeight(state, pos) ?? 0
  ) as SeparatorHeight;
}

/** Smaller document-level headings have a compact exit. An entered
 * heading or horizontal rule takes precedence, and grouped or atomic
 * interiors retain their existing spacing. */
function headingExitHeight(state: EditorState, prevPos: number, pos: number): SeparatorHeight {
  const previousLine = state.doc.lineAt(prevPos);
  if (previousLine.number === state.doc.lineAt(pos).number) return SEPARATOR.normal;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(prevPos, 1); node; node = node.parent) {
    if (node.name === 'ATXHeading4' || node.name === 'ATXHeading5' || node.name === 'ATXHeading6') {
      if (node.parent?.name === 'Document' && previousLine.number === state.doc.lineAt(node.to).number) {
        return SEPARATOR.compact;
      }
    }
  }
  return SEPARATOR.normal;
}

/** Protected multiline prose is one visual text block, not two
 * independently spaced paragraphs. Only a physical-line boundary can
 * qualify; same-line media keeps its own presentation policy. A partial
 * parse never forces parsing or invents ownership during layout. */
function continuesCanonicalProse(state: EditorState, prevPos: number, pos: number): boolean {
  const previous = state.doc.lineAt(prevPos);
  const next = state.doc.lineAt(pos);
  if (next.number !== previous.number + 1) return false;
  const blocks = semanticBlocks(state);
  if (!blocks) return false;
  const index = blockIndexAt(blocks, previous.from);
  const block = blocks[index];
  return block?.kind === 'Paragraph' && next.to <= block.to;
}

/**
 * Shared resolver for physical-line and inline media boundaries.
 * Precedence: hard break or protected prose interior; shared atomic scope; genuine shared grouping
 * (including marker-to-marker dedent); document-level rule; adjacent
 * list family where no shared scope has declined; heading entry; compact
 * heading exit; normal. Keep the physical-line and blank-line model,
 * lazy-continuation rejection and nested quote/atomic ownership intact.
 */
export function resolveBoundaryHeight(
  state: EditorState,
  prevPos: number,
  pos: number
): SeparatorHeight {
  // Explicit/pending hard breaks and protected multiline prose continue
  // the same text block. They take precedence over list/quote grouping.
  // Independent physical prose lines still get ordinary spacing.
  if (continuesAcrossHardBreak(state, prevPos, pos) ||
      continuesCanonicalProse(state, prevPos, pos)) {
    return SEPARATOR.none;
  }

  const prevChain = scopeChain(state, prevPos);
  const chain = scopeChain(state, pos);

  // A shared scope that rejects lazy continuation must not be rescued
  // by the cross-instance list-family rule. Only use that rule when no
  // common grouping or atomic ancestor exists.
  let sharedAncestorFound = false;

  for (const node of chain) {
    if (prevChain.some((candidate) => sameNode(candidate, node))) {
      sharedAncestorFound = true;
      if (ATOMIC_NODE_NAMES.has(node.name)) {
        return SEPARATOR.none;
      }
      if (isGenuinelyGrouped(state, prevPos, pos, node)) {
        return listDedent(state, prevPos, pos, prevChain, chain)
          ? SEPARATOR.normal : SEPARATOR.tight;
      }
      // Shares this ancestor only via CommonMark's lazy-continuation quirk
      // (see isGenuinelyGrouped's own doc comment) — not a genuine grouping
      // relationship, so keep searching outward for a different shared
      // ancestor rather than granting 6px here.
    }
  }

  const ruleHeight = sharedAncestorFound
    ? null
    : horizontalRuleHeight(state, prevPos, pos);
  if (ruleHeight !== null) {
    return ruleHeight;
  }

  if (!sharedAncestorFound &&
      listFamilyMembership(state, prevPos) && listFamilyMembership(state, pos)) {
    return listDedent(state, prevPos, pos, prevChain, chain)
      ? SEPARATOR.normal : SEPARATOR.tight;
  }

  const headingHeight = headingEntryHeight(state, pos);
  if (headingHeight !== null) {
    return headingHeight;
  }

  return headingExitHeight(state, prevPos, pos);
}
