import {
  findArchivedFolderByOrigin,
  findArchivedPageByOrigin,
  findArchivedResourceByOrigin,
  type ArchivedLookup,
  type ArchivedOriginSource,
  type ArchivedResourceOrigins,
} from './archivedOrigin';
import type { Page } from './Page';
import type { Folder } from './Folder';
import type { FolderMetadata } from './FolderMetadata';
import type { VaultResource, VaultResourceMetadata } from './VaultResource';
import { normalizeTagName, type Tag, type TagMetadataEntry } from './Tag';
import { TagIndex } from '../knowledge/TagIndex';
import type { TaskOccurrence } from './occurrences/TaskOccurrence';
import type { Embed } from './Embed';
import type { KnowledgeGraph } from './graph/KnowledgeGraph';
import type { VaultProjectionBuilder } from '../knowledge/VaultProjectionBuilder';
import {
  RESERVED_FOLDER_NAMES,
  reservedFolderRelativePath,
  resolvePageType,
  type ReservedFolderId,
} from '../initialize/ReservedResources';
import { VaultPath } from '../ingest/VaultPath';

export type VaultChangeEvent =
  | {
      type: 'page-changed';
      pageId: string;
    }
  | {
      type: 'page-added';
      pageId: string;
    }
  | {
      type: 'page-removed';
      pageId: string;
    }
  | {
      type: 'page-moved';
      pageId: string;
      path: string;
    }
  | {
      type: 'folder-moved';
      folderId: string;
      path: string;
    }
  | {
      // The VaultResource counterpart to 'page-moved' — emitted by
      // updateResourcePath() whenever a resource's path/parentId changes.
      type: 'resource-moved';
      resourceId: string;
      path: string;
    }
  | {
      // A resource's file facts (size / timestamps, ADR-038) changed in
      // place — no path/parentId change, the resource-scoped counterpart
      // to 'folder-changed'. Emitted by updateResourceMetadata() only.
      type: 'resource-changed';
      resourceId: string;
    }
  | {
      // Sync reconciled the file after a possible content change, but
      // stat facts are identical. This is uncertainty, not a metadata write.
      type: 'resource-observed';
      resourceId: string;
    }
  | {
      // Emitted by removeResource() — the resource-scoped counterpart to
      // 'page-removed', for the same 'delete-resource' Gate kind's Vault
      // commit step.
      type: 'resource-removed';
      resourceId: string;
    }
  | {
      // Emitted by addResource() — the resource-scoped counterpart to
      // 'page-added'/'folder-added', for Sync's external-resource-create
      // reconciliation (a resource discovered on disk after Vault was
      // already built, mirroring addPage()'s existing external-create
      // caller).
      type: 'resource-added';
      resourceId: string;
    }
  | {
      // A folder's metadata changed in place — no path/parentId change,
      // the folder-scoped counterpart to 'page-changed'. Emitted by
      // updateFolderMetadata() only; archive/restore/move always change
      // path too, so they keep emitting 'folder-moved'.
      type: 'folder-changed';
      folderId: string;
    }
  | {
      type: 'folder-added';
      folderId: string;
    }
  | {
      type: 'folder-removed';
      folderId: string;
    }
  | {
      type: 'tag-metadata-changed';
    };

type VaultChangeListener = (event: VaultChangeEvent) => void;

function indexParents(entities: Iterable<{ readonly id: string; readonly parentId: string | null }>): Map<string | null, string[]> {
  const index = new Map<string | null, string[]>();
  for (const entity of entities) {
    const ids = index.get(entity.parentId);
    if (ids) ids.push(entity.id);
    else index.set(entity.parentId, [entity.id]);
  }
  return index;
}

function resolveParent<T>(index: Map<string | null, string[]>, entities: ReadonlyMap<string, T>, parentId: string | null): T[] {
  return (index.get(parentId) ?? []).map(id => entities.get(id)!);
}

// Temporary preflight index for bulk moves: same first match and path folding
// as the existing single-path collision checks, without one scan per descendant.
function indexCollisionPaths<T extends { readonly path: string }>(entities: Iterable<T>): Map<string, T> {
  const index = new Map<string, T>();
  for (const entity of entities) {
    const key = VaultPath.caseInsensitiveKey(entity.path);
    if (!index.has(key)) index.set(key, entity);
  }
  return index;
}

/**
 * Immutable in-memory representation of a vault.
 *
 * The Vault owns the application's domain model and derived indexes.
 * It performs no filesystem operations, startup orchestration, or
 * runtime page management.
 *
 * All collections are rebuilt from the filesystem during startup.
 */
export class Vault {
  private readonly pagesById = new Map<string, Page>();
  // Canonical lookup by the page's current relative filesystem path.
  // Unlike page IDs, paths may change when pages are renamed or moved.
  private readonly pagesByPath = new Map<string, Page>();
  private readonly foldersById = new Map<string, Folder>();
  // Canonical lookup by the folder's current filesystem path.
  // Folder IDs remain stable, while paths may change after moves.
  private readonly foldersByPath = new Map<string, Folder>();
  // Non-Markdown supported files (PDF/image). Read-only for now — no
  // add/remove/move mutation methods exist yet (a later step); populated
  // once, at construction, from VaultBuilder's initial scan.
  private readonly resourcesById = new Map<string, VaultResource>();
  private readonly resourcesByPath = new Map<string, VaultResource>();
  // In-memory evidence of accepted resource observations, not persisted metadata or a byte digest.
  private readonly resourceContentRevisions = new Map<string, number>();
  private resourceContentClock = 0;
  // Vault-wide projections derived from page analysis.
  //
  // Page.analysis is the canonical owner of extracted semantics. These are
  // disposable projections derived from Pages: tags/tasks update source contributions,
  // while graph/embeds rebuild lazily (ADR-080).
  private readonly tagsByName = new Map<string, Tag>();
  // The same tags by normalized identity, so a lookup by any spelling finds the tag.
  private readonly tagsByKey = new Map<string, Tag>();
  // The runtime tag index behind tagsByName (tag → pages, usage, declared
  // definitions). Null until the first mutation: a freshly built Vault
  // serves the tags it was constructed with, then the first mutation
  // seeds the index from the current pages. From then on a single page
  // add/replace/remove updates only that page's contribution (see
  // TagIndex) instead of re-reading every page; anything bulkier (folder
  // moves, metadata swaps) goes through the same index with a full rebuild.
  private tagIndex: TagIndex | null = null;
  private publishedTags: readonly Tag[] | null = null;
  // Keep the constructor's supplied sequence exactly until the first projection refresh.
  // Thereafter contributions follow canonical page insertion order, including empty slots.
  private initialTasks: readonly TaskOccurrence[] | null;
  private tasksByPage: Map<string, readonly TaskOccurrence[]> | null = null;
  private projectedTaskCount = 0;
  private pagesByParent: Map<string | null, string[]> | null = null;
  private foldersByParent: Map<string | null, string[]> | null = null;
  private resourcesByParent: Map<string | null, string[]> | null = null;
  // Lazy: null means invalidated since the last mutation. Rebuilt on next
  // access to embeds()/knowledgeGraph(), not on every mutation — neither
  // has a shipped consumer yet (see ADR-004/ADR-016). Two consecutive
  // accesses with no intervening mutation return the same cached
  // reference, satisfying spec §3a's referential-stability requirement.
  private _embeds: readonly Embed[] | null;
  private _knowledgeGraph: KnowledgeGraph | null;

  private readonly listeners = new Set<VaultChangeListener>();

  // Presentation-only tag metadata (icon today, color later), loaded from
  // .clutter/tags.json — not Vault domain content, never written through
  // the Persistence Gate. Private: an input refreshProjections() folds into
  // TagBuilder on every rebuild, exactly like frontmatter is an input to
  // page building — never a second thing consumers read directly. Callers
  // read only tags(); see setTagMetadata().
  private tagMetadata: ReadonlyMap<string, TagMetadataEntry>;

  constructor(
    public readonly root: string,
    pages: Iterable<Page>,
    folders: Iterable<Folder>,
    tags: Iterable<Tag>,
    tasks: Iterable<TaskOccurrence>,
    embeds: Iterable<Embed>,
    knowledgeGraph: KnowledgeGraph,
    private readonly projectionBuilder: VaultProjectionBuilder,
    tagMetadata: ReadonlyMap<string, TagMetadataEntry> = new Map(),
    // Trailing and defaulted so every existing call site across the app
    // (production and the many test fixtures that construct a Vault with
    // positional arguments and don't care about resources) keeps compiling
    // unchanged — see the Step 2 report for why a required, non-trailing
    // parameter here was rejected.
    resources: Iterable<VaultResource> = []
  ) {
    this.tagMetadata = tagMetadata;
    this._embeds = Array.from(embeds);
    this._knowledgeGraph = knowledgeGraph;

    for (const folder of folders) {
      if (this.foldersById.has(folder.id)) {
        throw new Error(`Duplicate folder ID: ${folder.id}`);
      }

      this.foldersById.set(folder.id, folder);
      this.foldersByPath.set(folder.path, folder);
    }

    for (const resource of resources) {
      if (this.resourcesById.has(resource.id)) {
        throw new Error(`Duplicate resource ID: ${resource.id}`);
      }

      this.resourcesById.set(resource.id, resource);
      this.resourcesByPath.set(resource.path, resource);
    }

    for (const tag of tags) {
      if (this.tagsByName.has(tag.name)) {
        throw new Error(`Duplicate tag: ${tag.name}`);
      }

      this.tagsByName.set(tag.name, tag);
      this.tagsByKey.set(normalizeTagName(tag.name), tag);
    }

    this.initialTasks = Array.from(tasks);
    this.projectedTaskCount = this.initialTasks.length;

    for (const page of pages) {
      if (this.pagesById.has(page.id)) {
        throw new Error(`Duplicate page ID: ${page.id}`);
      }

      this.pagesById.set(page.id, page);
      this.pagesByPath.set(page.path, page);
    }

    // The tags/embeds/graph handed in were derived from EVERY page. The active-app projections leave
    // out archived pages (see isPageEffectivelyArchived), so when there are any, rebuild the tag index
    // from the active ones now and let embeds/graph rebuild lazily on first use. (Tasks are filtered
    // when read, in tasks().) A vault with nothing archived keeps what it was given.
    if (this.hasEffectivelyArchivedPage()) {
      this.tagIndex = TagIndex.build(this.activePages(), this.tagMetadata);
      this.publishTags();
      this._embeds = null;
      this._knowledgeGraph = null;
    }
  }

  /**
   * THE definition of "currently archived" for a page: it sits physically inside the reserved `Archive/`
   * hierarchy. Location is the one source of current archive state — `status: archived` and its siblings
   * (`archivedAt`, `originalPath`, `originalParentId`) are provenance, never a current-state signal: a page
   * with that status outside `Archive/` is active (Sync clears the stale metadata), and an active-status page
   * that lands in `Archive/` is archived without anything being written to it. A page inside an archived
   * folder is inside `Archive/` too, so that case needs no rule of its own. `MembershipSelector`'s archive
   * checks delegate here. Raw accessors (`pages()`) stay unfiltered for maintenance and sync; every
   * active-app projection goes through this.
   */
  isPageEffectivelyArchived(page: Pick<Page, 'path'>): boolean {
    return this.isPathUnderArchive(page.path);
  }

  /** The same rule for a vault file (an Asset): archived exactly when it sits inside `Archive/`. */
  isResourceEffectivelyArchived(resource: Pick<VaultResource, 'path'>): boolean {
    return this.isPathUnderArchive(resource.path);
  }

  /**
   * The same rule for a folder: archived exactly when it sits inside `Archive/`. The reserved Archive folder
   * itself is the container, never archived. Takes an id (null = the root, never).
   */
  isFolderEffectivelyArchived(folderId: string | null): boolean {
    const folder = folderId === null ? undefined : this.foldersById.get(folderId);

    return folder !== undefined && this.isPathUnderArchive(folder.path);
  }

  /**
   * Whether an item sits DIRECTLY in `Archive/` — the only place Clutter offers Restore: what is deeper is
   * archived along with the folder that holds it and comes back with that folder.
   */
  isDirectlyInArchive(path: string): boolean {
    return VaultPath.parentDirectory(path) === this.archivePath();
  }

  private archivedResourceOrigins: ArchivedResourceOrigins | null = null;

  /**
   * Where archived assets came from (their record in `.clutter/resource-archive.json`), supplied by the
   * Composition Root, which keeps it current. Without it, archived assets simply have no origin to match.
   */
  setArchivedResourceOrigins(origins: ArchivedResourceOrigins | null): void {
    this.archivedResourceOrigins = origins;
  }

  private archivedOriginSource(): ArchivedOriginSource {
    return {
      archivePath: this.archivePath(),
      pages: () => this.pagesById.values(),
      folders: () => this.foldersById.values(),
      resources: () => this.resourcesById.values(),
      getFolderByPath: (path) => this.foldersByPath.get(path),
      resourceOrigins: this.archivedResourceOrigins,
    };
  }

  /**
   * The archived note that came from `absolutePath` (a note's `.md` path), found by where it was archived from:
   * unique, ambiguous (more than one archived note claims that path) or none. For reference resolution, after the
   * active lookups missed; see `archivedOrigin.ts` for the rules.
   */
  findArchivedPageByOrigin(absolutePath: string): ArchivedLookup<Page> {
    return findArchivedPageByOrigin(this.archivedOriginSource(), absolutePath);
  }

  findArchivedFolderByOrigin(absolutePath: string): ArchivedLookup<Folder> {
    return findArchivedFolderByOrigin(this.archivedOriginSource(), absolutePath);
  }

  findArchivedResourceByOrigin(absolutePath: string): ArchivedLookup<VaultResource> {
    return findArchivedResourceByOrigin(this.archivedOriginSource(), absolutePath);
  }

  /** Strictly beneath the reserved `Archive/` folder — the Archive itself is the container, not an archived item. */
  private isPathUnderArchive(path: string): boolean {
    return VaultPath.isDescendantOf(path, this.archivePath());
  }

  private archivePath(): string {
    return `${this.root}/${reservedFolderRelativePath('archive')}`;
  }

  /** The pages that take part in the active app: every page that is not effectively archived. */
  private *activePages(): IterableIterator<Page> {
    for (const page of this.pagesById.values()) {
      if (!this.isPageEffectivelyArchived(page)) {
        yield page;
      }
    }
  }

  private hasEffectivelyArchivedPage(): boolean {
    for (const page of this.pagesById.values()) {
      if (this.isPageEffectivelyArchived(page)) {
        return true;
      }
    }

    return false;
  }

  getFolder(id: string): Folder | undefined {
    return this.foldersById.get(id);
  }

  getFolderByPath(path: string): Folder | undefined {
    return this.foldersByPath.get(path);
  }

  getResource(id: string): VaultResource | undefined {
    return this.resourcesById.get(id);
  }

  /** Stable until accepted resource evidence invalidates it. Unchanged stat facts
   * do not prove byte equality. Initial resources share revision zero; callers
   * must pair the revision with resource identity, never use it alone. */
  getResourceContentRevision(id: string): number | undefined {
    return this.resourcesById.has(id) ? (this.resourceContentRevisions.get(id) ?? 0) : undefined;
  }

  getResourceByPath(path: string): VaultResource | undefined {
    return this.resourcesByPath.get(path);
  }

  *resources(): IterableIterator<VaultResource> {
    yield* this.resourcesById.values();
  }

  get resourceCount(): number {
    return this.resourcesById.size;
  }

  /**
   * Case-insensitive counterpart to getFolderByPath() — the real
   * filesystem LocalVaultProvider writes to (macOS/Windows, both
   * case-insensitive by default) treats "Test" and "test" as the same
   * directory, but foldersByPath's Map key does not. Every *collision*
   * check (an isTaken callback deciding a create/move/rename candidate,
   * assertFolderPathAvailable below, FolderOperations.canCreate/canRename)
   * must ask this question, not the exact one — see VaultPath.
   * equalsCaseInsensitive's own doc comment for what goes wrong otherwise.
   * Not a replacement for getFolderByPath(): a lookup resolving a path
   * that is already known-correct (from a disk scan/watcher event, or a
   * deterministic target like Daily Notes) should stay exact, since the
   * scan/watcher already reports the real on-disk casing.
   */
  getFolderByPathCaseInsensitive(path: string): Folder | undefined {
    for (const folder of this.foldersByPath.values()) {
      if (VaultPath.equalsCaseInsensitive(folder.path, path)) {
        return folder;
      }
    }

    return undefined;
  }

  /**
   * Case-insensitive counterpart to getResourceByPath(), mirroring
   * getFolderByPathCaseInsensitive/getPageByPathCaseInsensitive exactly —
   * same reasoning, one aggregate over. The one collision check
   * updateResourcePath() (below) uses to guard "one path maps to one
   * resource."
   */
  getResourceByPathCaseInsensitive(path: string): VaultResource | undefined {
    for (const resource of this.resourcesByPath.values()) {
      if (VaultPath.equalsCaseInsensitive(resource.path, path)) {
        return resource;
      }
    }

    return undefined;
  }

  /**
   * Resolves a reserved top-level folder by stable identifier.
   *
   * Reserved folder paths are defined in ReservedResources — callers should
   * use this method rather than constructing paths manually.
   */
  getReservedFolder(id: ReservedFolderId): Folder | undefined {
    const relativePath = reservedFolderRelativePath(id);
    return this.getFolderByPath(`${this.root}/${relativePath}`);
  }

  /**
   * Whether `folderId` is the reserved folder `id` itself or sits anywhere
   * beneath it (null = vault root, never inside one). The one ancestry
   * walk for "is this content inside Templates/Archive/…".
   */
  isFolderWithinReservedFolder(folderId: string | null, id: ReservedFolderId): boolean {
    const reserved = this.getReservedFolder(id);

    if (!reserved) {
      return false;
    }

    let current = folderId;

    while (current) {
      if (current === reserved.id) {
        return true;
      }

      current = this.getFolder(current)?.parentId ?? null;
    }

    return false;
  }

  /**
   * Returns true when the folder is a top-level reserved application
   * infrastructure folder (Archive, Inbox, Templates, Daily Notes, .clutter).
   * Nested folders under reserved roots are not reserved.
   */
  isReservedFolder(folder: Folder): boolean {
    if (folder.parentId !== null) {
      return false;
    }

    return isReservedTopLevelFolderPath(this.root, folder.path);
  }

  /**
   * Every folder nested (at any depth) inside folderId, every page whose
   * parentId is that folder or one of those nested folders (ADR-024), and
   * every resource whose parentId is that folder or one of those nested
   * folders (same subtree-membership rule as pages, extended once
   * VaultResource needed to participate in the same cascade — a resource
   * has no descendants of its own, so it only ever appears as a leaf here,
   * never contributing to `folders`). A pure read, freely callable from
   * anywhere — not a mutation method.
   *
   * The one implementation of this subtree walk: removeFolder() uses it
   * to know what to delete, moveFolder() uses the equivalent inline
   * (recomputing paths rather than removing, so it isn't a drop-in
   * consumer of this exact shape), and the Persistence Gate's cascade
   * delete (ADR-024 §5) uses it to know what to delete from disk, in the
   * same order, before calling removeFolder(). A future descendant-count
   * UI (e.g. a delete-confirmation dialog) is the same read, not a new one.
   */
  getDescendantFoldersAndPages(folderId: string): {
    readonly folders: readonly Folder[];
    readonly pages: readonly Page[];
    readonly resources: readonly VaultResource[];
  } {
    const folder = this.foldersById.get(folderId);

    if (!folder) {
      throw new Error(`Unknown folder: ${folderId}`);
    }

    const descendantFolders = [...this.foldersById.values()].filter(
      (candidate) =>
        candidate.id !== folderId &&
        VaultPath.isDescendantOf(candidate.path, folder.path)
    );

    const subtreeFolderIds = new Set([folderId, ...descendantFolders.map((f) => f.id)]);

    const pages = [...this.pagesById.values()].filter(
      (page) => page.parentId !== null && subtreeFolderIds.has(page.parentId)
    );

    const resources = [...this.resourcesById.values()].filter(
      (resource) => resource.parentId !== null && subtreeFolderIds.has(resource.parentId)
    );

    return { folders: descendantFolders, pages, resources };
  }

  *folders(): IterableIterator<Folder> {
    yield* this.foldersById.values();
  }
  *tags(): IterableIterator<Tag> {
    yield* this.tagsByName.values();
  }

  /**
   * Direct lookup by Tag's one natural identity — name (a Tag has no
   * separate id/path axis the way Page/Folder do). Mirrors getPage(id)/
   * getFolder(id): O(1) via the same map tags()/refreshProjections()
   * already maintain, not a new index. Exact match on the as-typed
   * casing tags() itself preserves — callers that only have a
   * differently-cased name should normalize before calling this, the
   * same way TagBuilder/TagOperations already do at their own comparison
   * points.
   */
  getTagByName(name: string): Tag | undefined {
    return this.tagsByName.get(name) ?? this.tagsByKey.get(normalizeTagName(name));
  }


  /**
   * Every task Clutter shows in a task list. A task inside a template is
   * not a real task — it is the raw material of a note that doesn't exist
   * yet — so tasks living in the Templates folder (or anywhere beneath it)
   * are never yielded; this is the one place that rule lives, so every
   * task surface (sidebar, collection pages) inherits it. Checked against
   * the page's current folder at read time, so moving a note into or out
   * of Templates takes effect immediately.
   */
  *tasks(): IterableIterator<TaskOccurrence> {
    // Preserve filtering by the occurrence's source id, including constructor-supplied tasks.
    const groups = this.initialTasks !== null ? [this.initialTasks] : this.tasksByPage!.values();
    for (const group of groups) {
      for (const task of group) {
        const page = this.pagesById.get(task.sourcePageId);
        if (page && this.isFolderWithinReservedFolder(page.parentId, 'templates')) continue;
        if (page && this.isPageEffectivelyArchived(page)) continue;
        yield task;
      }
    }
  }

  /**
   * Lazy: rebuilds only if invalidated by a mutation since the last call to
   * embeds() or knowledgeGraph() (see ensureLazyProjectionsFresh()).
   */
  embeds(): Iterable<Embed> {
    this.ensureLazyProjectionsFresh();
    return this._embeds!;
  }

  get tagCount(): number {
    return this.tagsByName.size;
  }

  get taskCount(): number {
    return this.projectedTaskCount;
  }

  get embedCount(): number {
    this.ensureLazyProjectionsFresh();
    return this._embeds!.length;
  }

  get folderCount(): number {
    return this.foldersById.size;
  }

  /**
   * Lazy: rebuilds only if invalidated by a mutation since the last call to
   * embeds() or knowledgeGraph() (see ensureLazyProjectionsFresh()).
   */
  knowledgeGraph(): KnowledgeGraph {
    this.ensureLazyProjectionsFresh();
    return this._knowledgeGraph!;
  }

  /**
   * Rebuilds tags and tasks from the current set of Pages, and invalidates
   * (but does not rebuild) embeds and the knowledge graph.
   *
   * Tags/tasks have real, already-shipped consumers, so they stay eagerly
   * correct on every mutation — the same trade this method always made.
   * Embeds/knowledgeGraph retain the lazy lifecycle from ADR-004/ADR-016:
   * References is a shipped consumer, but stacked mutations still need
   * only one rebuild, when embeds()/knowledgeGraph()/embedCount is read.
   *
   * Projections are disposable and always fully reconstructable from Pages,
   * the authoritative source of truth, whichever way they rebuild — this
   * only changes *when* embeds/knowledgeGraph recompute, never whether they
   * can drift from the Pages they were derived from.
   */
  private refreshProjections(): void {
    this.tagIndex = TagIndex.build(this.activePages(), this.tagMetadata);
    this.publishTags();
    this.refreshTasks();
  }

  /**
   * The incremental counterpart of refreshProjections() for a mutation that
   * changed exactly one page: only that page's tag contribution is
   * replaced (`page` set) or dropped (`removedPageId` set); every other
   * page is left alone. Tasks likewise update one source contribution once seeded.
   */
  private refreshProjectionsForPage(change: {
    readonly page?: Page;
    readonly removedPageId?: string;
  }): void {
    const seeded = this.tagIndex !== null;
    const index = this.tagIndex ?? TagIndex.build(this.activePages(), this.tagMetadata);
    this.tagIndex = index;

    if (seeded) {
      if (change.page) {
        // An archived page contributes nothing; archiving removes its contribution, restoring re-adds it.
        if (this.isPageEffectivelyArchived(change.page)) {
          index.removePage(change.page.id);
        } else {
          index.upsertPage(change.page);
        }
      }

      if (change.removedPageId) {
        index.removePage(change.removedPageId);
      }
    }

    this.publishTags();
    if (this.tasksByPage === null) {
      this.refreshTasks();
    } else {
      if (change.page) this.setTaskContribution(change.page);
      if (change.removedPageId) {
        this.projectedTaskCount -= this.tasksByPage.get(change.removedPageId)?.length ?? 0;
        this.tasksByPage.delete(change.removedPageId);
      }
      this.invalidateLazyProjections();
    }
  }

  private publishTags(): void {
    const tags = this.tagIndex!.tags();

    if (tags === this.publishedTags) {
      return;
    }

    this.publishedTags = tags;
    this.tagsByName.clear();
    this.tagsByKey.clear();

    for (const tag of tags) {
      this.tagsByName.set(tag.name, tag);
      this.tagsByKey.set(normalizeTagName(tag.name), tag);
    }
  }

  private setTaskContribution(page: Page): void {
    const index = this.tasksByPage!;
    const next = this.isPageEffectivelyArchived(page) ? [] : page.analysis.tasks;
    this.projectedTaskCount += next.length - (index.get(page.id)?.length ?? 0);
    index.set(page.id, next);
  }

  private refreshTasks(): void {
    this.initialTasks = null;
    this.tasksByPage = new Map();
    this.projectedTaskCount = 0;
    for (const page of this.pagesById.values()) this.setTaskContribution(page);
    this.invalidateLazyProjections();
  }

  private invalidateLazyProjections(): void {
    this._embeds = null;
    this._knowledgeGraph = null;
  }

  /**
   * The single place embeds/knowledgeGraph actually rebuild. Called only
   * from their own accessors — never from refreshProjections() — so a
   * mutation invalidates them without paying their rebuild cost until
   * something asks for the result.
   */
  private ensureLazyProjectionsFresh(): void {
    if (this._embeds !== null && this._knowledgeGraph !== null) {
      return;
    }

    const lazy = this.projectionBuilder.buildLazy(this.activePages(), this.root, this);

    this._embeds = lazy.embeds;
    this._knowledgeGraph = lazy.knowledgeGraph;
  }

  /** Raw, unsorted parent membership. Fresh arrays of current canonical entities. */
  pagesInParent(parentId: string | null): Page[] {
    this.pagesByParent ??= indexParents(this.pagesById.values());
    return resolveParent(this.pagesByParent, this.pagesById, parentId);
  }

  foldersInParent(parentId: string | null): Folder[] {
    this.foldersByParent ??= indexParents(this.foldersById.values());
    return resolveParent(this.foldersByParent, this.foldersById, parentId);
  }

  resourcesInParent(parentId: string | null): VaultResource[] {
    this.resourcesByParent ??= indexParents(this.resourcesById.values());
    return resolveParent(this.resourcesByParent, this.resourcesById, parentId);
  }

  getPage(id: string): Page | undefined {
    return this.pagesById.get(id);
  }

  subscribe(listener: VaultChangeListener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(event: VaultChangeEvent): void {
    // Publish resource evidence before observers re-resolve a projection.
    // A moved resource can return to an earlier URL, so retire that
    // request identity too. Ordinary page or preference changes do not.
    switch (event.type) {
      case 'resource-added': case 'resource-changed': case 'resource-observed': case 'resource-moved':
        this.resourceContentRevisions.set(event.resourceId, ++this.resourceContentClock);
        break;
      case 'resource-removed':
        this.resourceContentRevisions.delete(event.resourceId);
        break;
    }
    // Invalidate derived membership before any observer can read it.
    // Metadata replacement resolves the current object through the canonical id map.
    switch (event.type) {
      case 'page-added': case 'page-removed': case 'page-moved':
        this.pagesByParent = null;
        break;
      case 'resource-added': case 'resource-removed': case 'resource-moved':
        this.resourcesByParent = null;
        break;
      case 'folder-added':
        this.foldersByParent = null;
        break;
      case 'folder-moved': case 'folder-removed':
        this.foldersByParent = this.pagesByParent = this.resourcesByParent = null;
        break;
    }
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  /**
   * Updates the current tag presentation metadata and rebuilds the tags()
   * projection from it, exactly like any other mutation rebuilds eager
   * projections — no second rebuild path, no second projection lifecycle.
   *
   * Called only by TagOperations (see ARCHITECTURE_RULES.md rule 3's
   * caller list — this is a narrow, documented addition to it, mirroring
   * ADR-014's DailyNoteService.ensurePage() exception: tag metadata is
   * presentation configuration, not Vault domain content written through
   * the Persistence Gate, so the concurrency rationale behind restricting
   * mutation methods to Gate/Sync doesn't apply here). PagePersistenceCoordinator
   * and VaultSyncService never call this and never reference tags.json.
   */
  /** The tag definitions currently applied (what setTagMetadata last received). */
  tagMetadataSnapshot(): ReadonlyMap<string, TagMetadataEntry> {
    return this.tagMetadata;
  }

  /**
   * Ids of the pages that use the tag `name` (any spelling) — the TagIndex's
   * own tag → pages answer: a page counts once whether the tag is an inline
   * `#tag` in its body, a frontmatter `tags` entry, or both, so its length is
   * exactly `Tag.usageCount`. O(that tag's pages): the index is built once
   * (here, if no mutation has seeded it yet) and then only updated
   * incrementally, so this never scans the vault per call.
   */
  pageIdsForTag(name: string): readonly string[] {
    this.tagIndex ??= TagIndex.build(this.activePages(), this.tagMetadata);

    return this.tagIndex.pageIdsFor(normalizeTagName(name));
  }

  setTagMetadata(metadata: ReadonlyMap<string, TagMetadataEntry>): void {
    this.tagMetadata = metadata;

    if (this.tagIndex) {
      // Definitions changed, usage did not: swap them in without
      // re-reading a single page.
      this.tagIndex.setDeclared(metadata);
      this.publishTags();
    } else {
      this.refreshProjections();
    }

    this.notify({ type: 'tag-metadata-changed' });
  }

  /**
   * Replaces an existing page with a newer immutable instance.
   *
   * Used after successful persistence so the in-memory Vault reflects the
   * latest committed document without rebuilding the entire Vault. Reused
   * for both a pure content save (path unchanged — save, external content
   * edit) and a cross-path operation whose caller already decided the
   * final path (archive, restore) — `type` is recomputed from `page.path`
   * either way (resolvePageType), a no-op for the former, correct for the
   * latter. Callers (PageRebuilder) no longer need to get this right
   * themselves.
   */
  replacePage(page: Page): void {
    const existing = this.pagesById.get(page.id);

    if (!existing) {
      throw new Error(`Cannot replace unknown page: ${page.id}`);
    }

    if (existing.path !== page.path) {
      this.assertPathAvailable(page.path);
    }

    const resolved: Page = {
      ...page,
      type: resolvePageType(this.root, page.path, page.metadata),
    };

    this.pagesById.set(resolved.id, resolved);

    if (existing.path !== resolved.path) {
      this.pagesByPath.delete(existing.path);
    }

    this.pagesByPath.set(resolved.path, resolved);
    if (existing.parentId !== resolved.parentId) this.pagesByParent = null;
    this.refreshProjectionsForPage({ page: resolved });

    if (existing.path === page.path) {
      this.notify({
        type: 'page-changed',
        pageId: page.id,
      });
    } else {
      this.notify({
        type: 'page-moved',
        pageId: page.id,
        path: page.path,
      });
    }
  }

  addPage(page: Page): void {
    if (this.pagesById.has(page.id)) {
      throw new Error(`Page already exists: ${page.id}`);
    }

    this.assertPathAvailable(page.path);

    this.pagesById.set(page.id, page);
    this.pagesByPath.set(page.path, page);
    this.refreshProjectionsForPage({ page });

    this.notify({
      type: 'page-added',
      pageId: page.id,
    });
  }

  /**
   * Registers a newly discovered resource as the Vault's live source of
   * truth — the resource-scoped counterpart to addPage()/addFolder().
   * Unlike those two, this has no app-initiated caller yet (there is still
   * no 'create-resource' Gate kind — resource creation stays out of scope
   * per the approved Resource mutation design): the only caller is Sync,
   * reconciling a resource file that appeared on disk after Vault was
   * already built. No refreshProjections() call, same reasoning
   * updateResourcePath()/removeResource() already establish: a resource
   * contributes to no tag/task/embed/knowledge-graph projection.
   */
  addResource(resource: VaultResource): void {
    if (this.resourcesById.has(resource.id)) {
      throw new Error(`Resource already exists: ${resource.id}`);
    }

    this.assertResourcePathAvailable(resource.path);

    this.resourcesById.set(resource.id, resource);
    this.resourcesByPath.set(resource.path, resource);

    this.notify({
      type: 'resource-added',
      resourceId: resource.id,
    });
  }

  /**
   * Replaces a resource's file metadata (size / timestamps, ADR-038) after
   * Sync re-reads it for a file that changed in place. No path change, so
   * only the by-id and by-path entries are refreshed; no
   * refreshProjections() call, same reasoning as updateResourcePath().
   * A no-op when nothing differs, unless Sync explicitly reports a
   * possible byte change. Identical stat facts do not prove equal content.
   */
  updateResourceMetadata(resourceId: string, metadata: VaultResourceMetadata | undefined,
    contentMayHaveChanged = false): void {
    const resource = this.resourcesById.get(resourceId);

    if (!resource) {
      throw new Error(`Cannot update metadata of unknown resource: ${resourceId}`);
    }

    if (
      resource.metadata?.size === metadata?.size &&
      resource.metadata?.createdAt === metadata?.createdAt &&
      resource.metadata?.modifiedAt === metadata?.modifiedAt
    ) {
      if (contentMayHaveChanged) this.notify({ type: 'resource-observed', resourceId });
      return;
    }

    const { metadata: _previous, ...rest } = resource;
    const updatedResource: VaultResource = metadata ? { ...rest, metadata } : rest;

    this.resourcesById.set(resourceId, updatedResource);
    this.resourcesByPath.set(updatedResource.path, updatedResource);

    this.notify({
      type: 'resource-changed',
      resourceId,
    });
  }

  /**
   * Permanently removes a resource — the resource-scoped counterpart to
   * removePage(), backing the Gate's 'delete-resource' kind (and Sync's
   * external-resource-delete reconciliation). No refreshProjections()
   * call, same reasoning as updateResourcePath(): a resource contributes
   * to no tag/task/embed/knowledge-graph projection.
   */
  removeResource(resourceId: string): void {
    const resource = this.resourcesById.get(resourceId);

    if (!resource) {
      throw new Error(`Cannot remove unknown resource: ${resourceId}`);
    }

    this.resourcesById.delete(resourceId);
    this.resourcesByPath.delete(resource.path);

    this.notify({
      type: 'resource-removed',
      resourceId,
    });
  }

  removePage(pageId: string): void {
    const page = this.pagesById.get(pageId);

    if (!page) {
      throw new Error(`Cannot remove unknown page: ${pageId}`);
    }

    this.pagesById.delete(pageId);
    this.pagesByPath.delete(page.path);
    this.refreshProjectionsForPage({ removedPageId: pageId });

    this.notify({
      type: 'page-removed',
      pageId,
    });
  }

  /**
   * Updates a page's path/parentId — the one Vault mutation both a pure
   * folder move (filename unchanged) and a rename (filename changes, same
   * parent) share, per PagePathResolver.resolveRenamePath's use of this
   * same method. `name` is recomputed from the new path every time (mirrors
   * moveFolder's `name: VaultPath.filename(path)` recompute for folders) —
   * a no-op for a plain move, since the filename doesn't change; correct
   * for a rename, since it does. `type` is recomputed the same way: a
   * page's Daily Note vs. Note role is a pure function of its current path
   * (resolvePageType), never persisted frontmatter — this is the one Vault
   * mutation both app-initiated move/rename/restore (MoveService.movePage)
   * and an external filesystem move (VaultSyncService.handleMoved's common
   * case) share, so enforcing the invariant here covers both without
   * duplicating the rule in either caller.
   */
  updatePagePath(
    pageId: string,
    path: string,
    parentId: string | null
  ): void {
    const page = this.pagesById.get(pageId);

    if (!page) {
      throw new Error(`Cannot move unknown page: ${pageId}`);
    }

    if (page.path === path && page.parentId === parentId) {
      return;
    }

    this.assertPathAvailable(path, pageId);

    this.pagesByPath.delete(page.path);

    const updatedPage: Page = {
      ...page,
      name: VaultPath.pageName(path),
      type: resolvePageType(this.root, path, page.metadata),
      path,
      parentId,
    };

    this.pagesById.set(pageId, updatedPage);
    this.pagesByPath.set(path, updatedPage);
    this.refreshProjections();

    this.notify({
      type: 'page-moved',
      pageId,
      path,
    });
  }

  /**
   * Updates a resource's path/parentId — the VaultResource counterpart to
   * updatePagePath(), same shape: `id` is never recomputed (unlike
   * ResourceBuilder's own path-derived id at scan time — see §3b — this
   * in-place mutation deliberately keeps the resource's existing id stable
   * for the rest of the running session, mirroring how updatePagePath never
   * re-derives a page's id from its new path either). `name` is recomputed
   * from the new path every time via VaultPath.filename() — not
   * VaultPath.pageName() — matching ResourceBuilder's own
   * `name: VaultPath.filename(file.path)` (a resource's display name keeps
   * its extension, unlike a page's). `kind` is carried over unchanged
   * (spread), since neither a move nor a rename ever changes what kind of
   * file a resource is. No refreshProjections() call: unlike a page, a
   * resource contributes to no tag/task/embed/knowledge-graph projection,
   * so a path change here has nothing downstream to invalidate.
   */
  updateResourcePath(
    id: string,
    path: string,
    parentId: string | null
  ): void {
    const resource = this.resourcesById.get(id);

    if (!resource) {
      throw new Error(`Cannot move unknown resource: ${id}`);
    }

    if (resource.path === path && resource.parentId === parentId) {
      return;
    }

    this.assertResourcePathAvailable(path, id);

    this.resourcesByPath.delete(resource.path);

    const updatedResource: VaultResource = {
      ...resource,
      name: VaultPath.filename(path),
      path,
      parentId,
    };

    this.resourcesById.set(id, updatedResource);
    this.resourcesByPath.set(path, updatedResource);

    this.notify({
      type: 'resource-moved',
      resourceId: id,
      path,
    });
  }

  /**
   * Guards the "one path maps to one resource" invariant — the
   * resource-scoped counterpart to assertPathAvailable()/
   * assertFolderPathAvailable() below. Scoped to resourcesByPath only,
   * mirroring those two exactly: neither of them cross-checks against the
   * other entity collections either (a page's assertPathAvailable never
   * checks foldersByPath, and vice versa) — Page and Folder paths are
   * disjoint by construction today (a page path always ends in `.md`, a
   * folder path never does), so Vault has never needed a cross-entity
   * collision check, and this resource-scoped guard deliberately doesn't
   * introduce the first one. A resource's path also carries its own
   * extension (`.png`/`.pdf`, never `.md`), so the same disjointness holds
   * here without any new enforcement.
   */
  private assertResourcePathAvailable(path: string, exceptResourceId?: string): void {
    const occupant = this.getResourceByPathCaseInsensitive(path);

    if (occupant && occupant.id !== exceptResourceId) {
      throw new Error(`Path already in use by another resource: ${path}`);
    }
  }

  /**
   * Registers a newly created Folder as the Vault's live source of truth.
   *
   * Mirrors addPage(): folders otherwise enter the Vault only once, via the
   * startup scan (VaultBuilder) — this is the one other entry point, used
   * by FolderOperations.create() through the Persistence Gate.
   */
  addFolder(folder: Folder): void {
    if (this.foldersById.has(folder.id)) {
      throw new Error(`Folder already exists: ${folder.id}`);
    }

    this.assertFolderPathAvailable(folder.path);

    this.foldersById.set(folder.id, folder);
    this.foldersByPath.set(folder.path, folder);

    this.notify({
      type: 'folder-added',
      folderId: folder.id,
    });
  }

  /**
   * Guards the "one path maps to one folder" invariant, mirroring
   * assertPathAvailable's page equivalent.
   */
  private assertFolderPathAvailable(path: string): void {
    const occupant = this.getFolderByPathCaseInsensitive(path);

    if (occupant) {
      throw new Error(`Folder path already in use: ${path}`);
    }
  }

  moveFolder(folderId: string, path: string, parentId: string | null): void {
    const folder = this.foldersById.get(folderId);

    if (!folder) {
      throw new Error(`Unknown folder: ${folderId}`);
    }

    if (folder.path === path && folder.parentId === parentId) {
      return;
    }

    const { pagesInSubtree } = this.relocateFolderSubtree(folderId, path, parentId);

    if (pagesInSubtree.length > 0) {
      this.refreshProjections();
    }

    this.notify({
      type: 'folder-moved',
      folderId,
      path,
    });
  }

  /**
   * In-place metadata patch for a folder (e.g. favorite) — path/parentId
   * and everything else about identity are untouched, the folder-scoped
   * counterpart to replacePage() for a metadata-only page save. Projections
   * refresh only when the folder's `status` changes: a folder's metadata
   * carries no tags/links of its own, but becoming (or ceasing to be)
   * archived changes which pages beneath it are active.
   */
  updateFolderMetadata(folderId: string, patch: Partial<FolderMetadata>): void {
    const folder = this.foldersById.get(folderId);

    if (!folder) {
      throw new Error(`Unknown folder: ${folderId}`);
    }

    const updated: Folder = { ...folder, metadata: { ...folder.metadata, ...patch } };

    this.foldersById.set(folderId, updated);
    this.foldersByPath.set(updated.path, updated);

    // A folder becoming (or ceasing to be) archived changes which pages are active beneath it.
    if (patch.status !== undefined && patch.status !== folder.metadata.status) {
      this.refreshProjections();
    }

    this.notify({
      type: 'folder-changed',
      folderId,
    });
  }

  /**
   * ADR-026 §2: archives a folder by relocating its entire subtree as a
   * single directory move (reusing relocateFolderSubtree — the exact same
   * cascade moveFolder() uses, one aggregate over) into the vault's
   * reserved `Archive/` folder, then patching only the target folder's own
   * metadata. Descendant folders/pages get new paths but their own
   * `status`/`archivedAt`/etc. are left untouched — mirroring
   * ArchiveMetadataReconciler's existing principle that location inside
   * `Archive/` never by itself implies archived status, now applied to
   * folders (visibility for these untouched descendants is handled on the
   * read side by MembershipSelector.isEffectivelyArchived(), not here).
   *
   * `path`/`parentId` are the caller-resolved Archive/ destination
   * (FolderPathResolver.resolveArchiveDestination) — this method performs
   * no path resolution of its own, mirroring moveFolder()'s existing
   * division of responsibility.
   */
  archiveFolder(
    folderId: string,
    path: string,
    parentId: string,
    metadata: Pick<FolderMetadata, 'status' | 'archivedAt' | 'originalPath' | 'originalParentId'>
  ): void {
    const folder = this.foldersById.get(folderId);

    if (!folder) {
      throw new Error(`Unknown folder: ${folderId}`);
    }

    const { pagesInSubtree } = this.relocateFolderSubtree(folderId, path, parentId);

    const relocated = this.foldersById.get(folderId)!;
    const archived: Folder = {
      ...relocated,
      metadata: { ...relocated.metadata, ...metadata },
    };

    this.foldersById.set(folderId, archived);
    this.foldersByPath.set(archived.path, archived);

    if (pagesInSubtree.length > 0) {
      this.refreshProjections();
    }

    this.notify({
      type: 'folder-moved',
      folderId,
      path,
    });
  }

  /**
   * Symmetric counterpart to archiveFolder(): relocates the folder's whole
   * subtree back to `path`/`parentId` (the caller-resolved restore
   * destination — FolderPathResolver.resolveRestoreDestination) via the
   * same relocateFolderSubtree() cascade, then clears the target folder's
   * own archive metadata. Descendant folders/pages are relocated but their
   * own metadata is untouched, mirroring archiveFolder()'s identical rule.
   */
  restoreFolder(
    folderId: string,
    path: string,
    parentId: string | null,
    metadata: Pick<FolderMetadata, 'status' | 'archivedAt' | 'originalPath' | 'originalParentId'>
  ): void {
    const folder = this.foldersById.get(folderId);

    if (!folder) {
      throw new Error(`Unknown folder: ${folderId}`);
    }

    const { pagesInSubtree } = this.relocateFolderSubtree(folderId, path, parentId);

    const relocated = this.foldersById.get(folderId)!;
    const restored: Folder = {
      ...relocated,
      metadata: { ...relocated.metadata, ...metadata },
    };

    this.foldersById.set(folderId, restored);
    this.foldersByPath.set(restored.path, restored);

    if (pagesInSubtree.length > 0) {
      this.refreshProjections();
    }

    this.notify({
      type: 'folder-moved',
      folderId,
      path,
    });
  }

  /**
   * ADR-026's Sync amendment (external folder unarchive reconciliation):
   * Sync-only repair primitive, mirroring how `persistSyncedPageDocument`
   * reuses `replacePage()` for the page-side equivalent. Relocates the
   * folder (reusing the exact same `relocateFolderSubtree` cascade
   * `moveFolder()`/`archiveFolder()` already share) and applies an
   * arbitrary metadata correction to only the target folder's own
   * metadata — descendants are untouched, per the same principle
   * `archiveFolder()` already established for the archive-write direction.
   *
   * Mechanically near-identical to `archiveFolder()`, deliberately kept as
   * a separate, narrowly-named method rather than a second call site for
   * it: `archiveFolder()` is the app-initiated "become archived" write
   * (Gate-only caller); this is Sync's "external move revealed stale
   * metadata" repair (Sync-only caller, per this file's rule-3 restriction
   * — callable only from vault/persistence/ and vault/sync/). Two
   * different owners for two different conceptual operations, the same
   * reasoning ADR-026 §0/Alternative C already applied to Gate kind-naming
   * (`'archive'`/`'restore'` vs. `'archive-folder'`/`'restore-folder'`).
   *
   * A no-op relocation (path/parentId unchanged) is a valid, idempotent
   * call here — the startup reconciliation pass calls this against a
   * folder's already-current path (nothing moved, only metadata is stale),
   * unlike the live-sync caller, which always passes a genuinely new path.
   */
  correctFolderArchiveMetadata(
    folderId: string,
    path: string,
    parentId: string | null,
    metadata: Pick<FolderMetadata, 'status' | 'archivedAt' | 'originalPath' | 'originalParentId'>
  ): void {
    const folder = this.foldersById.get(folderId);

    if (!folder) {
      throw new Error(`Unknown folder: ${folderId}`);
    }

    const { pagesInSubtree } = this.relocateFolderSubtree(folderId, path, parentId);

    const relocated = this.foldersById.get(folderId)!;
    const corrected: Folder = {
      ...relocated,
      metadata: { ...relocated.metadata, ...metadata },
    };

    this.foldersById.set(folderId, corrected);
    this.foldersByPath.set(corrected.path, corrected);

    if (pagesInSubtree.length > 0) {
      this.refreshProjections();
    }

    this.notify({
      type: 'folder-moved',
      folderId,
      path,
    });
  }

  /**
   * The one implementation of "relocate a folder and its entire subtree to
   * a new path/parentId" — moveFolder() and archiveFolder() both call this,
   * differing only in what (if anything) they do to the target folder's own
   * metadata afterward. Collision checks, path-map updates, and id
   * stability for every descendant folder/page are identical for a plain
   * move and an archive-relocation (ADR-026 §0: "the persistence...
   * exactly what Vault.moveFolder()'s cascade already does").
   *
   * Unlike moveFolder(), this performs no same-destination no-op check —
   * callers that need one (moveFolder()) perform it themselves before
   * calling in, since archiveFolder() always expects a genuine relocation
   * into Archive/.
   */
  private relocateFolderSubtree(
    folderId: string,
    path: string,
    parentId: string | null
  ): {
    readonly descendantFolders: readonly Folder[];
    readonly pagesInSubtree: readonly Page[];
    readonly resourcesInSubtree: readonly VaultResource[];
  } {
    const folder = this.foldersById.get(folderId)!;
    const oldPrefix = folder.path;

    const selfOccupant = this.getFolderByPathCaseInsensitive(path);

    if (selfOccupant && selfOccupant.id !== folderId) {
      throw new Error(`Folder path already in use: ${path}`);
    }

    const descendantFolders = [...this.foldersById.values()].filter(
      (candidate) =>
        candidate.id !== folderId &&
        VaultPath.isDescendantOf(candidate.path, oldPrefix)
    );

    const folderPathUpdates = new Map<string, string>();
    folderPathUpdates.set(folderId, path);

    for (const descendant of descendantFolders) {
      folderPathUpdates.set(
        descendant.id,
        path + descendant.path.slice(oldPrefix.length)
      );
    }

    const folderCollisionPaths = indexCollisionPaths(this.foldersByPath.values());
    for (const [id, nextPath] of folderPathUpdates) {
      const occupant = folderCollisionPaths.get(VaultPath.caseInsensitiveKey(nextPath));

      if (occupant && occupant.id !== id && !folderPathUpdates.has(occupant.id)) {
        throw new Error(`Folder path already in use: ${nextPath}`);
      }
    }

    const subtreeFolderIds = new Set(folderPathUpdates.keys());
    const pagesInSubtree = [...this.pagesById.values()].filter(
      (page) => page.parentId !== null && subtreeFolderIds.has(page.parentId)
    );

    const pagePathUpdates = new Map<string, string>();

    for (const page of pagesInSubtree) {
      pagePathUpdates.set(
        page.id,
        path + page.path.slice(oldPrefix.length)
      );
    }

    const pageCollisionPaths = pagePathUpdates.size > 0 ? indexCollisionPaths(this.pagesByPath.values()) : null;
    for (const [id, nextPath] of pagePathUpdates) {
      const occupant = pageCollisionPaths!.get(VaultPath.caseInsensitiveKey(nextPath));

      if (occupant && occupant.id !== id && !pagePathUpdates.has(occupant.id)) {
        throw new Error(`Path already in use by another page: ${nextPath}`);
      }
    }

    // The resource-scoped counterpart to pagesInSubtree/pagePathUpdates
    // above — a resource nested inside this folder subtree must relocate
    // along with it, the same rule a nested page already followed. Added
    // once VaultResource needed to participate in the same cascade
    // Page/Folder already did (previously this method only knew about
    // folders/pages, silently leaving a nested resource's path/parentId
    // stale after its containing folder moved/archived/restored).
    const resourcesInSubtree = [...this.resourcesById.values()].filter(
      (resource) => resource.parentId !== null && subtreeFolderIds.has(resource.parentId)
    );

    const resourcePathUpdates = new Map<string, string>();

    for (const resource of resourcesInSubtree) {
      resourcePathUpdates.set(resource.id, path + resource.path.slice(oldPrefix.length));
    }

    const resourceCollisionPaths = resourcePathUpdates.size > 0 ? indexCollisionPaths(this.resourcesByPath.values()) : null;
    for (const [id, nextPath] of resourcePathUpdates) {
      const occupant = resourceCollisionPaths!.get(VaultPath.caseInsensitiveKey(nextPath));

      if (occupant && occupant.id !== id && !resourcePathUpdates.has(occupant.id)) {
        throw new Error(`Path already in use by another resource: ${nextPath}`);
      }
    }

    for (const descendant of descendantFolders) {
      this.foldersByPath.delete(descendant.path);
    }

    this.foldersByPath.delete(folder.path);

    for (const page of pagesInSubtree) {
      this.pagesByPath.delete(page.path);
    }

    for (const resource of resourcesInSubtree) {
      this.resourcesByPath.delete(resource.path);
    }

    // name is recomputed from the new path's filename — until ADR-024, this
    // method was only ever exercised by FolderOperations.create() (which
    // never changes an existing folder's basename), so a change to the
    // trailing path segment (a rename) never had a live caller to surface
    // this. moveFolder() covers both move and rename — the unified
    // 'move-folder' Gate kind calls it with a changed basename for a
    // rename, an unchanged one for a pure move, or both at once.
    const movedFolder: Folder = {
      ...folder,
      path,
      parentId,
      name: VaultPath.filename(path),
    };

    this.foldersById.set(folderId, movedFolder);
    this.foldersByPath.set(path, movedFolder);

    for (const descendant of descendantFolders) {
      const nextPath = folderPathUpdates.get(descendant.id)!;
      const updatedFolder: Folder = {
        ...descendant,
        path: nextPath,
      };

      this.foldersById.set(descendant.id, updatedFolder);
      this.foldersByPath.set(nextPath, updatedFolder);
    }

    for (const page of pagesInSubtree) {
      const nextPath = pagePathUpdates.get(page.id)!;
      // Same rule replacePage()/updatePagePath() already apply to a
      // directly-moved page: type is derived from the final path
      // (resolvePageType), never carried over from the pre-move value.
      // Without this, a Daily Note dragged out of Daily Notes/ only via
      // its ancestor folder moving (moveFolder/archiveFolder/restoreFolder
      // all share this cascade) would keep stale type: 'daily-note'.
      const updatedPage: Page = {
        ...page,
        path: nextPath,
        type: resolvePageType(this.root, nextPath, page.metadata),
      };

      this.pagesById.set(page.id, updatedPage);
      this.pagesByPath.set(nextPath, updatedPage);
    }

    for (const resource of resourcesInSubtree) {
      const nextPath = resourcePathUpdates.get(resource.id)!;
      const updatedResource: VaultResource = {
        ...resource,
        path: nextPath,
        name: VaultPath.filename(nextPath),
      };

      this.resourcesById.set(resource.id, updatedResource);
      this.resourcesByPath.set(nextPath, updatedResource);
      // Folder relocation publishes one aggregate event, not per-file
      // events. Advance affected identities before that notification.
      if (nextPath !== resource.path) {
        this.resourceContentRevisions.set(resource.id, ++this.resourceContentClock);
      }
    }

    return { descendantFolders, pagesInSubtree, resourcesInSubtree };
  }

  /**
   * Removes a folder and every page/folder nested inside it (ADR-024).
   *
   * Mirrors moveFolder's descendant-collection pattern exactly (same
   * VaultPath.isDescendantOf walk), since both need the same subtree —
   * moveFolder recomputes its paths, this deletes them outright. One
   * refreshProjections() call if any pages were removed, one
   * `folder-removed` notification for the whole operation regardless of
   * how many descendants it took with it — the same granularity
   * removePage/moveFolder already use, since no subscriber diffs event
   * payloads for per-descendant detail.
   *
   * Caller responsibility (Persistence Gate/Sync only, per rule 3): any
   * disk deletion for the folder's contents must already be complete (app-
   * initiated) or have already happened externally (sync) before this is
   * called — Vault performs zero filesystem I/O, here as everywhere else.
   */
  removeFolder(folderId: string): void {
    const folder = this.foldersById.get(folderId);

    if (!folder) {
      throw new Error(`Cannot remove unknown folder: ${folderId}`);
    }

    const { folders: descendantFolders, pages: pagesInSubtree, resources: resourcesInSubtree } =
      this.getDescendantFoldersAndPages(folderId);

    for (const page of pagesInSubtree) {
      this.pagesById.delete(page.id);
      this.pagesByPath.delete(page.path);
    }

    for (const resource of resourcesInSubtree) {
      this.resourcesById.delete(resource.id);
      this.resourcesByPath.delete(resource.path);
      this.resourceContentRevisions.delete(resource.id);
    }

    for (const descendant of descendantFolders) {
      this.foldersById.delete(descendant.id);
      this.foldersByPath.delete(descendant.path);
    }

    this.foldersById.delete(folderId);
    this.foldersByPath.delete(folder.path);

    if (pagesInSubtree.length > 0) {
      this.refreshProjections();
    }

    this.notify({
      type: 'folder-removed',
      folderId,
    });
  }

  /**
   * Guards the "one path maps to one page" invariant.
   *
   * pagesByPath is the canonical lookup by filesystem path; silently
   * overwriting an entry would orphan the page that previously held that
   * path — it would remain in pagesById but become unreachable by path.
   */
  private assertPathAvailable(path: string, exceptPageId?: string): void {
    const occupant = this.getPageByPathCaseInsensitive(path);

    if (occupant && occupant.id !== exceptPageId) {
      throw new Error(`Path already in use by another page: ${path}`);
    }
  }

  /**
   * Resolves a page by its canonical relative filesystem path.
   *
   * Used by startup, filesystem synchronization, imports, and other
   * workflows that begin with a filesystem location rather than a page ID.
   */
  getPageByPath(path: string): Page | undefined {
    return this.pagesByPath.get(path);
  }

  /**
   * Case-insensitive counterpart to getPageByPath() — same reasoning as
   * getFolderByPathCaseInsensitive() above, for a page's own collision
   * checks (PagePathResolver.createNotePath, MoveService's resolvers,
   * PageOperations.canRename).
   */
  getPageByPathCaseInsensitive(path: string): Page | undefined {
    for (const page of this.pagesByPath.values()) {
      if (VaultPath.equalsCaseInsensitive(page.path, path)) {
        return page;
      }
    }

    return undefined;
  }

  *pages(): IterableIterator<Page> {
    yield* this.pagesById.values();
  }

  *notes(): IterableIterator<Page> {
    for (const page of this.pagesById.values()) {
      if (page.type === 'note') {
        yield page;
      }
    }
  }

  *dailyNotes(): IterableIterator<Page> {
    for (const page of this.pagesById.values()) {
      if (page.type === 'daily-note' && !this.isPageEffectivelyArchived(page)) {
        yield page;
      }
    }
  }

  get pageCount(): number {
    return this.pagesById.size;
  }
}

function isReservedTopLevelFolderPath(
  vaultRoot: string,
  folderPath: string
): boolean {
  if (VaultPath.parentDirectory(folderPath) !== vaultRoot) {
    return false;
  }

  return RESERVED_FOLDER_NAMES.has(VaultPath.filename(folderPath));
}
