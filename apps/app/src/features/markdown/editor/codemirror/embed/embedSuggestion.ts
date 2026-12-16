import type { HeadingSuggestion } from '../completion-popup/headingCompletion';
import type { WikiLinkAssetSuggestion, WikiLinkPageSuggestion, WikiLinkCreateSuggestion, WikiLinkFolderSuggestion, ReferenceSuggestionList } from '../wikilink/wikiLinkSuggestion';

/**
 * The injected Embed autocomplete contract — the resource-scoped
 * counterpart to wikilink/wikiLinkSuggestion.ts's `WikiLinkSuggestion`,
 * same boundary rule (docs/decisions/editor-decision-log.md, "Editor/
 * persistence boundary"): the editor never imports `Vault`/
 * `MembershipSelector` itself, it only calls a function the app layer
 * supplies.
 *
 * Existing notes, resources, headings and explicit new-note creation. Assets and headings are never created by completion.
 */
export interface EmbedResourceSuggestion extends Omit<WikiLinkAssetSuggestion, 'kind' | 'assetKind'> {
  readonly kind: 'resource';
  readonly resourceKind: WikiLinkAssetSuggestion['assetKind'];
}

/** Identical note discovery and presentation; embed acceptance ignores matched alias text. */
export type EmbedPageSuggestion = WikiLinkPageSuggestion;

/** What `![[query` can offer as a target: a note or an asset. */
export type EmbedTargetSuggestion = EmbedPageSuggestion | EmbedResourceSuggestion | WikiLinkCreateSuggestion | WikiLinkFolderSuggestion;

export type EmbedSuggestion = EmbedTargetSuggestion | HeadingSuggestion;

/**
 * `query` is the raw text typed after `![[`, never including the
 * brackets themselves. Scoped to `EmbedTargetSuggestion` specifically
 * (notes and assets, not the general `EmbedSuggestion` union) — this datasource never
 * returns headings; once a query contains `#`, `embedCompletionSource.ts`
 * switches to the shared `GetHeadingSuggestions` entirely rather than this one
 * ever needing to produce a mixed result set.
 */
export type GetEmbedSuggestions = (
  query: string
) => ReferenceSuggestionList<EmbedTargetSuggestion>;
