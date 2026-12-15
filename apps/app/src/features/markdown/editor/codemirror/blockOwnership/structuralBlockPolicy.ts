import { DIVIDER_NODE_NAMES, isDividerNode } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { HEADING_NODE_NAMES, isAtxHeadingNode } from '@core/vault/ingest/grammar/headingNodes';
import { isFlushLeftListMarkerLine } from '@core/vault/ingest/grammar/listMarkerParagraphInterrupt';

export type StructuralSeparatorSide = 'before' | 'after';
type StructuralSeparatorRequirement = Readonly<{
  before: boolean;
  /** Potential trailing requirement against the actual following owner and raw source. */
  after: boolean | ((following: string, source?: string) => boolean);
  /** Some leading separators are required only after a particular source kind. */
  beforeFrom?: readonly string[];
  /** Some grammars require separation only for a particular source spelling. */
  beforeSource?: (source: string) => boolean;
}>;

export interface StructuralBlockDefinition {
  readonly source: 'root' | 'derived';
  readonly atomic?: boolean;
  readonly replacement?: boolean;
  readonly terminalWritingLine?: boolean;
  /** Eligibility for affected-source prefix cleanup; actual root ownership
   * and unchanged grammar must still be proved. Never a Tab permission. */
  readonly rootPrefix?: 'block' | 'outer-pipe';
  /** Direct physical-line Tab/Shift-Tab eligibility, independent of
   * carrying a complete owned subtree or normalizing incoming source. */
  readonly directIndent?: 'line' | 'fence-body';
  /** May be the preceding source owner of a document-level Tab step.
   * Independent of direct editability; grammar and scope admission still
   * decide whether the proposed target can retain its actual identity. */
  readonly indentDestination?: true;
  readonly separator?: StructuralSeparatorRequirement;
  /** Independent text-join eligibility in either direction. Absence
   * protects the external source boundary, not literal internal editing. */
  readonly textMerge?: true;
}

const root = { source: 'root' } as const;
const lineRoot = { ...root, directIndent: 'line' } as const;
const derived = { source: 'derived' } as const;
const flushRoot = { ...root, rootPrefix: 'block' } as const;

// An actual native rule made of contiguous dashes can compete with
// Setext heading syntax. Share its spelling across both directions.
const isContiguousDashRule = (source: string) => /^ {0,3}-{3,}[ \t]*$/.test(source);

/** Preserve the exact shared grammar names in the type, without copying
 * their lists or accepting arbitrary parser nodes. */
function ordinaryRoots<K extends string, D extends StructuralBlockDefinition>(
  names: readonly K[], definition: D): Readonly<Record<K, D>> {
  return Object.fromEntries(names.map(name => [name, definition])) as Record<K, D>;
}

/** One static definition per canonical block kind. Omitted capabilities
 * are false. Root admission, atomic source eligibility, replacement
 * geometry and the terminal writing destination are independent facts.
 * These are eligibility declarations, not evidence that a widget is
 * rendered or that a particular transaction is valid. */
export const BLOCK_DEFINITIONS = {
  ...ordinaryRoots(['HTMLBlock', 'LinkReference'] as const, root),
  Paragraph: { ...lineRoot, textMerge: true, indentDestination: true },
  ...ordinaryRoots(HEADING_NODE_NAMES, { ...flushRoot, textMerge: true, indentDestination: true } as const),
  ...ordinaryRoots(DIVIDER_NODE_NAMES, flushRoot),
  ListItem: { ...lineRoot, textMerge: true, indentDestination: true },
  Blockquote: { ...lineRoot, separator: { before: false,
    // Custom rules and unambiguous native thematic breaks interrupt a
    // leaf. Retain contiguous-dash/Setext and unknown-spelling protection.
    after: (following, source) => !isAtxHeadingNode(following) && following !== 'FencedCode' &&
      !(isDividerNode(following) && (following !== 'HorizontalRule' ||
        (source !== undefined && !isContiguousDashRule(source.replace(/^[ \t]+/, ''))))) &&
      // The installed list interruption extension matches physical flush-left
      // markers only. Do not infer that indented/nested markers behave alike.
      !(following === 'ListItem' && source !== undefined &&
        isFlushLeftListMarkerLine(source.split('\n', 1)[0]!)) },
    textMerge: true, indentDestination: true },
  FencedCode: { ...root, directIndent: 'fence-body', atomic: true, terminalWritingLine: true },
  Table: { ...root, rootPrefix: 'outer-pipe', atomic: true, replacement: true, terminalWritingLine: true,
    separator: { before: true, after: true } },
  // Indented code cannot interrupt paragraph grammar, including
  // standalone media that are parsed within that grammar.
  CodeBlock: { ...lineRoot, separator: { before: true, after: false,
    beforeFrom: ['Paragraph', 'Embed', 'Image'] } },
  // A parsed contiguous-dash rule needs separation from paragraph
  // grammar to remain a rule, rather than a Setext heading.
  HorizontalRule: { ...flushRoot, separator: { before: true, after: false,
    beforeFrom: ['Paragraph', 'Embed', 'Image'],
    beforeSource: isContiguousDashRule } },
  Embed: { ...derived, rootPrefix: 'block', atomic: true, replacement: true, terminalWritingLine: true },
  Image: { ...derived, rootPrefix: 'block', atomic: true, replacement: true, terminalWritingLine: true },
  BlankLine: { ...derived, directIndent: 'line' },
} as const satisfies Readonly<Record<string, StructuralBlockDefinition>>;

export type CanonicalBlockKind = keyof typeof BLOCK_DEFINITIONS;
type KindsWith<Property extends keyof StructuralBlockDefinition, Value> = {
  [Kind in CanonicalBlockKind]: (typeof BLOCK_DEFINITIONS)[Kind] extends
    Readonly<Record<Property, Value>> ? Kind : never;
}[CanonicalBlockKind];

export type ParsedRootBlockKind = KindsWith<'source', 'root'>;
export type AtomicSourceBlockKind = KindsWith<'atomic', true>;
export type ReplacementBlockKind = KindsWith<'replacement', true>;

