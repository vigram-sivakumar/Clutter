import { autocompletion, type CompletionSource } from '@codemirror/autocomplete';
import type { Extension } from '@codemirror/state';
import type { WikiLinkSourceContext } from '@core/vault/ingest/grammar/wikiLinkScanner';

import { completionTabKeymap } from './completion-popup/completionAcceptance';
import { findWikiLinkAt } from './wikilink/wikiLinkEngagement';
import { findEmbedAt } from './embed/embedEngagement';
import { completionSectionLimit, limitCompletionSections } from './completion-popup/completionSectionLimit';
import { completionNotice } from './completion-popup/completionNotice';
import { completionScrollFade } from './completion-popup/completionScrollFade';
import { renderCompletionRow } from './completion-popup/completionRow';
import { completionTooltipSpaceExtension } from './completion-popup/completionTooltipSpace';
import { completionPopupTheme } from './completion-popup/completionPopupTheme';
import { dateCompletionSource } from './date/dateCompletionSource';
import { embedCompletionSource } from './embed/embedCompletionSource';
import type { GetEmbedSuggestions } from './embed/embedSuggestion';
import type { GetHeadingSuggestions } from './completion-popup/headingCompletion';
import { tagCompletionSource } from './tag/tagCompletionSource';
import type { ResolveTag } from './tag/tagResolution';
import type { GetTagSuggestions } from './tag/tagSuggestion';
import { wikiLinkCompletionSource } from './wikilink/wikiLinkCompletionSource';
import { wikiLinkAutocomplete } from './wikilink/wikiLinkAutocomplete';
import { embedAutocomplete } from './embed/embedAutocomplete';
import { tagAutocomplete } from './tag/tagAutocomplete';
import { dateAutocomplete } from './date/dateAutocomplete';
import type { GetWikiLinkSuggestions } from './wikilink/wikiLinkSuggestion';

// Tags and dates are independent tokens, never completion providers for
// text within a parsed reference (including its free-text display name).
function outsideReference(source: CompletionSource): CompletionSource {
  return context => {
    const node = findWikiLinkAt(context.state, context.pos) ?? findEmbedAt(context.state, context.pos);
    return node && context.pos > node.from && context.pos < node.to ? null : source(context);
  };
}

/**
 * The one shared `autocompletion()` call for the whole editor.
 *
 * Required, not a stylistic preference: `@codemirror/autocomplete`'s
 * `completionConfig` facet has no merge combiner for its `override` field
 * (confirmed by reading `combineConfig`'s own source directly), so two
 * independent `autocompletion({ override: [...] })` calls active in the
 * same editor — one for WikiLink, a separate one for Date — throw
 * `"Config merge conflict for field override"` at runtime the moment both
 * mount. `override` accepting an array was already the extension point;
 * this file is where that array actually gets composed, once, from every
 * kind's own completion source — WikiLink's and Date's internals are
 * completely unchanged by this, they're just no longer each independently
 * calling `autocompletion()` themselves.
 *
 * Adding a future `@`-typed provider (Person/Page/Time) means adding one
 * more entry to `override`, its completions carrying a `row` (see below) —
 * never a new `autocompletion()` call, and never a change to this file's shape.
 *
 * Every kind's rows are drawn by the one `renderCompletionRow` (`completion-popup/`): a source maps
 * its suggestions to a row spec, it never renders DOM or styles of its own, so all five kinds
 * (`[[`, `![[`, `![[Page#`, `#`, `@`) look, space and select like `PickerList`'s rows. The one
 * `completionPopupTheme()` skins the popup itself.
 */
export function semanticCompletion(
  getWikiLinkSuggestions: () => GetWikiLinkSuggestions | undefined,
  getTagSuggestions: () => GetTagSuggestions | undefined = () => undefined,
  getEmbedSuggestions: () => GetEmbedSuggestions | undefined = () => undefined,
  getHeadingSuggestions: () =>
    GetHeadingSuggestions | undefined = () => undefined,
  wikiLinkContext: WikiLinkSourceContext = 'prose',
  canEmbedPage?: (path: string) => boolean,
  resolveTag?: () => ResolveTag | undefined
): Extension {
  return [
    autocompletion({
      override: [
        // Embed's source is listed before WikiLink's: `@codemirror/
        // autocomplete` queries every registered source for a given
        // position and merges whichever return non-null results, so
        // ordering here is not what prevents the two from double-firing
        // for `![[` — wikiLinkCompletionSource.ts's own explicit
        // preceding-`!` guard is what does that (see its doc comment).
        // This ordering is cosmetic only.
        // Both use the shared heading provider and heading completion. Embed alone
        // applies the host-identity eligibility predicate to page and heading options.
        // The lists that can grow long (`[[` notes, `![[` assets, `#` tags) are capped with "Show N
        // more"; headings and dates have no sections and are short.
        limitCompletionSections(embedCompletionSource(getEmbedSuggestions, getHeadingSuggestions, canEmbedPage)),
        limitCompletionSections(wikiLinkCompletionSource(getWikiLinkSuggestions, getHeadingSuggestions, wikiLinkContext)),
        outsideReference(dateCompletionSource()),
        outsideReference(limitCompletionSections(tagCompletionSource(getTagSuggestions, name => resolveTag?.()?.(name).displayLabel ?? name))),
      ],
      icons: false,
      defaultKeymap: true,
      closeOnBlur: false,
      addToOptions: [{ render: renderCompletionRow, position: 50 }],
    }),
    completionTooltipSpaceExtension(),
    completionPopupTheme(),
    completionScrollFade(),
    completionNotice(),
    completionSectionLimit(),
    completionTabKeymap(),
  ];
}

/** Production composition: completion sources and their trigger/reactivation
 * extensions travel together. Table cells exclude block embeds and insert
 * their pipe/Escape bindings after WikiLink's first-refusal pipe binding,
 * before the CM6 completion keymap at the same highest precedence. */
export function semanticCompletionExtensions(
  options: {
    readonly getWikiLinkSuggestions?: () => GetWikiLinkSuggestions | undefined;
    readonly getTagSuggestions?: () => GetTagSuggestions | undefined;
    readonly resolveTag?: () => ResolveTag | undefined;
    readonly getEmbedSuggestions?: () => GetEmbedSuggestions | undefined;
    readonly getHeadingSuggestions?: () => GetHeadingSuggestions | undefined;
    readonly canEmbedPage?: (path: string) => boolean;
  },
  context: WikiLinkSourceContext = 'prose',
  beforeCompletion: Extension = []
): Extension {
  return [
    wikiLinkAutocomplete(context),
    ...(context === 'prose' ? [embedAutocomplete()] : []),
    tagAutocomplete(),
    dateAutocomplete(),
    beforeCompletion,
    semanticCompletion(
      options.getWikiLinkSuggestions ?? (() => undefined),
      options.getTagSuggestions,
      context === 'prose' ? options.getEmbedSuggestions : undefined,
      options.getHeadingSuggestions,
      context,
      options.canEmbedPage,
      options.resolveTag
    ),
  ];
}
