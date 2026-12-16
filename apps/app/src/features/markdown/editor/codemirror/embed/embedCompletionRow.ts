import { wikiLinkRow } from '../wikilink/wikiLinkCompletionRow';
import type { RowCompletion } from '../completion-popup/completionRow';
import type { EmbedPageSuggestion, EmbedResourceSuggestion, EmbedSuggestion } from './embedSuggestion';

/** Embed retains its own acceptance payload, not a second visual model. */
export interface EmbedCompletion extends RowCompletion {
  readonly suggestion: EmbedSuggestion;
}

export function embedPageRow(suggestion: EmbedPageSuggestion, showPath = true) {
  return wikiLinkRow(suggestion, showPath);
}

export function embedResourceRow(suggestion: EmbedResourceSuggestion, showPath = true) {
  const { kind: _kind, resourceKind, ...asset } = suggestion;
  return wikiLinkRow({ ...asset, kind: 'asset', assetKind: resourceKind }, showPath);
}
