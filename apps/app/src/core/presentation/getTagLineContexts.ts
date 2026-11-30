import type { SyntaxNode } from '@lezer/common';
import type { Page } from '@core/vault/models';
import { tagParser } from '../vault/ingest/tag/tagParser';
import { getTagOccurrenceRanges, type SourceRange } from './getTagOccurrenceRanges';

/** One selected tag context, keyed by original source bounds, never display text.
 * Ordinary contexts remain physical lines; a recognised table cell carries
 * its original syntax node so presentation can read the original source without
 * reinterpreting a cell as a standalone Markdown document. The node is transient. */
export interface TagLineContext {
  readonly ranges: readonly SourceRange[];
  readonly lineText: string;
  readonly cell?: SyntaxNode;
}

export function groupTagLineContexts(markdown: string, tags: Page['analysis']['tags'], tagName: string): TagLineContext[] {
  const occurrences = getTagOccurrenceRanges(tags, tagName);
  if (occurrences.length === 0) return [];
  // The ingest grammar is authoritative for both Tag and TableCell.
  // A physical pipe alone is not evidence of table membership.
  const tree = markdown.includes('|') ? tagParser.parse(markdown) : undefined;
  const contexts = new Map<string, { lineText: string; ranges: SourceRange[]; cell?: SyntaxNode }>();

  for (const occurrence of occurrences) {
    const lineStart = markdown.lastIndexOf('\n', occurrence.from - 1) + 1;
    const nextNewline = markdown.indexOf('\n', occurrence.to);
    const lineEnd = nextNewline === -1 ? markdown.length : nextNewline;
    let cell: SyntaxNode | undefined;
    let node: SyntaxNode | null = tree?.resolveInner(occurrence.from, 1) ?? null;
    // Match the actual authoritative occurrence, not a repeated string.
    if (node?.name === 'Tag' && node.from === occurrence.from && node.to === occurrence.to) {
      for (node = node.parent; node; node = node.parent) {
        if (node.name === 'TableCell' &&
            (node.parent?.name === 'TableHeader' || node.parent?.name === 'TableRow') &&
            node.parent.parent?.name === 'Table') {
          cell = node;
          break;
        }
      }
    }

    const key = cell ? `cell:${cell.from}:${cell.to}` : `line:${lineStart}`;
    let context = contexts.get(key);
    if (!context) {
      context = {
        lineText: cell ? markdown.slice(cell.from, cell.to).trim() : markdown.slice(lineStart, lineEnd),
        ranges: [],
        ...(cell ? { cell } : {}),
      };
      contexts.set(key, context);
    }
    context.ranges.push(occurrence);
  }

  return [...contexts.values()];
}
