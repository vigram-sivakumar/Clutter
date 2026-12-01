import { contentIdentity } from '../../shared/identity/textFingerprint';
import { sameFolderMetadata } from '../persistence/folderMetadataDocument';
import { persistSyncedFolderDocument } from './persistSyncedFolderDocument';
import type { Vault } from '../models/Vault';
import type { Page } from '../models/Page';
import type { Folder } from '../models/Folder';
import type { VaultFileSystemWatcher } from '../providers/VaultFileSystemWatcher';
import type { VaultFileChange } from '../providers/VaultFileSystemWatcher';
import type { VaultFileSystem } from '../providers/VaultFileSystem';
import { InFlightPaths, ScopeExpansion, type AdmittedScope } from '../providers/InFlightPaths';
import { PageBuilder } from '../ingest/PageBuilder';
import { PageRebuilder } from '../ingest/PageRebuilder';
import { FolderBuilder } from '../ingest/FolderBuilder';
import { ResourceBuilder } from '../ingest/ResourceBuilder';
import { readPageFileTimes, readResourceMetadata } from '../ingest/readResourceMetadata';
import { classifySupportedResourceFile, type SupportedResourceKind } from '../ingest/SupportedResourceKind';
import { VaultScanner } from '../ingest/VaultScanner';
import type { VaultScanResult } from '../ingest/VaultScanResult';
import { buildDiscoveredEntities } from '../ingest/buildDiscoveredEntities';
import { resolveDuplicateId } from '../ingest/identity/resolveDuplicateId';
import type { DocumentRegistry } from '../../engine/DocumentRegistry';
import { DocumentTransaction } from '../../engine/DocumentTransaction';
import { FrontmatterParser, type ParsedMarkdown } from '../ingest/FrontmatterParser';
import { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import { VaultPath } from '../ingest/VaultPath';
import { isClutterInternalPath, isTaskInboxPath, taskInboxPath, TAG_METADATA_RELATIVE_PATH } from '../initialize/ReservedResources';
import type { TagMetadataStore } from '../persistence/TagMetadataStore';
import { tagMetadataEquals } from '../persistence/tagMetadataFile';
import type { IdGenerator } from '../../shared/identity/IdGenerator';
import { VaultSyncCoordinator, type SyncKey } from './VaultSyncCoordinator';
import {
  reconcilePageArchiveMetadata,
  reconcileFolderArchiveMetadata,
} from './reconcileArchiveMetadata';
import { isInsideArchiveFolder } from './ArchiveMetadataReconciler';
import { reconcilePageTemplateMarker } from './reconcileTemplateMetadata';
import { persistSyncedPageDocument } from './persistSyncedPageDocument';
import { confirmPathOrAncestorMissing } from './confirmFileMissing';

/** An observation belongs to one admitted reconciliation, never a live index. */
type RelocationEvidence = {
  readonly directories: readonly string[];
  readonly uniquePagePath: (id: string) => Promise<string | undefined>;
  readonly identityAt: (path: string) => Promise<string | undefined>;
  readonly uniquePersistedPath: (kind: 'page' | 'folder', id: string) => Promise<string | undefined>;
};

/** A positively proven, installed watcher-originated identity transition.
 * Not a permission to write: Application must revalidate at mutation admission. */
export interface ConfirmedRelocation {
  readonly kind: 'page' | 'folder';
  readonly id: string;
  readonly oldPath: string;
  readonly newPath: string;
}

type RelocationBaseline = Omit<ConfirmedRelocation, 'newPath'> & {
  readonly expectedPath: string;
  readonly status: string;
};
type RelocationObservation = {
  evidence?: Promise<RelocationEvidence>;
  readonly baseline: Map<string, RelocationBaseline>;
  readonly listings: Map<string, Promise<ReadonlySet<string> | null>>;
  deliver?: (facts: readonly ConfirmedRelocation[]) => void;
};

type RelocationParent = { readonly folder: Folder; readonly claimant?: Folder; readonly kind: 'new' | 'copy' | 'move' };

/** A refused repair reconciles its path at most this many times within this window. */
const STALE_RECONCILE_LIMIT = 3;
const STALE_RECONCILE_WINDOW_MS = 30_000;

export class VaultSyncService {
  private readonly unsubscribe: () => void;
  private readonly vault: Vault;
  private readonly fileSystem: VaultFileSystem;
  private readonly pageBuilder: PageBuilder;
  private readonly pageRebuilder: PageRebuilder;
  private readonly folderBuilder: FolderBuilder;
  private readonly resourceBuilder: ResourceBuilder;
  private readonly vaultScanner: VaultScanner;
  private readonly documentRegistry: DocumentRegistry;
  private readonly frontmatterParser: FrontmatterParser;
  private readonly frontmatterSerializer: FrontmatterSerializer;
  private readonly idGenerator: IdGenerator;
  private readonly coordinator: VaultSyncCoordinator;

  constructor(
    vault: Vault,
    fileSystem: VaultFileSystem,
    watcher: VaultFileSystemWatcher,
    documentRegistry: DocumentRegistry,
    frontmatterSerializer: FrontmatterSerializer,
    idGenerator: IdGenerator,
    // Optional so every existing construction site (tests) is unaffected;
    // real boot supplies it so an external edit to `.clutter/tags.json`
    // reloads the tag definitions (see reloadTagMetadata).
    private readonly tagMetadataStore?: TagMetadataStore,
    // Shared path-scope admission for Gate and Sync, supplied by the Composition Root.
    private readonly inFlight: InFlightPaths = new InFlightPaths(),
    // Told when a tracked resource's file is gone from disk and the Vault dropped it, so its archive record (if it
    // had one) can be reconciled. Defaulted so every existing construction site is unchanged.
    private readonly onResourceGone: (absolutePath: string) => void = () => {},
    // Capture Application's reference-source baseline before installation;
    // the returned synchronous handoff runs only after release (ADR-084).
    private readonly prepareConfirmedRelocations?: () => (facts: readonly ConfirmedRelocation[]) => void
  ) {
    this.vault = vault;
    this.fileSystem = fileSystem;
    this.pageBuilder = new PageBuilder(vault.root);
    this.pageRebuilder = new PageRebuilder();
    this.folderBuilder = new FolderBuilder();
    this.resourceBuilder = new ResourceBuilder();
    this.vaultScanner = new VaultScanner(fileSystem, null, vault.root);
    this.documentRegistry = documentRegistry;
    this.frontmatterParser = new FrontmatterParser();
    this.frontmatterSerializer = frontmatterSerializer;
    this.idGenerator = idGenerator;
    this.coordinator = new VaultSyncCoordinator();
    this.unsubscribe = watcher.subscribe((change) => {
      this.handleChange(change);
    });
  }

  private disposed = false;
  // Scope-local origin/evidence, not a global active observation. Disjoint
  // watcher operations may overlap; known-path and Gate recovery never opt in.
  private readonly relocationObservations = new WeakMap<AdmittedScope, RelocationObservation>();

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribe();
  }

  public hasPendingOperations(): boolean {
    return this.coordinator.pendingKeyCount > 0;
  }

  public whenIdle(): Promise<void> {
    return this.coordinator.whenIdle();
  }

  /**
   * A Gate operation acknowledged a physical move but could not finish
   * its metadata/install step. The same admitted Sync interpretation
   * converges both endpoints without waiting for an OS event.
   */
  public reconcileKnownRelocation(id: string, from: string, to: string, admitted?: AdmittedScope): Promise<void> {
    const reconcile = async (scope: AdmittedScope): Promise<void> => {
      scope.require([this.scopeForPath(from), this.scopeForPath(to)]);
      // The receipt identifies the moved entity, not a later occupant.
      const occupant = this.vault.getPageByPath(from) ??
        this.vault.getFolderByPath(from) ?? this.vault.getResourceByPath(from);
      const sourceGone = !(await this.fileSystem.exists(from)) ||
        VaultPath.caseInsensitiveKey(from) === VaultPath.caseInsensitiveKey(to);
      const adopted = occupant?.id === id && sourceGone &&
        await this.applyMove(from, to, false, scope);
      if (!adopted) await this.reconcilePath(from, scope);
      await this.reconcilePath(to, scope);
    };
    if (this.disposed) return Promise.resolve();
    // A Gate partial-move recovery is already admitted. Reuse its proof
    // rather than enqueueing a lane that could be waiting for that lease.
    return admitted ? reconcile(admitted) : this.runAdmitted(from, [from, to], reconcile);
  }

  /** The collaborators of a Sync repair write, with the reaction to a repair that was refused as stale. */
  private repairDeps() {
    return {
      vault: this.vault,
      fileSystem: this.fileSystem,
      serializer: this.frontmatterSerializer,
      parser: this.frontmatterParser,
      rebuilder: this.pageRebuilder,
      onStale: (path: string) => this.reconcileAfterStaleRepair(path),
    };
  }

  /** Paths reconciled after a refused repair, with when: a repair that keeps being refused must not loop. */
  private readonly staleReconciles = new Map<string, number[]>();

  /**
   * A repair was refused because the file changed since Sync inspected it. The external edit's own event may already
   * have been handled, so Sync does not wait for another: it reconciles that path from disk now, on the page's own lane
   * (a dirty editor session converges exactly as for any external edit). Bounded per path, so a file that changes
   * faster than it can be repaired is left to the watcher instead of being retried for ever.
   */
  private reconcileAfterStaleRepair(path: string): void {
    const now = Date.now();
    const recent = (this.staleReconciles.get(path) ?? []).filter((at) => now - at < STALE_RECONCILE_WINDOW_MS);
    if (recent.length >= STALE_RECONCILE_LIMIT) {
      this.staleReconciles.set(path, recent);
      console.warn(`Sync: ${path} keeps changing under its repair; leaving it to the watcher.`);
      return;
    }
    this.staleReconciles.set(path, [...recent, now]);
    this.dispatch(path, scope => this.reconcilePath(path, scope));
  }

  /**
   * Reconciles one path the app itself knows just changed — a file it created,
   * rewrote or removed outside the Persistence Gate (ADR-040) — exactly as if
   * the watcher had reported a change there, and resolves once that has
   * happened. Disk is read, never assumed: the same `handleChanged` ->
   * `reconcilePath` interpretation a watcher event gets decides whether this
   * adds, refreshes or removes the entity, so how a file becomes a vault entity
   * still has one owner and one implementation.
   *
   * It is a second *trigger* for that interpretation, not a second
   * implementation: it runs on the same per-path lane as watcher events for
   * that path (they serialize, never interleave), and a watcher event that
   * arrives afterwards finds the entity already tracked and only refreshes its
   * metadata. Unlike a watcher-driven reconcile, a failure propagates to the
   * caller, who is waiting on the result.
   */
  public reconcileKnownPath(absolutePath: string, admitted?: AdmittedScope): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('Cannot reconcile a disposed Space'));
    // A file in a directory the Vault doesn't know yet (e.g. `Assets/` created
    // moments ago by the first upload into a new vault) can't be added on its
    // own — reconcileResourceFile/reconcileFileEntity skip it until its parent
    // folder exists. So reconcile the topmost unknown ancestor directory
    // instead: that scan adds the folder chain and everything in it, the target
    // included.
    const target = () => isTaskInboxPath(this.vault.root, absolutePath)
      ? absolutePath : this.topmostUnknownDirectory(absolutePath) ?? absolutePath;
    const reconcile = async (scope: AdmittedScope) => {
      const current = target();
      scope.require([this.scopeForPath(current)]);
      await this.reconcilePath(current, scope);
    };
    // A completed raw ingress already holds its actual allocation scope.
    // Do not join a watcher lane that is waiting for that same lease.
    if (admitted) return reconcile(admitted);
    const initial = target();
    return this.runAdmitted(initial, [initial], reconcile);
  }

  private topmostUnknownDirectory(absolutePath: string): string | undefined {
    const root = this.vault.root;
    const knownFolderPaths = new Set<string>();

    for (const folder of this.vault.folders()) {
      knownFolderPaths.add(folder.path);
    }

    let topmost: string | undefined;
    let directory = this.directoryOf(absolutePath);

    while (directory !== root && directory.startsWith(`${root}/`)) {
      if (!knownFolderPaths.has(directory)) {
        topmost = directory;
      }

      directory = this.directoryOf(directory);
    }

    return topmost;
  }

  /**
   * Interprets the event and dispatches it through VaultSyncCoordinator so
   * that operations targeting the same page/path never overlap and always
   * run in the order their events arrived. The coordinator only enforces
   * that ordering — it has no idea what a "page" or a "change" is; all
   * event interpretation stays here, unchanged from before this existed.
   */
  private handleChange(change: VaultFileChange): void {
    // Coalesced events on the private directory must refresh its one content source too.
    const internalDirectory = VaultPath.parentDirectory(taskInboxPath(this.vault.root));
    const paths = change.type === 'moved' ? [change.fromPath, change.toPath] : [change.path];
    if (paths.some((path) => this.resolvePath(path) === internalDirectory)) {
      const inbox = taskInboxPath(this.vault.root);
      this.dispatch(inbox, scope => this.reconcilePath(inbox, scope));
    }
    if (this.tagMetadataStore && this.isTagMetadataFileChange(change)) {
      this.dispatch(this.resolvePath(TAG_METADATA_RELATIVE_PATH), () => this.reloadTagMetadata());
      return;
    }

    switch (change.type) {
      case 'created':
        this.dispatch(this.resolvePath(change.path), scope =>
          this.handleCreated(change.path, change.isDirectory, scope), [this.resolvePath(change.path)], true
        );
        break;

      case 'changed':
        this.dispatch(this.resolvePath(change.path), scope =>
          this.handleChanged(change.path, scope), [this.resolvePath(change.path)], true
        );
        break;

      case 'deleted':
        this.dispatch(this.resolvePath(change.path), scope =>
          this.handleDeleted(change.path, scope), [this.resolvePath(change.path)], true
        );
        break;

      case 'moved':
        this.dispatch(
          this.resolvePath(change.fromPath),
          scope => this.handleMoved(change.fromPath, change.toPath, scope),
          [this.resolvePath(change.fromPath), this.resolvePath(change.toPath)], true
        );
        break;
    }
  }

  /**
   * `.clutter/tags.json` changed, was replaced (Clutter's own atomic write is
   * a rename onto it), or was deleted — by anything. `.clutter` is otherwise
   * invisible to Sync (reconcilePath ignores it); this one file is the
   * exception because tag definitions are live application state.
   */
  private isTagMetadataFileChange(change: VaultFileChange): boolean {
    switch (change.type) {
      case 'created':
      case 'changed':
      case 'deleted':
        return change.path === TAG_METADATA_RELATIVE_PATH;
      case 'moved':
        return (
          change.toPath === TAG_METADATA_RELATIVE_PATH ||
          change.fromPath === TAG_METADATA_RELATIVE_PATH
        );
    }
  }

  /**
   * Re-reads the definitions through the one store and, only if they differ
   * from what the Vault already holds, swaps them in. Read-only toward the
   * file: reloading never writes, so Clutter reacting to the echo of its own
   * write finds identical definitions and does nothing — there is no
   * write → event → write loop to suppress.
   */
  private async reloadTagMetadata(): Promise<void> {
    const loaded = await this.tagMetadataStore!.load();

    if (!tagMetadataEquals(loaded, this.vault.tagMetadataSnapshot())) {
      this.vault.setTagMetadata(loaded);
    }
  }

  /** One admission entry for both watcher events and explicitly known changes. */
  private dispatch(
    absolutePath: string,
    operation: (scope: AdmittedScope) => Promise<void>,
    involvedPaths: readonly string[] = [absolutePath],
    watcherOrigin = false
  ): void {
    void this.runAdmitted(absolutePath, involvedPaths, operation, watcherOrigin).catch((error: unknown) => {
      console.error('VaultSyncService: failed to handle filesystem change', error);
    });
  }

  private scopeForPath(path: string): string {
    return VaultPath.filename(path) === '.folder.md' ? this.directoryOf(path) : path;
  }

  private async runAdmitted(
    absolutePath: string,
    involvedPaths: readonly string[],
    operation: (scope: AdmittedScope) => Promise<void>,
    watcherOrigin = false
  ): Promise<void> {
    if (this.disposed) return Promise.resolve();
    const key = this.resolveKey(absolutePath);
    const scopes = () => {
      const identityPath = key.type === 'page' ? this.vault.getPage(key.id)?.path :
        key.type === 'folder' ? this.vault.getFolder(key.id)?.path : undefined;
      return [...involvedPaths, ...(identityPath ? [identityPath] : [])].map(path => this.scopeForPath(path));
    };
    const deliveries: (() => void)[] = [];
    await this.coordinator.runExclusive(key, async () => {
      if (this.disposed) return;
      await this.inFlight.runScoped(scopes(), async scope => {
        if (this.disposed) return;
        scope.require(scopes());
        if (!watcherOrigin || !this.prepareConfirmedRelocations) {
          await operation(scope);
          return;
        }
        const observation: RelocationObservation = { baseline: new Map(), listings: new Map() };
        this.relocationObservations.set(scope, observation);
        try {
          await operation(scope);
        } finally {
          // Preserve installed facts on failure, discard uninstalled plans.
          try {
            const facts = await this.finishRelocationObservation(observation);
            const deliver = observation.deliver;
            if (facts.length && deliver) deliveries.push(() => deliver(facts));
          } finally {
            this.relocationObservations.delete(scope);
          }
        }
      });
    }, () => {
      // Scope and this identity operation released. Register Application
      // work synchronously before coordinator idle waiters can resume.
      if (!this.disposed) for (const deliver of deliveries) deliver();
    });
  }

  /**
   * Anchors the sync lane to durable page or folder identity (ADR-024)
   * whenever the target path already resolves to one, so operations that
   * arrive addressed by different paths (e.g. a rename's destination) but
   * concern the same page/folder still serialize against each other once
   * it exists. Falls back to the raw path only while neither can yet be
   * resolved there (a brand-new file/directory, or a rename destination
   * that hasn't landed yet). Pages are checked first: a path can never be
   * both a page's file and a folder's directory, but checking page first
   * matches every other page-vs-folder check in this file (handleDeleted/
   * handleMoved) for consistency, not because of an actual ambiguity.
   */
  private resolveKey(absolutePath: string): SyncKey {
    const page = this.vault.getPageByPath(absolutePath);

    if (page) {
      return { type: 'page', id: page.id };
    }

    const folder = this.vault.getFolderByPath(absolutePath);

    if (folder) {
      return { type: 'folder', id: folder.id };
    }

    return { type: 'path', path: absolutePath };
  }

  private async handleCreated(path: string, isDirectory: boolean, scope: AdmittedScope): Promise<void> {
    const absolutePath = this.resolvePath(path);
    scope.require([this.scopeForPath(absolutePath)]);

    // Same exclusion VaultScanner applies at startup (ReservedResources'
    // isClutterInternalPath) — Clutter's own application data, never
    // discovered as vault content by either path.
    if (isClutterInternalPath(this.vault.root, absolutePath) && !isTaskInboxPath(this.vault.root, absolutePath)) {
      return;
    }

    if (isDirectory) {
      await this.reconcileDirectorySubtree(absolutePath, scope);
      return;
    }

    // A folder's identity file appearing (an atomic replace arrives as created plus changed): its metadata is
    // reconciled exactly as a change to it would be, never built as a page.
    if (VaultPath.filename(absolutePath) === '.folder.md') {
      await this.handleFolderMetadataChanged(absolutePath, scope);
      return;
    }

    if (path.endsWith('.md')) {
      await this.reconcileFileEntity(absolutePath, scope);
      return;
    }

    // A newly-created supported resource file (image/pdf) — the
    // resource-scoped counterpart to the .md branch above. Anything else
    // (an unsupported extension) is not vault content at all and is
    // silently ignored, same as before this branch existed.
    const resourceKind = classifySupportedResourceFile(path);

    if (resourceKind !== null) {
      await this.reconcileResourceFile(absolutePath, resourceKind);
    }
  }

  /**
   * The one place any code path answers "given that something changed at
   * this filesystem path, what should Vault (and any open DocumentSession)
   * look like now?" — never trusting which event kind reported it.
   *
   * The filesystem event is treated purely as a signal that a path may have
   * changed, not as authoritative information about what happened: this
   * method always re-derives the answer from current disk state and current
   * Vault state, which is what makes it safe to call redundantly, out of
   * order, or in response to a coalesced/ambiguous event — every caller
   * converges on the same actual-disk-state outcome regardless of how it
   * got here.
   */
  private async reconcilePath(absolutePath: string, scope: AdmittedScope): Promise<void> {
    if (isClutterInternalPath(this.vault.root, absolutePath) && !isTaskInboxPath(this.vault.root, absolutePath)) {
      return;
    }

    scope.require([this.scopeForPath(absolutePath)]);

    // Known-path and paired-rename reconciliation must converge the same
    // marker as direct created/changed events, not treat it as a note.
    if (VaultPath.filename(absolutePath) === '.folder.md') {
      await this.handleFolderMetadataChanged(absolutePath, scope);
      return;
    }

    // The vault root is directory-shaped by definition — unlike an
    // ordinary folder (see the trackedFolder branch below), there is no
    // meaningful "the root became a file" edge case to guard against, so
    // it always routes straight to reconcileDirectorySubtree(). That
    // function is existence-tolerant (a missing target reconciles as an
    // empty subtree — see its own doc comment), so "root still there" and
    // "root gone entirely" (a full external vault deletion, or a
    // coalesced event that lands on the root path) converge through this
    // one call, with no separate root-deletion code path to keep in sync.
    if (absolutePath === this.vault.root) {
      await this.reconcileDirectorySubtree(absolutePath, scope);
      return;
    }

    const trackedFolder = this.vault.getFolderByPath(absolutePath);

    if (trackedFolder) {
      const diskExists = await this.fileSystem.exists(absolutePath);

      // Same existence-tolerant convergence as the root case: "still a
      // directory" and "gone" (an ordinary folder deletion, a bulk
      // deletion of everything inside it, or this exact folder itself)
      // both go through reconcileDirectorySubtree() — one mechanism, not
      // a manual removeFolder() call that has to be kept in sync with it.
      if (!diskExists || (await this.isDirectoryOnDisk(absolutePath))) {
        await this.reconcileDirectorySubtree(absolutePath, scope);
        return;
      }

      // Rare edge case: a tracked directory was externally replaced by a
      // file at the same path — the stale Folder (and its cascade) can't
      // coexist with the file reconciled below.
      this.vault.removeFolder(trackedFolder.id);
      await this.reconcileFileEntity(absolutePath, scope);
      return;
    }

    const diskExists = await this.fileSystem.exists(absolutePath);

    if (!diskExists) {
      const page = this.vault.getPageByPath(absolutePath);

      if (page) {
        await this.relocateOrRemovePage(page, scope);
      }

      // The resource-scoped counterpart to the page removal above — a
      // resource whose file vanished externally (this method's own
      // not-on-disk convergence branch), never routed through
      // reconcileFileEntity()'s .md-only machinery.
      const resource = this.vault.getResourceByPath(absolutePath);

      if (resource) {
        this.vault.removeResource(resource.id);
        this.onResourceGone(absolutePath);
      }

      // Nothing on disk, nothing tracked — already converged.
      return;
    }

    const isDirectory = await this.isDirectoryOnDisk(absolutePath);

    if (isDirectory) {
      // A file path became a directory externally (rare edge case) — not
      // yet tracked as a Folder (the branch above already handles that
      // case), so this is its first appearance as a directory. The stale
      // Page/Resource can't coexist with the subtree reconciliation below.
      const stalePage = this.vault.getPageByPath(absolutePath);

      if (stalePage) {
        this.vault.removePage(stalePage.id);
      }

      const staleResource = this.vault.getResourceByPath(absolutePath);

      if (staleResource) {
        this.vault.removeResource(staleResource.id);
      }

      await this.reconcileDirectorySubtree(absolutePath, scope);
      return;
    }

    // A supported resource file (image/pdf) — the resource-scoped
    // counterpart to reconcileFileEntity() below, which stays .md-only.
    // Anything else (an unsupported extension) falls through to
    // reconcileFileEntity(), which safely no-ops for it (existing
    // behavior, unchanged).
    const resourceKind = classifySupportedResourceFile(absolutePath);

    if (resourceKind !== null) {
      await this.reconcileResourceFile(absolutePath, resourceKind);
      return;
    }

    await this.reconcileFileEntity(absolutePath, scope);
  }

  /**
   * A tracked page's file is gone from its path. Before treating that as a deletion, look for the same page
   * (by its frontmatter `id`) under a path the Vault does not track yet: another Clutter instance moving a note
   * is reported here as a `deleted` for the old path, and the file is already at its destination by the time this
   * runs. A found destination is applied as a move, which keeps the Vault entry — and with it the open tab and
   * DocumentSession. Nothing found, or the move refused, is a genuine deletion exactly as before.
   *
   * Never recurses: the move is attempted with `fallbackOnRefusal: false`, so a refusal comes back here instead
   * of reconciling the old path again.
   */
  private async relocateOrRemovePage(page: Page, scope: AdmittedScope): Promise<void> {
    if (isTaskInboxPath(this.vault.root, page.path)) {
      this.vault.removePage(page.id);
      return;
    }
    const destination = await this.findRelocatedPagePath(page, scope);

    if (destination !== undefined && (await this.applyMove(page.path, destination, false, scope))) {
      return;
    }

    // The awaits above may have let another lane move or remove the page: only a page still tracked at the
    // vanished path is removed.
    const current = this.vault.getPage(page.id);

    if (current && current.path === page.path) {
      this.vault.removePage(page.id);
    }

    // A destination whose move was refused is still a file the Vault should know about, now that the old entry
    // no longer claims its id.
    if (destination !== undefined && !this.vault.getPageByPath(destination)) {
      await this.reconcileFileEntity(destination, scope);
    }
  }

  /**
   * The path of an untracked Markdown file whose frontmatter `id` is `page.id`, if there is one. Lists the vault
   * tree without reading content, then reads only the Markdown files no Page tracks — normally none, so the cost
   * is the directory listing. Existing-root listing/read failures propagate;
   * a failed observation is not proof of absence.
   */
  private async findRelocatedPagePath(page: Page, scope: AdmittedScope, evidence?: RelocationEvidence): Promise<string | undefined> {
    scope.require([this.vault.root]);
    return (evidence ?? await this.observeRelocationIdentities(scope)).uniquePagePath(page.id);
  }

  /**
   * Reuse the complete root scan when already available. Otherwise list
   * the public tree once and lazily read only the identities needed by
   * relocation discovery. Both inputs use the same uniqueness policy.
   * No observation survives a scope restart or becomes a persistent index.
   */
  private observeRelocationIdentities(
    scope: AdmittedScope, scan?: VaultScanResult, strict = false
  ): Promise<RelocationEvidence> {
    scope.require([this.vault.root]);
    const observation = this.relocationObservations.get(scope);
    if (observation && !scan) {
      // A permissive root-loss result is not a strict observation. Keep
      // that original model-convergence policy, and share only a complete
      // actual listing from an existing root.
      return this.observeWatcherRelocationIdentities(observation, strict);
    }
    return this.collectRelocationIdentities(scan, strict);
  }

  private async observeWatcherRelocationIdentities(observation: RelocationObservation, strict: boolean): Promise<RelocationEvidence> {
    if (!observation.evidence) {
      if (!strict && !(await this.fileSystem.exists(this.vault.root))) {
        return this.collectRelocationIdentities(undefined, false);
      }
      observation.evidence ??= this.collectRelocationIdentities(undefined, true);
    }
    return observation.evidence;
  }

  private async collectRelocationIdentities(scan?: VaultScanResult, strict = false): Promise<RelocationEvidence> {
    const directories: string[] = [];
    const paths = new Set<string>();
    const identities = new Map<string, Promise<string | undefined>>();
    const record = (path: string, id: unknown) => {
      paths.add(path);
      identities.set(path, Promise.resolve(typeof id === 'string' && id !== '' ? id : undefined));
    };
    if (scan?.rootPath === this.vault.root) {
      for (const directory of scan.directories) {
        if (directory.path === this.vault.root) continue;
        if (!this.vault.getFolderByPath(directory.path)) directories.push(directory.path);
        record(directory.path + '/.folder.md', directory.frontmatter?.id);
      }
      for (const page of scan.pages) {
        if (!isClutterInternalPath(this.vault.root, page.path)) record(page.path, page.frontmatter.id);
      }
    } else {
      const pending = [this.vault.root];
      while (pending.length) {
        const directory = pending.pop()!;
        for (const entry of await this.listRelocationDirectory(directory, strict)) {
          if (isClutterInternalPath(this.vault.root, entry.path)) continue;
          if (entry.isDirectory) {
            pending.push(entry.path);
            if (!this.vault.getFolderByPath(entry.path)) directories.push(entry.path);
          } else if (entry.name === '.folder.md' || this.isPageFilePath(entry.path)) {
            paths.add(entry.path);
          }
        }
      }
    }
    const identityAt = (path: string): Promise<string | undefined> => {
      if (!paths.has(path)) return Promise.resolve(undefined);
      let identity = identities.get(path);
      if (!identity) {
        identity = this.fileSystem.readFile(path).then(bytes => {
          const id = this.frontmatterParser.parse(bytes).frontmatter.id;
          return typeof id === 'string' && id !== '' ? id : undefined;
        });
        identities.set(path, identity);
      }
      return identity;
    };
    // Capture the candidates before any Vault installation. A duplicate
    // remains ambiguous even if another candidate is considered first.
    const untrackedPages = [...paths].filter(path =>
      this.isPageFilePath(path) && !this.vault.getPageByPath(path));
    let pageIndex: Promise<Map<string, string[]>> | undefined;
    const uniquePagePath = async (id: string) => {
      pageIndex ??= (async () => {
        const byId = new Map<string, string[]>();
        for (const path of untrackedPages) {
          const observed = await identityAt(path);
          if (observed === undefined) continue;
          const matches = byId.get(observed) ?? [];
          matches.push(path);
          byId.set(observed, matches);
        }
        return byId;
      })();
      const matches = (await pageIndex).get(id);
      return matches?.length === 1 ? matches[0] : undefined;
    };
    // The model's permissive discovery index above intentionally considers
    // untracked pages. A rewrite receipt needs stronger uniqueness across
    // ALL persisted public identities, including already tracked paths.
    let persistedIndex: Promise<Map<string, string[]>> | undefined;
    const uniquePersistedPath = async (kind: 'page' | 'folder', id: string) => {
      persistedIndex ??= (async () => {
        const byIdentity = new Map<string, string[]>();
        for (const path of paths) {
          const observed = await identityAt(path);
          if (observed === undefined) continue;
          const marker = VaultPath.filename(path) === '.folder.md';
          const key = (marker ? 'folder:' : 'page:') + observed;
          const matches = byIdentity.get(key) ?? [];
          matches.push(marker ? VaultPath.parentDirectory(path) : path);
          byIdentity.set(key, matches);
        }
        return byIdentity;
      })();
      const matches = (await persistedIndex).get(kind + ':' + id);
      return matches?.length === 1 ? matches[0] : undefined;
    };
    return { directories, identityAt, uniquePagePath, uniquePersistedPath };
  }

  private async readFrontmatterId(absolutePath: string): Promise<string | undefined> {
    try {
      const id = this.frontmatterParser.parse(await this.fileSystem.readFile(absolutePath)).frontmatter.id;

      return typeof id === 'string' && id !== '' ? id : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Change-B half of the same case, seen from the destination: a Markdown file appeared at an untracked path
   * carrying the id of a page the Vault still tracks at another path whose file is gone. That is a move, not a
   * duplicate. Runs on the page's own lane (queued by `dispatch`, never awaited by the caller) and re-reads the
   * Vault rather than trusting anything captured before it was queued.
   */
  private async adoptRelocatedPage(pageId: string, destination: string, scope: AdmittedScope): Promise<void> {
    scope.require([destination]);
    // Already adopted — by the old path's own reconcile, or by an earlier queued hand-off.
    if (this.vault.getPageByPath(destination)) {
      return;
    }

    const current = this.vault.getPage(pageId);

    if (current) {
      // Resolves the vanished path: relocates the page to the destination, or removes it.
      await this.reconcilePath(current.path, scope);
    }

    if (!this.vault.getPageByPath(destination)) {
      await this.reconcileFileEntity(destination, scope);
    }
  }

  /**
   * Determines file-vs-directory purely from current disk state — never
   * from which event kind reported the change — by listing the path's
   * parent, the same signal the Rust watcher already stats for `created`
   * events (ADR-024), just derived here for event kinds that don't carry
   * it (`changed`, `deleted`, and reconciliation triggered indirectly via
   * `moved`'s fallback path).
   */
  private async isDirectoryOnDisk(absolutePath: string): Promise<boolean> {
    const parentPath = this.directoryOf(absolutePath);
    const entries = await this.fileSystem.readDirectory(parentPath);
    const entry = entries.find((candidate) => candidate.path === absolutePath);

    return entry?.isDirectory ?? false;
  }

  /**
   * Reconciles a single file path against disk: rereads it, and either
   * rebuilds the already-tracked Page in place or resolves identity for a
   * page new to this path (the same rules `resolveDuplicateId` has always
   * used — a genuine frontmatter-id collision gets a fresh id, everything
   * else preserves the id on disk). Converges any open, non-dirty
   * DocumentSession for the resulting page as part of the same operation
   * (§4/§10 of the reconciliation model) — this is what makes an external
   * edit reach an open editor regardless of whether the watcher reported it
   * as a plain `changed`, or as an unpaired `deleted` followed later by a
   * `created` at the same path.
   */
  private async reconcileFileEntity(absolutePath: string, scope: AdmittedScope): Promise<void> {
    scope.require([absolutePath]);
    // A folder's own identity file — reconcileDirectorySubtree() (or the
    // startup scan) already captures its frontmatter directly; it is never
    // itself treated as a Page.
    if (VaultPath.filename(absolutePath) === '.folder.md') {
      return;
    }

    if (!absolutePath.endsWith('.md')) {
      return;
    }

    // Existence-tolerant, the same way reconcileDirectorySubtree() is: the
    // file can have disappeared again between whatever caller decided to
    // reconcile this path and this read (a created-then-immediately-deleted
    // race, or a concurrent external edit-then-delete). Converge exactly
    // as an ordinary deletion would — remove whatever Vault still tracks
    // here, add nothing for content that no longer exists — instead of
    // letting fileSystem.readFile() throw and leaving Vault's state
    // whatever it happened to be when the exception cut this short.
    if (!(await this.fileSystem.exists(absolutePath))) {
      const goneAgainPage = this.vault.getPageByPath(absolutePath);

      if (goneAgainPage) {
        // A stale `created` for a path the page has since moved away from lands here, not in reconcilePath():
        // look for the page's new location before treating the vanished path as a deletion.
        await this.relocateOrRemovePage(goneAgainPage, scope);
      }

      return;
    }

    const fileContent = await this.fileSystem.readFile(absolutePath);
    const parsedMarkdown = this.frontmatterParser.parse(fileContent);

    const existingPage = this.vault.getPageByPath(absolutePath);
    // Re-read on every reconcile (ADR-057): an external edit changes the file's mtime even when its
    // frontmatter is untouched.
    const fileTimes = await readPageFileTimes(this.fileSystem, absolutePath);

    if (existingPage) {
      this.installObservedPage(existingPage, parsedMarkdown, fileTimes, contentIdentity(fileContent));
      await this.reconcileArchiveMetadataForPage(existingPage.id);
      return;
    }

    // This path is new to the Vault. If its frontmatter id belongs to a page the Vault tracks at another path
    // whose file is gone, it is that page arriving at its new home (moved by another instance), not a copy:
    // hand it to that page's own lane to be applied as a move. Not awaited — nothing here may wait on another
    // lane. A claimant whose file still exists is a genuine copy and falls through to the duplicate handling.
    const claimedId = parsedMarkdown.frontmatter.id;
    const claimant = typeof claimedId === 'string' && claimedId !== '' ? this.vault.getPage(claimedId) : undefined;

    if (claimant && claimant.path !== absolutePath) scope.require([claimant.path]);
    if (claimant && claimant.path !== absolutePath && !(await this.fileSystem.exists(claimant.path))) {
      this.dispatch(
        claimant.path,
        admitted => this.adoptRelocatedPage(claimant.id, absolutePath, admitted),
        [claimant.path, absolutePath], this.relocationObservations.has(scope)
      );
      return;
    }

    const directoryPath = this.directoryOf(absolutePath);
    const parentId = this.resolveParentId(directoryPath);

    // Folder identity for externally-created folders isn't resolvable yet;
    // skip rather than guess. This mirrors the vault's existing scan-time
    // requirement that every page's parent folder already be known.
    if (parentId === undefined) {
      return;
    }

    const buildPage = (frontmatter: typeof parsedMarkdown.frontmatter) =>
      this.pageBuilder.build({
        parentId,
        page: {
          path: absolutePath,
          directoryPath,
          frontmatter,
          frontmatterAnalysis: parsedMarkdown.frontmatterAnalysis,
          content: parsedMarkdown.body,
          analysis: parsedMarkdown.analysis,
          ...(fileTimes && { fileTimes }),
          sourceFingerprint: contentIdentity(fileContent),
        },
      });

    let page = buildPage(parsedMarkdown.frontmatter);

    // A genuine duplicate: this path is new to the Vault (checked above),
    // so an id collision here can only mean the frontmatter was copied
    // from another file (see resolveDuplicateId) — never a rename/move,
    // which reconciles through updatePagePath/moveFolder instead.
    const resolved = resolveDuplicateId(
      page.id,
      (id) => this.vault.getPage(id) !== undefined,
      this.idGenerator
    );

    if (resolved.wasReassigned) {
      page = buildPage({ ...parsedMarkdown.frontmatter, id: resolved.id });
    }

    this.vault.addPage(page);

    if (resolved.wasReassigned) {
      await persistSyncedPageDocument(
        this.repairDeps(),
        page,
        parsedMarkdown.body,
        fileContent
      );
    }

    this.convergeOpenSession(page.id, page.source.markdown);
    await this.reconcileArchiveMetadataForPage(page.id);
  }

  /**
   * Reconciles a single supported-resource-extension file path against
   * disk — the resource-scoped counterpart to reconcileFileEntity() above,
   * deliberately much simpler: a VaultResource has no frontmatter, no
   * body, no open DocumentSession, and no archive-metadata-in-content
   * concept (see ResourceBuilder's own doc comment and §3b of the spec),
   * so there is nothing to parse, rebuild, or converge — only existence
   * and identity.
   *
   * Existence-tolerant, the same as reconcileFileEntity(): the file can
   * have disappeared again between whatever caller decided to reconcile
   * this path and this read (reconcilePath's own not-on-disk branch
   * already covers the common case, but handleCreated calls this
   * directly, without that check).
   *
   * An already-tracked resource at this exact path keeps its
   * id/kind/name/path/parentId — those never change as a result of its
   * file's *content* changing in place — but its file metadata (size /
   * mtime, ADR-038) is re-read and refreshed when it differs.
   */
  private async reconcileResourceFile(
    absolutePath: string,
    kind: SupportedResourceKind
  ): Promise<void> {
    const existingResource = this.vault.getResourceByPath(absolutePath);

    if (!(await this.fileSystem.exists(absolutePath))) {
      if (existingResource) {
        this.vault.removeResource(existingResource.id);
      }

      return;
    }

    if (existingResource) {
      // Its content (hence size / mtime) may have changed in place — the
      // one thing about an already-tracked resource that can (ADR-038).
      this.vault.updateResourceMetadata(
        existingResource.id,
        await readResourceMetadata(this.fileSystem, absolutePath)
      );
      return;
    }

    const directoryPath = this.directoryOf(absolutePath);
    const parentId = this.resolveParentId(directoryPath);

    // Folder identity for an externally-created folder isn't resolvable
    // yet; skip rather than guess — same rule reconcileFileEntity() above
    // already applies to a newly-discovered page.
    if (parentId === undefined) {
      return;
    }

    const metadata = await readResourceMetadata(this.fileSystem, absolutePath);

    // Re-checked after the await: another sync lane (the directory-level
    // reconcile runs on its own) may have added this very file while the
    // metadata was being read, and adding it twice throws.
    const addedMeanwhile = this.vault.getResourceByPath(absolutePath);

    if (addedMeanwhile) {
      this.vault.updateResourceMetadata(addedMeanwhile.id, metadata);
      return;
    }

    const resource = this.resourceBuilder.build({
      parentId,
      file: { path: absolutePath, directoryPath, kind, metadata },
    });

    this.vault.addResource(resource);
  }

  /**
   * Reconciles an entire directory subtree against disk: the shared
   * mechanism behind both "a brand-new folder appeared" (ADR-024) and "a
   * coalesced/ambiguous event landed on a directory that may have gained
   * or lost descendants" (this is the generalization that fixes bulk
   * external deletion — see docs/adr and the Sync architecture notes).
   *
   * Scans the directory's entire subtree (VaultScanner.scan) rather than
   * trusting any single event to describe it — a directory arriving via
   * one `created`/`changed` event (a folder dragged in, a bulk delete
   * coalesced by the OS watcher into one directory-level signal) means its
   * whole contents changed at once, and individual events for its
   * descendants may have already arrived and been dropped, may never
   * arrive at all, or may be redundant with what this scan already
   * discovers. Reading the actual current disk state — the same discovery
   * rules VaultBuilder's initial scan uses, via the shared
   * buildDiscoveredEntities helper — is what makes this reconciliation
   * correct regardless of which events did or didn't fire for descendants
   * (docs/architecture/frozen-specification.md §4: Sync reacts to "something
   * changed here," the resulting state is determined by reading disk, not
   * by trusting one event to mean one entity).
   *
   * Always performs both halves of the diff: entities on disk but not yet
   * in Vault are added (or, if already tracked at that exact path, have
   * their content reconciled in place); entities Vault still tracks under
   * this subtree but no longer present on disk are removed. Idempotent by
   * construction — calling this twice in a row against unchanged disk
   * state is a no-op the second time, since both halves of the diff find
   * nothing left to do.
   */
  private async reconcileDirectorySubtree(absolutePath: string, scope: AdmittedScope): Promise<void> {
    scope.require([absolutePath]);
    // The vault root itself is never a tracked Folder (VaultBuilder's
    // convention for a full scan: rootIsFolder: false, rootParentId:
    // null) — it has no parent *within* the vault to resolve, unlike a
    // real subfolder. A root-level/coalesced watcher event (resolvePath('')
    // — see that method's doc comment) reconciles here the same way, not
    // through a second mechanism.
    const isVaultRoot = absolutePath === this.vault.root;

    const trackedFolder = isVaultRoot ? undefined : this.vault.getFolderByPath(absolutePath);
    const parentId = isVaultRoot
      ? null
      : trackedFolder
        ? trackedFolder.parentId
        : this.resolveParentId(this.directoryOf(absolutePath));

    if (parentId === undefined) {
      return;
    }

    // Existence-tolerant: VaultScanner.scan() throws for a target that
    // doesn't exist (correct for VaultBuilder's startup scan, where a
    // missing vault root is a genuine error), but here a missing target
    // just means "this subtree is gone" — an external deletion of this
    // folder, a bulk deletion of everything inside it, or the entire vault
    // root disappearing. Substituting an empty scan result lets the same
    // add/remove diff below do the right thing either way: nothing is
    // (re)discovered to add, and every folder/page still tracked at or
    // under `absolutePath` (computed further down from live Vault state,
    // not from this scan) is removed as no longer present on disk. This is
    // what makes this one function the sole convergence mechanism for
    // every directory-shaped path — reconcilePath() never needs its own
    // parallel "manually remove what used to be here" logic.
    const diskExists = await this.fileSystem.exists(absolutePath);

    // Fix 1: a tracked folder whose directory is gone may have been moved by another instance. Relocate it (keeping
    // its Vault entry, descendants and open sessions) before the removal half below treats it as deleted.
    let refusedRelocation: string | undefined;

    if (!diskExists && trackedFolder) {
      const relocation = await this.relocateFolderIfMoved(trackedFolder, scope);

      if (relocation.moved) {
        return;
      }

      refusedRelocation = relocation.destination;
    }

    // Fix 2: an untracked directory that is really a tracked folder arriving from its vanished path is a move, not a
    // new (or duplicated) folder: scanning it would hand its notes fresh ids and rewrite them on disk.
    if (diskExists && !isVaultRoot && !trackedFolder) {
      const claimant = await this.findMovedFolderClaimant(absolutePath, scope);

      if (claimant) {
        // The destination may contain independently arrived children as
        // well as those carried by the parent. Resolve the parent and
        // finish the scan within the same complete admitted footprint.
        scope.require([this.vault.root]);
        if (!(await this.positivelyMissing(claimant.path)) ||
            await this.findRelocatedFolderPath(claimant, scope, true) !== absolutePath) {
          throw new Error(`Unresolved relocation parent identity: ${absolutePath}`);
        }
        await this.reconcileDirectorySubtree(this.vault.root, scope);
        return;
      }
    }

    const scanResult: VaultScanResult = diskExists
      ? await this.vaultScanner.scan(absolutePath)
      : { rootPath: absolutePath, directories: [], pages: [], files: [] };

    const scannedFolderPaths = new Set(scanResult.directories.map((directory) => directory.path));
    const scannedPagePaths = new Set(scanResult.pages.map((page) => page.path));
    const scannedPagesByPath = new Map(scanResult.pages.map((page) => [page.path, page]));
    const scannedResourcePaths = new Set(scanResult.files.map((file) => file.path));

    // Discover cross-subtree moves before adding copies or removing missing
    // identities. Expansion here must precede the scan's install/repair diff.
    if (diskExists && await this.reconcileSubtreeRelocations(scanResult, scope)) return;

    // Ids already claimed by a path this scan itself will rediscover are
    // excluded from "claimed" — otherwise an unchanged, already-tracked
    // entry would be seen as colliding with itself and be handed a fresh
    // id purely for being rescanned (the identity trap: buildDiscoveredEntities
    // has no notion of "this is the same entity being seen again," only
    // "is this id already claimed by someone").
    const existingFolderIds = new Set<string>();

    for (const folder of this.vault.folders()) {
      if (!scannedFolderPaths.has(folder.path)) {
        existingFolderIds.add(folder.id);
      }
    }

    const existingPageIds = new Set<string>();

    for (const page of this.vault.pages()) {
      if (!scannedPagePaths.has(page.path)) {
        existingPageIds.add(page.id);
      }
    }

    const { folders, pages, resources, reassignedPagePaths, reassignedFolderPaths } = buildDiscoveredEntities(
      scanResult,
      {
        rootIsFolder: !isVaultRoot,
        rootParentId: parentId,
        idGenerator: this.idGenerator,
        existingFolderIds,
        existingPageIds,
        knownFolderIdsByPath: new Map(scanResult.directories.flatMap(directory => {
          const known = this.vault.getFolderByPath(directory.path);
          return known ? [[directory.path, known.id] as const] : [];
        })),
        knownPageIdsByPath: new Map(scanResult.pages.flatMap(page => {
          const known = this.vault.getPageByPath(page.path);
          return known ? [[page.path, known.id] as const] : [];
        })),
      },
      {
        folderBuilder: this.folderBuilder,
        pageBuilder: this.pageBuilder,
        resourceBuilder: this.resourceBuilder,
      }
    );

    for (const folder of folders) {
      // Already tracked (the common case for an already-known folder being
      // rescanned) — nothing to add. A folder some other event already
      // added mid-scan is skipped the same way, as a race guard.
      if (this.vault.getFolder(folder.id) || this.vault.getFolderByPath(folder.path)) {
        continue;
      }

      this.vault.addFolder(folder);
    }

    for (const page of pages) {
      const existingPage = this.vault.getPageByPath(page.path);

      if (existingPage) {
        // Already tracked at this exact path — reconcile its content in
        // place from the same scan data, rather than re-adding it (which
        // would also be where the identity trap above would otherwise
        // bite). Picks up an in-place content edit discovered incidentally
        // by a subtree scan, and converges any open session for it.
        const scannedPage = scannedPagesByPath.get(page.path)!;
        const parsedMarkdown: ParsedMarkdown = {
          frontmatter: scannedPage.frontmatter as ParsedMarkdown['frontmatter'],
          frontmatterAnalysis: scannedPage.frontmatterAnalysis,
          body: scannedPage.content,
          analysis: scannedPage.analysis,
        };
        this.installObservedPage(existingPage, parsedMarkdown, scannedPage.fileTimes, scannedPage.sourceFingerprint);
        continue;
      }

      if (this.vault.getPage(page.id)) {
        continue;
      }

      this.vault.addPage(page);
      this.convergeOpenSession(page.id, page.source.markdown);
    }

    // The resource-scoped counterpart to the pages loop above — much
    // simpler, since a resource has no content to reconcile in place: an
    // already-tracked resource at this exact path needs nothing further
    // (its id/kind/name/path/parentId are already correct, and there is no
    // frontmatter/body to re-read), so only genuinely new resources are
    // added.
    for (const resource of resources) {
      const existingResource =
        this.vault.getResource(resource.id) ?? this.vault.getResourceByPath(resource.path);

      if (existingResource) {
        // Already tracked: only its file facts can have changed (ADR-038),
        // and this scan just read them.
        this.vault.updateResourceMetadata(existingResource.id, resource.metadata);
        continue;
      }

      this.vault.addResource(resource);
    }

    // A genuine duplicate page id within the subtree was already built
    // with a fresh id above; repair its persisted frontmatter to match, the
    // same shared write-parse-rebuild-replace helper archive-metadata
    // repair uses (Ingest itself stays read-only w.r.t. disk).
    for (const path of reassignedPagePaths) {
      const page = this.vault.getPageByPath(path);

      if (!page) {
        continue;
      }

      await persistSyncedPageDocument(
        this.repairDeps(),
        page,
        page.source.markdown
      );
    }

    // A genuine duplicate folder id: repair its .folder.md the same way —
    // one physical folder, one unique id, surviving a future rescan. Only
    // written when a .folder.md already exists (the collision is only
    // possible when one does — see resolveDuplicateId's doc comment: a
    // path-derived id can't collide with anything); never manufactures a
    // .folder.md for a folder that never had one.
    for (const path of reassignedFolderPaths) {
      const folder = this.vault.getFolderByPath(path);
      const folderMetadataPath = `${path}/.folder.md`;

      if (!folder || !(await this.fileSystem.exists(folderMetadataPath))) {
        continue;
      }

      await persistSyncedFolderDocument(this.repairDeps(), folder, {
        // Still a duplicate: some other folder holds the id the file holds now.
        idStillNeedsRepair: (onDiskId) => onDiskId !== undefined && onDiskId !== folder.id && this.vault.getFolder(onDiskId) !== undefined,
      });
    }

    // Removal half of the diff: anything Vault still tracks under this
    // subtree that the scan didn't rediscover no longer exists on disk.
    // Folders are removed first — Vault.removeFolder() cascades its own
    // descendants, so many stale pages are already gone by the time the
    // page loop below reaches them (guarded, not assumed).
    const subtreeFolders = [...this.vault.folders()].filter(
      (folder) => folder.path === absolutePath || VaultPath.isDescendantOf(folder.path, absolutePath)
    );

    for (const folder of subtreeFolders) {
      if (!this.vault.getFolder(folder.id)) {
        continue;
      }

      if (!scannedFolderPaths.has(folder.path)) {
        this.vault.removeFolder(folder.id);
      }
    }

    const subtreePages = [...this.vault.pages()].filter((page) =>
      VaultPath.isDescendantOf(page.path, absolutePath)
    );

    for (const page of subtreePages) {
      if (!this.vault.getPage(page.id)) {
        continue;
      }

      if (!scannedPagePaths.has(page.path)) {
        this.vault.removePage(page.id);
      }
    }

    // The resource-scoped counterpart to the page removal above. Guarded
    // the same way (checked still-present before removing): a folder
    // removed earlier in this same pass may have already cascaded away a
    // resource nested inside it (Vault.removeFolder's own subtree cascade
    // — see getDescendantFoldersAndPages), so this is not assumed to be
    // the only remover.
    const subtreeResources = [...this.vault.resources()].filter((resource) =>
      VaultPath.isDescendantOf(resource.path, absolutePath)
    );

    for (const resource of subtreeResources) {
      if (!this.vault.getResource(resource.id)) {
        continue;
      }

      if (!scannedResourcePaths.has(resource.path)) {
        this.vault.removeResource(resource.id);
      }
    }

    // A destination whose relocation was refused is still a directory the Vault should know about, now that the old
    // entry no longer claims its identity.
    if (refusedRelocation !== undefined && !this.vault.getFolderByPath(refusedRelocation)) {
      await this.reconcileDirectorySubtree(refusedRelocation, scope);
    }
  }

  /**
   * A coalesced scan can contain either half of a relocation, even if its
   * own root never moved. Discover claims and reserve both endpoints before
   * the first installation. The ordinary move interpreter remains the sole
   * owner of identity-preserving relocation and archive repair.
   *
   * A destination with a new parent needs its real ancestor chain admitted
   * before relocation. The same parent discovery is used by paired moves.
   */
  private async reconcileSubtreeRelocations(scan: VaultScanResult, scope: AdmittedScope): Promise<boolean> {
    const inside = (path: string) => path === scan.rootPath || VaultPath.isDescendantOf(path, scan.rootPath);
    const directories = new Set(scan.directories.map(directory => directory.path));
    const files = new Set(scan.pages.map(page => page.path));
    let observation: Promise<RelocationEvidence> | undefined;
    const evidence = () => observation ??= this.observeRelocationIdentities(scope, scan);
    const folderCandidates = new Map<string, Folder>();
    const arrivingParentClaims = new Set<string>();
    const pageCandidates = new Map<string, Page>();

    for (const folder of this.vault.folders()) {
      if (inside(folder.path) && !directories.has(folder.path)) folderCandidates.set(folder.id, folder);
    }
    for (const directory of scan.directories) {
      if (directory.path === this.vault.root || this.vault.getFolderByPath(directory.path)) continue;
      const id = directory.frontmatter?.id;
      const claimant = typeof id === 'string' && id ? this.vault.getFolder(id) :
        await this.findMovedFolderClaimant(directory.path, scope);
      if (claimant && claimant.path !== directory.path) {
        folderCandidates.set(claimant.id, claimant);
        if (typeof id === 'string' && id === claimant.id) arrivingParentClaims.add(claimant.id);
      }
    }

    const folderMoves: { id: string; from: string; to: string }[] = [];
    // Parent first, but a descendant is carried only if its actual
    // discovered destination matches the most specific ancestor move.
    const carriedPath = (path: string) => {
      const ancestor = [...folderMoves].reverse().find(move => VaultPath.isDescendantOf(path, move.from));
      return ancestor ? ancestor.to + path.slice(ancestor.from.length) : undefined;
    };
    for (const folder of [...folderCandidates.values()].sort((a, b) => a.path.length - b.path.length)) {
      scope.require([folder.path]);
      if (await this.fileSystem.exists(folder.path)) continue;
      const strict = arrivingParentClaims.has(folder.id);
      if (strict) {
        scope.require([this.vault.root]);
        if (!(await this.positivelyMissing(folder.path))) throw new Error(`Unresolved relocation parent identity: ${folder.path}`);
      }
      const to = await this.findRelocatedFolderPath(folder, scope, strict, await evidence());
      if (to === undefined) {
        if (strict) throw new Error(`Unresolved relocation parent identity: ${folder.path}`);
        continue;
      }
      if (to === carriedPath(folder.path)) continue;
      scope.require([to]);
      await this.planRelocationParents(to, scope, await evidence());
      folderMoves.push({ id: folder.id, from: folder.path, to });
    }

    // A folder move affects descendants outside a narrow observation as
    // well. Discover them in one root observation before any install.
    if (folderMoves.length && scan.rootPath !== this.vault.root) {
      await this.reconcileDirectorySubtree(this.vault.root, scope);
      return true;
    }
    for (const page of this.vault.pages()) {
      if (inside(page.path) && !files.has(page.path)) pageCandidates.set(page.id, page);
    }
    for (const file of scan.pages) {
      if (this.vault.getPageByPath(file.path)) continue;
      const id = file.frontmatter.id;
      const claimant = typeof id === 'string' && id ? this.vault.getPage(id) : undefined;
      if (claimant && claimant.path !== file.path) pageCandidates.set(claimant.id, claimant);
    }
    const pageMoves: { id: string; from: string; to: string }[] = [];
    for (const page of pageCandidates.values()) {
      if (isTaskInboxPath(this.vault.root, page.path)) continue;
      scope.require([page.path]);
      if (await this.fileSystem.exists(page.path)) continue;
      const to = await this.findRelocatedPagePath(page, scope, await evidence());
      if (to === undefined || to === carriedPath(page.path)) continue;
      scope.require([to]);
      await this.planRelocationParents(to, scope, await evidence());
      pageMoves.push({ id: page.id, from: page.path, to });
    }

    // Every candidate's scope has now been checked. No partial scan
    // installation occurs on the path-expansion retry.
    for (const move of folderMoves) {
      const current = this.vault.getFolder(move.id);
      if (current && current.path !== move.to && !(await this.fileSystem.exists(move.from))) {
        // The observation is a plan, not authority to adopt a destination
        // whose bytes have changed in another process since discovery.
        if (!(await this.directoryIsFolder(current, move.to, async path => {
          if (!(await this.fileSystem.exists(path))) return undefined;
          const id = this.frontmatterParser.parse(await this.fileSystem.readFile(path)).frontmatter.id;
          return typeof id === 'string' && id !== '' ? id : undefined;
        }))) throw new Error(`Relocation folder identity changed: ${move.to}`);
        await this.applyMove(current.path, move.to, false, scope);
      }
    }
    for (const move of pageMoves) {
      const current = this.vault.getPage(move.id);
      if (current && current.path !== move.to && !(await this.fileSystem.exists(move.from))) {
        if (this.frontmatterParser.parse(await this.fileSystem.readFile(move.to)).frontmatter.id !== current.id) {
          throw new Error(`Relocation page identity changed: ${move.to}`);
        }
        await this.applyMove(current.path, move.to, false, scope);
      }
    }
    return false;
  }

  /**
   * Fix 1. The directory of a tracked folder is gone: look for the same folder at a path the Vault does not track
   * and use the existing coalesced root preflight before installing its relocation.
   * `moved` is whether the Vault entry was relocated; `destination` is the directory found, if any.
   */
  private async relocateFolderIfMoved(folder: Folder, scope: AdmittedScope): Promise<{ moved: boolean; destination?: string }> {
    const destination = await this.findRelocatedFolderPath(folder, scope);

    if (destination === undefined) {
      return { moved: false };
    }

    // The awaits above may have let another lane move or remove the folder.
    if (this.vault.getFolder(folder.id)?.path !== folder.path) {
      return { moved: false };
    }

    await this.reconcileDirectorySubtree(this.vault.root, scope);
    return { moved: this.vault.getFolder(folder.id)?.path === destination, destination };
  }

  /**
   * The one untracked directory that is `folder` at a new place, or undefined. Several candidates (a copy as well as
   * the moved folder, two identical layouts) are ambiguous and are never guessed between. Existing-root
   * listing/read failures propagate before any destructive diff.
   */
  private async findRelocatedFolderPath(
    folder: Folder, scope: AdmittedScope, strict = false, evidence?: RelocationEvidence
  ): Promise<string | undefined> {
    scope.require([this.vault.root]);
    const observed = evidence ?? await this.observeRelocationIdentities(scope, undefined, strict);
    const matches: string[] = [];
    for (const directory of observed.directories) {
      if (await this.directoryIsFolder(folder, directory, observed.identityAt)) matches.push(directory);
    }
    return matches.length === 1 ? matches[0] : undefined;
  }

  /** Preserve genuine root-loss convergence without swallowing a failed
   * listing anywhere in an existing Space. The caller holds root admission. */
  private async listRelocationDirectory(directory: string, strict = false) {
    try {
      return await this.fileSystem.readDirectory(directory);
    } catch (error) {
      if (!strict && directory === this.vault.root && !(await this.fileSystem.exists(directory))) return [];
      throw error;
    }
  }

  /** A missing ancestor may prove absence too, but an unreadable listing never does. */
  private async positivelyMissing(path: string): Promise<boolean> {
    return confirmPathOrAncestorMissing(this.fileSystem, this.vault.root, path);
  }

  /** The `id` in a directory's `.folder.md`, if it has one. */
  private async readFolderId(directory: string): Promise<string | undefined> {
    return this.readFrontmatterId(`${directory}/.folder.md`);
  }

  /**
   * Whether `directory` is `folder`. A persisted `.folder.md` id decides on its own (equal: yes, different: it is
   * another folder). Without one, identity comes from the notes: the folder must hold at least one page, and every
   * page the Vault has under it must be at the same relative path in `directory` carrying the same id.
   */
  private async directoryIsFolder(folder: Folder, directory: string, identityAt = (path: string) => this.readFrontmatterId(path)): Promise<boolean> {
    const persistedId = await identityAt(`${directory}/.folder.md`);

    if (persistedId !== undefined) {
      return persistedId === folder.id;
    }

    const pages = this.vault.getDescendantFoldersAndPages(folder.id).pages;

    if (pages.length === 0) {
      return false;
    }

    for (const page of pages) {
      const candidate = `${directory}${page.path.slice(folder.path.length)}`;

      if (await identityAt(candidate) !== page.id) {
        return false;
      }
    }

    return true;
  }

  /**
   * Fix 2. An untracked directory has appeared: the tracked folder it is, if that folder's own directory is gone
   * (identity as in `directoryIsFolder`; for a directory without a persisted id, the first note in it that the Vault
   * tracks names the folder it came from). A folder whose directory still exists makes this a copy, not a move.
   */
  private async findMovedFolderClaimant(directory: string, scope: AdmittedScope): Promise<Folder | undefined> {
    const persistedId = await this.readFolderId(directory);

    if (persistedId !== undefined) {
      const claimant = this.vault.getFolder(persistedId);
      if (claimant && claimant.path !== directory) scope.require([claimant.path]);

      return claimant && claimant.path !== directory && !(await this.fileSystem.exists(claimant.path))
        ? claimant
        : undefined;
    }

    const pending = [directory];

    try {
      while (pending.length > 0) {
        const current = pending.pop()!;

        for (const entry of await this.fileSystem.readDirectory(current)) {
          if (entry.isDirectory) {
            if (!isClutterInternalPath(this.vault.root, entry.path)) {
              pending.push(entry.path);
            }
            continue;
          }

          if (!this.isPageFilePath(entry.path)) {
            continue;
          }

          const id = await this.readFrontmatterId(entry.path);
          const page = id === undefined ? undefined : this.vault.getPage(id);

          if (!page) {
            continue;
          }

          // The first note the Vault already tracks decides: where it sits relative to this directory says which
          // folder this is, and that folder must be gone and match completely.
          const relative = entry.path.slice(directory.length);

          if (!page.path.endsWith(relative)) {
            return undefined;
          }

          const candidate = this.vault.getFolderByPath(page.path.slice(0, page.path.length - relative.length));
          if (candidate && candidate.path !== directory) scope.require([candidate.path]);

          return candidate &&
            candidate.path !== directory &&
            !(await this.fileSystem.exists(candidate.path)) &&
            (await this.directoryIsFolder(candidate, directory))
            ? candidate
            : undefined;
        }
      }
    } catch (error) {
      if (error instanceof ScopeExpansion) throw error;
      return undefined;
    }

    return undefined;
  }

  /**
   * Reconcile the recognised metadata of an existing folder marker, using
   * the startup builder's defaults. A marker with stale archive status
   * outside Archive still follows the existing archive-repair path.
   */
  private async handleFolderMetadataChanged(absolutePath: string, scope: AdmittedScope): Promise<void> {
    scope.require([this.scopeForPath(absolutePath)]);
    const folder = this.vault.getFolderByPath(this.directoryOf(absolutePath));

    if (!folder) {
      return;
    }

    // .folder.md can have disappeared again between the watcher event and
    // this read (e.g. raced by a folder-delete cascade) — converge as a
    // no-op instead of letting readFile() throw ENOENT, mirroring
    // reconcileFileEntity's existence guard above.
    if (!(await this.fileSystem.exists(absolutePath))) {
      return;
    }

    const fileContent = await this.fileSystem.readFile(absolutePath);
    const { frontmatter } = this.frontmatterParser.parse(fileContent);
    const status = frontmatter.status === 'archived' ? 'archived' : 'active';

    // The recognised folder fields as the file holds them, normalised by the startup builder.
    const onDisk = this.folderBuilder.build({
      parentId: folder.parentId,
      directory: { path: folder.path, parentPath: null, frontmatter },
    }).metadata;
    // A marker with a different persisted id must not overwrite the known
    // folder's fields. Identity relocation/repair is a separate Sync policy.
    if (frontmatter.id && frontmatter.id !== folder.id) return;

    // For a marker already consistent with its location, all recognised
    // fields are disk-authoritative, not only archive metadata. This lets
    // subsequent Gate patches start from the newly reconciled metadata.
    if (status === 'active' || isInsideArchiveFolder(folder.path, this.vault.root)) {
      if (!sameFolderMetadata(folder.metadata, onDisk)) {
        this.vault.updateFolderMetadata(folder.id, onDisk);
      }
      return;
    }

    if (status === folder.metadata.status) {
      return;
    }

    const candidateFolder: Folder = {
      ...folder,
      metadata: { ...folder.metadata, status },
    };

    await reconcileFolderArchiveMetadata(
      {
        vault: this.vault,
        fileSystem: this.fileSystem,
        serializer: this.frontmatterSerializer,
      },
      candidateFolder
    );
  }

  private async handleChanged(path: string, scope: AdmittedScope): Promise<void> {
    const absolutePath = this.resolvePath(path);

    if (VaultPath.filename(absolutePath) === '.folder.md') {
      await this.handleFolderMetadataChanged(absolutePath, scope);
      return;
    }

    await this.reconcilePath(absolutePath, scope);
  }

  /**
   * DocumentSession convergence as part of reconciliation, not a per-caller
   * afterthought: every place in this file that determines a page's
   * effective external content (a plain edit, a subtree scan picking up a
   * changed file, or a page rebuilt from a delete-then-create sequence)
   * calls this one method instead of separately looking up the session and
   * re-deriving the dirty guard. This is what makes session convergence
   * happen regardless of which watcher event sequence produced the new
   * content — a `changed`, an unpaired `deleted` followed by `created`, or
   * a directory-level rescan all end up here the same way.
   */
  private installObservedPage(
    page: Page,
    parsed: ParsedMarkdown,
    times: Page['fileTimes'],
    fingerprint: string | undefined
  ): void {
    const sameBytes = fingerprint !== undefined && page.sourceFingerprint === fingerprint;
    const sameTimes = page.fileTimes?.createdAt === times?.createdAt &&
      page.fileTimes?.modifiedAt === times?.modifiedAt;
    if (sameBytes && sameTimes) return;
    const rebuilt = this.pageRebuilder.rebuild(page, parsed, times, fingerprint);
    this.vault.replacePage(rebuilt);
    if (!sameBytes) this.convergeOpenSession(rebuilt.id, rebuilt.source.markdown);
  }

  private convergeOpenSession(pageId: string, markdown: string): void {
    const session = this.documentRegistry.get(pageId);

    if (session && !session.isDirty) {
      // A clean session adopts the installed revision and its base in one
      // notification; a dirty one retains its original base (ADR-063).
      session.publishInstalled(new DocumentTransaction(markdown), this.vault.getPage(pageId)?.sourceFingerprint);
    }
  }

  /**
   * A `deleted` event is only a signal that this path may no longer exist —
   * reconcilePath() re-checks disk itself rather than assuming the event is
   * complete or accurate. This is what makes a directory-level `changed`
   * event that actually represents a deletion (a coalesced/ambiguous
   * watcher signal — see docs/architecture/frozen-specification.md §4) converge to
   * the same correct outcome as an ordinary per-path `deleted` event:
   * either way, reconcilePath finds nothing on disk and removes whatever
   * Vault still tracks there, cascading through Vault.removeFolder() for a
   * folder without this handler ever needing to enumerate descendants
   * itself.
   */
  private async handleDeleted(path: string, scope: AdmittedScope): Promise<void> {
    const absolutePath = this.resolvePath(path);

    await this.reconcilePath(absolutePath, scope);
  }

  /**
   * Handles an externally moved/renamed file.
   *
   * A move whose destination requires an archive-metadata repair (e.g.
   * Archive/ -> Projects/ while frontmatter still says `status: archived`)
   * is never applied as two separate Vault mutations. Evaluating the repair
   * against the *candidate* destination page — before anything is committed
   * to the Vault — lets the corrected path, parentId, and metadata land in
   * a single `replacePage()` call, so the Vault (and therefore every
   * subscriber, including the sidebar) only ever observes the final,
   * consistent state. A move that doesn't need repair keeps the original,
   * cheaper single-notify path with no extra read/write.
   */
  private async handleMoved(fromPath: string, toPath: string, scope: AdmittedScope): Promise<void> {
    const from = this.resolvePath(fromPath);
    const to = this.resolvePath(toPath);
    scope.require([this.scopeForPath(from), this.scopeForPath(to)]);
    const folder = this.vault.getFolderByPath(from);
    if (folder && !(await this.fileSystem.exists(from)) &&
        await this.fileSystem.exists(to + '/.folder.md') &&
        this.frontmatterParser.parse(await this.fileSystem.readFile(to + '/.folder.md')).frontmatter.id === folder.id) {
      // A confirmed folder move may be part of a compound external change.
      // Keep the cheap cascade for an intact subtree, but use the same
      // admitted preflight as a coalesced observation when a child differs.
      const descendants = this.vault.getDescendantFoldersAndPages(folder.id);
      const translated = (path: string) => to + path.slice(from.length);
      let differs = false;
      for (const child of descendants.folders) {
        if (!(await this.fileSystem.exists(translated(child.path)))) { differs = true; break; }
        const marker = translated(child.path) + '/.folder.md';
        if (await this.fileSystem.exists(marker)) {
          const id = this.frontmatterParser.parse(await this.fileSystem.readFile(marker)).frontmatter.id;
          if (id && id !== child.id) { differs = true; break; }
        }
      }
      if (!differs) for (const page of descendants.pages) {
        const path = translated(page.path);
        if (!(await this.fileSystem.exists(path))) { differs = true; break; }
        const id = this.frontmatterParser.parse(await this.fileSystem.readFile(path)).frontmatter.id;
        if (id && id !== page.id) { differs = true; break; }
      }
      if (!differs) for (const resource of descendants.resources) {
        if (!(await this.fileSystem.exists(translated(resource.path)))) { differs = true; break; }
      }
      if (differs) {
        scope.require([this.vault.root]);
        await this.reconcileDirectorySubtree(this.vault.root, scope);
        return;
      }
    }
    await this.applyMove(from, to, true, scope);
  }

  /** Capture pre-cascade identity/path candidates once for this admitted
   * observation, before the model can lose their original paths. */
  private async captureRelocationBaseline(from: string, to: string, scope: AdmittedScope): Promise<void> {
    const observation = this.relocationObservations.get(scope);
    if (!observation || from === to || VaultPath.equalsCaseInsensitive(from, to) ||
        !VaultPath.isDescendantOf(from, this.vault.root) || !VaultPath.isDescendantOf(to, this.vault.root) ||
        isClutterInternalPath(this.vault.root, from) || isClutterInternalPath(this.vault.root, to)) return;
    const folder = this.vault.getFolderByPath(from);
    const page = this.vault.getPageByPath(from);
    if (!folder && !page) return;

    // Strong uniqueness and old-ancestor absence require complete root
    // admission. Expand BEFORE any model transition; never use a partial
    // startup scan or a failed read as proof of uniqueness.
    scope.require([this.vault.root]);
    try {
      if (!(await confirmPathOrAncestorMissing(this.fileSystem, this.vault.root, from, observation.listings))) return;
      const evidence = await this.observeRelocationIdentities(scope, undefined, true);
      const candidates: { kind: 'page' | 'folder'; id: string; path: string; status: string }[] = [];
      if (folder) {
        const descendants = this.vault.getDescendantFoldersAndPages(folder.id);
        for (const item of [folder, ...descendants.folders]) candidates.push({ kind: 'folder', id: item.id, path: item.path, status: item.metadata.status });
        for (const item of descendants.pages) candidates.push({ kind: 'page', id: item.id, path: item.path, status: item.metadata.status });
      } else if (page) {
        candidates.push({ kind: 'page', id: page.id, path: page.path, status: page.metadata.status });
      }
      for (const candidate of candidates) {
        const key = candidate.kind + ':' + candidate.id;
        if (observation.baseline.has(key)) continue;
        const expectedPath = await evidence.uniquePersistedPath(candidate.kind, candidate.id);
        if (!expectedPath || VaultPath.equalsCaseInsensitive(candidate.path, expectedPath) ||
            !(await confirmPathOrAncestorMissing(this.fileSystem, this.vault.root, candidate.path, observation.listings))) continue;
        observation.baseline.set(key, { kind: candidate.kind, id: candidate.id, oldPath: candidate.path,
          expectedPath, status: candidate.status });
      }
      if (observation.baseline.size && !observation.deliver) {
        observation.deliver = this.prepareConfirmedRelocations?.();
      }
    } catch (error) {
      if (error instanceof ScopeExpansion) throw error;
      // Existing model reconciliation remains permissive; unreadable
      // evidence cannot authorise a body rewrite.
      console.warn('Sync: could not prove relocation reference identity', error);
    }
  }

  private async finishRelocationObservation(observation: RelocationObservation): Promise<ConfirmedRelocation[]> {
    const facts: ConfirmedRelocation[] = [];
    const listings = new Map<string, Promise<ReadonlySet<string> | null>>();
    for (const entry of observation.baseline.values()) {
      const current = entry.kind === 'page' ? this.vault.getPage(entry.id) : this.vault.getFolder(entry.id);
      if (!current || current.path !== entry.expectedPath || current.metadata.status !== entry.status ||
          isInsideArchiveFolder(entry.oldPath, this.vault.root) !== isInsideArchiveFolder(current.path, this.vault.root)) continue;
      try {
        if (!(await confirmPathOrAncestorMissing(this.fileSystem, this.vault.root, entry.oldPath, listings))) continue;
        const identity = entry.kind === 'page' ? await this.readFrontmatterId(current.path) : await this.readFolderId(current.path);
        if (identity !== entry.id) continue;
        // Recheck the actual installed identity after endpoint reads.
        const installed = entry.kind === 'page' ? this.vault.getPage(entry.id) : this.vault.getFolder(entry.id);
        if (installed?.path !== current.path || installed.metadata.status !== entry.status) continue;
        facts.push({ kind: entry.kind, id: entry.id, oldPath: entry.oldPath, newPath: current.path });
      } catch (error) {
        console.warn('Sync: could not confirm installed relocation', error);
      }
    }
    return facts;
  }

  /**
   * The body of `handleMoved`, on absolute paths. Resolves to whether the move was committed to the Vault.
   *
   * `fallbackOnRefusal` is what a watcher-reported move uses (true): a refused destination is reconciled from
   * disk at both ends. A caller that is itself part of that reconciliation — relocating a page whose file
   * disappeared (`relocateOrRemovePage`) — passes false, so a refusal returns instead of re-entering
   * `reconcilePath` and looping back here.
   */
  private async applyMove(absoluteFrom: string, absoluteTo: string, fallbackOnRefusal: boolean, scope: AdmittedScope): Promise<boolean> {
    scope.require([this.scopeForPath(absoluteFrom), this.scopeForPath(absoluteTo)]);
    if (this.relocationObservations.has(scope)) await this.captureRelocationBaseline(absoluteFrom, absoluteTo, scope);

    // ADR-024: an external rename and an external move of a folder are the
    // same event (the OS/notify-crate reports one `moved` event for a
    // directory regardless of whether its parent changed — confirmed in
    // the ADR's Phase 1 review) and Vault.moveFolder() doesn't distinguish
    // them either, so this one branch reconciles both.
    //
    // ADR-026's Sync amendment: archive-metadata repair now applies to
    // folders too (an archived folder dragged out of Archive/ externally
    // must clear its own status immediately, mirroring the page branch
    // below exactly) — evaluated against the *candidate* destination
    // folder before any Vault commit, same single-mutation guarantee the
    // page branch already has, for the same reason (a subscriber must
    // never observe a "moved but still archived" intermediate state). A
    // move that doesn't need repair (the common case — an active folder,
    // or an already-archived folder moved within Archive/) falls through
    // to the original, cheaper single-notify moveFolder() path. Only the
    // moved folder's own metadata is ever touched — moveFolder()'s/
    // correctFolderArchiveMetadata()'s shared cascade updates every
    // descendant folder/page path but never their metadata; this handler
    // never enumerates them.
    let folder = this.vault.getFolderByPath(absoluteFrom);

    if (folder) {
      // The rename pairing only tells us a move was reported — it doesn't
      // guarantee the destination still holds what it did when the OS
      // paired the event (a further rapid move, or a delete, can land
      // before this handler runs). Committing moveFolder() against a
      // destination that isn't real would desync Vault from disk with no
      // event left to correct it. Fall back to reconciling both endpoints
      // against current disk/Vault state instead of trusting the stale
      // pairing — the same convergence mechanism an ordinary deleted/
      // changed event for either path would use.
      if (
        this.isDestinationTrackedByOther(absoluteTo, folder.id) ||
        !(await this.isDirectoryOnDisk(absoluteTo)) ||
        !(await this.destinationIsNotAnotherFolder(absoluteTo, folder.id))
      ) {
        if (fallbackOnRefusal) {
          await this.reconcilePath(absoluteFrom, scope);
          await this.reconcilePath(absoluteTo, scope);
        }
        return false;
      }

      const resolvedFolderParentId = await this.ensureRelocationParent(absoluteTo, scope);
      folder = this.vault.getFolder(folder.id);
      if (!folder) return false;
      if (folder.path === absoluteTo) return true;
      if (this.isDestinationTrackedByOther(absoluteTo, folder.id)) return false;

      // The destination's own `.folder.md` may already hold the truth about the folder's archive state — another
      // instance archived or restored it and wrote the file before this ran, whatever order the file's events and
      // this `moved` arrive in. When it differs from the Vault and needs no repair (active anywhere, or archived
      // inside Archive/), take it in the same single commit as the move and write nothing.
      const archiveFromDisk = await this.readArchiveFieldsFromDisk(absoluteTo, folder);

      if (
        archiveFromDisk &&
        this.archiveFieldsDiffer(folder, archiveFromDisk) &&
        (archiveFromDisk.status === 'active' || isInsideArchiveFolder(absoluteTo, this.vault.root))
      ) {
        this.vault.correctFolderArchiveMetadata(folder.id, absoluteTo, resolvedFolderParentId, archiveFromDisk);
        return true;
      }

      const candidateFolder: Folder = {
        ...folder,
        path: absoluteTo,
        parentId: resolvedFolderParentId,
      };

      const reconciledFolder = await reconcileFolderArchiveMetadata(
        {
          vault: this.vault,
          fileSystem: this.fileSystem,
          serializer: this.frontmatterSerializer,
        },
        candidateFolder
      );

      if (!reconciledFolder) {
        this.vault.moveFolder(folder.id, absoluteTo, resolvedFolderParentId);
      }

      return true;
    }

    let page = this.vault.getPageByPath(absoluteFrom);

    if (!page) {
      let resource = this.vault.getResourceByPath(absoluteFrom);

      if (resource) {
        // The resource-scoped counterpart to the page branch below: no
        // frontmatter/archive-metadata repair to evaluate (a resource has
        // neither), so this is strictly a same-fallback-then-commit shape.
        // Same fallback as the folder/page branches above — don't commit
        // updateResourcePath() against a destination the watcher's rename
        // pairing reported but that no longer holds it.
        if (
          this.isDestinationTrackedByOther(absoluteTo, resource.id) ||
          classifySupportedResourceFile(absoluteTo) !== resource.kind ||
          !(await this.fileSystem.exists(absoluteTo))
        ) {
          if (fallbackOnRefusal) {
            await this.reconcilePath(absoluteFrom, scope);
            await this.reconcilePath(absoluteTo, scope);
          }
          return false;
        }

        const resolvedResourceParentId = await this.ensureRelocationParent(absoluteTo, scope);
        resource = this.vault.getResource(resource.id);
        if (!resource) return false;
        if (resource.path === absoluteTo) return true;
        if (this.isDestinationTrackedByOther(absoluteTo, resource.id)) return false;

        // One Vault mutation, one `resource-moved` notification — no
        // archive-metadata repair (ResourceArchiveMetadataStore's
        // Archive-path-keyed provenance record is Gate/app-initiated-only,
        // per this investigation's own finding: see the final report for
        // why external archived-resource rename reconciliation is
        // deferred rather than guessed at here).
        this.vault.updateResourcePath(resource.id, absoluteTo, resolvedResourceParentId);
        return true;
      }

      // The 'from' half never resolved to a tracked page. An atomic save
      // (write a fresh file, then rename it over the real path — one of
      // several equivalent event patterns a save can produce, alongside a
      // plain 'changed' or a delete-then-create pair) produces exactly
      // this shape: the Rust watcher's rename pairing correlates the
      // temporary path's disappearance with the real path's
      // (re)appearance into one `moved` event, but that temporary path was
      // never vault content, so `page` above is never found. Previously
      // this fell through and the event was silently dropped — an
      // external content or frontmatter edit saved this way would never
      // reach the Vault. Reconcile the destination directly instead, the
      // same way an ordinary event would: a tracked page already at that
      // path means this was an in-place content replace; otherwise it's
      // new content arriving under a name Sync hasn't seen yet. Neither
      // branch depends on what produced the event — only on the Vault's
      // and disk's current state at the two paths involved, which is
      // exactly reconcilePath()'s contract.
      if (fallbackOnRefusal) {
        // A late echo is not evidence the old path is still empty.
        // Internal/temp paths remain excluded by reconcilePath itself.
        if (absoluteFrom !== absoluteTo && VaultPath.isDescendantOf(absoluteFrom, this.vault.root)) {
          await this.reconcilePath(absoluteFrom, scope);
        }
        await this.reconcilePath(absoluteTo, scope);
      }

      return false;
    }

    // Same fallback as the folder branch above: don't commit
    // updatePagePath() (or an archive-metadata repair, which would read
    // the destination file) against a path that no longer holds what the
    // watcher's rename pairing reported.
    if (
      this.isDestinationTrackedByOther(absoluteTo, page.id) ||
      !this.isPageFilePath(absoluteTo) ||
      !(await this.fileSystem.exists(absoluteTo)) ||
      !(await this.destinationIsNotAnotherPage(absoluteTo, page.id))
    ) {
      if (fallbackOnRefusal) {
        await this.reconcilePath(absoluteFrom, scope);
        await this.reconcilePath(absoluteTo, scope);
      }
      return false;
    }

    const resolvedParentId = await this.ensureRelocationParent(absoluteTo, scope);
    page = this.vault.getPage(page.id);
    if (!page) return false;
    if (page.path === absoluteTo) return true;
    if (this.isDestinationTrackedByOther(absoluteTo, page.id)) return false;

    const candidatePage: Page = {
      ...page,
      path: absoluteTo,
      parentId: resolvedParentId,
    };

    const reconcileDeps = this.repairDeps();
    const archiveReconciled = await reconcilePageArchiveMetadata(reconcileDeps, candidatePage);
    // ADR-041: the template marker follows the destination path, evaluated
    // on whatever the archive step produced so each repair is one commit
    // carrying the final state, never a moved-then-corrected pair.
    const reconciled = await reconcilePageTemplateMarker(
      reconcileDeps,
      archiveReconciled ?? candidatePage
    ) ?? archiveReconciled;

    if (!reconciled) {
      // The repair checks above awaited: re-confirm, synchronously with the commit below, that the page is still
      // here and the destination still free. Otherwise another lane got there first and there is nothing to commit.
      if (!this.vault.getPage(page.id) || this.isDestinationTrackedByOther(absoluteTo, page.id)) {
        return false;
      }

      // No repair needed: preserve normal move behavior exactly —
      // one Vault mutation, one `page-moved` notification, no extra I/O.
      this.vault.updatePagePath(page.id, absoluteTo, resolvedParentId);
      return true;
    }

    this.convergeOpenSession(reconciled.id, reconciled.source.markdown);
    return true;
  }

  /**
   * Identity check before a reported move is applied to a page. The watcher can pair one file's disappearance with
   * a DIFFERENT file's appearance (several renames at once, no correlation id), so a path that exists and is not
   * tracked by anyone is still not proof it is this page's new home. If the file there carries another id in its
   * frontmatter, it is some other page's: refuse, and let the caller reconcile both ends from disk instead of
   * handing this page that file's path. A file with no readable id cannot be shown to be someone else's, so the
   * move stands, as it always has.
   */
  private async destinationIsNotAnotherPage(absoluteTo: string, ownId: string): Promise<boolean> {
    try {
      const id = this.frontmatterParser.parse(await this.fileSystem.readFile(absoluteTo)).frontmatter.id;
      return id === undefined || id === null || id === '' || id === ownId;
    } catch {
      return true;
    }
  }

  /**
   * The four archive fields in `<directory>/.folder.md`, normalised as the startup scan does, or undefined when the
   * file is missing or unreadable (the caller then keeps its existing behaviour).
   */
  private async readArchiveFieldsFromDisk(
    directory: string,
    folder: Folder
  ): Promise<
    | { status: 'active' | 'archived'; archivedAt: string | null; originalPath: string | null; originalParentId: string | null }
    | undefined
  > {
    const metadataPath = `${directory}/.folder.md`;

    try {
      if (!(await this.fileSystem.exists(metadataPath))) {
        return undefined;
      }

      const { frontmatter } = this.frontmatterParser.parse(await this.fileSystem.readFile(metadataPath));
      const onDisk = this.folderBuilder.build({
        parentId: folder.parentId,
        directory: { path: directory, parentPath: null, frontmatter },
      }).metadata;

      return {
        status: frontmatter.status === 'archived' ? 'archived' : 'active',
        archivedAt: onDisk.archivedAt ?? null,
        originalPath: onDisk.originalPath ?? null,
        originalParentId: onDisk.originalParentId ?? null,
      };
    } catch {
      return undefined;
    }
  }

  private archiveFieldsDiffer(
    folder: Folder,
    fields: { status: string; archivedAt: string | null; originalPath: string | null; originalParentId: string | null }
  ): boolean {
    return (Object.keys(fields) as (keyof typeof fields)[]).some(
      (key) => (folder.metadata[key] ?? null) !== (fields[key] ?? null)
    );
  }

  /** The folder counterpart of `destinationIsNotAnotherPage`, read from the destination's `.folder.md`. */
  private async destinationIsNotAnotherFolder(absoluteTo: string, ownId: string): Promise<boolean> {
    const metadataPath = `${absoluteTo}/.folder.md`;

    try {
      if (!(await this.fileSystem.exists(metadataPath))) {
        return true;
      }
      const id = this.frontmatterParser.parse(await this.fileSystem.readFile(metadataPath)).frontmatter.id;
      return id === undefined || id === null || id === '' || id === ownId;
    } catch {
      return true;
    }
  }

  /**
   * The rename pairing is best effort (no correlation cookie on macOS), so
   * a `moved` event's destination can be an unrelated path that merely
   * appeared inside the pairing window — Finder rewriting `.DS_Store` while
   * it archives a note is the common one. A destination that something else
   * already owns can never be this entity's new home.
   */
  private isDestinationTrackedByOther(absoluteTo: string, ownId: string): boolean {
    const owners = [
      this.vault.getPageByPath(absoluteTo),
      this.vault.getFolderByPath(absoluteTo),
      this.vault.getResourceByPath(absoluteTo),
    ];

    return owners.some((owner) => owner !== undefined && owner.id !== ownId);
  }

  private isPageFilePath(absolutePath: string): boolean {
    return (
      absolutePath.endsWith('.md') &&
      VaultPath.filename(absolutePath) !== '.folder.md' &&
      (!isClutterInternalPath(this.vault.root, absolutePath) || isTaskInboxPath(this.vault.root, absolutePath))
    );
  }

  private async reconcileArchiveMetadataForPage(pageId: string): Promise<void> {
    const page = this.vault.getPage(pageId);

    if (!page) {
      return;
    }

    const rebuiltPage = await reconcilePageArchiveMetadata(
      this.repairDeps(),
      page
    );

    if (rebuiltPage) {
      this.convergeOpenSession(rebuiltPage.id, rebuiltPage.source.markdown);
    }

    await this.reconcileTemplateMarkerForPage(pageId);
  }

  /** ADR-041 — the template-marker counterpart of reconcileArchiveMetadataForPage, run right after it. */
  private async reconcileTemplateMarkerForPage(pageId: string): Promise<void> {
    const page = this.vault.getPage(pageId);

    if (!page) {
      return;
    }

    const rebuiltPage = await reconcilePageTemplateMarker(
      this.repairDeps(),
      page
    );

    if (rebuiltPage) {
      this.convergeOpenSession(rebuiltPage.id, rebuiltPage.source.markdown);
    }
  }

  /**
   * Read-only preflight for a relocation into a newly discovered parent.
   * Reserve the whole unknown ancestor before reading its markers. Build
   * through the same FolderBuilder as ordinary discovery, never reuse the
   * moved item's old parent id. A claimed marker is a copy only with a
   * positively present original; a move requires a unique confirmed destination.
   */
  private async planRelocationParents(destination: string, scope: AdmittedScope, evidence?: RelocationEvidence): Promise<readonly RelocationParent[]> {
    const parentPath = this.directoryOf(destination);
    if (this.resolveParentId(parentPath) !== undefined) return [];
    const topmost = this.topmostUnknownDirectory(destination);
    if (!topmost || !VaultPath.isDescendantOf(parentPath, this.vault.root) ||
        isClutterInternalPath(this.vault.root, parentPath)) {
      throw new Error(`Cannot resolve relocation parent: ${parentPath}`);
    }
    scope.require([topmost]);
    const missing: string[] = [];
    let current = parentPath;
    while (this.resolveParentId(current) === undefined) {
      if (!VaultPath.isDescendantOf(current, this.vault.root)) {
        throw new Error(`Cannot resolve relocation parent: ${parentPath}`);
      }
      missing.unshift(current);
      current = this.directoryOf(current);
    }
    let parentId = this.resolveParentId(current)!;
    const planned: RelocationParent[] = [];
    for (const path of missing) {
      if (!(await this.isDirectoryOnDisk(path))) {
        throw new Error(`Relocation parent no longer exists: ${path}`);
      }
      const markerPath = `${path}/.folder.md`;
      const frontmatter = await this.fileSystem.exists(markerPath)
        ? this.frontmatterParser.parse(await this.fileSystem.readFile(markerPath)).frontmatter
        : null;
      const folder = this.folderBuilder.build({
        parentId,
        directory: { path, parentPath: this.directoryOf(path), frontmatter },
      });
      if (this.vault.getFolderByPathCaseInsensitive(path) ||
          this.vault.getPageByPathCaseInsensitive(path) ||
          this.vault.getResourceByPathCaseInsensitive(path) ||
          planned.some(ancestor => ancestor.folder.id === folder.id)) {
        throw new Error(`Relocation parent identity is already claimed: ${path}`);
      }
      const claimant = this.vault.getFolder(folder.id);
      if (!claimant) {
        planned.push({ folder, kind: 'new' });
      } else {
        if (frontmatter?.id !== claimant.id) throw new Error(`Unproven relocation parent identity: ${path}`);
        scope.require([claimant.path]);
        if (await this.fileSystem.exists(claimant.path)) {
          if (!(await this.isDirectoryOnDisk(claimant.path))) throw new Error(`Unproven relocation parent identity: ${path}`);
          planned.push({ folder, claimant, kind: 'copy' });
        } else {
          // A uniqueness search really reads the entire public Space. Reserve
          // that footprint before any parent is installed, not a guessed leaf.
          scope.require([this.vault.root]);
          if (!(await this.positivelyMissing(claimant.path)) ||
              await this.findRelocatedFolderPath(claimant, scope, true, evidence) !== path) {
            throw new Error(`Unresolved relocation parent identity: ${path}`);
          }
          if (VaultPath.isDescendantOf(path, claimant.path)) throw new Error(`Invalid relocation parent: ${path}`);
          planned.push({ folder, claimant, kind: 'move' });
        }
      }
      parentId = folder.id;
    }
    return planned;
  }

  private async ensureRelocationParent(destination: string, scope: AdmittedScope): Promise<string | null> {
    const parents = await this.planRelocationParents(destination, scope);
    for (const step of parents) {
      const { folder, claimant, kind } = step;
      // A preceding parent move may already have carried this descendant.
      const installed = this.vault.getFolderByPath(folder.path);
      if (installed) {
        if (claimant && installed.id !== claimant.id) throw new Error(`Relocation parent changed: ${folder.path}`);
        continue;
      }
      const currentParentId = this.resolveParentId(this.directoryOf(folder.path));
      if (currentParentId === undefined) throw new Error(`Cannot resolve relocation parent: ${folder.path}`);
      if (kind === 'move' && claimant) {
        if (this.vault.getFolder(claimant.id)?.path !== claimant.path ||
            !(await this.positivelyMissing(claimant.path)) ||
            !(await this.applyMove(claimant.path, folder.path, false, scope))) {
          throw new Error(`Unresolved relocation parent identity: ${folder.path}`);
        }
        continue;
      }
      let parent = { ...folder, parentId: currentParentId };
      if (kind === 'copy' && claimant) {
        if (this.vault.getFolder(claimant.id)?.path !== claimant.path ||
            !(await this.isDirectoryOnDisk(claimant.path))) {
          throw new Error(`Relocation parent claimant changed: ${folder.path}`);
        }
        const { id } = resolveDuplicateId(folder.id, candidate =>
          this.vault.getFolder(candidate) !== undefined || parents.some(other => other.folder.id === candidate), this.idGenerator);
        parent = { ...parent, id };
        // Same duplicate-id repair owner as ordinary subtree discovery.
        if (!(await persistSyncedFolderDocument(this.repairDeps(), parent, {
          inspected: folder,
          idStillNeedsRepair: onDiskId => onDiskId === claimant.id,
        }))) throw new Error(`Relocation parent repair refused: ${folder.path}`);
      }
      this.vault.addFolder(parent);
    }
    const parentId = this.resolveParentId(this.directoryOf(destination));
    if (parentId === undefined) throw new Error(`Cannot resolve relocation parent: ${destination}`);
    return parentId;
  }

  private resolveParentId(directoryPath: string): string | null | undefined {
    if (directoryPath === this.vault.root || directoryPath === VaultPath.parentDirectory(taskInboxPath(this.vault.root))) {
      return null;
    }

    for (const folder of this.vault.folders()) {
      if (folder.path === directoryPath) {
        return folder.id;
      }
    }

    return undefined;
  }

  private directoryOf(absolutePath: string): string {
    return VaultPath.parentDirectory(absolutePath);
  }

  /**
   * The one relative -> absolute conversion boundary every event handler
   * goes through (§4 of the reconciliation model). An empty relative path
   * is the vault root itself — the shape a coalesced watcher event for the
   * whole vault arrives as (Rust's relative_path() strips the root prefix,
   * leaving nothing). Without this guard, `${vault.root}/${''}` produces a
   * trailing slash that never equals any real directory entry's path (they
   * are built as `${dir}/${name}`, never with a trailing slash) — silently
   * misclassifying the root as a file and stopping reconciliation before
   * reconcileDirectorySubtree() ever runs. Every non-empty relative path
   * behaves exactly as before.
   */
  private resolvePath(relativePath: string): string {
    return relativePath === '' ? this.vault.root : `${this.vault.root}/${relativePath}`;
  }
}
