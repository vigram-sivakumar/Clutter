import type { HeadingSuggestion } from '../completionPopup/headingCompletion';
import type { WikiLinkAssetSuggestion, WikiLinkPageSuggestion } from '../wikilink/wikiLinkSuggestion';

/**
 * The injected Embed autocomplete contract — the resource-scoped
 * counterpart to wikilink/wikiLinkSuggestion.ts's `WikiLinkSuggestion`,
 * same boundary rule (docs/decisions/editor-decision-log.md, "Editor/
 * persistence boundary"): the editor never imports `Vault`/
 * `MembershipSelector` itself, it only calls a function the app layer
 * supplies.
 *
 * Three suggestion kinds: `'page'` (a note or Daily Note), `'resource'` (image/PDF targets) and
 * `'heading'` (ADR-032 — a heading within an already-typed page target,
 * `![[Page#`; the one shared `HeadingSuggestion`, also what `[[Page#` offers). There is no `create-resource` Gate operation kind (per the
 * approved Resource mutation scope — see `ResourceOperations.ts`), so
 * unlike a WikiLink referencing a not-yet-created page, an Embed can
 * never offer "create a new resource at this path" as a completion
 * option — and a heading can't be "created" ahead of typing it either, so
 * neither kind has a create variant.
 */
export interface EmbedResourceSuggestion extends Omit<WikiLinkAssetSuggestion, 'kind' | 'assetKind'> {
  readonly kind: 'resource';
  readonly resourceKind: WikiLinkAssetSuggestion['assetKind'];
}

/** Identical note discovery and presentation; embed acceptance ignores matched alias text. */
export type EmbedPageSuggestion = WikiLinkPageSuggestion;

/** What `![[query` can offer as a target: a note or an asset. */
export type EmbedTargetSuggestion = EmbedPageSuggestion | EmbedResourceSuggestion;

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
) => readonly EmbedTargetSuggestion[];
