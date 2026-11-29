import {
  AssetMoveRefusedError,
  type AssetMoveFeedback,
  type AssetMoveReferenceSummary,
} from '../../vault/persistence/AssetMovePolicy';
import type {
  CreateFromSourceOutcome,
  ShippedFolderSource,
} from '../welcome-content/ShippedSource';
import { shippedSourceQueueKey, WrittenButNotRegisteredError } from '../welcome-content/ShippedSource';
import { NameTakenError } from '../NameTakenError';
import { Vault } from '../../vault/models/Vault';
import { Workspace } from '../../workspace/Workspace';
import { PagePersistenceCoordinator, type ReferenceMutationGuard } from '../../vault/persistence/PagePersistenceCoordinator';
import { FolderPathResolver } from '../../vault/persistence/FolderPathResolver';
import { FolderCreator } from './FolderCreator';
import type { DocumentRegistry } from '../../engine/DocumentRegistry';
import type { SaveCoordinator } from '../../engine/SaveCoordinator';
import { FieldEditState } from '../../engine/FieldEditState';
import { DocumentState } from '../../engine/DocumentState';
import type { Folder } from '../../vault/models/Folder';
import type { FolderMetadata } from '../../vault/models/FolderMetadata';
import { isDailyNotesFolderOrDescendant, type ReservedFolderId } from '../../vault/initialize/ReservedResources';
import { VaultPath } from '../../vault/ingest/VaultPath';
import { resolveFolderPathOrRoot } from '../../vault/persistence/resolveFolderPathOrRoot';
import {
  NO_REFERENCE_REWRITE,
  findReferencingPageIds,
  isRepresentableLinkTarget,
  pageLinkTarget,
  type ReferenceRewriteSummary,
} from '../page/pageReferenceRewrite';

/**
 * One page or folder inside a moving/renaming folder's own subtree, captured before the operation runs:
 * its id (stable across the move) and its WikiLink-relevant path as it was before — the pair
 * `rewriteReferencesAfterFolderMove` needs to compute that one target's old->new mapping entry once the
 * operation has actually resolved the folder's (and so every descendant's) real new path.
 */
interface FolderMoveReferenceEntry {
  readonly kind: 'page' | 'folder';
  readonly id: string;
  readonly oldPath: string;
}

/** What `captureReferenceRewriteBaseline` found before a folder move/rename actually ran. */
interface FolderMoveReferenceBaseline {
  readonly entries: readonly FolderMoveReferenceEntry[];
  readonly referencingPageIds: readonly string[];
}

/**
 * The folder-name channel's own debounce/ceiling — mirrors
 * PageOperations' TITLE_AUTOSAVE_DEBOUNCE_MS/CEILING_MS for the identical
 * reason: a folder rename is a real filesystem rename (here, a directory
 * rename cascading to every descendant's path), materially more expensive
 * than an in-place write, so it coalesces more aggressively than a typical
 * body-content autosave would. Placeholder values, not tuned ones, same
 * status as every other autosave-cadence constant in this codebase.
 */
export const FOLDER_NAME_AUTOSAVE_DEBOUNCE_MS = 4000;
export const FOLDER_NAME_AUTOSAVE_CEILING_MS = 60000;

/**
 * The same lifecycle ownership as PageOperations, scoped to folders.
 *
 * create() is eager and immediate-persist, unlike PageOperations' drafts —
 * there is no folder draft lifecycle. The UI is responsible for only
 * calling create() once the user has committed a valid name (see the
 * "New Folder" inline-rename row); this method receives confirmed intent,
 * not a name-in-progress, and persists on the very first call.
 *
 * delete()/rename() added by ADR-024; rename() shipped first as an
 * interim, explicitly time-boxed capability (same-parent only). move()
 * added once the Folder Picker UI existed to drive it, per the ADR's
 * implementation-sequencing amendment — both now share the Gate's unified
 * 'move-folder' kind, since Vault.moveFolder() was already one method for
 * both.
 *
 * delete()'s post-delete navigation (post-delete-navigation consistency
 * fix) mirrors PageOperations.delete()'s ADR-025 shape exactly — closes
 * every affected workspace entry (its own and every descendant page's),
 * then asks the same Composition-Root-injected fallback hook for a page
 * if nothing is left active. One implementation of "what happens after
 * the active resource disappears," shared by both facades.
 */
export class FolderOperations {
  /** Told when a move out of Assets was refused, or moved the files but could not update everything that points at them. */
  public assetMoveFeedback?: (feedback: AssetMoveFeedback) => void;

  /**
   * Told when a move or rename's WikiLink reference rewrite (move()/rename()'s own `pages` result, or
   * rename()'s return value — see rewriteReferencesAfterFolderMove()) could not update every reference
   * to something inside the moved/renamed subtree. The move/rename itself is never undone by this —
   * same "report, don't roll back" contract as PageOperations.rename()'s equivalent summary.
   */
  public pageReferenceFeedback?: (summary: ReferenceRewriteSummary) => void;

  /**
   * Per-folder name edit/save state — the folder-name channel's
   * counterpart to PageOperations' titleStates, using the exact same
   * FieldEditState<string> shape and SaveCoordinator channel primitives.
   * Lazily created on a folder's first commitName() call.
   */
  private readonly nameStates = new Map<string, FieldEditState<string>>();

  /** In-flight requestNameSave() promises, keyed by nameChannelKey — mirrors PageOperations' inFlightSaves dedup. */
  private readonly inFlightNameSaves = new Map<string, Promise<void>>();

  /**
   * Per-folder description edit/save state — the description channel's
   * counterpart to nameStates above (PageOperations.descriptionStates'
   * exact folder-scoped mirror): same FieldEditState<string> + SaveCoordinator
   * channel shape, but flushing through updateMetadata() instead of
   * rename() — a description edit is an ordinary metadata write, not a
   * directory rename, so it uses SaveCoordinator's own default autosave
   * cadence rather than the name channel's deliberately longer one.
   */
  private readonly descriptionStates = new Map<string, FieldEditState<string>>();

  /** In-flight requestDescriptionSave() promises, keyed by descriptionChannelKey — mirrors inFlightNameSaves. */
  private readonly inFlightDescriptionSaves = new Map<string, Promise<void>>();

  constructor(
    private readonly vault: Vault,
    private readonly workspace: Workspace,
    private readonly coordinator: PagePersistenceCoordinator,
    private readonly pathResolver: FolderPathResolver,
    private readonly folderCreator: FolderCreator,
    /**
     * Called before this facade changes Workspace's active target — a
     * page-agnostic navigation hook, not a page-specific callback:
     * FolderOperations has no concept of pages or persistence and must
     * not gain one just to flush an outgoing page's autosave
     * (autosave-execution-model.md §2, T5). The Composition Root supplies
     * the actual behavior (today: flush whatever page is active via
     * PageOperations.flushActivePage()) — this class only knows it must
     * call the hook, never what the hook does.
     */
    private readonly prepareNavigation: () => void,
    /**
     * ADR-024 §"Resolved product decisions" #2: delete()'s only reason to
     * touch page-editing state at all — ADR-083 now holds every affected
     * identity during physical deletion, then closes descendant sessions
     * and cancels timers only on success, as PageOperations does. FolderOperations still has
     * no concept of drafts/DocumentSession content — it only ever calls
     * close()/cancelTimers() by id, never reads or writes session state.
     */
    private readonly documentRegistry: DocumentRegistry,
    private readonly saveCoordinator: SaveCoordinator,
    /**
     * Post-delete-navigation consistency fix: the exact same
     * Composition-Root-injected hook PageOperations receives (ADR-025) —
     * not a second, folder-specific fallback mechanism. delete() calls
     * this only when, after closing its own workspace entry (and every
     * descendant page's), Workspace is left with no active page/folder at
     * all. FolderOperations still doesn't know what the fallback page is.
     */
    private readonly openFallbackPage: () => void,
    /**
     * Saves pending edits of the given pages (`PageOperations.flushPagesBeforeArchive`), supplied by
     * the Composition Root for the same reason `prepareNavigation` is: this facade has no concept of
     * page saves. archive() calls it for every open page beneath the folder and aborts if it throws.
     */
    private readonly flushPagesBeforeArchive: (pageIds: readonly string[]) => Promise<void> = () =>
      Promise.resolve(),
    /**
     * Told after a folder was permanently deleted, with every page that went with it (never for archive,
     * move or any other reversible operation). The folder counterpart of `PageOperations`' hook of the same
     * name: supplied by the Composition Root, decides nothing here.
     */
    private readonly onPagesPermanentlyDeleted: (pageIds: readonly string[]) => void = () => {},
    /**
     * `PageOperations.rewriteReferences()`, supplied by the Composition Root for the same reason
     * `prepareNavigation`/`flushPagesBeforeArchive` are: every page write — including the content
     * rewrite a moved/renamed folder's references need — goes through `PageOperations`, never through
     * this facade touching a page's body directly. `FolderOperations` only ever decides *which*
     * old->new targets are safe to rewrite and *who* references them (captureReferenceRewriteBaseline(),
     * below) — both decisions it alone has the folder-subtree knowledge to make — then hands that
     * already-decided mapping to this hook to actually execute and save.
     */
    private readonly rewriteReferences: (
      referencingPageIds: readonly string[],
      mapping: ReadonlyMap<string, string>,
      guard?: ReferenceMutationGuard
    ) => Promise<ReferenceRewriteSummary> = async () => NO_REFERENCE_REWRITE,
    /**
     * Told after a folder was permanently deleted, with the folder and every folder nested in it (same moment
     * as `onPagesPermanentlyDeleted`, never for an abandoned delete). Supplied by the Composition Root.
     */
    private readonly onFoldersPermanentlyDeleted: (folderIds: readonly string[]) => void = () => {},
    private readonly syncPageTemplateMarker: (pageId: string) => Promise<void> = async () => { throw new Error('Page template marker owner not wired'); },
    private readonly assertPagesReadyForArchive: (pageIds: readonly string[]) => void = () => {}
  ) {}

  /**
   * `options.recordHistory` (default true) passes straight through to
   * `workspace.openFolder()` — ADR-027. See PageOperations.open()'s
   * matching doc comment for who passes `false` and why.
   */
  public async open(
    folderId: string,
    options?: { readonly recordHistory?: boolean }
  ): Promise<void> {
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      throw new Error(`Folder not found: ${folderId}`);
    }

    this.prepareNavigation();
    // Navigation-away boundary for the outgoing folder's own pending name
    // edit — mirrors PageOperations.flushActivePage()'s guarantee that an
    // uncommitted, still-debouncing autosave can never survive a
    // navigation, extended to folders now that folder names are also
    // channel-backed.
    this.flushActiveFolder();
    this.workspace.openFolder(folderId, options);
  }

  /**
   * Flushes the workspace's currently active folder's name channel, if
   * dirty — the folder-name counterpart to PageOperations.flushActivePage().
   * Called before switching to a different folder (open(), above) and
   * before switching to a page (PageOperations.flushActivePage(), which
   * holds a reference to this class and calls this directly) — either
   * direction of navigation-away must flush an outgoing folder's pending
   * rename the same way.
   */
  public flushActiveFolder(): void {
    const activeFolderId = this.workspace.activeFolderId;

    if (activeFolderId) {
      void this.requestNameSave(activeFolderId);
      // Same navigation-away boundary, extended to the description
      // channel now that it exists — mirrors PageOperations.flushActivePage()'s
      // identical extension for pages.
      void this.requestDescriptionSave(activeFolderId);
    }
  }

  /**
   * Creates a new folder under parentId (null for the vault root — mirrors
   * PageOperations.create()'s nullable folderId; Folder.parentId is itself
   * string | null, so a facade that couldn't create at the root would be
   * unable to express a state the domain model already allows).
   *
   * Resolves a collision-free path, mints the folder's persisted id, and
   * enqueues the Gate's 'create-folder' operation — directory + .folder.md
   * + Vault registration all happen there, the one write path.
   */
  public async create(name: string, parentId: string | null): Promise<string> {
    this.assertNotInArchivedFolder(parentId, 'Cannot add to an archived folder');
    const destination = this.pathResolver.createFolderPath(parentId, name);
    const id = this.folderCreator.generateId();
    const content = this.folderCreator.buildContent(id);

    const result = await this.coordinator.enqueue(id, {
      kind: 'create-folder',
      path: destination.path,
      parentId: destination.parentId,
      content,
    });

    if (result.status !== 'folder-created') {
      throw new Error(
        `Failed to create folder at ${destination.path}: ${
          result.status === 'abandoned' ? result.reason : result.status
        }`
      );
    }

    return result.folder.id;
  }

  /**
   * ADR-067: the folder counterpart of `PageOperations.createFromSource` — enqueues exactly one Gate
   * `create-folder` with `source.content` as the folder's `.folder.md`, unchanged. The input is an opaque
   * `ShippedFolderSource`, minted only after the caller created the folder's directory exclusively, which is what
   * keeps this from ever adding a marker to a directory that was already there (the Gate's `create-folder` itself
   * creates the directory non-exclusively and would). Reserved folders (Templates) are not made here: they keep
   * `ensureReservedFolder`, the only way ADR-030 allows.
   *
   * Refuses, writing nothing, when the id is already a folder or the parent is not a live Vault folder (the Gate
   * never validates `parentId`). The checks and the `enqueue` call share one synchronous turn, Vault mutation is
   * synchronous, and the write runs under a queue slot that is never a folder id (`shippedSourceQueueKey`).
   */
  public async createFromSource(source: ShippedFolderSource): Promise<CreateFromSourceOutcome> {
    if (this.vault.getFolder(source.id)) return { status: 'skipped', reason: 'id-exists' };
    if (
      source.parentId !== null &&
      (!this.vault.getFolder(source.parentId) || this.vault.isFolderEffectivelyArchived(source.parentId))
    ) {
      return { status: 'skipped', reason: 'parent-unknown' };
    }

    const path = source.path;
    const result = await this.coordinator.enqueue(shippedSourceQueueKey(source), {
      kind: 'create-folder',
      path,
      parentId: source.parentId,
      content: source.content,
    });

    // For `create-folder`, `abandoned` only ever means the marker was written and the Vault then refused the folder (ADR-067).
    if (result.status === 'abandoned') throw new WrittenButNotRegisteredError(path, 'folder', result.reason);
    if (result.status !== 'folder-created') throw new Error(`Failed to create folder at ${path}: ${result.status}`);

    return { status: 'created', id: result.folder.id };
  }

  /**
   * Ensures a reserved folder (Daily Notes, Archive, Inbox, Templates,
   * .clutter) exists — recreating it, on disk and in Vault, if it was
   * deleted externally while the app kept running and Vault has already
   * reconciled the deletion away (VaultSyncService.handleDeleted). Not a
   * general "recreate any missing system folder on every operation"
   * sweep — callers ask for the one specific reserved folder their
   * capability actually needs (DailyNoteService.ensureFolderChain is the
   * first caller), when they've already found it missing.
   *
   * Idempotent — a no-op that returns the existing Folder if it's already
   * there — so a caller never needs its own existence check first.
   * Deliberately not the 'create-folder' kind create() above uses: this
   * enqueues 'ensure-reserved-folder', which writes no `.folder.md` (a
   * reserved folder never carries one — see runEnsureReservedFolder's own
   * doc comment) and resolves to the fixed reserved path, never a
   * collision-free user-chosen name.
   */
  public async ensureReservedFolder(
    reservedFolderId: ReservedFolderId
  ): Promise<Folder> {
    const result = await this.coordinator.enqueue(reservedFolderId, {
      kind: 'ensure-reserved-folder',
      reservedFolderId,
    });

    if (result.status !== 'folder-created') {
      throw new Error(
        `Failed to ensure reserved folder ${reservedFolderId}: ${
          result.status === 'abandoned' ? result.reason : result.status
        }`
      );
    }

    return result.folder;
  }

  /**
   * Deletes a folder and everything nested inside it (ADR-024). No
   * existence check of its own — relies on the Gate's dequeue-time guard
   * (runDeleteFolder abandons harmlessly for an unknown id), the same
   * pattern PageOperations.delete() already uses.
   *
   * Before enqueueing: closes every descendant page's open session and
   * cancels its pending autosave timer, mirroring PageOperations.delete()'s
   * single-page ordering — done here, synchronously, before the cascade
   * delete runs, so no save the UI could still trigger races the deletion.
   * (This does not address an open *draft* — one with no Vault page yet —
   * targeting a to-be-deleted folder; that is a narrower, separately
   * tracked gap, not one this method's cascade can see, since a draft
   * never appears in Vault.getDescendantFoldersAndPages' output.)
   *
   * The confirmation-before-calling-this decision for a non-empty folder
   * (ADR-024 §"Resolved product decisions" #1) lives in the UI, not here —
   * this method is an unconditional cascade once called, same as the
   * Gate's own runDeleteFolder.
   *
   * Post-delete navigation (consistency fix, mirrors PageOperations.delete()
   * exactly): every descendant page's workspace tab is closed via
   * workspace.closePage() — not just its DocumentRegistry session — and the
   * folder's own workspace entry via workspace.closeFolder(), so a deleted
   * folder (or a page nested inside it) can never remain the active view.
   * If that leaves Workspace with no active page/folder at all, the same
   * fallback hook PageOperations.delete() uses is asked for one. Neither
   * facade decides what the fallback is — both only recognize when one is
   * needed.
   */
  public async delete(folderId: string, options: { readonly allowActive?: boolean } = {}): Promise<void> {
    // Permanent delete belongs to the Archive: an active folder is archived first.
    if (
      this.vault.getFolder(folderId) &&
      !options.allowActive &&
      !this.vault.isFolderEffectivelyArchived(folderId)
    ) {
      throw new Error(`Cannot permanently delete a folder that is not archived: ${folderId}. Archive it first.`);
    }

    const expected = this.coordinator.structuralTargets(folderId, true);
    const descendantPageIds = expected.pageIds;
    const descendantFolderIds = expected.folderIds.filter(id => id !== folderId);

    // Checked again when the delete runs (not only above): a restore queued ahead of it must win.
    const result = await this.coordinator.enqueue(folderId, {
      kind: 'delete-folder',
      ...(!options.allowActive && { requireArchived: true }),
      editProof: { expected },
    });

    // Only when the Gate really deleted the folder: an `abandoned` delete (restored in the meantime, or already gone)
    // leaves every page, and so every piece of state derived from it, exactly as it was.
    if (result.status === 'folder-deleted') {
      for (const pageId of descendantPageIds) {
        this.documentRegistry.close(pageId);
        this.saveCoordinator.cancelTimers(pageId);
      }
      this.onPagesPermanentlyDeleted(descendantPageIds);
      this.onFoldersPermanentlyDeleted([...descendantFolderIds, folderId]);
    }

    // Navigation only reacts to what is actually gone from the Vault: after an `abandoned` delete the survivors keep
    // their tabs, and an active view that was never part of the subtree is never touched.
    const { activePageId, activeFolderId } = this.workspace;
    const activeWasDeleted =
      (activePageId !== null && descendantPageIds.includes(activePageId) && !this.vault.getPage(activePageId)) ||
      (activeFolderId !== null &&
        (activeFolderId === folderId || descendantFolderIds.includes(activeFolderId)) &&
        !this.vault.getFolder(activeFolderId));

    for (const pageId of descendantPageIds) {
      if (!this.vault.getPage(pageId)) {
        this.workspace.closePage(pageId);
      }
    }
    // Every folder that went with the subtree, not only its root. closeFolder() is a no-op unless that folder is the
    // active view. (The Composition Root's Vault subscription has usually already closed an active descendant, before
    // any observer could render it; this makes the facade correct on its own.)
    for (const goneFolderId of [...descendantFolderIds, folderId]) {
      if (!this.vault.getFolder(goneFolderId)) {
        this.workspace.closeFolder(goneFolderId);
        this.disposeNameState(goneFolderId);
        this.disposeDescriptionState(goneFolderId);
      }
    }

    if (activeWasDeleted && !this.workspace.activeView) {
      this.openFallbackPage();
    }
  }

  /**
   * Tears down a folder's name channel, if it has one — no armed timer or
   * live FieldEditState may outlive the folder it belongs to, mirroring
   * PageOperations.disposeTitleState() exactly.
   */
  private disposeNameState(folderId: string): void {
    const nameState = this.nameStates.get(folderId);

    if (!nameState) {
      return;
    }

    this.saveCoordinator.cancelTimers(this.nameChannelKey(folderId));
    nameState.markDisposed();
    this.nameStates.delete(folderId);
  }

  /** The description channel's counterpart to disposeNameState() — same contract. */
  private disposeDescriptionState(folderId: string): void {
    const descriptionState = this.descriptionStates.get(folderId);

    if (!descriptionState) {
      return;
    }

    this.saveCoordinator.cancelTimers(this.descriptionChannelKey(folderId));
    descriptionState.markDisposed();
    this.descriptionStates.delete(folderId);
  }

  /**
   * Synchronous pre-check for an explicit in-place folder rename — mirrors
   * PageOperations.canRename()/TagOperations.canRename() exactly: lets an
   * EditableText onCommit reject a colliding submitted name immediately,
   * without waiting on the async rename() call, which still re-checks
   * internally. An empty/whitespace name is never a collision here (it
   * resolves through the existing "Untitled" auto-generation instead,
   * unchanged) — this only rejects an exact, non-empty sibling-name match.
   */
  public canRename(folderId: string, name: string): boolean {
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      return false;
    }

    return !this.findRenameCollision(folder, name.trim());
  }

  /**
   * Synchronous pre-check for the New folder dialog, sharing the rename collision lookup.
   * The ordinary create() and Move picker still use the collision-free
   * destination resolver and its auto-suffix behavior. This never calls create()
   * itself and has no bearing on it. An empty/whitespace name is never a
   * collision here, same reasoning as canRename(): it resolves through the
   * existing "Untitled" auto-generation on actual create(), not a reject.
   */
  public canCreate(name: string, parentId: string | null): boolean {
    const trimmedName = name.trim();

    if (!trimmedName) {
      return true;
    }

    const parentPath = resolveFolderPathOrRoot(this.vault, parentId);

    return !this.findSiblingFolder(parentPath, trimmedName);
  }

  /**
   * The one exact-collision lookup behind canCreate() and (via
   * findRenameCollision below) canRename()/rename() — same folder scope,
   * same "own current path is not a collision with itself" exclusion
   * FolderPathResolver.resolveMoveDestination() already uses, but never
   * auto-suffixing: an occupied exact name is simply rejected. Deliberately
   * not reusing resolveMoveDestination()/createFolderPath() themselves
   * (their whole job is the auto-suffix behavior, which must stay
   * unchanged for an actual move or any other create call — see
   * move()/create(), below) — this is a distinct, narrower check.
   */
  private findSiblingFolder(
    parentPath: string,
    trimmedName: string,
    excludeFolderId?: string
  ): Folder | undefined {
    const occupant = this.vault.getFolderByPathCaseInsensitive(`${parentPath}/${trimmedName}`);

    return occupant && occupant.id !== excludeFolderId ? occupant : undefined;
  }

  private findRenameCollision(folder: Folder, trimmedName: string): Folder | undefined {
    if (!trimmedName) {
      return undefined;
    }

    return this.findSiblingFolder(VaultPath.parentDirectory(folder.path), trimmedName, folder.id);
  }

  /** `folderId`'s own WikiLink folder-link target (`Projects/`), or a page's ordinary target (`Projects/Roadmap`). */
  private referenceTarget(kind: 'page' | 'folder', path: string): string {
    const target = pageLinkTarget(path, this.vault.root);
    return kind === 'folder' ? `${target}/` : target;
  }

  /**
   * Everything move()/rename() need captured BEFORE the operation actually runs: every id whose
   * WikiLink-relevant path is about to change — the folder itself (its own folder-link target), every
   * folder nested inside it (ditto), and every descendant page (its ordinary link/embed target) — paired
   * with that path as it is right now, plus which pages anywhere in the vault currently reference any of
   * those old targets. Captured now because after the move the old text no longer resolves to anything,
   * and the old path is the one thing that identifies which links were meant for what moved — the exact
   * same reasoning as PageOperations.rename()'s single-target capture, extended to a whole subtree.
   *
   * `undefined` only for an unknown folderId — move()/rename() already have their own existence handling
   * for that (the Gate's 'abandoned' status), so this never needs to explain why.
   */
  private captureReferenceRewriteBaseline(folderId: string): FolderMoveReferenceBaseline | undefined {
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      return undefined;
    }

    const { folders, pages } = this.vault.getDescendantFoldersAndPages(folderId);

    const entries: FolderMoveReferenceEntry[] = [
      { kind: 'folder', id: folderId, oldPath: folder.path },
      ...folders.map((descendant) => ({ kind: 'folder' as const, id: descendant.id, oldPath: descendant.path })),
      ...pages.map((page) => ({ kind: 'page' as const, id: page.id, oldPath: page.path })),
    ];

    const oldTargets = new Set(entries.map((entry) => this.referenceTarget(entry.kind, entry.oldPath)));

    return {
      entries,
      referencingPageIds: findReferencingPageIds(
        this.vault.pages(),
        (id) => this.documentRegistry.get(id)?.currentRevision.markdown,
        oldTargets
      ),
    };
  }

  /**
   * The second half of move()/rename(): once the operation has succeeded (so every entry in `baseline`
   * has its real, final new path, including any collision auto-suffix the Gate's own resolution chose),
   * builds the old->new target mapping for the whole subtree and hands it to `rewriteReferences` (the
   * Composition-Root-injected `PageOperations.rewriteReferences()`) to actually rewrite and save —
   * `PageOperations.rewriteReferencesAfterRename()`'s single-target shape, batched over every target this
   * one operation moved at once, so a page referencing several of them is rewritten, and saved, once.
   *
   * Three checks drop a target from the mapping — never the whole operation, and never the whole batch
   * for one referencing page — mirroring rewriteReferencesAfterRename()'s own per-target safeguards:
   * - the entry is gone by the time this runs (nothing left to point at);
   * - it didn't actually move (same reasoning as a no-op rename: nothing to rewrite);
   * - something else now occupies its old path (the old text may mean that, not this — "old-path-reoccupied");
   * - its new path has no spelling `[[...]]`/`![[...]]` can carry ("unsupported-title").
   */
  private async rewriteReferencesAfterFolderMove(baseline: FolderMoveReferenceBaseline, installedPath: string): Promise<ReferenceRewriteSummary> {
    if (baseline.referencingPageIds.length === 0) {
      return NO_REFERENCE_REWRITE;
    }

    const mapping = new Map<string, string>();
    const rootPath = baseline.entries[0]!.oldPath;
    const moved: { entry: FolderMoveReferenceEntry; newPath: string }[] = [];

    for (const entry of baseline.entries) {
      const newPath = installedPath + entry.oldPath.slice(rootPath.length);
      const from = this.referenceTarget(entry.kind, entry.oldPath);
      const to = this.referenceTarget(entry.kind, newPath);
      if (from === to || !isRepresentableLinkTarget(to)) continue;
      mapping.set(from, to);
      moved.push({ entry, newPath });
    }

    if (mapping.size === 0) return NO_REFERENCE_REWRITE;
    const guard: ReferenceMutationGuard = {
      paths: moved.flatMap(({ entry, newPath }) => [entry.oldPath, newPath]),
      assertCurrent: () => {
        for (const { entry, newPath } of moved) {
          this.coordinator.assertRelocationCurrent(entry.kind, entry.id, entry.oldPath, newPath);
        }
      },
    };
    const summary = await this.rewriteReferences(baseline.referencingPageIds, mapping, guard);

    if (!summary.complete) {
      this.pageReferenceFeedback?.(summary);
    }

    return summary;
  }

  /**
   * Renames a folder in place — same parent only. Backed by the Gate's
   * unified 'move-folder' kind (ADR-024 §4's target shape): supplies the
   * folder's own current parentId as destinationFolderId, so the Gate's
   * dequeue-time resolution reparents it to exactly where it already is.
   *
   * Rejects an exact sibling-name collision synchronously, before ever
   * enqueueing to the Gate — same reasoning as
   * PageOperations.rename()'s equivalent check: the Gate's own
   * resolveMoveDestination() still auto-suffixes (unchanged, still correct
   * for an actual move, and for a race between this check and dequeue),
   * but this is now the one place a caller-visible duplicate folder name
   * is refused rather than silently renamed to "Folder 2". This is also
   * what protects the continuous, debounced name-autosave channel
   * (runRequestNameSave, below) for free — it already treats any throw
   * from this call as a save failure (nameState.markSaveFailed()), so a
   * collision now simply becomes one more reason this can throw.
   */
  public async rename(folderId: string, name: string): Promise<ReferenceRewriteSummary | undefined> {
    this.assertEditable(folderId);
    const folder = this.vault.getFolder(folderId);

    if (folder) {
      const collision = this.findRenameCollision(folder, name.trim());

      if (collision) {
        throw new NameTakenError(`A folder named "${collision.name}" already exists here.`, name.trim());
      }
    }

    // Captured before the rename changes it — see captureReferenceRewriteBaseline()'s doc comment.
    let baseline: FolderMoveReferenceBaseline | undefined;
    const captureReferences = () => { baseline = this.captureReferenceRewriteBaseline(folderId); };

    const result = await this.coordinator.enqueue(folderId, {
      kind: 'move-folder',
      destinationFolderId: folder?.parentId ?? null,
      name,
      captureReferences,
    });

    if (result.status !== 'folder-renamed' && result.status !== 'abandoned') {
      throw new Error(`Failed to rename folder ${folderId}: ${result.status}`);
    }

    if (result.status !== 'folder-renamed') {
      return undefined;
    }

    return baseline ? this.rewriteReferencesAfterFolderMove(baseline, result.folder.path) : NO_REFERENCE_REWRITE;
  }

  /**
   * Reparents a folder into an arbitrary destination folder (or the vault
   * root, via `null`), preserving its name. Backed by the same unified
   * 'move-folder' kind rename() uses — the Folder Picker UI calls this one
   * directly, with no `name`, one facade method mirroring
   * PageOperations.move()'s shape exactly. No existence check of its own,
   * same reasoning as delete()/rename() above.
   */
  public async move(
    folderId: string,
    destinationFolderId: string | null
  ): Promise<AssetMoveReferenceSummary | undefined> {
    this.assertEditable(folderId);
    this.assertNotInArchivedFolder(destinationFolderId, 'Cannot move into an archived folder');
    const wasInTemplates = this.vault.isFolderWithinReservedFolder(
      this.vault.getFolder(folderId)?.parentId ?? null,
      'templates'
    );

    // Captured before the move changes it — see captureReferenceRewriteBaseline()'s doc comment. Its
    // result is reported through pageReferenceFeedback, not this method's return value: that value's
    // shape (AssetMoveReferenceSummary | undefined) is the asset-reference-update contract already
    // relied on where it's read today, and WikiLink references are an unrelated kind of reference this
    // method just happens to also now carry across the same move.
    let baseline: FolderMoveReferenceBaseline | undefined;
    const captureReferences = () => { baseline = this.captureReferenceRewriteBaseline(folderId); };
    let result;

    try {
      result = await this.coordinator.enqueue(folderId, {
        kind: 'move-folder',
        destinationFolderId,
        captureReferences,
      });
    } catch (error) {
      // See ResourceOperations.moveResource: a refused move out of Assets is explained wherever the menu was.
      if (error instanceof AssetMoveRefusedError) {
        this.assetMoveFeedback?.({ kind: 'refused', message: error.message });
      }
      throw error;
    }

    if (result.status !== 'folder-renamed' && result.status !== 'abandoned') {
      throw new Error(`Failed to move folder ${folderId}: ${result.status}`);
    }

    if (result.status === 'folder-renamed') {
      await this.syncTemplateMarkers(
        folderId,
        wasInTemplates,
        this.vault.isFolderWithinReservedFolder(destinationFolderId, 'templates')
      );

      // Set only for an asset folder taken out of Assets: what happened to the references to the files in it.
      if (result.referenceUpdate && !result.referenceUpdate.complete) {
        this.assetMoveFeedback?.({ kind: 'incomplete', summary: result.referenceUpdate });
      }

      if (baseline) {
        await this.rewriteReferencesAfterFolderMove(baseline, result.folder.path);
      }

      return result.referenceUpdate;
    }

    return undefined;
  }

  /**
   * Keeps every descendant note's `kind: template` frontmatter (ADR-041) in step with where the
   * moved folder's subtree now lives — the folder-move counterpart of
   * PageOperations.move()'s syncTemplateMarker. The rule is the same shared evaluateTemplateMarker
   * and each rewrite goes through the Gate's existing page 'save' kind (its metadata patch), so
   * nothing here writes a file itself. Runs only when the subtree crossed the Templates boundary,
   * and a note whose marker is already right is not rewritten. Archived notes are skipped, like
   * PageOperations'. Every rewrite is attempted; if any fails the move is reported as failed
   * (the move itself is not undone — Sync's reconciliation repairs what was missed).
   */
  private async syncTemplateMarkers(
    folderId: string,
    wasInTemplates: boolean,
    nowInTemplates: boolean
  ): Promise<void> {
    const folder = this.vault.getFolder(folderId);

    if (!folder || wasInTemplates === nowInTemplates) {
      return;
    }

    const failures: string[] = [];

    for (const page of [...this.vault.pages()]) {
      if (!VaultPath.isDescendantOf(page.path, folder.path) || this.vault.isPageEffectivelyArchived(page)) {
        continue;
      }

      try {
        await this.syncPageTemplateMarker(page.id);
      } catch {
        failures.push(page.path);
      }
    }

    if (failures.length > 0) {
      throw new Error(
        `Moved folder ${folderId}, but the template marker could not be updated for: ${failures.join(', ')}`
      );
    }
  }

  /**
   * Read-only twin of move(): would moving `folderId` into `destinationFolderId` (`null` = the vault
   * root) be accepted? It runs the checks move() and the Gate's 'move-folder' kind run — archived
   * source or destination, Daily Notes, move zones, itself or a descendant — through the same
   * FolderPathResolver, and enqueues nothing. For UI that wants to offer a destination only when the
   * move would succeed (e.g. drag feedback), so it never re-states those rules itself.
   */
  public canMove(folderId: string, destinationFolderId: string | null): boolean {
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      return false;
    }

    try {
      this.assertEditable(folderId);
      this.assertNotInArchivedFolder(destinationFolderId, 'Cannot move into an archived folder');

      if (isDailyNotesFolderOrDescendant(this.vault.root, folder.path)) {
        return false;
      }

      this.pathResolver.resolveMoveDestination(folderId, destinationFolderId);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Archives a folder and its entire subtree as one operation (ADR-026):
   * relocates the whole directory into Archive/ via the Gate's
   * 'archive-folder' kind, same unconditional-cascade shape as delete() —
   * no existence check of its own, relies on the Gate's dequeue-time guard.
   * The UI-layer decision of whether a non-empty folder needs confirmation
   * before calling this lives at the call site (mirrors ADR-024's resolved
   * product decision #1 for delete()), not here.
   *
   * Unlike delete(), archive never touches Workspace — the folder still
   * exists, only relocated and restatused, so there is nothing to close
   * and no fallback is ever needed, whether or not `folderId` is the
   * active view. `Workspace` tracks the active view by folder id, and the
   * Gate's `archive-folder` dispatch already updates that same folder in
   * Vault in place (path + metadata only), so a currently open folder
   * simply keeps rendering itself at its new Archive/ location — the same
   * id-keyed reactivity that already makes rename/move-driven path changes
   * transparent to the open view. Descendant pages/sessions are untouched
   * for the same reason delete() cascades and archive() doesn't: archive
   * is soft, the subtree still exists.
   */
  public async archive(folderId: string): Promise<void> {
    if (this.vault.getFolder(folderId) && this.vault.isFolderEffectivelyArchived(folderId)) {
      throw new Error(`Folder is already archived: ${folderId}`);
    }

    // Never archive over unsaved changes: save every open page beneath the folder first (the archive
    // relocates the subtree, and saves to it are rejected afterwards). A failure aborts the archive.
    const expected = this.coordinator.structuralTargets(folderId, true);
    if (expected.folderIds.length) {
      // Closed pages may still have field channels. Include every page,
      // and every folder's pending name and description, before admission.
      await Promise.all([
        this.flushPagesBeforeArchive(expected.pageIds),
        ...expected.folderIds.flatMap(id => [this.requestNameSave(id), this.requestDescriptionSave(id)]),
      ]);
    }

    const result = await this.coordinator.enqueue(folderId, {
      kind: 'archive-folder',
      editProof: {
        expected,
        assertReady: targets => {
          this.assertPagesReadyForArchive(targets.pageIds);
          for (const id of targets.folderIds) {
            if ([this.nameStates.get(id), this.descriptionStates.get(id)].some(state =>
              state && (state.isDirty || state.state === DocumentState.Saving || state.state === DocumentState.SaveError))) {
              throw new Error(`Cannot archive: unsaved changes to folder ${id} could not be saved.`);
            }
          }
        },
      },
    });

    if (result.status !== 'folder-archived' && result.status !== 'abandoned') {
      throw new Error(`Failed to archive folder ${folderId}: ${result.status}`);
    }
  }

  /**
   * Restores a folder and its entire subtree as one operation (ADR-026's
   * follow-up milestone), mirroring archive()'s exact shape: unconditional
   * cascade, no existence check of its own, relies on the Gate's
   * dequeue-time guard. Same as archive(), never touches Workspace — the
   * folder still exists, only relocated and restatused, so a currently
   * open folder simply keeps rendering itself at its restored location.
   */
  public async restore(
    folderId: string,
    options: { readonly destinationFolderId?: string | null } = {}
  ): Promise<void> {
    // Rejects with RestoreNeedsDestinationError for a folder put in Archive/ from outside Clutter (no
    // recorded original location) until the caller supplies `destinationFolderId` (null = the vault root).
    const result = await this.coordinator.enqueue(folderId, {
      kind: 'restore-folder',
      ...(options.destinationFolderId !== undefined && { destinationFolderId: options.destinationFolderId }),
    });

    if (result.status !== 'folder-restored' && result.status !== 'abandoned') {
      throw new Error(`Failed to restore folder ${folderId}: ${result.status}`);
    }
  }

  /**
   * Metadata-only patch, backed by the Gate's 'update-folder-metadata'
   * kind — the folder-scoped counterpart to
   * PageOperations.updateMetadata(). Scoped to
   * `favorite`/`cover`/`coverHidden`/`coverLayout`/`icon`/`description` —
   * the only folder metadata fields with a shipped writer today (cover
   * added for the folder "Cover image" topbar action, coverHidden for
   * PageCover's "Hide" action, coverLayout for its "Layout" action,
   * description for the folder-description-editing milestone —
   * FolderMetadata/FolderFrontmatter already carried all of these, only
   * this facade's patch type was still narrower than what the Gate's
   * 'update-folder-metadata' operation already accepts,
   * `Partial<FolderMetadata>`); widen further when a real caller needs
   * another field, not speculatively. No
   * existence check of its own, same reasoning as archive()/restore()
   * above — the Gate's own dequeue-time guard abandons it if the folder is
   * gone by the time this dequeues.
   */
  public async updateMetadata(
    folderId: string,
    patch: Partial<
      Pick<
        FolderMetadata,
        | 'favorite'
        | 'cover'
        | 'coverCredit'
        | 'coverHidden'
        | 'coverLayout'
        | 'coverPositionAbove'
        | 'coverPositionSide'
        | 'icon'
        | 'description'
        | 'defaultTemplateId'
      >
    >,
    reference?: { readonly guard: ReferenceMutationGuard; readonly expectedCover: string }
  ): Promise<void> {
    this.assertEditable(folderId);
    const result = await this.coordinator.enqueue(folderId, {
      kind: 'update-folder-metadata',
      metadata: patch,
      requireEditable: true,
      ...(reference && { referenceGuard: reference.guard, expectedCover: reference.expectedCover }),
    });

    if (reference && result.status === 'abandoned') throw new Error(`Folder not found: ${folderId}`);
    if (
      result.status !== 'folder-metadata-updated' &&
      result.status !== 'abandoned'
    ) {
      throw new Error(`Failed to update folder ${folderId}: ${result.status}`);
    }
  }

  /** The name channel's SaveCoordinator key — distinct from `folderId` so it can never collide with any other channel keyed by the same id. */
  /**
   * An archived folder — or one inside an archived folder — is frozen: nothing about it changes until it
   * is restored (restore and delete are the exceptions, and do not come through here).
   */
  private assertEditable(folderId: string): void {
    if (this.coordinator.isStructuralEditBlocked(folderId)) throw new Error('Cannot edit while the item is being archived or deleted.');
    if (this.vault.getFolder(folderId) && this.vault.isFolderEffectivelyArchived(folderId)) {
      throw new Error(`Cannot edit archived folder: ${folderId}. Restore it before editing.`);
    }
  }

  /** Nothing is created in, or moved into, an archived folder. */
  private assertNotInArchivedFolder(folderId: string | null, message: string): void {
    if (folderId !== null && this.coordinator.isStructuralEditBlocked(folderId)) throw new Error('Cannot add to a folder being archived or deleted.');
    if (folderId !== null && this.vault.isFolderEffectivelyArchived(folderId)) {
      throw new Error(`${message}: ${folderId}`);
    }
  }

  private nameChannelKey(folderId: string): string {
    return `${folderId}:name`;
  }

  /**
   * Commits a folder's name in memory only — the name-channel counterpart
   * to PageOperations.commitTitle(), same contract: no Gate call, no
   * persistence, just arms the channel's own debounce/ceiling timers
   * (FOLDER_NAME_AUTOSAVE_DEBOUNCE_MS/CEILING_MS).
   */
  public commitName(folderId: string, name: string): void {
    this.assertEditable(folderId);
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      throw new Error(`Folder not found: ${folderId}`);
    }

    const nameState =
      this.nameStates.get(folderId) ?? new FieldEditState(folder.name);

    this.nameStates.set(folderId, nameState);
    nameState.commit(name);

    this.saveCoordinator.scheduleSave(
      this.nameChannelKey(folderId),
      () => {
        void this.requestNameSave(folderId);
      },
      {
        debounceMs: FOLDER_NAME_AUTOSAVE_DEBOUNCE_MS,
        ceilingMs: FOLDER_NAME_AUTOSAVE_CEILING_MS,
      }
    );
  }

  /**
   * The name channel's counterpart to PageOperations.requestTitleSave() —
   * same single-entry-point, coalescing, and never-throws contract. A
   * silent no-op if this folder has no name-editing activity.
   */
  public requestNameSave(folderId: string): Promise<void> {
    const key = this.nameChannelKey(folderId);
    const existing = this.inFlightNameSaves.get(key);

    if (existing) {
      return existing;
    }

    const promise = this.runRequestNameSave(folderId).finally(() => {
      if (this.inFlightNameSaves.get(key) === promise) {
        this.inFlightNameSaves.delete(key);
      }
    });

    this.inFlightNameSaves.set(key, promise);

    return promise;
  }

  private async runRequestNameSave(folderId: string): Promise<void> {
    const nameState = this.nameStates.get(folderId);

    if (!nameState) {
      return;
    }

    const key = this.nameChannelKey(folderId);

    for (;;) {
      const decision = this.saveCoordinator.evaluate(
        nameState.state,
        nameState.isDirty
      );

      if (decision === 'suppress') {
        return;
      }

      const value = nameState.currentValue;

      nameState.beginSave();
      this.saveCoordinator.beginChannelSave(key, value);

      try {
        await this.rename(folderId, value);

        if (this.saveCoordinator.completeChannelSave(key, value)) {
          nameState.markSaved(value);
        }
      } catch (error) {
        // A name a sibling folder already has is refused up front, not a failed save — see NameTakenError.
        if (error instanceof NameTakenError) {
          if (this.saveCoordinator.failChannelSave(key, value)) {
            nameState.markSaved(nameState.savedValue);
          }
          return;
        }

        if (this.saveCoordinator.failChannelSave(key, value)) {
          nameState.markSaveFailed();
        }
        return;
      }
    }
  }

  /**
   * Escape's channel-side counterpart (EditableText.onCancel): reverts the
   * name channel's pending value back to whatever's actually persisted and
   * cancels its armed timer — mirrors PageOperations.cancelTitleEdit()
   * exactly, same "cancel not-yet-executed work, never touch anything
   * already durable" scope.
   */
  public cancelNameEdit(folderId: string): void {
    const nameState = this.nameStates.get(folderId);

    if (!nameState) {
      return;
    }

    nameState.commit(nameState.savedValue);
    this.saveCoordinator.cancelTimers(this.nameChannelKey(folderId));
  }

  /** The description channel's SaveCoordinator key — distinct from `folderId`/nameChannelKey() so it can never collide with either. */
  private descriptionChannelKey(folderId: string): string {
    return `${folderId}:description`;
  }

  /**
   * Commits a folder's description in memory only — the description-channel
   * counterpart to commitName(), same contract, but armed with
   * SaveCoordinator's default autosave cadence (no debounceMs/ceilingMs
   * override) rather than the name channel's longer one, since a
   * description edit is an ordinary metadata write, not a directory rename.
   */
  public commitDescription(folderId: string, description: string): void {
    this.assertEditable(folderId);
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      throw new Error(`Folder not found: ${folderId}`);
    }

    const descriptionState =
      this.descriptionStates.get(folderId) ??
      new FieldEditState(folder.metadata.description ?? '');

    this.descriptionStates.set(folderId, descriptionState);
    descriptionState.commit(description);

    this.saveCoordinator.scheduleSave(this.descriptionChannelKey(folderId), () => {
      void this.requestDescriptionSave(folderId);
    });
  }

  /**
   * The description channel's counterpart to requestNameSave() — same
   * single-entry-point, coalescing, never-throws contract, flushing
   * through updateMetadata({ description }) instead of rename(). A silent
   * no-op if this folder has no description-editing activity.
   */
  public requestDescriptionSave(folderId: string): Promise<void> {
    const key = this.descriptionChannelKey(folderId);
    const existing = this.inFlightDescriptionSaves.get(key);

    if (existing) {
      return existing;
    }

    const promise = this.runRequestDescriptionSave(folderId).finally(() => {
      if (this.inFlightDescriptionSaves.get(key) === promise) {
        this.inFlightDescriptionSaves.delete(key);
      }
    });

    this.inFlightDescriptionSaves.set(key, promise);

    return promise;
  }

  private async runRequestDescriptionSave(folderId: string): Promise<void> {
    const descriptionState = this.descriptionStates.get(folderId);

    if (!descriptionState) {
      return;
    }

    const key = this.descriptionChannelKey(folderId);

    for (;;) {
      const decision = this.saveCoordinator.evaluate(
        descriptionState.state,
        descriptionState.isDirty
      );

      if (decision === 'suppress') {
        return;
      }

      const value = descriptionState.currentValue;

      descriptionState.beginSave();
      this.saveCoordinator.beginChannelSave(key, value);

      try {
        await this.updateMetadata(folderId, { description: value || null });

        if (this.saveCoordinator.completeChannelSave(key, value)) {
          descriptionState.markSaved(value);
        }
      } catch {
        if (this.saveCoordinator.failChannelSave(key, value)) {
          descriptionState.markSaveFailed();
        }
        return;
      }
    }
  }

  /**
   * Escape's channel-side counterpart (EditableText.onCancel) for the
   * description channel — mirrors cancelNameEdit() exactly.
   */
  public cancelDescriptionEdit(folderId: string): void {
    const descriptionState = this.descriptionStates.get(folderId);

    if (!descriptionState) {
      return;
    }

    descriptionState.commit(descriptionState.savedValue);
    this.saveCoordinator.cancelTimers(this.descriptionChannelKey(folderId));
  }

  /**
   * Shutdown flush for every folder with a dirty or in-flight name or
   * description channel — the folder counterpart to
   * PageOperations.flushAll(), called alongside it from Application.close().
   * Folders have no DocumentSession/body to flush, so this only ever
   * concerns these two channels.
   */
  /** Whether any folder's name or description change is dirty or still being saved (a synchronous snapshot). */
  public hasUnsavedWork(): boolean {
    const isUnsaved = (state: { isDirty: boolean; state: DocumentState }) =>
      state.isDirty || state.state === DocumentState.Saving;

    return [...this.nameStates.values()].some(isUnsaved) || [...this.descriptionStates.values()].some(isUnsaved);
  }

  public async flushAll(timeoutMs: number): Promise<void> {
    const dirtyOrSavingFolderIds = [...this.nameStates.entries()]
      .filter(
        ([, nameState]) =>
          nameState.isDirty || nameState.state === DocumentState.Saving
      )
      .map(([folderId]) => folderId);

    const dirtyOrSavingDescriptionFolderIds = [
      ...this.descriptionStates.entries(),
    ]
      .filter(
        ([, descriptionState]) =>
          descriptionState.isDirty ||
          descriptionState.state === DocumentState.Saving
      )
      .map(([folderId]) => folderId);

    if (
      dirtyOrSavingFolderIds.length === 0 &&
      dirtyOrSavingDescriptionFolderIds.length === 0
    ) {
      return;
    }

    const flushes = Promise.allSettled([
      ...dirtyOrSavingFolderIds.map((folderId) => this.requestNameSave(folderId)),
      ...dirtyOrSavingDescriptionFolderIds.map((folderId) =>
        this.requestDescriptionSave(folderId)
      ),
    ]);

    await Promise.race([
      flushes,
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }
}
