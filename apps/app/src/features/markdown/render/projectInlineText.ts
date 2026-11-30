import { logicalCellText, projectTableCellSource } from '@core/vault/ingest/grammar/tableCellSourceProjection';
import type { TagLineContext } from '@core/presentation/getTagLineContexts';
import { tokenizeInline, type InlineSpan } from './inlineSpan';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import type { CompactBlockSelection } from '@core/presentation/selectCompactBlock';
import { trimEdgeWhitespace, compactBlockSpans } from './blocks/selectedBlockSpans';
import { readDateLabel, readEmbedLabel, readTagLabel, readWikiLinkLabel, type InlineLabelResolvers } from './inlineLabels';

/** Pure string projection of already selected semantic content. No
 * document selection, DOM, source mutation or activation. */
export function projectInlineText(spans: readonly InlineSpan[], resolvers: InlineLabelResolvers = {}, readSourceText: (value: string) => string = value => value): string {
  function label(span: InlineSpan): string {
    if ('children' in span) return span.children.map(label).join('');
    switch (span.kind) {
      case 'text':
      case 'code': return readSourceText(span.value);
      case 'wikilink': return readWikiLinkLabel(span.path, span.alias, resolvers.resolveWikiLink).displayLabel;
      case 'tag': return '#' + readTagLabel(span.name, resolvers.resolveTag).displayLabel;
      case 'date': return '@' + readDateLabel(span.isoDate, span.time).label;
      case 'link': return readSourceText(span.label);
      case 'image': return readSourceText(span.alt);
      case 'embed': return readEmbedLabel(span.path, resolvers.resolveEmbed);
    }
  }
  return spans.map(label).join('').replace(/\s+/g, ' ').trim();
}

/** Selected line/task text, not a document-summary selector. */
export function projectSelectedText(text: string, resolvers: InlineLabelResolvers = {}): string {
  return projectInlineText(trimEdgeWhitespace(tokenizeInline(sharedMarkdownParser.parse(text).topNode, text)), resolvers);
}

/** Read cells in the exact full-source syntax context. */
export function projectTagContext(context: TagLineContext, markdown: string, resolvers: InlineLabelResolvers = {}): string {
  if (!context.cell) return projectSelectedText(context.lineText, resolvers);
  const raw = markdown.slice(context.cell.from, context.cell.to);
  const decode = projectTableCellSource(raw).canonical ? logicalCellText : undefined;
  return projectInlineText(tokenizeInline(context.cell, markdown, undefined, { includeTableBreaks: true }), resolvers, decode);
}

/** Daily Notes retain the first physical line of their selected block. */
export function projectDailyNoteSelection(selection: CompactBlockSelection, markdown: string, resolvers: InlineLabelResolvers = {}): string {
  const spans = compactBlockSpans(selection, markdown);
  // The existing first-line policy applies before whitespace normalization.
  function firstLine(items: readonly InlineSpan[]): { spans: InlineSpan[]; ended: boolean } {
    const result: InlineSpan[] = [];
    for (const span of items) {
      if ('children' in span) {
        const child = firstLine(span.children);
        result.push({ ...span, children: child.spans });
        if (child.ended) return { spans: result, ended: true };
      } else if ((span.kind === 'text' || span.kind === 'code') && span.value.includes('\n')) {
        result.push({ ...span, value: span.value.split('\n')[0]! });
        return { spans: result, ended: true };
      } else {
        result.push(span);
      }
    }
    return { spans: result, ended: false };
  }
  return projectInlineText(firstLine(spans).spans, resolvers);
}
