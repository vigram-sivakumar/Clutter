import type { CompactBlockSelection } from '@core/presentation/selectCompactBlock';
import { tokenizeInline, type InlineSpan, type TokenizeInlineOptions } from '../inlineSpan';

/**
 * Trims leading/trailing whitespace left over from a removed structural
 * marker (a heading's `#`, a list item's `-`/`[ ]`, ...) — `tokenizeInline`
 * only removes the marker's own characters, never the separating space
 * that follows it, so a selected block's first/last span otherwise carries
 * that space verbatim (` Architecture` instead of `Architecture`). Only
 * the outer edges are trimmed, never interior whitespace, so multi-word
 * content is untouched.
 */
export function trimEdgeWhitespace(spans: readonly InlineSpan[]): InlineSpan[] {
  if (spans.length === 0) {
    return [];
  }
  const result = spans.slice();

  const first = result[0]!;
  if (first.kind === 'text') {
    const trimmed = first.value.replace(/^\s+/, '');
    if (trimmed.length === 0) {
      result.shift();
    } else {
      result[0] = { kind: 'text', value: trimmed };
    }
  }

  const lastIndex = result.length - 1;
  const last = lastIndex >= 0 ? result[lastIndex] : undefined;
  if (last && last.kind === 'text') {
    const trimmed = last.value.replace(/\s+$/, '');
    if (trimmed.length === 0) {
      result.pop();
    } else {
      result[lastIndex] = { kind: 'text', value: trimmed };
    }
  }

  return result;
}

/** The selected block's inline content, tokenized through the real inline pipeline. */
export function compactBlockSpans(selection: CompactBlockSelection, text: string, options?: TokenizeInlineOptions): InlineSpan[] {
  if (selection.dividerLabel !== null) {
    return [{ kind: 'text', value: selection.dividerLabel }];
  }
  return trimEdgeWhitespace(tokenizeInline(selection.node, text, selection.contentFrom, options));
}

