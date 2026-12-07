import { resourceSuggestionBreadcrumb } from './resourceSuggestionBreadcrumb';
import { isManagedAttachmentPath, isTaskInboxPath } from '@core/vault/initialize/ReservedResources';
import type { Vault } from '@core/vault/models/Vault';
import type { Page } from '@core/vault/models/Page';
import type { EffectivePageState } from '@core/application/page/EffectivePageState';
import { getReferencePageName } from '@core/presentation/getPageDisplayLabel';
import type { PageOperations } from '@core/application/page/PageOperations';
import type { FolderOperations } from '@core/application/folder/FolderOperations';
import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { Folder } from '@core/vault/models/Folder';
import type { VaultResource } from '@core/vault/models/VaultResource';
import { isDailyNotesCollectionPagesEnabled } from '@core/featureFlags';
import { DailyNotePath } from '@core/vault/ingest/DailyNotePath';
import { getSystemLocationIconForFolder, SYSTEM_LOCATION_PRESENTATION } from '@core/presentation/systemPresentation';
import { getResourceDisplayName } from '@core/presentation/getResourceDisplayName';
import { VaultPath } from '@core/vault/ingest/VaultPath';
import { LINKABLE_SYSTEM_FOLDERS } from '@core/vault/knowledge/nonPageLinkTarget';
import { dailyNoteSearchText } from '@core/presentation/dailyNoteSearchText';
import { isValidCalendarDate } from '@shared/helpers/time/helpers/isValidCalendarDate';
import { matchesSearchText } from '@shared/helpers/matchesSearchText';
import { resolveEffectivePageDates } from '@core/vault/models/effectivePageDates';
import { foldString } from '@core/application/search/foldText';
import { parseQuery, tokenMatches } from '@core/application/search/matchPage';
import type {
  GetWikiLinkSuggestions,
  WikiLinkAssetSuggestion,
  WikiLinkFolderSuggestion,
  WikiLinkPageSuggestion,
  WikiLinkSuggestion,
} from '@features/markdown/editor/MarkdownEditor';

import { rankByMatchQuality, sortByLastEdited, type RankEntry } from './suggestionRanking';
import { canCreateReferencedPage, createReferencedPage } from './resolveWikiLink';

/** WikiLink adds the existing Create action to the shared, read-only reference target discovery. */
export function createWikiLinkSuggester(
  vault: Vault,
  pageOperations: PageOperations,
  folderOperations: FolderOperations,
  /**
   * Whether a page is archived (itself, or inside an archived folder). Archived pages are not
   * offered: the popup lists what the user can see and edit, the same pages the pickers offer.
   * Default: the vault's own rule, `Vault.isPageEffectivelyArchived`.
   */
  isArchived: (page: Page) => boolean = (page) => vault.isPageEffectivelyArchived(page),
  /** Told when creating the note an accepted "Create" suggestion names failed. Default: logs it. */
  onCreateFailed?: (error: unknown) => void,
  /** Without it, only notes (and Create) are offered, as before. */
  membershipSelector?: MembershipSelector,
  /** A loadable URL for an asset's file (its absolute path), for the popup's thumbnail — the embed popup's own. */
  resolveResourceUrl?: (path: string) => string,
  /** The Space's name: a reserved folder lives at the Space's top level, so it is shown as "in" it. */
  spaceName?: string,
  effectivePageState?: Pick<EffectivePageState, 'getPage'>,
  resolveIconImage?: (reference: string) => string | null
): GetWikiLinkSuggestions {
  return (query) => {
    const trimmed = query.trim();
    const ranked = discoverReferenceTargets(
      vault, trimmed, isArchived, membershipSelector, resolveResourceUrl, effectivePageState, true, spaceName, resolveIconImage
    );

    if (ranked.length > 0 || !trimmed) {
      return ranked;
    }

    // Mirrors PickerList's own rule exactly (PickerList.tsx's
    // `showCreate`): a Create option is offered only when the search
    // produces zero matches, never alongside real results.
    const path = trimmed;
    // Nothing to offer for a path a link may not create (inside the Daily Notes folder).
    if (!canCreateReferencedPage(vault, path)) {
      return [];
    }
    const suggestion: WikiLinkSuggestion = {
      kind: 'create',
      path,
      create: () => {
        // Autocomplete acceptance is insertion-only — never navigates to
        // the newly created page (docs/decisions/editor-decision-log.md's
        // "autocomplete acceptance is insertion-only" invariant).
        void createReferencedPage(vault, folderOperations, pageOperations, path, false).catch((error: unknown) =>
          onCreateFailed ? onCreateFailed(error) : console.error('Creating the linked note failed', error)
        );
      },
    };

    return [suggestion];
  };
}

/** When a page was last edited (epoch ms) — the file's own time (ADR-057), else its creation; 0 when unknown. */
export function lastEditedMs(page: Page): number {
  const dates = resolveEffectivePageDates(page);

  return Date.parse(dates.updatedAt ?? dates.createdAt ?? '') || 0;
}

type ReferenceTarget = Exclude<WikiLinkSuggestion, { kind: 'create' }>;

/**
 * The common discovery policy for [[ and ![[. Only link mode includes folders;
 * Create belongs to the WikiLink caller. Empty queries show recent pages and
 * resources, excluding managed attachments; typed queries search all eligible
 * targets by the existing title/alias relevance or qualified path rule.
 * No new index, filesystem reads or write path.
 */
export function discoverReferenceTargets(
  vault: Vault,
  rawQuery: string,
  isArchived: (page: Page) => boolean,
  membershipSelector: MembershipSelector | undefined,
  resolveResourceUrl: ((path: string) => string) | undefined,
  effectivePageState: Pick<EffectivePageState, 'getPage'> | undefined,
  includeFolders: boolean,
  spaceName?: string,
  resolveIconImage?: (reference: string) => string | null
): ReferenceTarget[] {
  const query = rawQuery.trim();
  const empty = query === '';
  const byPath = query.includes('/');
  const foldedPathQuery = byPath ? foldString(query) : '';
  const eligiblePages = Array.from(vault.pages()).filter((page) => !isArchived(page) && !isTaskInboxPath(vault.root, page.path));
  const pages = empty ? sortByLastEdited(eligiblePages, lastEditedMs, (page) => page.name) : eligiblePages;
  const pageByTarget = new Map<string, Page>();
  const entries: RankEntry<ReferenceTarget>[] = [];
  const add = (suggestion: ReferenceTarget, name: string, aliases: readonly string[], updatedMs: number): void => {
    // A qualified query must actually occur in the durable relative path.
    // Ranking may order these matches, but fuzzy titles or aliases must not
    // admit a target outside the requested path. Preserve the existing Embed
    // substring semantics, including nested paths and partial filenames.
    if (byPath && !foldString(suggestion.path).includes(foldedPathQuery)) return;

    entries.push({
      key: `${suggestion.kind}:${suggestion.path}`,
      suggestion,
      title: byPath ? suggestion.path : name,
      aliases: byPath ? [] : aliases,
      updatedMs,
    });
  };

  for (const page of pages) {
    const suggestion = toPageSuggestion(vault, page, null, effectivePageState, resolveIconImage);
    const name = VaultPath.pageName(page.path);
    pageByTarget.set(`page:${suggestion.path}`, page);
    add(
      suggestion,
      page.type === 'daily-note' ? dailyNoteSearchText(name) : name,
      page.analysis.aliases.map((alias) => alias.value),
      lastEditedMs(page)
    );
  }

  if (membershipSelector) {
    if (includeFolders) {
      // Reserved locations retain their existing order and read-only synthetic
      // entries even before their directories materialise.
      const system = systemFolderSuggestions(vault, membershipSelector, spaceName);
      const systemPaths = new Set(system.map((suggestion) => suggestion.path));
      for (const suggestion of system) {
        add(suggestion, suggestion.title, [], 0);
      }
      const folders = Array.from(vault.folders()).filter((folder) =>
        membershipSelector.isVisibleFolder(folder) &&
        !membershipSelector.isEntityEffectivelyArchived(folder) &&
        (isDailyNotesCollectionPagesEnabled() || DailyNotePath.folderLevel(vault.root, folder.path) === null)
      );
      for (const folder of empty ? sortByLastEdited(folders, () => 0, (item) => item.path) : folders) {
        const suggestion = toFolderSuggestion(vault, folder, membershipSelector, spaceName, resolveIconImage);
        if (!systemPaths.has(suggestion.path)) add(suggestion, folder.name, [], 0);
      }
    }

    const resources = membershipSelector.getAllVisibleResources().filter(
      (resource) => !empty || !isManagedAttachmentPath(vault.root, resource.path)
    );
    const modifiedMs = (resource: VaultResource) => Date.parse(resource.metadata?.modifiedAt ?? '') || 0;
    for (const resource of empty ? sortByLastEdited(resources, modifiedMs, (item) => item.path) : resources) {
      const suggestion = toAssetSuggestion(vault, resource, resolveResourceUrl);
      add(suggestion, VaultPath.filename(suggestion.path), [], modifiedMs(resource));
    }
  }

  if (empty) return entries.map(({ suggestion }) => suggestion);

  const tokens = parseQuery(query)?.tokens ?? [];

  // A literal qualified-path match remains eligible even if the general
  // relevance scorer cannot rank it (for example, a partial path segment).
  return rankByMatchQuality(query, entries, byPath).map(({ suggestion, matchedBy }) => {
    // A page found by an alias carries it, so accepting inserts `[[full/path|Alias]]`.
    if (matchedBy === 'alias' && suggestion.kind === 'page') {
      const page = pageByTarget.get(`page:${suggestion.path}`);
      const alias = page && matchedAlias(page, tokens);

      return alias ? { ...suggestion, alias } : suggestion;
    }

    return suggestion;
  });
}

/** The alias a query found a page by: one holding every word, an exact one first; else the first declared. */
function matchedAlias(page: Page, tokens: readonly string[]): string | undefined {
  const aliases = page.analysis.aliases.map((alias) => alias.value);
  const holdsAll = (alias: string) => tokens.every((token) => tokenMatches(foldString(alias), token));

  return (
    aliases.find((alias) => foldString(alias) === tokens.join(' ')) ?? aliases.find(holdsAll) ?? aliases[0]
  );
}

/** A folder as the link that names it: its trailing slash (`Projects/`) keeps it from being read as a note of the same name. */
function toFolderSuggestion(
  vault: Vault,
  folder: Folder,
  membershipSelector: MembershipSelector,
  spaceName: string | undefined,
  resolveIconImage?: (reference: string) => string | null
): WikiLinkFolderSuggestion {
  const relative = VaultPath.relativeTo(folder.path, vault.root);
  // A reserved folder's own icon, from the one shared presentation table; any other folder its own emoji.
  const systemIcon = getSystemLocationIconForFolder(folder, membershipSelector);
  const iconUrl = !systemIcon && folder.metadata.iconImage && resolveIconImage?.(folder.metadata.iconImage);
  const identity = systemIcon ? { icon: systemIcon } : folder.metadata.icon ? { emoji: folder.metadata.icon } : {};
  // A reserved folder sits at the Space's top level: its path is the Space's name.
  const breadcrumb = membershipSelector.isSystemFolder(folder)
    ? [spaceName, VaultPath.parentDirectory(relative)].filter(Boolean).join('/') || null
    : VaultPath.parentDirectory(relative) || null;

  return { kind: 'folder', path: `${relative}/`, title: folder.name, breadcrumb, ...identity, ...(iconUrl && { iconUrl }) };
}

/**
 * Inbox, Templates, Archive and Assets as folder links, whether or not their directory exists: the folder itself
 * when the Vault has it (so it reads exactly as any folder does), else a suggestion made from the name alone. Read-only:
 * offering one creates nothing. Daily Notes and `.clutter` are not in `LINKABLE_SYSTEM_FOLDERS`.
 */
function systemFolderSuggestions(
  vault: Vault,
  membershipSelector: MembershipSelector,
  spaceName: string | undefined
): WikiLinkFolderSuggestion[] {
  return LINKABLE_SYSTEM_FOLDERS.map(({ id, name }) => {
    const folder = vault.getFolderByPath(`${vault.root}/${name}`);

    return folder
      ? toFolderSuggestion(vault, folder, membershipSelector, spaceName)
      : {
          kind: 'folder' as const,
          path: `${name}/`,
          title: name,
          breadcrumb: spaceName || null,
          icon: SYSTEM_LOCATION_PRESENTATION[id].icon,
        };
  });
}

/** An asset by its vault-relative path with its extension (`Assets/hero.png`). */
function toAssetSuggestion(
  vault: Vault,
  resource: VaultResource,
  resolveResourceUrl: ((path: string) => string) | undefined
): WikiLinkAssetSuggestion {
  const relative = VaultPath.relativeTo(resource.path, vault.root);

  return {
    kind: 'asset',
    path: relative,
    title: getResourceDisplayName(resource),
    breadcrumb: resourceSuggestionBreadcrumb(vault, resource),
    assetKind: resource.kind,
    ...(resolveResourceUrl && { previewUrl: resolveResourceUrl(resource.path) }),
  };
}

/**
 * The order of page suggestions: notes by title (natural/alphanumeric), then Daily Notes by their
 * calendar date, newest first. A Daily Note's title is its ISO `YYYY-MM-DD` name, so the date is
 * compared as a value — never by the label the app shows, which doesn't sort chronologically.
 * Notes and Daily Notes are separate popup sections, so their relative order is unchanged.
 */
export function sortPageSuggestions<T extends WikiLinkPageSuggestion>(suggestions: readonly T[]): T[] {
  const byTitle = (a: T, b: T) =>
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
  const byDateNewestFirst = (a: T, b: T) => {
    const aValid = isValidCalendarDate(a.title);
    const bValid = isValidCalendarDate(b.title);
    if (aValid && bValid) {
      return a.title < b.title ? 1 : a.title > b.title ? -1 : 0;
    }
    // A Daily Note with an unreadable name sorts after the dated ones, by title.
    return aValid ? -1 : bValid ? 1 : byTitle(a, b);
  };

  return [
    ...suggestions.filter((s) => !s.dailyNote).sort(byTitle),
    ...suggestions.filter((s) => s.dailyNote).sort(byDateNewestFirst),
  ];
}

/** A page matching a search, and the alias it matched by (null when its title matched). */
export interface PageMatch {
  readonly page: Page;
  readonly alias: string | null;
}

/**
 * The one page search shared by WikiLink autocomplete and the Aliases
 * Property's suggestions: case-insensitive substring match against a
 * page's title, else its aliases. A title match wins (alias null); else
 * the alias that matched — an exact (case-insensitive) alias over a
 * merely containing one, then the first declared — so `[[UX` offers the
 * page as "UX", never a longer alias that happens to contain it. Every
 * matching page is returned: aliases aren't unique, so several pages can
 * match by the same alias. `normalizedQuery` is already trimmed and
 * lower-cased, and must be non-empty.
 */
export function findPageMatches(
  pages: Iterable<Page>,
  normalizedQuery: string,
  isDailyNote: (page: Page) => boolean = () => false
): PageMatch[] {
  const matches: PageMatch[] = [];

  for (const page of pages) {
    const name = VaultPath.pageName(page.path);
    if (name.toLowerCase().includes(normalizedQuery)) {
      matches.push({ page, alias: null });
      continue;
    }

    // A Daily Note's name is its ISO date, but it is read (and so searched for) as the date the
    // app writes — `Aug`, `Aug 24`, `Monday` — which the stored name alone would never match.
    if (isDailyNote(page) && matchesSearchText(dailyNoteSearchText(name), normalizedQuery)) {
      matches.push({ page, alias: null });
      continue;
    }

    const aliases = page.analysis.aliases.map((alias) => alias.value);
    const alias =
      aliases.find((value) => value.toLowerCase() === normalizedQuery) ??
      aliases.find((value) => value.toLowerCase().includes(normalizedQuery));

    if (alias !== undefined) {
      matches.push({ page, alias });
    }
  }

  return matches;
}

/**
 * `page.path` is root-prefixed with a `.md` extension (Vault's own storage
 * shape); WikiLink targets are vault-relative with no extension
 * (docs/decisions/editor-decision-log.md, "Path normalization") — the
 * inverse of the composition `resolveWikiLink.ts`'s resolver already does
 * at its own resolution boundary (`${vault.root}/${path}.md`), same
 * "never stored that way, only computed at the boundary" reasoning
 * applied in the opposite direction.
 */
export function toPageSuggestion(
  vault: Vault,
  page: Page,
  alias: string | null = null,
  effectivePageState?: Pick<EffectivePageState, 'getPage'>,
  resolveIconImage?: (reference: string) => string | null
): WikiLinkPageSuggestion {
  const withoutRoot = page.path.startsWith(`${vault.root}/`)
    ? page.path.slice(vault.root.length + 1)
    : page.path;
  const path = withoutRoot.endsWith('.md') ? withoutRoot.slice(0, -3) : withoutRoot;

  const reference = effectivePageState?.getPage(page.id)?.iconImage ?? page.metadata.iconImage;
  const iconUrl = reference && resolveIconImage?.(reference);
  return {
    kind: 'page',
    path,
    title: getReferencePageName(page, effectivePageState?.getPage(page.id), VaultPath.pageName(page.path)),
    breadcrumb: VaultPath.parentDirectory(path) || null,
    // Only on an alias match, so a title match's shape is unchanged.
    ...(alias !== null && { alias }),
    // What the popup row needs to read like the note picker's: a Daily Note is listed by its date,
    // a note by its own emoji.
    ...(page.type === 'daily-note' && { dailyNote: true }),
    ...(page.metadata.icon && { emoji: page.metadata.icon }),
    ...(iconUrl && { iconUrl }),
  };
}
