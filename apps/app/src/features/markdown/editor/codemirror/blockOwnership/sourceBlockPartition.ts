import { isListContainerNode } from '@core/vault/ingest/grammar/listNodes';
import { DIVIDER_NODE_NAMES } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { HEADING_NODE_NAMES } from '@core/vault/ingest/grammar/headingNodes';
import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { ownedListEndLine, sourceLineBoundaries, type SourceLineBoundaries } from './sourceLineBoundaries';

const ROOT_KIND_NAMES = [
  'Paragraph', ...HEADING_NODE_NAMES, 'Blockquote', 'ClutterQuote', 'FencedCode',
  'CodeBlock', ...DIVIDER_NODE_NAMES,
  'Table', 'EmojiList', 'HTMLBlock', 'LinkReference', 'ListItem',
] as const;
type ParsedRootBlockKind = typeof ROOT_KIND_NAMES[number];
export type CanonicalBlockKind = ParsedRootBlockKind | 'Embed' | 'Image' | 'BlankLine';

const ROOT_KINDS: ReadonlySet<string> = new Set(ROOT_KIND_NAMES);

/** Only recognised parser roots may enter the canonical partition.
 * Derived source kinds are emitted by physical-line ownership, not admitted here. */
export function isParsedRootBlockKind(kind: string): kind is ParsedRootBlockKind {
  return ROOT_KINDS.has(kind);
}

/**
 * Canonical source-range resolver. Root Markdown remains the sole
 * authority; these ranges are disposable reads of the current parse.
 * No view state, DOM, block IDs, mutation or second selection owner.
 */
export interface SemanticBlockRange {
  readonly from: number;
  readonly to: number;
  readonly kind: CanonicalBlockKind;
}

/** Canonical kinds that may be projected as root replacement widgets.
 * This is eligibility only: actual projection, hit and source proof stay
 * with the existing view owners. Fences retain native text geometry. */
export function isReplacementBlockKind(kind: string): kind is 'Table' | 'Embed' | 'Image' {
  return kind === 'Table' || kind === 'Embed' || kind === 'Image';
}

/** Whole-source atom eligibility for exact source admission and boundary
 * selection/removal. A fence is native text inside; actual rendered media,
 * folds and transaction admission are proven independently by callers. */
export type AtomicSourceBlockKind = 'Embed' | 'Image' | 'Table' | 'FencedCode';
export function isAtomicSourceBlockKind(kind: string): kind is AtomicSourceBlockKind {
  return kind === 'Embed' || kind === 'Image' || kind === 'Table' || kind === 'FencedCode';
}

/**
 * A source unit owns indentation/trailing spaces on its own physical
 * lines, but not the separator newline after its last line. Do not
 * expand across a sibling or guess ownership of mixed-line syntax.
 */
function wholeLines(state: EditorState, node: SyntaxNode, kind: ParsedRootBlockKind): SemanticBlockRange | null {
  if (node.from >= node.to || node.to > state.doc.length) return null;
  const first = state.doc.lineAt(node.from);
  const last = state.doc.lineAt(node.to - 1);
  if (!/^[ \t]*$/.test(state.doc.sliceString(first.from, node.from))) return null;
  if (node.to < last.to && !/^[ \t]*$/.test(state.doc.sliceString(node.to, last.to))) return null;
  if (first.from >= last.to) return null;
  return { from: first.from, to: last.to, kind };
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
    const kind = node.name;
    if (!isParsedRootBlockKind(kind)) return false;
    const unit = wholeLines(state, node, kind);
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
    if (isListContainerNode(node.name)) {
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


/** A derived role of an existing source unit, not a new block kind or
 * persisted record. Raw units stay intact for source coverage, validation
 * and migration; logical consumers use the very same unit objects. */
const TERMINAL_WRITING_LINE_KINDS: ReadonlySet<CanonicalBlockKind> = new Set(['Embed', 'Image', 'Table', 'FencedCode']);
export function requiresTerminalEditableLine(kind: CanonicalBlockKind): boolean {
  return TERMINAL_WRITING_LINE_KINDS.has(kind);
}

/** An unfinished fence owns its final line; never reserve a line inside it. */
export function openTerminalFenceFrom(state: EditorState): number | null {
  const last = syntaxTree(state).topNode.lastChild;
  return last?.name === 'FencedCode' && last.getChildren('CodeMark').length < 2
    ? last.from : null;
}

export interface SourceBoundaryRoles {
  readonly raw: readonly SemanticBlockRange[];
  /** Source units available for caret landing and physical mutation validation. */
  readonly editable: readonly SemanticBlockRange[];
  /** Semantic content operations exclude both reserved roles. */
  readonly selectable: readonly SemanticBlockRange[];
  readonly terminal: SemanticBlockRange | null;
  readonly structural: ReadonlySet<SemanticBlockRange>;
}

const boundaryRolesCache = new WeakMap<readonly SemanticBlockRange[], SourceBoundaryRoles>();

/** Beginning of the consecutive blank units immediately before index.
 * The index may address a nonblank unit or the end of the sequence. */
export function blankRunStart(units: readonly SemanticBlockRange[], index: number): number {
  while (index > 0 && units[index - 1]!.kind === 'BlankLine') index--;
  return index;
}

/** Exclusive end of the consecutive blank units beginning at index. */
export function blankRunEnd(units: readonly SemanticBlockRange[], index: number): number {
  while (index < units.length && units[index]!.kind === 'BlankLine') index++;
  return index;
}

export type StructuralSeparatorSide = 'before' | 'after';
type StructuralSeparatorRequirement = Readonly<Record<StructuralSeparatorSide, boolean> & {
  /** Some leading separators are required only after a particular source kind. */
  beforeFrom?: readonly CanonicalBlockKind[];
  /** Some grammars require separation only for a particular source spelling. */
  beforeSource?: (source: string) => boolean;
  /** Retain separation before a visible trailing writing line. */
  beforeWritingLine?: boolean;
}>;
const STRUCTURAL_SEPARATOR_REQUIREMENTS: Partial<Record<CanonicalBlockKind, StructuralSeparatorRequirement>> = {
  Table: { before: true, after: true },
  // An indented code block cannot interrupt paragraph grammar. Standalone
  // media are canonical units of that same grammar. Other independent
  // block kinds do not acquire an unnecessary leading separator.
  CodeBlock: { before: true, after: false, beforeFrom: ['Paragraph', 'Embed', 'Image'] },
  // An already parsed bare dash rule would become a Setext underline
  // against paragraph grammar without a gap. Do not reinterpret headings
  // as rules or claim the optional whitespace of other divider spellings.
  HorizontalRule: { before: true, after: false, beforeFrom: ['Paragraph', 'Embed', 'Image'],
    beforeSource: source => /^ {0,3}-{3,}[ \t]*$/.test(source) },
  Blockquote: { before: false, after: true, beforeWritingLine: true },
  ClutterQuote: { before: false, after: true, beforeWritingLine: true },
};

/** Source grammar separation, independent of visual spacing and EOF writing
 * lines. A side-less query identifies boundary-sensitive source owners. */
export function requiresStructuralSeparator(kind: CanonicalBlockKind | undefined, side?: StructuralSeparatorSide): boolean {
  const requirement = kind === undefined ? undefined : STRUCTURAL_SEPARATOR_REQUIREMENTS[kind];
  return requirement !== undefined && (side === undefined ? requirement.before || requirement.after : requirement[side]);
}

/** Reserve one separator in an interior gap. The preceding block's after
 * requirement wins when both neighbours require a separator. A trailing
 * writing gap can reserve one only if another editable line remains;
 * the caller supplies that fact, never reserve the sole EOF line. */
export function structuralSeparatorSide(beforeKind: CanonicalBlockKind | undefined,
  afterKind: CanonicalBlockKind | undefined, trailingWritingLine = false,
  afterSource?: string): StructuralSeparatorSide | null {
  if (beforeKind === undefined) return null;
  if (afterKind === undefined) return trailingWritingLine &&
    STRUCTURAL_SEPARATOR_REQUIREMENTS[beforeKind]?.beforeWritingLine ? 'after' : null;
  if (requiresStructuralSeparator(beforeKind, 'after')) return 'after';
  const requirement = STRUCTURAL_SEPARATOR_REQUIREMENTS[afterKind];
  return requirement?.before && (!requirement.beforeFrom || requirement.beforeFrom.includes(beforeKind)) &&
    (!requirement.beforeSource || (afterSource !== undefined && requirement.beforeSource(afterSource)))
    ? 'before' : null;
}

/** One deterministic separator per qualifying blank run. Use the blank
 * nearest its owner; an after requirement takes precedence. Extra blanks
 * remain editable, as does the last line of a trailing writing gap.
 * No structural role inside a protected unit. No source changes,
 * caret dependency or forced parse.
 *
 * Raw and editable views retain the physical units; selectable content
 * excludes the final writing line as well as structural separators.
 */
export function sourceBoundaryRoles(state: EditorState): SourceBoundaryRoles | null {
  const raw = semanticBlocks(state);
  if (!raw) return null;
  const cached = boundaryRolesCache.get(raw);
  if (cached) return cached;
  const structural = new Set<SemanticBlockRange>();
  for (let i = 0; i < raw.length;) {
    if (raw[i]!.kind !== 'BlankLine') {
      i++;
      continue;
    }
    const start = i;
    i = blankRunEnd(raw, i);
    const before = raw[start - 1];
    const after = raw[i];
    const side = structuralSeparatorSide(before?.kind, after?.kind, i - start > 1,
      after && state.sliceDoc(after.from, after.to));
    if (side === 'after') structural.add(raw[start]!);
    else if (side === 'before') structural.add(raw[i - 1]!);
  }
  // Reserve exactly the final blank of a trailing blank run after a
  // completed atomic block. Earlier blanks remain ordinary content.
  // Derive from source every time the canonical partition changes:
  // typing/pasting text into the final line naturally releases the role.
  const last = raw[raw.length - 1];
  const owner = raw[blankRunStart(raw, raw.length) - 1];
  const terminal = last?.kind === 'BlankLine' && owner &&
    requiresTerminalEditableLine(owner.kind) && openTerminalFenceFrom(state) === null ? last : null;
  const editable = structural.size ? raw.filter(unit => !structural.has(unit)) : raw;
  const roles: SourceBoundaryRoles = {
    raw, editable, structural, terminal,
    selectable: terminal ? editable.slice(0, -1) : editable,
  };
  boundaryRolesCache.set(raw, roles);
  return roles;
}

/** Resolve through the canonical raw source index. A zero-width blank
 * has a valid source position too, distinct from both adjacent blocks. */
export function isStructuralSeparatorAt(state: EditorState, position: number): boolean {
  const roles = sourceBoundaryRoles(state);
  if (!roles) return false;
  const unit = roles.raw[blockIndexAt(roles.raw, position)];
  return unit !== undefined && roles.structural.has(unit);
}

/** Nearest physical line edge in the requested direction, ignoring
 * structural-only gaps. Other blocks are not skipped: the caller
 * decides whether the next unit permits a caret, nested entry or
 * neutral focus. Never create a source line as part of this read. */
export function adjacentNonStructuralLineEdge(state: EditorState, position: number,
  direction: -1 | 1): number | null {
  const start = state.doc.lineAt(position).number;
  for (let n = start + direction; n >= 1 && n <= state.doc.lines; n += direction) {
    const line = state.doc.line(n);
    if (isStructuralSeparatorAt(state, line.from)) continue;
    return direction < 0 ? line.to : line.from;
  }
  return null;
}
