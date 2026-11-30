import type { InlineSpan, TokenizeInlineOptions } from './inlineSpan';
import { selectCompactBlock } from '@core/presentation/selectCompactBlock';
import { compactBlockSpans } from './blocks/selectedBlockSpans';

/** Test-only adapter exercising the existing selector and inline reader together. */
export function tokenizeSelectedBlock(text: string, options?: TokenizeInlineOptions): InlineSpan[] {
  const selection = selectCompactBlock(text);
  return selection ? compactBlockSpans(selection, text, options) : [];
}
