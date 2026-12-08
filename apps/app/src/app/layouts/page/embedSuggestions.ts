import { VaultPath } from '@core/vault/ingest/VaultPath';
import type { Vault } from '@core/vault/models/Vault';
import type { Page } from '@core/vault/models/Page';
import type { EffectivePageState } from '@core/application/page/EffectivePageState';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { EmbedTargetSuggestion, GetEmbedSuggestions } from '@features/markdown/editor/MarkdownEditor';

import { createReferenceSuggestion, discoverReferenceTargets } from './wikiLinkSuggestions';

/** Embed uses the same eligible notes and assets, search and ranking as WikiLink.
 * Folders are never offered as embeds. Missing notes may be explicitly created.
 * An alias match is presented, not serialized as an alias.
 */
export function createEmbedSuggester(
  vault: Vault,
  membershipSelector: MembershipSelector,
  resolveResourceUrl?: (path: string) => string,
  isArchived: (page: Page) => boolean = (page) => vault.isPageEffectivelyArchived(page),
  effectivePageState?: Pick<EffectivePageState, 'getPage'>,
  resolveIconImage?: (reference: string) => string | null,
  createNote?: (path: string) => void
): GetEmbedSuggestions {
  return (query) => {
    const targets = discoverReferenceTargets(
    vault, query, isArchived, membershipSelector, resolveResourceUrl, effectivePageState, false, undefined, resolveIconImage
    ).flatMap((suggestion): EmbedTargetSuggestion[] => {
      if (suggestion.kind === 'folder') return [];
      if (suggestion.kind === 'page') return [suggestion];
      const { kind: _kind, assetKind, ...asset } = suggestion;
      return [{ ...asset, kind: 'resource', resourceKind: assetKind }];
    });
    if (targets.length || !createNote) return targets;
    // An extension-bearing target remains a file, never a new note.
    if (VaultPath.extension(query.trim())) return [];
    return createReferenceSuggestion(vault, query, createNote);
  };
}
