import { DIVIDER_NODE_NAMES } from '@core/vault/ingest/grammar/dividerLabelMatch';
import { HEADING_NODE_NAMES } from '@core/vault/ingest/grammar/headingNodes';

/** Static structural declarations. A supported root grammar kind is
 * admitted here; its optional boundary requirements are declared below.
 * No runtime registration, parser, source mutation or view state. */
export const ROOT_KIND_NAMES = [
  'Paragraph', ...HEADING_NODE_NAMES, 'Blockquote', 'ClutterQuote', 'FencedCode',
  'CodeBlock', ...DIVIDER_NODE_NAMES,
  'Table', 'EmojiList', 'HTMLBlock', 'LinkReference', 'ListItem',
] as const;
export type ParsedRootBlockKind = typeof ROOT_KIND_NAMES[number];
export type CanonicalBlockKind = ParsedRootBlockKind | 'Embed' | 'Image' | 'BlankLine';

export type StructuralSeparatorSide = 'before' | 'after';
type StructuralSeparatorRequirement = Readonly<Record<StructuralSeparatorSide, boolean> & {
  /** Some leading separators are required only after a particular source kind. */
  beforeFrom?: readonly CanonicalBlockKind[];
  /** Some grammars require separation only for a particular source spelling. */
  beforeSource?: (source: string) => boolean;
  /** Retain separation before a visible trailing writing line. */
  beforeWritingLine?: boolean;
}>;
export const STRUCTURAL_SEPARATOR_REQUIREMENTS: Partial<Record<CanonicalBlockKind, StructuralSeparatorRequirement>> = {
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

