import type { InlineContext, MarkdownConfig } from '@lezer/markdown';
import { parseWebUrl } from '@shared/helpers/parseWebUrl';
import { trimTrailingPunctuation } from './urlTextBoundary';

/** Lezer's extended autolink recognises a slash-prefixed path but its
 * host matcher does not consume a query/fragment immediately after the
 * authority. Admit precisely that missing shape before Autolink.
 * Ordinary URLs, email, explicit links and code retain native parsing.
 * Regex finds source boundaries only; the platform URL parser validates
 * the candidate. Never rewrite the stored URL or decorate a second span. */
const HOST_SUFFIX = /^(?:(?:https?:\/\/)|(?=www\.))[\w-]+(?:\.[\w-]+)+(?::\d+)?(?=[?#])/i;
const SUFFIX = /^[?#][^\s<]*/;

export const webUrlSuffixSyntax: MarkdownConfig = {
  parseInline: [{
    name: 'WebUrlSuffix',
    before: 'Autolink',
    parse(cx: InlineContext, next: number, absPos: number): number {
      if (next !== 104 && next !== 72 && next !== 119 && next !== 87) return -1;
      const pos = absPos - cx.offset;
      if (pos > 0 && /\w/.test(cx.text[pos - 1] ?? '')) return -1;
      const authority = HOST_SUFFIX.exec(cx.text.slice(pos))?.[0];
      if (!authority) return -1;
      const suffixStart = pos + authority.length;
      // Preserve upstream host-shape constraints, including its
      // exclusion of underscores in the final two DNS labels.
      const host = authority.replace(/^https?:\/\//i, '').replace(/:\d+$/, '');
      if (host.split('.').slice(-2).some(label => label.includes('_'))) return -1;
      const suffix = SUFFIX.exec(cx.text.slice(suffixStart))?.[0];
      if (!suffix) return -1;
      let end = trimTrailingPunctuation(cx.text, pos, suffixStart + suffix.length);
      // Same trailing entity boundary and open-link bracket guard as
      // native extended Autolink. Keep Markdown delimiters outside URL.
      const entity = /&(?:#\d+|#x[a-f\d]+|\w+);$/.exec(cx.text.slice(pos, end));
      if (entity) end = pos + entity.index;
      if (cx.hasOpenLink) {
        const balanced = /(?:[^\[\]]|\[[^\]]*\])*/.exec(cx.text.slice(pos, end));
        end = pos + (balanced?.[0].length ?? 0);
      }
      if (end <= suffixStart) return -1;
      const raw = cx.text.slice(pos, end);
      if (!parseWebUrl(/^www\./i.test(raw) ? 'https://' + raw : raw)) return -1;
      cx.addElement(cx.elt('URL', absPos, end + cx.offset));
      return end + cx.offset;
    },
  }],
};
