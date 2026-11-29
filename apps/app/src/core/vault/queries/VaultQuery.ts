import type { Folder } from '../models/Folder';
import type { Page } from '../models/Page';
import type { VaultResource } from '../models/VaultResource';
import type { Vault } from '../models/Vault';

// Vault.foldersById/pagesById (Maps) iterate in insertion order, which
// reflects startup scan order (raw OS readdir order) for scanned entries
// and arrival order (creation, or fs-watcher discovery for anything
// reconciled in — e.g. Duplicate's filesystem copy) for anything added
// mid-session — none of that is a meaningful display order. VaultQuery is
// the one place order is defined, applied uniformly regardless of how or
// when a folder/page entered the Vault.
//
// 'title' is today's only mode — natural/alphanumeric-by-name, now named
// and swappable rather than inlined, so a future mode (e.g. a planned
// "Type: folders first, then notes" mode, driven by a Sort control) is an
// additive entry here plus a new FolderSortMode member, not a rewrite of
// these methods. Which mode is active is caller-owned (eventually
// Workspace, as user-facing view state) — VaultQuery only owns how each
// named mode compares two entries.
export type FolderSortMode = 'title';

// Natural/alphanumeric compare: embedded digit runs compare by numeric
// value, not lexicographically, so "Project 2" sorts before "Project 10"
// and "Project copy 2" before "Project copy 10" — matching Finder, unlike
// plain localeCompare.
const naturalNameOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function compareByName(a: { name: string }, b: { name: string }): number {
  return naturalNameOrder.compare(a.name, b.name);
}

/** Collect only matches, not a full temporary copy of the vault. The query remains stateless. */
function collectMatching<T>(items: Iterable<T>, predicate: (item: T) => boolean): T[] {
  const matches: T[] = [];
  for (const item of items) {
    if (predicate(item)) matches.push(item);
  }
  return matches;
}

const FOLDER_SORT_COMPARATORS: Record<
  FolderSortMode,
  (a: Folder, b: Folder) => number
> = {
  title: compareByName,
};

function sortFolders(folders: Folder[], sortMode: FolderSortMode): Folder[] {
  return folders.sort(FOLDER_SORT_COMPARATORS[sortMode]);
}

// Pages have no sort-mode concept yet (unlike folders) — 'title' natural
// order is the only defined behavior, applied unconditionally. When a Sort
// control is introduced, this becomes a PageSortMode-driven lookup mirroring
// FOLDER_SORT_COMPARATORS, not a new comparator implementation.
function sortPages(pages: Page[]): Page[] {
  return pages.sort(compareByName);
}

// Same natural-by-name ordering as sortPages, applied to resources — no
// sort-mode concept for resources either, same rationale as pages above.
function sortResources(resources: VaultResource[]): VaultResource[] {
  return resources.sort(compareByName);
}

export class VaultQuery {
  constructor(private readonly vault: Vault) {}

  public getRootFolders(sortMode: FolderSortMode = 'title'): Folder[] {
    return sortFolders(
      collectMatching(
        this.vault.folders(),
        (folder) => folder.parentId === null
      ),
      sortMode
    );
  }

  public getChildFolders(
    parentId: string,
    sortMode: FolderSortMode = 'title'
  ): Folder[] {
    return sortFolders(
      collectMatching(
        this.vault.folders(),
        (folder) => folder.parentId === parentId
      ),
      sortMode
    );
  }

  public getChildPages(parentId: string): Page[] {
    return sortPages(
      collectMatching(
        this.vault.pages(),
        (page) => page.parentId === parentId
      )
    );
  }

  // Same natural-by-name ordering as getChildFolders, applied to root
  // pages — see sortPages/compareByName above.
  public getRootPages(): Page[] {
    return sortPages(
      collectMatching(this.vault.pages(), (page) => page.parentId === null)
    );
  }

  // Mirrors getChildPages exactly — same filter shape, same sort — for
  // VaultResource (image/pdf) instead of Page.
  public getChildResources(parentId: string): VaultResource[] {
    return sortResources(
      collectMatching(
        this.vault.resources(),
        (resource) => resource.parentId === parentId
      )
    );
  }

  // Mirrors getRootPages exactly, for VaultResource instead of Page.
  public getRootResources(): VaultResource[] {
    return sortResources(
      collectMatching(
        this.vault.resources(),
        (resource) => resource.parentId === null
      )
    );
  }

  /**
   * Every supported resource anywhere in the vault, regardless of parent
   * folder — the "Assets" logical collection (every VaultResource, not
   * just the ones physically inside the managed Assets/ storage folder).
   * Unlike getChildResources/getRootResources, this is not folder-scoped
   * at all; it's the vault-wide counterpart, same sort as the others.
   */
  public getAllResources(): VaultResource[] {
    return sortResources(Array.from(this.vault.resources()));
  }

  /**
   * Favorites are active-app resources: an archived one — or one inside an archived folder — keeps its
   * `favorite` flag but is not listed, and returns when restored.
   */
  public getFavoriteFolders(): Folder[] {
    return collectMatching(
      this.vault.folders(),
      (folder) => folder.metadata.favorite && !this.vault.isFolderEffectivelyArchived(folder.id)
    );
  }

  public getFavoritePages(): Page[] {
    return collectMatching(
      this.vault.pages(),
      (page) => page.metadata.favorite && !this.vault.isPageEffectivelyArchived(page)
    );
  }

  public getArchivedPages(): Page[] {
    return collectMatching(
      this.vault.pages(),
      (page) => this.vault.isPageEffectivelyArchived(page)
    );
  }

  /**
   * Every page that uses the tag `name` — inline `#tag` or frontmatter `tags`,
   * under any spelling (`#Design`, `#design` and `design_system`/`design-system`
   * are one tag). Read from the TagIndex (Vault.pageIdsForTag), so it is
   * exactly the set `Tag.usageCount` counts and costs O(that tag's pages), not
   * a vault scan. The one tag → pages query: the tag collection page and the
   * Tags sidebar both read it.
   */
  public getPagesByTag(name: string): Page[] {
    return this.vault
      .pageIdsForTag(name)
      .map((id) => this.vault.getPage(id))
      .filter((page): page is Page => page !== undefined);
  }

  /**
   * `folderId` itself followed by every ancestor up to (but not including)
   * the vault root — the same parent-chain walk
   * `buildBreadcrumbs.ts`'s private `ancestorBreadcrumbs` already performs
   * (`vault.getFolder(id).parentId`, repeated), extracted here as the one
   * shared "ancestor chain" primitive rather than a second copy of the
   * walk. `null` (the vault root) yields an empty array — there is no
   * folder to include. A broken/missing folder id on the chain stops the
   * walk early (same tolerance `ancestorBreadcrumbs` already has).
   */
  public getFolderAndAncestorIds(folderId: string | null): string[] {
    const ids: string[] = [];
    let current = folderId;

    while (current) {
      const folder = this.vault.getFolder(current);

      if (!folder) {
        break;
      }

      ids.push(folder.id);
      current = folder.parentId;
    }

    return ids;
  }
}
