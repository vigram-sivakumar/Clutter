import { ASSETS_NOTE_CREATION_MESSAGE, isAssetsRelativePath } from '@core/vault/initialize/ReservedResources';
import { VaultPath } from '@core/vault/ingest/VaultPath';
import type { Vault } from '@core/vault/models/Vault';
import type { Page } from '@core/vault/models/Page';
import type { EffectivePageState } from '@core/application/page/EffectivePageState';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { EmbedTargetSuggestion, GetEmbedSuggestions } from '@features/markdown/editor/MarkdownEditor';

import { createReferenceSuggestion, discoverReferenceTargets } from './wikiLinkSuggestions';

/** Embed uses the same eligible notes and assets, search and ranking as WikiLink.
 * In Assets, existing folders are navigation choices only. Missing notes outside Assets may be explicitly created.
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
    const inAssets = isAssetsRelativePath(query) && query.includes('/');
    const targets = discoverReferenceTargets(
    vault, query, isArchived, membershipSelector, resolveResourceUrl, effectivePageState, inAssets, undefined, resolveIconImage
    ).flatMap((suggestion): EmbedTargetSuggestion[] => {
      if (suggestion.kind === 'folder') {
        if (!inAssets || suggestion.path.toLowerCase() === query.trim().toLowerCase()) return [];
        return vault.getFolderByPath(`${vault.root}/${suggestion.path.slice(0, -1)}`) ? [suggestion] : [];
      }
      if (suggestion.kind === 'page') return [suggestion];
      const { kind: _kind, assetKind, ...asset } = suggestion;
      return [{ ...asset, kind: 'resource', resourceKind: assetKind }];
    });
    if (inAssets) return Object.assign(targets, { notice: ASSETS_NOTE_CREATION_MESSAGE });
    if (targets.length || !createNote) return targets;
    // An extension-bearing target remains a file, never a new note.
    if (VaultPath.extension(query.trim())) return [];
    return createReferenceSuggestion(vault, query, createNote);
  };
}
