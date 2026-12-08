import { AtomicExternalChangeError, AtomicNotCommittedError, isWriteConflict } from '../atomicWrite/atomicWriteErrors';
import { contentIdentity } from '../../shared/identity/textFingerprint';
import type { Page, PageSource } from '../models/Page';
import type { PageMetadata } from '../models/PageMetadata';
import type { PageFrontmatter } from '../ingest/frontmatter/PageFrontmatter';
import type { Folder } from '../models/Folder';
import type { FolderMetadata } from '../models/FolderMetadata';
import type { VaultResource } from '../models/VaultResource';
import { Vault } from '../models/Vault';
import { DestinationExistsError, retryDestinationCollision, trashThrough, type VaultFileSystem } from '../providers/VaultFileSystem';
import { InFlightPaths, type AdmittedScope } from '../providers/InFlightPaths';
import { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import { FrontmatterParser } from '../ingest/FrontmatterParser';
import { PageRebuilder } from '../ingest/PageRebuilder';
import { readPageFileTimes } from '../ingest/readResourceMetadata';
import { PageBuilder } from '../ingest/PageBuilder';
import { FolderBuilder } from '../ingest/FolderBuilder';
import { FolderPathResolver } from './FolderPathResolver';
import { writeParseRebuildReplace } from './writeParseRebuildReplace';
import { folderDocumentMatches, writeInspectedFolderDocument } from './folderMetadataDocument';
import type { ScannedPage, ScannedDirectory } from '../ingest/VaultScanResult';
import { VaultPath } from '../ingest/VaultPath';
import { MoveService } from './MoveService';
import { ResourceArchiveMetadataStore } from './ResourceArchiveMetadataStore';
import { resolveResourceRestoreDestination } from './resolveResourceRestoreDestination';
import { confirmFileMissing, confirmPathOrAncestorMissing } from '../sync/confirmFileMissing';
import { ensureAssetsFolder } from './ensureAssetsFolder';
import { ASSETS_DIRECTORY_NAME } from '../initialize/ensureAssetsDirectory';
import { resolveFolderPathOrRoot } from './resolveFolderPathOrRoot';
import { leavesOrEntersWorkspace, type AssetMoveReferenceSummary, type AssetMoveStep, type AssetMovePlan } from './AssetMovePolicy';
import {
  assertNoteCreationAllowed,
  isDailyNotesFolderOrDescendant,
  moveZoneOfPath,
  reservedFolderRelativePath,
  type ReservedFolderId,
} from '../initialize/ReservedResources';

/**
 * Every disk write for a page — save, create, archive, restore, delete,
 * move, and rename — is expressed as one of these and enqueued through
 * PagePersistenceCoordinator. This is the only vocabulary any caller uses;
 * there is no other way to reach a write.
 *
 * 'create-folder' is the one folder-scoped kind: folder operations reuse
 * this same Gate, keyed by folder id instead of page id, per spec §7.
 */
/** An existing reference writer's dependency footprint, not an additional queue. */
export interface ReferenceMutationGuard {
  readonly paths: readonly string[];
  readonly assertCurrent: () => void;
  /** Inspect only the declared admitted footprint; never enqueue or acquire. */
  readonly validateAdmitted?: () => Promise<void>;
  /** Confirmed external maintenance may adopt exact intended bytes, never retry a stale write. */
  readonly convergeIdentical?: boolean;
}

export interface SaveSessionContext {
  readonly getBase: () => { readonly fingerprint: string | undefined } | null;
  readonly acknowledge: (fingerprint: string | undefined, inspectedBase?: string) => void;
}

/** ADR-083: exact current durable identities in a destructive operation's scope. */
export interface StructuralTargets {
  readonly pageIds: readonly string[];
  readonly folderIds: readonly string[];
  readonly resourceIds: readonly string[];
}

/** Application-owned synchronous proof. Never flush or enqueue from this callback. */
export interface StructuralEditProof {
  readonly expected: StructuralTargets;
  readonly assertReady?: (targets: StructuralTargets) => void;
}

function sameStructuralTargets(a: StructuralTargets, b: StructuralTargets): boolean {
  const same = (left: readonly string[], right: readonly string[]) =>
    left.length === right.length && left.every(id => right.includes(id));
  return same(a.pageIds, b.pageIds) && same(a.folderIds, b.folderIds) && same(a.resourceIds, b.resourceIds);
}

export type PersistenceOperation =
  | {
      readonly kind: 'save';
      readonly content: string;
      /** Body transforms run against the latest source inside the existing per-page queue. */
      readonly transform?: (markdown: string, source: PageSource) => string;
      // Optional metadata patch, applied to the current Page before
      // re-serializing (see writeParseRebuildReplace) — lets a metadata-only
      // update (PageOperations.updateMetadata) reuse this same kind and the
      // same write-parse-rebuild-replace pipeline body saves already use,
      // instead of a second operation kind that would just call the same
      // helper again (ARCHITECTURE_RULES.md rule 12; implementation-rules
      // §6 "merge instead of expand").
      readonly metadata?: Partial<PageMetadata>;
      /**
       * `fingerprint` of the file text the saver believes is on disk (the open session's base). With a provider that
       * replaces files whole, the save refuses (`AtomicExternalChangeError`) unless the file still holds that text.
       * Absent: the Vault's own belief (`page.sourceFingerprint`) is used.
       */
      readonly expectedDiskFingerprint?: string;
      readonly metadataTransform?: never;
      readonly sessionContext?: SaveSessionContext;
      readonly referenceGuard?: ReferenceMutationGuard;
    }
  | {
      readonly kind: 'save';
      readonly content?: never;
      readonly transform?: never;
      readonly metadata?: never;
      readonly metadataTransform: (current: Page) => Partial<PageMetadata> | null;
      readonly expectedDiskFingerprint?: never;
      readonly sessionContext?: SaveSessionContext;
      readonly referenceGuard?: ReferenceMutationGuard;
    }
  | {
      readonly kind: 'create';
      readonly path: string;
      readonly parentId: string | null;
      readonly content: string;
      readonly referenceGuard?: ReferenceMutationGuard;
      /** Explicit metadata-only promotion intent, if the id is already created when dequeued. */
      readonly metadataOnExisting?: (current: Page) => Partial<PageMetadata>;
    }
  | { readonly kind: 'archive'; readonly editProof?: StructuralEditProof }
  // `conflict: 'inbox'` is the answer to a RestoreConflictError (the original path is taken by
  // another page): restore into the Inbox instead. Without it, a taken original path rejects.
  | { readonly kind: 'restore'; readonly conflict?: 'inbox'; readonly destinationFolderId?: string | null }
  // `requireArchived`: the delete only goes ahead if the page is (still) archived when it actually runs. The facade checks
  // before enqueueing, but a restore queued ahead of this delete changes that before it runs — without this, a delete
  // that was right when requested would remove a note the user has just restored.
  | { readonly kind: 'delete'; readonly requireArchived?: boolean; readonly editProof?: StructuralEditProof }
  | {
      readonly kind: 'move';
      readonly destinationFolderId: string | null;
      readonly captureReferences?: () => void;
    }
  | { readonly kind: 'rename'; readonly title: string; readonly captureReferences?: () => void }
  | {
      readonly kind: 'create-folder';
      readonly path: string;
      readonly parentId: string | null;
      readonly content: string;
    }
  // `requireArchived`: as for 'delete' — checked again when the delete runs, so a restore queued first wins.
  | { readonly kind: 'delete-folder'; readonly requireArchived?: boolean; readonly editProof?: StructuralEditProof }
  // ADR-024 §4's originally-specified unified kind, reached here per the
  // ADR's own implementation-sequencing amendment: 'rename-folder' shipped
  // first as an interim, explicitly time-boxed kind, then was retired and
  // merged into this one once FolderOperations.move() shipped with its
  // Folder Picker UI — Vault.moveFolder() was already one method for both
  // move and rename, so this is one Gate kind for it, not two.
  // `destinationFolderId: null` means the vault root, matching
  // Folder.parentId's own type; `name` is present only for a rename or a
  // combined move+rename — FolderOperations.move() omits it,
  // FolderOperations.rename() supplies the folder's own current parentId
  // as destinationFolderId plus the new name.
  | { readonly kind: 'move-folder'; readonly destinationFolderId: string | null; readonly name?: string; readonly captureReferences?: () => void }
  // ADR-026 §0/§3: deliberately not the page-scoped 'archive'/'restore'
  // kinds — a folder id can never reach a page-scoped kind name without an
  // early branch (runOperation() resolves vault.getPage(id) before its
  // general switch), and a folder's directory-preserving relocation is a
  // different operation from a page's flatten-to-Archive/ move, not a
  // parameterization of the same one (same reasoning
  // 'delete-folder'/'move-folder' already established).
  | { readonly kind: 'archive-folder'; readonly editProof?: StructuralEditProof }
  | { readonly kind: 'restore-folder'; readonly destinationFolderId?: string | null }
  // Metadata-only folder patch (e.g. favorite) — the folder-scoped
  // counterpart to 'save's optional `metadata`, but its own kind rather
  // than piggybacking on 'save': a folder has no body `content` to write,
  // and 'save' is dispatched only after the page-existence guard below,
  // which a folder id never passes. Backed by Vault.updateFolderMetadata()
  // (no path/parentId change), not archiveFolder/moveFolder.
  | { readonly kind: 'update-folder-metadata'; readonly metadata: Partial<FolderMetadata>; readonly requireEditable?: boolean; readonly referenceGuard?: ReferenceMutationGuard; readonly expectedCover?: string; readonly expectedIconImage?: string; readonly expectedIdentity?: { readonly icon: string | null; readonly iconImage: string | null } }
  // The shared lazy system-folder lifecycle: the one Gate kind every
  // reserved Vault folder (Daily Notes, Archive, and any future one) is
  // ensured through, immediately before the operation that needs it —
  // nothing eagerly materializes a reserved folder at startup anymore, so
  // "missing" is this kind's ordinary starting state, not an exceptional
  // one. Deliberately a distinct kind from 'create-folder': it writes no
  // .folder.md (a reserved folder never carries an identity file, see
  // ReservedResources.RESERVED_RESOURCES) and always resolves to the
  // fixed, well-known reserved path, never a user-chosen, collision-free
  // name. Keyed by `reservedFolderId` in the queue (not a page/folder id —
  // there isn't one yet), so two concurrent callers recovering the same
  // reserved folder serialize instead of racing.
  | { readonly kind: 'ensure-reserved-folder'; readonly reservedFolderId: ReservedFolderId }
  // Resource-scoped kinds (Rename/Archive/Restore only — no create/delete/
  // move/favorite yet, per the approved Resource mutation scope). Distinct
  // `-resource` names for the same reason 'archive-folder'/'restore-folder'
  // are kept distinct from 'archive'/'restore': a resource id must never
  // reach the page-scoped switch below (runOperation() resolves
  // vault.getPage(id) before it), and a resource's persistence (a bare
  // fileSystem.moveFile — no frontmatter, so no write-parse-rebuild-replace
  // pipeline) is a genuinely different mechanism from a page's, not a
  // parameterization of the same one.
  | { readonly kind: 'rename-resource'; readonly title: string }
  | { readonly kind: 'archive-resource' }
  | { readonly kind: 'restore-resource'; readonly destinationFolderId?: string | null }
  // The resource-scoped counterpart to 'move' — an arbitrary destination
  // folder rather than the fixed Archive/ destination 'archive-resource'
  // resolves to. `destinationFolderId: null` means the vault root, same
  // convention 'move'/'move-folder' already use.
  | { readonly kind: 'move-resource'; readonly destinationFolderId: string | null }
  // Permanently deletes a resource — the resource-scoped counterpart to
  // 'delete', reachable only from the archived-resource hover action (see
  // ResourceOperations.deleteResource()'s own doc comment): the UI never
  // exposes this for a normal, non-archived resource.
  | { readonly kind: 'delete-resource' };

export type PersistenceResult =
  | {
      readonly status: 'saved';
      readonly page: Page;
    }
  | {
      readonly status: 'deleted';
    }
  | {
      readonly status: 'abandoned';
      readonly reason: string;
    }
  | {
      readonly status: 'folder-created';
      readonly folder: Folder;
    }
  | {
      readonly status: 'folder-deleted';
    }
  | {
      readonly status: 'folder-renamed';
      readonly folder: Folder;
      /** Set when the move took asset files out of, or into, Assets: what happened to the references to them. */
      readonly referenceUpdate?: AssetMoveReferenceSummary;
    }
  | {
      readonly status: 'folder-archived';
      readonly folder: Folder;
    }
  | {
      readonly status: 'folder-restored';
      readonly folder: Folder;
    }
  | {
      readonly status: 'folder-metadata-updated';
      readonly folder: Folder;
    }
  | {
      readonly status: 'resource-renamed';
      readonly resource: VaultResource;
    }
  | {
      readonly status: 'resource-archived';
      readonly resource: VaultResource;
    }
  | {
      readonly status: 'resource-restored';
      readonly resource: VaultResource;
    }
  | {
      readonly status: 'resource-moved';
      readonly resource: VaultResource;
      /** Set when the move took the file out of, or into, Assets: what happened to the references to it. */
      readonly referenceUpdate?: AssetMoveReferenceSummary;
    }
  | {
      readonly status: 'resource-deleted';
    };

/**
 * A restore of something that has no recorded original location — it was put in `Archive/` from outside
 * Clutter (archived state is location, so it is archived all the same). Clutter does not invent a previous
 * place for it: the caller asks the user where it should go and restores again with that destination.
 */
export class RestoreNeedsDestinationError extends Error {
  constructor(readonly entityId: string) {
    super(`Restore needs a destination: ${entityId} has no recorded original location`);
    this.name = 'RestoreNeedsDestinationError';
  }
}

/**
 * A restore whose original path is already taken by another page. Carries the occupant so the
 * caller can offer a choice (PageOperations.restore) — it is never an ordinary failure.
 */
export class RestoreConflictError extends Error {
  constructor(
    readonly existingPageId: string,
    readonly destinationPath: string
  ) {
    super(`Restore path already in use by another page: ${destinationPath}`);
    this.name = 'RestoreConflictError';
  }
}

type Destination = {
  readonly path: string;
  readonly parentId: string | null;
  /** Set only by the admitted attempt; called after an acknowledged native move. */
  readonly onMoved?: () => void;
  /** Native call invoked, even if its acknowledgement is subsequently lost. */
  readonly onMoveAttempted?: () => void;
};
type RelocationReceipt = { readonly id: string; readonly from: string; readonly to: string };
type DeferRecovery = (receipt: RelocationReceipt) => void;
type DeferReferences = (steps: readonly AssetMoveStep[], plan: AssetMovePlan) => void;
type AdmissionPlan = {
  readonly operation: PersistenceOperation;
  readonly paths: readonly string[];
  readonly destination?: Destination;
  readonly ensure?: ReservedFolderId | 'assets-fallback';
};

function sameAdmissionPaths(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((path, index) => path === right[index]);
}

/**
 * Sole owner of app-initiated page writes. The internal replacement
 * pipeline is shared with Sync's narrowly scoped repair entry point.
 *
 * Every writer of page content — edit-saves, archive, restore, and any
 * future structural mutation — must go through here. A single per-page queue
 * serializes every write targeting a given page, and each queued operation
 * is handed the Vault's latest committed Page for that id at the moment it
 * actually runs (not whatever the caller captured when it enqueued), so a
 * later operation always builds on the result of an earlier one instead of
 * silently overwriting it.
 *
 * Does NOT know about DocumentSession, DocumentRevision, or SaveCoordinator.
 * Callers are responsible for translating their own vocabulary (a committed
 * revision, an archive request, ...) into a PersistenceOperation.
 */
export class PagePersistenceCoordinator {
  private readonly queues = new Map<string, Promise<unknown>>();
  // Physical tails must not contain a callback that may enqueue another Gate
  // operation. The public request lifetime still includes the follow-up.
  private readonly requests = new Set<Promise<PersistenceResult>>();
  private reconcilePartialRelocation: ((id: string, from: string, to: string, scope?: AdmittedScope) => Promise<void>) | undefined;

  /** Composition Root connects the existing Sync owner; no recovery writer in the Gate. */
  public setPartialRelocationReconciler(reconcile: (id: string, from: string, to: string, scope?: AdmittedScope) => Promise<void>): void {
    this.reconcilePartialRelocation = reconcile;
  }
  // The existing Gate owns the admitted physical lifetime. These identities
  // are a projection of that lifetime, not another path queue or edit buffer.
  private readonly structuralEditHolds = new Set<string>();
  private readonly structuralEditListeners = new Set<() => void>();

  public isStructuralEditBlocked(id: string): boolean {
    return this.structuralEditHolds.has(id);
  }

  public subscribeStructuralEdits(listener: () => void): () => void {
    this.structuralEditListeners.add(listener);
    return () => { this.structuralEditListeners.delete(listener); };
  }

  private notifyStructuralEdits(): void {
    for (const listener of [...this.structuralEditListeners]) listener();
  }

  public structuralTargets(id: string, isFolder: boolean): StructuralTargets {
    if (!isFolder) return { pageIds: this.vault.getPage(id) ? [id] : [], folderIds: [], resourceIds: [] };
    if (!this.vault.getFolder(id)) return { pageIds: [], folderIds: [], resourceIds: [] };
    const { pages, folders, resources } = this.vault.getDescendantFoldersAndPages(id);
    return {
      pageIds: pages.map(page => page.id),
      folderIds: [id, ...folders.map(folder => folder.id)],
      resourceIds: resources.map(resource => resource.id),
    };
  }

  private async withStructuralEditHold(
    id: string,
    operation: PersistenceOperation,
    run: () => Promise<PersistenceResult>
  ): Promise<PersistenceResult> {
    if (operation.kind !== 'archive' && operation.kind !== 'archive-folder' &&
        operation.kind !== 'delete' && operation.kind !== 'delete-folder') return run();
    // A restore queued ahead of a required-archive delete wins. Do not
    // inspect edit proof or touch sessions for this abandoned operation.
    if ((operation.kind === 'delete' && operation.requireArchived &&
         !this.vault.isPageEffectivelyArchived(this.vault.getPage(id)!)) ||
        (operation.kind === 'delete-folder' && operation.requireArchived &&
         !this.vault.isFolderEffectivelyArchived(id))) return run();
    const targets = this.structuralTargets(id, operation.kind.endsWith('-folder'));
    const proof = operation.editProof;
    if (proof && !sameStructuralTargets(proof.expected, targets)) {
      throw new Error('The affected items changed before the operation could start. Please try again.');
    }
    proof?.assertReady?.(targets);
    const ids = [...targets.pageIds, ...targets.folderIds, ...targets.resourceIds];
    for (const target of ids) this.structuralEditHolds.add(target);
    try {
      this.notifyStructuralEdits();
      return await run();
    } finally {
      for (const target of ids) this.structuralEditHolds.delete(target);
      this.notifyStructuralEdits();
    }
  }

  // Constructed once here, for this Gate's own lifetime — a separate,
  // stateless PageBuilder instance from the one VaultBuilder owns for the
  // initial scan, since the two serve genuinely different lifecycles (see
  // ADR-011). Not a duplicate construction of the same long-lived purpose.
  // Assigned in the constructor body (not a field initializer) since it
  // needs `vault.root`, only available once the `vault` parameter binds.
  private readonly pageBuilder: PageBuilder;
  // Same reasoning as pageBuilder above, for folders.
  private readonly folderBuilder = new FolderBuilder();

  constructor(
    private readonly fileSystem: VaultFileSystem,
    private readonly vault: Vault,
    private readonly serializer: FrontmatterSerializer,
    private readonly parser: FrontmatterParser,
    private readonly rebuilder: PageRebuilder,
    private readonly moveService: MoveService,
    // Trailing and defaulted so every existing call site (production and
    // the many test fixtures that construct this Gate without caring about
    // resources) keeps compiling unchanged — same reasoning Vault's own
    // constructor already applies to its trailing `resources` parameter.
    private readonly resourceArchiveStore: ResourceArchiveMetadataStore = new ResourceArchiveMetadataStore(
      fileSystem,
      vault.root
    ),
    // ADR-083: the Composition Root shares the same scope admission with Sync.
    // Defaulted for isolated Gate fixtures.
    private readonly inFlight: InFlightPaths = new InFlightPaths()
  ) {
    this.pageBuilder = new PageBuilder(vault.root);
  }

  /**
   * Enqueues a persistence operation for the given page or folder id.
   *
   * The operation runs only once every previously enqueued operation for
   * the same id has settled, and (for page kinds) is dispatched against the
   * Vault's current Page for that id as of that point in time. Folder
   * operations share this same queue, keyed by folder id instead of page
   * id (spec §7) — the two id spaces never collide in practice, and this
   * class doesn't need to distinguish them ahead of dispatch.
   */
  public enqueue(
    id: string,
    operation: PersistenceOperation
  ): Promise<PersistenceResult> {
    const previous = this.queues.get(id) ?? Promise.resolve();
    let referenceWork: { steps: readonly AssetMoveStep[]; plan: AssetMovePlan } | undefined;
    let recovery: RelocationReceipt | undefined;
    const reconcile = async (): Promise<void> => {
      if (!recovery || !this.reconcilePartialRelocation) return;
      try {
        await this.reconcilePartialRelocation(recovery.id, recovery.from, recovery.to);
      } catch (error) {
        // Never replace the actual operation's failure with a recovery error.
        console.warn('Partial relocation could not be reconciled:', recovery, error);
      }
    };
    // Recovery completes the failed physical mutation's Vault reconciliation.
    // It runs after runOperation has released admission, but before a later
    // request on this id may use the stale source. Unlike reference updates,
    // Sync recovery does not await a nested Gate operation.
    const next = previous.catch(() => undefined).then(async () => {
      try {
        const result = await this.runOperation(id, operation, (steps, plan) => { referenceWork = { steps, plan }; },
          receipt => { recovery = receipt; });
        if (result.status === 'abandoned') await reconcile();
        return result;
      } catch (error) {
        await reconcile();
        throw error;
      }
    });
    this.queues.set(id, next);
    const physical = next.finally(() => {
      if (this.queues.get(id) === next) this.queues.delete(id);
    });
    const request = physical.then(async (result): Promise<PersistenceResult> => {
      if (!referenceWork || (result.status !== 'folder-renamed' && result.status !== 'resource-moved')) return result;
      const { plan, steps } = referenceWork;
      const referenceUpdate = await plan.commit(() => this.assertAssetRelocationCurrent(steps));
      return { ...result, referenceUpdate };
    }).finally(() => { this.requests.delete(request); });
    this.requests.add(request);
    return request;
  }

  /** Includes queued physical mutations and reference follow-ups. */
  public hasPendingOperations(): boolean {
    return this.requests.size > 0;
  }

  public async whenIdle(): Promise<void> {
    while (this.requests.size > 0) {
      await Promise.allSettled([...this.requests]);
    }
  }

  /**
   * Resolve the whole footprint with the existing policy resolvers, acquire
   * atomically, then resolve again. A changed footprint is never used under
   * the old lease. Folder ensures run before the dependent admission, and
   * a filesystem collision retries with a new candidate and a new lease.
   */
  private async runOperation(
    id: string,
    operation: PersistenceOperation,
    deferReferences: DeferReferences,
    deferRecovery: DeferRecovery
  ): Promise<PersistenceResult> {
    const refused = new Set<string>();
    let partialFailure: { error: unknown } | undefined;
    const archive = operation.kind === 'archive' || operation.kind === 'archive-folder' || operation.kind === 'archive-resource';
    const attempt = async (): Promise<PersistenceResult> => {
      for (;;) {
        const plan = await this.resolveAdmission(id, operation, refused);
        if (plan.ensure) {
          await this.ensureAdmissionDependency(plan.ensure);
          continue;
        }
        const { scope, release } = await this.inFlight.acquireScope(plan.paths);
        try {
          const current = await this.resolveAdmission(id, operation, refused);
          if (current.ensure || !sameAdmissionPaths(plan.paths, current.paths)) continue;
          if (current.paths.length === 0) {
            const entity = operation.kind.endsWith('-folder') || operation.kind === 'update-folder-metadata' ? 'Folder' :
              operation.kind.endsWith('-resource') ? 'Resource' : 'Page';
            return { status: 'abandoned', reason: `${entity} no longer exists in the vault: ${id}` };
          }
          if (operation.kind === 'restore-resource' && this.vault.getResource(id)?.path !== current.paths[0]) continue;
          if (operation.kind === 'create' || operation.kind === 'create-folder') {
            const existing = operation.kind === 'create' ? this.vault.getPage(id) : this.vault.getFolder(id);
            if (existing && existing.path !== current.paths[0]) continue;
          }
          const source = current.paths[0]!;
          let moved = false;
          let attempted = false;
          const destination = current.destination && {
            ...current.destination,
            onMoved: () => { moved = true; },
            onMoveAttempted: () => { attempted = true; },
          };
          const recover = async (): Promise<void> => {
            if (!moved || !destination || source === destination.path || !this.reconcilePartialRelocation) return;
            try {
              // Sync uses this actual lease without joining its own lane or
              // acquiring again. Install the observed relocation before a
              // waiting descendant can plan against the stale source.
              await this.reconcilePartialRelocation(id, source, destination.path, scope);
            } catch {
              // Discovery outside this scope or a refused read: retry via
              // the normal Sync entry after releasing the whole lease.
              deferRecovery({ id, from: source, to: destination.path });
            }
          };
          try {
            if (current.operation.kind === 'save' && current.operation.transform && current.operation.referenceGuard) {
              // For guarded body transforms, inspect the admitted source
              // before the one asynchronous dependency validation below.
              current.operation.referenceGuard.assertCurrent();
            } else if (current.operation.kind === 'save' || current.operation.kind === 'update-folder-metadata' || current.operation.kind === 'create') {
              const validation = this.validateReferenceGuard(current.operation.referenceGuard);
              if (validation) await validation;
            }
            if (current.operation.kind === 'move' || current.operation.kind === 'rename' || current.operation.kind === 'move-folder') {
              current.operation.captureReferences?.();
            }
            return await this.withStructuralEditHold(id, current.operation, async () => {
              try {
                const result = await this.runAdmittedOperation(id, current.operation, destination, deferReferences);
                if (result.status === 'abandoned') await recover();
                return result;
              } catch (error) {
                if (!moved && attempted && destination && !(error instanceof DestinationExistsError)) {
                  // An IPC failure is not proof the native rename failed.
                  // Require actual persisted identity and positively
                  // confirmed absence, never destination existence alone.
                  moved = await this.confirmUnacknowledgedRelocation(id, source, destination.path);
                }
                await recover();
                throw error;
              }
            });
          } catch (error) {
            if (moved && archive && error instanceof DestinationExistsError) {
              partialFailure = { error };
              // The retry helper only retries DestinationExistsError. Do
              // not choose another path after physical relocation succeeded.
              throw new Error('Archive relocation completed before a later collision');
            }
            if (archive && !moved && error instanceof DestinationExistsError && current.destination) {
              refused.add(VaultPath.caseInsensitiveKey(VaultPath.normalizeForMatch(current.destination.path)));
            }
            throw error;
          }
        } finally {
          release();
        }
      }
    };
    try {
      return await (archive ? retryDestinationCollision(attempt, 50) : attempt());
    } catch (error) {
      throw partialFailure ? partialFailure.error : error;
    }
  }

  private async ensureAdmissionDependency(dependency: ReservedFolderId | 'assets-fallback'): Promise<void> {
    if (dependency !== 'assets-fallback') {
      await this.ensureReservedFolderForOperation(dependency);
      return;
    }
    await this.ensureAssetsStorageFolder();
  }

  /** Shared lazy materialization, admitted on the same physical path as restore fallback. */
  public async ensureAssetsStorageFolder(): Promise<Folder> {
    const release = await this.inFlight.acquire([`${this.vault.root}/${ASSETS_DIRECTORY_NAME}`]);
    try {
      return await ensureAssetsFolder(this.vault, this.fileSystem);
    } finally {
      release();
    }
  }

  private async resolveAdmission(
    id: string,
    operation: PersistenceOperation,
    refused: ReadonlySet<string>
  ): Promise<AdmissionPlan> {
    const plan = (source?: string, destination?: Destination): AdmissionPlan => ({
      operation,
      paths: [...(source ? [source] : []), ...(destination ? [destination.path] : []),
        ...(source && (operation.kind === 'save' || operation.kind === 'update-folder-metadata' || operation.kind === 'create') ? operation.referenceGuard?.paths ?? [] : [])],
      destination,
    });
    const ensure = (dependency: ReservedFolderId | 'assets-fallback'): AdmissionPlan =>
      ({ operation, paths: [], ensure: dependency });
    const isRefused = (path: string) => refused.has(VaultPath.caseInsensitiveKey(VaultPath.normalizeForMatch(path)));
    const page = this.vault.getPage(id);
    const folder = this.vault.getFolder(id);
    const resource = this.vault.getResource(id);
    const folderPaths = new FolderPathResolver(this.vault, this.moveService.assetMovePolicy);

    switch (operation.kind) {
      case 'create':
      case 'create-folder': {
        const existing = operation.kind === 'create' ? page : folder;
        if (existing) return plan(existing.path);
        // The requested basename is fixed, but its parent identity may
        // have moved while this intent waited. Never recreate the old parent.
        if (operation.parentId !== null && this.vault.isFolderEffectivelyArchived(operation.parentId)) {
          throw new Error(`Cannot add to an archived folder: ${operation.parentId}`);
        }
        const path = operation.parentId === null ? operation.path :
          `${resolveFolderPathOrRoot(this.vault, operation.parentId)}/${VaultPath.filename(operation.path)}`;
        return { operation: { ...operation, path }, paths: [path, ...(operation.kind === 'create' ? operation.referenceGuard?.paths ?? [] : [])] };
      }
      case 'ensure-reserved-folder':
        return plan(`${this.vault.root}/${reservedFolderRelativePath(operation.reservedFolderId)}`);
      case 'save':
      case 'delete':
        return plan(page?.path);
      case 'delete-folder':
      case 'update-folder-metadata':
        return plan(folder?.path);
      case 'delete-resource':
        return plan(resource?.path);
      case 'move':
        if (!page) return plan();
        if (page.type === 'daily-note') throw new Error(`Cannot move a Daily Note: ${id}`);
        if (this.vault.isPageEffectivelyArchived(page)) throw new Error(`Cannot move an archived page: ${id}`);
        this.assertDestinationEditable(operation.destinationFolderId);
        return plan(page.path, this.moveService.resolveMoveDestination(page, operation.destinationFolderId));
      case 'rename':
        if (!page) return plan();
        if (this.vault.isPageEffectivelyArchived(page)) throw new Error(`Cannot rename an archived page: ${id}`);
        return plan(page.path, this.moveService.resolveRenameDestination(page, operation.title));
      case 'move-folder':
        if (!folder) return plan();
        if (this.vault.isFolderEffectivelyArchived(id)) throw new Error(`Cannot move an archived folder: ${id}`);
        if (isDailyNotesFolderOrDescendant(this.vault.root, folder.path)) throw new Error(`Cannot move a folder out of Daily Notes: ${id}`);
        this.assertDestinationEditable(operation.destinationFolderId);
        return plan(folder.path, folderPaths.resolveMoveDestination(id, operation.destinationFolderId, operation.name));
      case 'rename-resource':
        return resource ? plan(resource.path, this.moveService.resolveResourceRenameDestination(resource, operation.title)) : plan();
      case 'move-resource':
        if (!resource) return plan();
        if (this.vault.isResourceEffectivelyArchived(resource)) throw new Error(`Cannot move an archived resource: ${id}`);
        this.assertDestinationEditable(operation.destinationFolderId);
        return plan(resource.path, this.moveService.resolveResourceMoveDestination(resource, operation.destinationFolderId));
      case 'archive':
        if (!page) return plan();
        if (this.vault.isPageEffectivelyArchived(page)) throw new Error(`Page is already archived: ${id}`);
        if (!this.vault.getReservedFolder('archive')) return ensure('archive');
        return plan(page.path, this.moveService.resolveArchiveDestination(page, isRefused));
      case 'archive-folder':
        if (!folder) return plan();
        if (this.vault.isFolderEffectivelyArchived(id)) throw new Error(`Folder is already archived: ${id}`);
        if (!this.vault.getReservedFolder('archive')) return ensure('archive');
        return plan(folder.path, folderPaths.resolveArchiveDestination(id, isRefused));
      case 'archive-resource':
        if (!resource) return plan();
        if (this.vault.isResourceEffectivelyArchived(resource)) throw new Error(`Resource is already archived: ${id}`);
        if (!this.vault.getReservedFolder('archive')) return ensure('archive');
        return plan(resource.path, this.moveService.resolveResourceArchiveDestination(resource, isRefused));
      case 'restore': {
        if (!page) return plan();
        if (!this.vault.isPageEffectivelyArchived(page)) throw new Error(`Page is not archived: ${id}`);
        if (!this.vault.isDirectlyInArchive(page.path)) throw new Error(`Page is not archived on its own: ${id}. Restore the folder that holds it.`);
        let destination: Destination;
        if (operation.destinationFolderId !== undefined) {
          this.assertDestinationEditable(operation.destinationFolderId);
          destination = this.moveService.resolveMoveDestination(page, operation.destinationFolderId);
        } else if (page.metadata.originalPath !== null) {
          destination = this.moveService.resolveRestoreDestination(page);
        } else {
          throw new RestoreNeedsDestinationError(id);
        }
        const occupant = this.vault.getPageByPathCaseInsensitive(destination.path);
        if (occupant && occupant.id !== id) {
          if (operation.conflict !== 'inbox') throw new RestoreConflictError(occupant.id, destination.path);
          const inbox = this.vault.getReservedFolder('inbox');
          if (!inbox) return ensure('inbox');
          destination = this.moveService.resolveMoveDestination(page, inbox.id);
        }
        return plan(page.path, destination);
      }
      case 'restore-folder': {
        if (!folder) return plan();
        if (!this.vault.isFolderEffectivelyArchived(id)) throw new Error(`Folder is not archived: ${id}`);
        if (!this.vault.isDirectlyInArchive(folder.path)) throw new Error(`Folder is not archived on its own: ${id}. Restore the folder that holds it.`);
        let destination: Destination;
        if (operation.destinationFolderId !== undefined) {
          this.assertDestinationEditable(operation.destinationFolderId);
          destination = folderPaths.resolveMoveDestination(id, operation.destinationFolderId);
        } else if (folder.metadata.originalPath !== null) {
          destination = folderPaths.resolveRestoreDestination(id);
        } else {
          throw new RestoreNeedsDestinationError(id);
        }
        return plan(folder.path, destination);
      }
      case 'restore-resource': {
        if (!resource) return plan();
        if (!this.vault.isResourceEffectivelyArchived(resource)) throw new Error(`Resource is not archived: ${id}`);
        if (operation.destinationFolderId !== undefined) {
          this.assertDestinationEditable(operation.destinationFolderId);
          return plan(resource.path, this.moveService.resolveResourceMoveDestination(resource, operation.destinationFolderId));
        }
        const entries = await this.resourceArchiveStore.read();
        if (!entries.has(resource.path)) throw new RestoreNeedsDestinationError(id);
        const destination = resolveResourceRestoreDestination(resource, this.vault, entries);
        if (destination.needsAssetsFolder) return ensure('assets-fallback');
        return plan(resource.path, destination);
      }
    }
  }

  private assertDestinationEditable(id: string | null): void {
    if (id !== null && this.vault.isFolderEffectivelyArchived(id)) throw new Error(`Cannot move into an archived folder: ${id}`);
  }

  private async runAdmittedOperation(
    id: string,
    operation: PersistenceOperation,
    destination: Destination | undefined,
    deferReferences: DeferReferences
  ): Promise<PersistenceResult> {
    // 'create' and 'create-folder' are dispatched before the existing-page
    // guard below, because their usual target does not exist in the Vault
    // yet. 'create' is not exempt from that guard, though (see runCreate's
    // own dequeue-time check, ADR-017 §4) — deferred-persistence callers (a
    // promoted draft's first save) can enqueue a second 'create' for an id
    // the first one already persisted, so 'create' itself resolves the id's
    // current Vault state at dequeue time instead of assuming it, same as
    // every other kind. 'create-folder' has the same dequeue-time guard
    // (runCreateFolder), for the same reason.
    if (operation.kind === 'create') {
      return this.runCreate(id, operation);
    }

    if (operation.kind === 'create-folder') {
      return this.runCreateFolder(id, operation);
    }

    // Folder-scoped kinds, keyed by folder id (spec §7) — dispatched here,
    // like 'create'/'create-folder' above, because the page-existence
    // guard right below would incorrectly abandon them (a folder id never
    // resolves via vault.getPage).
    if (operation.kind === 'delete-folder') {
      return this.runDeleteFolder(id, operation.requireArchived);
    }

    if (operation.kind === 'move-folder') {
      return this.runMoveFolder(id, destination!, deferReferences);
    }

    if (operation.kind === 'archive-folder') {
      return this.runArchiveFolder(id, destination!);
    }

    if (operation.kind === 'restore-folder') {
      return this.runRestoreFolder(id, destination!);
    }

    if (operation.kind === 'update-folder-metadata') {
      if (operation.requireEditable && this.vault.isFolderEffectivelyArchived(id)) {
        throw new Error(`Cannot edit archived folder: ${id}. Restore it before editing.`);
      }
      const folder = this.vault.getFolder(id);
      if (folder && operation.expectedCover !== undefined && folder.metadata.cover?.trim() !== operation.expectedCover) {
        return { status: 'folder-metadata-updated', folder };
      }
      if (folder && operation.expectedIconImage !== undefined && folder.metadata.iconImage?.trim() !== operation.expectedIconImage) {
        return { status: 'folder-metadata-updated', folder };
      }
      if (folder && operation.expectedIdentity && ((folder.metadata.icon ?? null) !== operation.expectedIdentity.icon || (folder.metadata.iconImage ?? null) !== operation.expectedIdentity.iconImage)) {
        throw new Error('The icon changed while the image was being imported');
      }
      return this.runUpdateFolderMetadata(id, operation.metadata);
    }

    if (operation.kind === 'ensure-reserved-folder') {
      return this.runEnsureReservedFolder(operation.reservedFolderId);
    }

    // Resource-scoped kinds, keyed by resource id — dispatched here, like
    // every folder-scoped kind above, for the same reason: the
    // page-existence guard right below would incorrectly abandon them (a
    // resource id never resolves via vault.getPage).
    if (operation.kind === 'rename-resource') {
      return this.runRenameResource(id, destination!);
    }

    if (operation.kind === 'archive-resource') {
      return this.runArchiveResource(id, destination!);
    }

    if (operation.kind === 'restore-resource') {
      return this.runRestoreResource(id, destination!);
    }

    if (operation.kind === 'delete-resource') {
      return this.runDeleteResource(id);
    }

    if (operation.kind === 'move-resource') {
      return this.runMoveResource(id, destination!, deferReferences);
    }

    const current = this.vault.getPage(id);

    if (!current) {
      return {
        status: 'abandoned',
        reason: `Page no longer exists in the vault: ${id}`,
      };
    }

    switch (operation.kind) {
      case 'save': {
        const base = operation.sessionContext?.getBase();
        if (operation.sessionContext && base === null) {
          throw new AtomicExternalChangeError(current.path);
        }
        if (operation.sessionContext && operation.expectedDiskFingerprint !== undefined) {
          throw new Error('A save cannot carry both a fixed and a session-owned disk base');
        }
        const patch = operation.metadataTransform
          ? operation.metadataTransform(current)
          : operation.metadata;
        if (patch === null) return { status: 'saved', page: current };
        // Preserve the existing refusal of metadata edits from a session
        // whose base has diverged. Actual body writes retain the guarded
        // writer's byte-identical already-applied success path.
        if (operation.metadataTransform && base && this.fileSystem.writesAreAtomic &&
            base.fingerprint !== current.sourceFingerprint) {
          throw new AtomicExternalChangeError(current.path);
        }
        // An admitted reference transform is maintenance of an inspected
        // source, not authority to replace an unrelated newer document.
        // Session-owned bases also prevent a queued non-atomic save from
        // undoing a durable maintenance write whose session publication failed.
        let expected = base?.fingerprint ?? operation.expectedDiskFingerprint;
        if (!this.fileSystem.writesAreAtomic && base?.fingerprint !== undefined &&
            current.sourceFingerprint !== undefined && base.fingerprint !== current.sourceFingerprint) {
          throw new AtomicExternalChangeError(current.path);
        }
        const guardedBody = operation.referenceGuard !== undefined && operation.transform !== undefined;
        const convergeIdentical = guardedBody && operation.referenceGuard?.convergeIdentical === true &&
          this.fileSystem.writesAreAtomic === true;
        let divergentSource: string | undefined;
        if (guardedBody) {
          const bytes = await this.fileSystem.readFile(current.path);
          const fingerprint = contentIdentity(bytes);
          const known = expected ?? current.sourceFingerprint;
          const parsed = this.parser.parse(bytes);
          const persistedId = parsed.frontmatter.id;
          if (typeof persistedId === 'string' && persistedId !== '' && persistedId !== current.id) {
            throw new AtomicExternalChangeError(current.path);
          }
          if ((known !== undefined && known !== fingerprint) || parsed.body !== current.source.markdown) {
            if (!convergeIdentical || known === undefined) throw new AtomicExternalChangeError(current.path);
            // Transform only the already-known source/session, never the
            // divergent disk body. The full serialized result must match.
            divergentSource = bytes;
            expected = known;
          } else {
            expected = fingerprint;
          }
          const validation = this.validateReferenceGuard(operation.referenceGuard);
          if (validation) await validation;
        }
        const target = patch ? { ...current, metadata: { ...current.metadata, ...patch } } : current;
        const markdown = operation.metadataTransform
          ? current.source.markdown
          : operation.transform ? operation.transform(current.source.markdown, current.source) : operation.content;
        if (markdown === undefined) throw new Error('Body save requires content or a transform');
        if (divergentSource !== undefined && (markdown === current.source.markdown ||
            this.serializer.serializeDocument(target, markdown) !== divergentSource)) {
          throw new AtomicExternalChangeError(current.path);
        }
        if (guardedBody && !patch && markdown === current.source.markdown) {
          // No remaining reference needs replacement; do not rewrite bytes.
          // If normalization made a proposed session edit identical to the
          // durable text, its acknowledgement still needs the inspected base.
          if (expected !== undefined && contentIdentity(await this.fileSystem.readFile(current.path)) !== expected) {
            throw new AtomicExternalChangeError(current.path);
          }
          operation.sessionContext?.acknowledge(current.sourceFingerprint, expected);
          return { status: 'saved', page: current };
        }
        const revalidateConvergence = convergeIdentical ? async () => {
          await this.validateReferenceGuard(operation.referenceGuard);
        } : undefined;
        const result = await this.writeParseRebuildReplace(target, markdown, expected, guardedBody, revalidateConvergence);
        if (result.status === 'saved' && base &&
            (!operation.metadataTransform || base.fingerprint === current.sourceFingerprint)) {
          operation.sessionContext?.acknowledge(result.page.sourceFingerprint, expected);
        }
        return result;
      }
      case 'archive':
        return this.runArchive(current, destination!);
      case 'restore':
        return this.runRestore(current, destination!);
      case 'delete':
        return this.runDelete(current, operation.requireArchived);
      case 'move':
        return this.runMove(current, destination!);
      case 'rename':
        return this.runRename(current, destination!);
    }
  }

  /**
   * Unlike save/archive/restore, a pure move changes neither file content
   * nor frontmatter — there is nothing to re-serialize or re-parse, so this
   * does not go through writeParseRebuildReplace. movePage already updates
   * the Vault's path index internally.
   *
   * Move applies only to Notes and Folders (approved contract) — a Daily
   * Note has no Move action and cannot be a Move source, checked here
   * (not only by the UI's menu omission) so no caller can bypass it. An
   * archived page may not be moved either, mirroring runArchive's `already
   * archived` guard — Archive is a status-driven pseudo-location, not a
   * normal Move source. The destination-side half of the Daily Notes
   * contract ("nothing moves in") lives in
   * MoveService.resolveMoveDestination, the one place every destination
   * for this kind is computed.
   */
  private async runMove(
    current: Page,
    destination: Destination
  ): Promise<PersistenceResult> {
    const updated: Page = {
      ...current,
      path: destination.path,
      parentId: destination.parentId,
    };

    await this.moveService.movePage(current, updated, destination.onMoved, destination.onMoveAttempted);

    return { status: 'saved', page: this.vault.getPage(current.id)! };
  }

  /**
   * Read-only twin of runMove: would moving `pageId` into `destinationFolderId` (`null` = the vault root)
   * be accepted? It runs the checks runMove runs — a Daily Note or an archived page never moves — and the
   * destination resolution (`MoveService.resolveMoveDestination`: Daily Notes, move zones) and changes
   * nothing. For UI that offers a destination only where the move would succeed (drag feedback), so it
   * never restates those rules.
   */
  public canMovePage(pageId: string, destinationFolderId: string | null): boolean {
    const current = this.vault.getPage(pageId);

    if (!current || current.type === 'daily-note' || this.vault.isPageEffectivelyArchived(current)) {
      return false;
    }

    try {
      this.assertDestinationEditable(destinationFolderId);
      this.moveService.resolveMoveDestination(current, destinationFolderId);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Renames a page in place (completes the rename() capability spec §6
   * always listed but left unimplemented — ADR-012's disposition). Same
   * parent only, mirroring runRenameFolder's shape exactly, one aggregate
   * over: like a pure move, this changes neither file content nor
   * frontmatter, so it doesn't go through writeParseRebuildReplace —
   * movePage() already updates the Vault's path (and, since it recomputes
   * `name` from the new path, title) index internally.
   */
  private async runRename(current: Page, destination: Destination): Promise<PersistenceResult> {
    const updated: Page = {
      ...current,
      path: destination.path,
      parentId: destination.parentId,
    };

    await this.moveService.movePage(current, updated, destination.onMoved, destination.onMoveAttempted);

    return { status: 'saved', page: this.vault.getPage(current.id)! };
  }

  private async runDelete(current: Page, requireArchived = false): Promise<PersistenceResult> {
    if (requireArchived && !this.vault.isPageEffectivelyArchived(current)) {
      return { status: 'abandoned', reason: `Page is no longer archived, so it was not deleted: ${current.id}` };
    }

    // The user's permanent delete moves the file to the Trash (ADR-072). A rejection leaves the file, the page and
    // everything derived from it exactly as they were, and never becomes a hard delete.
    await trashThrough(this.fileSystem, current.path);
    // Only possible caller of removePage for an app-initiated deletion is
    // this dispatch, reached only after the existing-page guard above, so
    // there is no double-delete race for removePage to reject here — the
    // per-page queue already prevents a second delete for the same id from
    // reaching this point concurrently.
    this.vault.removePage(current.id);

    return { status: 'deleted' };
  }

  private async runCreate(
    pageId: string,
    operation: Extract<PersistenceOperation, { kind: 'create' }>
  ): Promise<PersistenceResult> {
    // Dequeue-time existence check (ADR-017 §4 concurrency correction): a
    // second 'create' enqueued for the same id — possible once persistence
    // can be deferred past a single synchronous call, e.g. two rapid saves
    // on the same still-unpersisted draft — must not write a second file or
    // call Vault.addPage a second time. If the id was already persisted by
    // an earlier operation in this same per-page queue, treat this as the
    // save it actually is against the page's real, already-established
    // path, via the same helper 'save' already uses. This is the only
    // guard 'create' needed; every other kind already had its own.
    const existing = this.vault.getPage(pageId);

    if (existing) {
      if (operation.metadataOnExisting) {
        const patch = operation.metadataOnExisting(existing);
        return this.writeParseRebuildReplace(
          { ...existing, metadata: { ...existing.metadata, ...patch } },
          existing.source.markdown
        );
      }
      // 'create's content is always a full serialized document (frontmatter
      // + body, per PageCreator/PageFactory) — not the body-only markdown
      // writeParseRebuildReplace (shared with 'save') expects. Parse it
      // first to recover the body.
      const { frontmatter, body } = this.parser.parse(operation.content);

      // A losing 'create' in a promotion race (ADR-017 §4's guard, now
      // reached from any of title/body/metadata) can be a metadata-only
      // promotion attempt whose entire payload is this frontmatter — if it
      // were discarded here, the user's change would be silently lost even
      // though this dispatch reports success. Only the explicitly-present
      // editable fields are merged (never 'created'/'modified'/'status'/
      // etc., which the losing attempt's own content is stale for — the
      // winning create already established those); an absent field here
      // must never overwrite one the winner already set.
      const metadataPatch = this.extractEditableMetadataPatch(frontmatter);
      const target =
        Object.keys(metadataPatch).length > 0
          ? { ...existing, metadata: { ...existing.metadata, ...metadataPatch } }
          : existing;

      return this.writeParseRebuildReplace(target, body);
    }

    assertNoteCreationAllowed(this.vault.root, operation.path);
    await this.fileSystem.writeFile(operation.path, operation.content, 'create');

    // Reuses the same parse pipeline VaultScanner/DocumentLoader use during
    // scan — ParsedMarkdown's fields are structurally identical to
    // ScannedPage's, minus path/directoryPath, so this is not a hand-rolled
    // extraction, it's the existing one.
    const parsed = this.parser.parse(operation.content);
    const scannedPage: ScannedPage = {
      path: operation.path,
      directoryPath: VaultPath.parentDirectory(operation.path),
      frontmatter: parsed.frontmatter,
      frontmatterAnalysis: parsed.frontmatterAnalysis,
      content: parsed.body,
      analysis: parsed.analysis,
    };

    const fileTimes = await readPageFileTimes(this.fileSystem, operation.path);
    const built = this.pageBuilder.build({
      parentId: operation.parentId,
      page: {
        ...scannedPage,
        ...(fileTimes && { fileTimes }),
        sourceFingerprint: contentIdentity(operation.content),
      },
    });

    try {
      this.vault.addPage(built);
    } catch (error) {
      return {
        status: 'abandoned',
        reason: `Vault rejected the created page after a successful write: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }

    return { status: 'saved', page: built };
  }

  /**
   * Mirrors runCreate, one aggregate over: writes the directory and its
   * .folder.md (the persisted-identity file — see FolderCreator), then
   * registers the resulting Folder in the Vault. Unlike a page, a folder
   * has no separate 'save' path to fall back on for its dequeue-time
   * double-create guard — a second 'create-folder' for an id this queue
   * already persisted simply returns that already-registered Folder.
   */
  private async runCreateFolder(
    folderId: string,
    operation: {
      readonly kind: 'create-folder';
      readonly path: string;
      readonly parentId: string | null;
      readonly content: string;
    }
  ): Promise<PersistenceResult> {
    const existing = this.vault.getFolder(folderId);

    if (existing) {
      return { status: 'folder-created', folder: existing };
    }

    await this.fileSystem.createDirectory(operation.path);
    await this.fileSystem.writeFile(
      `${operation.path}/.folder.md`,
      operation.content,
      'create'
    );

    // Reuses the same parse pipeline VaultScanner/DocumentLoader use during
    // scan, same as runCreate does for pages.
    const parsed = this.parser.parse(operation.content);
    const scannedDirectory: ScannedDirectory = {
      path: operation.path,
      parentPath: null, // unused by FolderBuilder — parentId is passed explicitly below
      frontmatter: parsed.frontmatter,
    };

    const built = this.folderBuilder.build({
      parentId: operation.parentId,
      directory: scannedDirectory,
    });

    // ADR-067: preserve adoption of an already-registered, empty derived
    // folder identity. Live Sync cannot enter between the admitted directory
    // and marker writes, but an earlier registration can still exist.
    const registeredFirst = this.vault.getFolderByPath(operation.path);
    if (registeredFirst && this.isEchoOfThisCreate(registeredFirst, built)) {
      // Same identity: nothing to do. A derived identity: replaced by the persisted one just written, in the same
      // synchronous turn, so no reader sees both or neither.
      if (registeredFirst.id === built.id) {
        return { status: 'folder-created', folder: registeredFirst };
      }

      this.vault.removeFolder(registeredFirst.id);
    }

    try {
      this.vault.addFolder(built);
    } catch (error) {
      return {
        status: 'abandoned',
        reason: `Vault rejected the created folder after a successful write: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }

    return { status: 'folder-created', folder: built };
  }

  /**
   * Whether a folder the Vault already holds at the exact path of a `create-folder` is only the early registration of
   * that same create, and not another folder. All of these must hold, so every genuine conflict is still refused:
   * it is the same folder (same id), or it has only a derived identity (its id is its path, which the identity
   * resolver documents as transitional, so it has no persisted identity of its own to lose), sits under the same
   * parent, and has nothing registered under it (a fresh directory, not a folder with content). A folder with its own
   * persisted id, a different parent, any content, or a case-variant path is never adopted. The create-only marker
   * write that precedes this already refused a directory that had a `.folder.md` of its own.
   */
  private isEchoOfThisCreate(registered: Folder, created: Folder): boolean {
    if (registered.id === created.id) return true;
    if (registered.id !== registered.path || registered.parentId !== created.parentId) return false;

    const { folders, pages, resources } = this.vault.getDescendantFoldersAndPages(registered.id);

    return folders.length === 0 && pages.length === 0 && resources.length === 0;
  }

  /**
   * Materializes a reserved folder (Daily Notes, Archive, ...) on demand —
   * the shared lazy system-folder lifecycle: nothing creates these
   * eagerly at startup anymore, so "missing" covers both "deleted
   * externally, reconciled away by VaultSyncService.handleDeleted()" and
   * "never materialized because nothing has needed it yet" — this method
   * doesn't distinguish the two, and doesn't need to.
   *
   * Idempotent: if the folder is already in Vault (this check re-run at
   * dequeue time, same reasoning as every other kind's own guard), returns
   * it unchanged rather than creating a second one — this is what makes it
   * safe for two concurrent callers to both call this for the same
   * reserved folder id (they serialize through this kind's own per-id
   * queue slot; the second one to run finds the first's result already in
   * Vault).
   *
   * Deliberately a bare `createDirectory()`, no `.folder.md` — unlike
   * runCreateFolder's shape. A reserved folder never carries an identity file (see
   * ReservedResources.RESERVED_RESOURCES: every reserved folder entry is a
   * bare `{type: 'folder', path}`, no paired file), so a reserved folder
   * recreated mid-session must come out identical to one created at boot —
   * writing a `.folder.md` here would make it observably different from
   * every other reserved folder, and would be reusing 'create-folder''s
   * user-folder shape for something that isn't one (ARCHITECTURE_RULES.md
   * rule 5: never blur an aggregate's ownership boundary as a side effect
   * of a nearby fix). `frontmatter: null` (not `{}`) is what tells
   * FolderBuilder/IdentityResolver there is no identity file to read from
   * — the same path-derived-id fallback a fresh boot scan would produce
   * for this exact folder.
   */
  private async runEnsureReservedFolder(
    reservedFolderId: ReservedFolderId
  ): Promise<PersistenceResult> {
    const existing = this.vault.getReservedFolder(reservedFolderId);

    if (existing) {
      return { status: 'folder-created', folder: existing };
    }

    const path = `${this.vault.root}/${reservedFolderRelativePath(reservedFolderId)}`;

    await this.fileSystem.createDirectory(path);

    const built = this.folderBuilder.build({
      parentId: null,
      directory: { path, parentPath: null, frontmatter: null },
    });

    try {
      this.vault.addFolder(built);
    } catch (error) {
      return {
        status: 'abandoned',
        reason: `Vault rejected the recreated reserved folder after a successful write: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }

    return { status: 'folder-created', folder: built };
  }

  /**
   * The one call every Gate-layer operation that depends on a reserved
   * folder makes before proceeding — Archive today (runArchive/
   * runArchiveFolder), the same shape any future Gate-layer reserved-
   * folder dependency would use. Routes through the public `enqueue()`
   * entry point (not a direct call to runEnsureReservedFolder) so it
   * serializes against every other caller of 'ensure-reserved-folder' for
   * the same reservedFolderId — including FolderOperations.
   * ensureReservedFolder()'s own callers (e.g. DailyNoteService) — through
   * the one shared per-id queue, rather than racing a second, unserialized
   * path to the same result. Safe to call reentrantly from inside an
   * already-dispatching runOperation(): 'archive'/'daily-notes'/etc. are
   * queue keys distinct from the page/folder id currently being
   * processed, so this awaits an independent queue chain, never the one
   * this call itself is running inside.
   */
  private async ensureReservedFolderForOperation(
    reservedFolderId: ReservedFolderId
  ): Promise<void> {
    const result = await this.enqueue(reservedFolderId, {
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
  }

  /**
   * Permanently deletes a folder and its entire physical subtree (ADR-024,
   * amended — see "Amendment (delete invariant correction)"; ADR-072: to the
   * Trash, not a hard delete). A single VaultFileSystem.trashFile(path) call
   * moves everything under the folder's own path — Vault-tracked pages
   * and folders, .folder.md files, and anything on disk the Vault model
   * never tracked (OS artifacts, externally-dropped files, Assets' own
   * image files) — scoped strictly to this folder's path, never touching
   * anything outside it. Vault.removeFolder() then reconciles the
   * in-memory model in one call; it already performs its own full
   * descendant cascade independent of disk state, so no separate
   * enumeration is needed here.
   */
  private async runDeleteFolder(folderId: string, requireArchived = false): Promise<PersistenceResult> {
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      return {
        status: 'abandoned',
        reason: `Folder no longer exists in the vault: ${folderId}`,
      };
    }

    if (requireArchived && !this.vault.isFolderEffectivelyArchived(folderId)) {
      return { status: 'abandoned', reason: `Folder is no longer archived, so it was not deleted: ${folderId}` };
    }

    if (await this.fileSystem.exists(folder.path)) {
      // Moved to the Trash as one unit (ADR-072); a rejection leaves the folder and its Vault entry untouched.
      await trashThrough(this.fileSystem, folder.path);
    }

    this.vault.removeFolder(folderId);

    return { status: 'folder-deleted' };
  }

  /**
   * Moves and/or renames a folder in place (ADR-024 §4's unified
   * 'move-folder' kind — one Gate kind backs both FolderOperations.move()
   * and FolderOperations.rename(), since Vault.moveFolder() is already one
   * method for both). moveFile() already cascades a directory move to
   * every nested path (LocalFileSystem — a thin wrapper over the Tauri fs
   * plugin's generic rename(); InMemoryVaultFileSystem — fixed to match),
   * so one call moves the folder and everything inside it;
   * Vault.moveFolder() then applies the identical cascade to the
   * in-memory model.
   *
   * Daily Notes is opaque to Move in both directions (approved contract):
   * a folder that is the reserved Daily Notes folder, or lives inside it,
   * may never be relocated by this operation, regardless of destination —
   * checked here (not only in the resolver) so a same-parent rename of a
   * Daily-Notes-resident folder is rejected too, not just a reparenting
   * move. The destination-side half of the same contract lives in
   * FolderPathResolver.resolveMoveDestination, the one place every
   * destination for this kind is computed.
   *
   * An archived folder may not be moved — Archive is a status-driven
   * pseudo-location, not a normal destination or source for Move; mirrors
   * runArchive's `already archived` guard, one aggregate over.
   */
  private async runMoveFolder(
    folderId: string,
    destination: Destination,
    deferReferences: DeferReferences
  ): Promise<PersistenceResult> {
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      return {
        status: 'abandoned',
        reason: `Folder no longer exists in the vault: ${folderId}`,
      };
    }

    const policy = this.moveService.assetMovePolicy;

    // An asset folder taken out of Assets takes every file in it along: what points at any of them is found and checked
    // BEFORE anything moves, and the move is refused, with nothing changed, if it cannot be kept pointing at them.
    const steps =
      destination.path !== folder.path &&
      policy.allowOutsideAssets() &&
      moveZoneOfPath(this.vault.root, folder.path) === 'assets' &&
      moveZoneOfPath(this.vault.root, destination.path) !== 'assets'
        ? this.vault.getDescendantFoldersAndPages(folderId).resources.map((resource) => ({
            resource,
            newPath: `${destination.path}${resource.path.slice(folder.path.length)}`,
          }))
        : undefined;
    const plan = steps ? await policy.prepareReferenceUpdates(steps) : undefined;

    if (destination.path !== folder.path) {
      destination.onMoveAttempted?.();
      await this.fileSystem.moveFile(folder.path, destination.path, { noClobber: true });
      destination.onMoved?.();
      this.vault.moveFolder(folderId, destination.path, destination.parentId);
    }

    if (plan && steps) deferReferences(steps, plan);
    return { status: 'folder-renamed', folder: this.vault.getFolder(folderId)! };
  }

  /**
   * ADR-026 §0: the archive metadata-patch computation is fully shared
   * business logic between a page's archive and a folder's — only the
   * persistence (flatten-move vs. directory-relocate) differs.
   */
  private computeArchiveMetadataPatch(
    currentPath: string,
    currentParentId: string | null
  ): Pick<PageMetadata, 'status' | 'archivedAt' | 'originalPath' | 'originalParentId'> {
    return {
      status: 'archived',
      archivedAt: new Date().toISOString(),
      originalPath: currentPath,
      originalParentId: currentParentId,
    };
  }

  /**
   * Archiving both relocates the page and rewrites its metadata, so unlike
   * a pure move/rename (movePage()) or a pure content/metadata save
   * (writeParseRebuildReplace()), it needs both — but composing those two
   * existing primitives in sequence (movePage() then
   * writeParseRebuildReplace()) commits two separate Vault mutations,
   * exposing a real intermediate state (path already under Archive/,
   * status still 'active') between them.
   *
   * Relocates via a single atomic fileSystem.moveFile() — the same
   * primitive MoveService.movePage() itself uses for every other
   * cross-path change (rename/move/restore) — rather than a write-then-
   * delete pair: moveFile is protected by shared path admission (ADR-083)
   * and, being one OS-level rename,
   * has no window where both the old and new files exist. The corrected
   * frontmatter is then written in place at the (already-relocated)
   * destination path — a same-path write, with none of a cross-path
   * write's duplicate-file risk — and only then is the fully-archived Page
   * committed via replacePage() (already the correct primitive for "path
   * and metadata change together," mirroring Vault.archiveFolder()'s
   * folder-side equivalent) as the single Vault mutation/notify.
   *
   * Idempotent on retry: if an earlier attempt already completed the move
   * but failed before the frontmatter write or the Vault commit, the
   * source no longer exists and the file already sits at the destination.
   * Detected via fileSystem.exists() (an existing primitive, no new
   * mechanism) so a retry skips the now-impossible move instead of
   * throwing "source not found" and getting permanently stuck — the same
   * failure shape identified for Folder Archive, closed here the same way.
   */
  /** Only a positively identified page/folder is safe to adopt after a lost move acknowledgement. */
  private async confirmUnacknowledgedRelocation(id: string, from: string, to: string): Promise<boolean> {
    if (VaultPath.caseInsensitiveKey(from) === VaultPath.caseInsensitiveKey(to)) return false;
    try {
      if (!(await confirmFileMissing(this.fileSystem, from))) return false;
      const page = this.vault.getPage(id);
      const folder = this.vault.getFolder(id);
      if (page?.path === from && await this.destinationMatchesPageIdentity(to, id)) return true;
      if (folder?.path === from && await this.destinationMatchesFolderIdentity(to, id)) return true;
      // An arbitrary resource has no persisted identity, and a markerless
      // directory's existence alone is not proof. Do not transfer it.
      console.warn('Unacknowledged relocation remains unresolved:', { id, from, to });
    } catch {
      // Unreadable facts are not proof; preserve the original failure.
    }
    return false;
  }

  // Archive destination collision retry is owned by runOperation's shared
  // admission loop; no separate destination claim map is needed.
  private async runArchive(current: Page, destination: Destination): Promise<PersistenceResult> {
    const archivePatch = this.computeArchiveMetadataPatch(current.path, current.parentId);
    // Same collision guard MoveService.movePage() applies for every other
    // structural change (rule: never silently overwrite another tracked
    // page's file) — checked before any write.
    const occupant = this.vault.getPageByPathCaseInsensitive(destination.path);

    if (occupant && occupant.id !== current.id) {
      throw new Error(`Path already in use by another page: ${destination.path}`);
    }

    const page: Page = {
      ...current,
      path: destination.path,
      parentId: destination.parentId,
      metadata: {
        ...current.metadata,
        ...archivePatch,
      },
    };

    // Keep the original revision expectation across the move and the
    // metadata rewrite, including same-id recovery of an interrupted move.
    const expected = this.structuralSourceFingerprint(current);
    let acknowledged = false;
    if (current.path !== page.path) {
      const candidateAlreadyMoved =
        !(await this.fileSystem.exists(current.path)) &&
        (await this.fileSystem.exists(page.path));

      // Bare path existence is not proof this is our own prior
      // partial attempt — an untracked orphan, a stale Vault path, or an external
      // race could produce the same shape. Only a matching persisted id
      // proves it; anything else falls through to the normal move,
      // which refuses to replace anything at the destination (noClobber).
      const alreadyMoved =
        candidateAlreadyMoved &&
        (await this.destinationMatchesPageIdentity(page.path, current.id));

      if (alreadyMoved) destination.onMoved?.();
      if (!alreadyMoved) {
        await this.assertStructuralSourceUnchanged(current, expected);
        // Admission protects the destination against in-process changes;
        // only the native filesystem can refuse an external collision.
        destination.onMoveAttempted?.();
        await this.fileSystem.moveFile(current.path, page.path, { noClobber: true });
        acknowledged = true;
        destination.onMoved?.();
      }
    }

    const result = await writeParseRebuildReplace(
      { fileSystem: this.fileSystem, vault: this.vault, serializer: this.serializer, parser: this.parser, rebuilder: this.rebuilder },
      page,
      current.source.markdown,
      document => this.completeCapturedArchiveWrite(
        acknowledged, current.path, page.path,
        async () => expected !== undefined && await this.destinationMatchesPageIdentity(page.path, current.id) &&
          contentIdentity(await this.fileSystem.readFile(page.path)) === expected,
        () => this.replaceFileGuarded(page, document, expected)
      )
    );
    if (result.status === 'install-rejected') throw result.error;
    if (result.status === 'skipped') throw new Error('Archive replacement was skipped');
    return { status: 'saved', page: result.page } as const;
  }

  /**
   * One bounded attempt to complete the original archive metadata intent.
   * Only an acknowledged relocation and a positively not-committed,
   * retryable atomic write qualify. No retry of uncertain writes, conflicts,
   * markerless identities or a previous operation's inferred move.
   * The original error still reaches the caller; the existing same-scope
   * Sync recovery installs what was actually written before admission ends.
   */
  private async completeCapturedArchiveWrite(
    acknowledged: boolean,
    from: string,
    to: string,
    unchangedIdentityAndContent: () => Promise<boolean>,
    write: () => Promise<void>
  ): Promise<void> {
    try {
      await write();
    } catch (error) {
      if (acknowledged && this.fileSystem.writesAreAtomic &&
          error instanceof AtomicNotCommittedError && error.retryable &&
          (error.reason === 'io' || error.reason === 'insufficientSpace')) {
        try {
          if (await confirmFileMissing(this.fileSystem, from) && await unchangedIdentityAndContent()) {
            await write();
          }
        } catch (recoveryError) {
          console.warn('Captured archive metadata could not be completed:', to, recoveryError);
        }
      }
      throw error;
    }
  }

  /**
   * Confirms the file already sitting at a would-be archive destination is
   * genuinely the page being archived, not merely something present at the
   * deterministic Archive/<name> path. Reuses the same FrontmatterParser
   * every other read in this class already uses — no new identity system.
   * Any failure to confirm (missing, unreadable, malformed, or a different
   * id) returns false, never true — the caller treats that identically to
   * "not our prior move."
   */
  private async destinationMatchesPageIdentity(
    path: string,
    expectedId: string
  ): Promise<boolean> {
    try {
      const content = await this.fileSystem.readFile(path);
      return this.parser.parse(content).frontmatter.id === expectedId;
    } catch {
      return false;
    }
  }

  /**
   * ADR-026 §2/§3: archives a folder by relocating its entire subtree as
   * one directory move into Archive/ (Vault.archiveFolder's cascade —
   * mirrors runDeleteFolder/runRenameFolder's existing directory-safe
   * extension of the page-scoped pattern), then persists the target
   * folder's own new frontmatter to disk — the folder-scoped counterpart
   * to runArchive's write, since a folder's archived
   * status/archivedAt/originalPath/originalParentId live in its
   * `.folder.md`, not just in memory. Descendant folders'/pages' own files
   * are untouched (ADR-026 §2 — only the target folder's own metadata
   * changes); their new location is handled entirely by the one directory
   * move.
   *
   * The final `.folder.md` is built from `folder`/`archivePatch`/
   * `destination` — already-known, pre-mutation data — and written to disk
   * before `vault.archiveFolder()` runs, so disk fully reflects the final
   * archived state before the single Vault mutation commits and notifies.
   * Never reads the Vault back merely to construct that document (the
   * previous shape did, reading `vault.getFolder(folderId)` only after
   * already mutating it, which put the disk write after the Vault commit —
   * the one write in this file that inverted the Gate's otherwise
   * consistent disk-before-Vault ordering).
   *
   * Idempotent on retry: a directory move is a single atomic OS rename, so
   * there is no rollback to perform if the subsequent `.folder.md` write
   * fails — the move already fully happened, correctly, and cannot be
   * undone or repeated. What made a retry fail permanently before this fix
   * is that the *next* call still asked "does folder.path exist?" using
   * the Vault's stale (pre-move) belief and tried to move a source that no
   * longer existed. Detected via fileSystem.exists() (an existing
   * primitive — no rollback/transaction framework introduced) so a retry
   * recognizes the folder is already at its destination and only redoes
   * the `.folder.md` write and the Vault commit.
   */
  private async runArchiveFolder(folderId: string, destination: Destination): Promise<PersistenceResult> {
    const folder = this.vault.getFolder(folderId);
    if (!folder) return { status: 'abandoned', reason: `Folder no longer exists in the vault: ${folderId}` };
    const archivePatch = this.computeArchiveMetadataPatch(folder.path, folder.parentId);
    const finalFolder: Folder = {
      ...folder,
      name: VaultPath.filename(destination.path),
      path: destination.path,
      parentId: destination.parentId,
      metadata: { ...folder.metadata, ...archivePatch },
    };

    const candidateAlreadyMoved =
      folder.path !== destination.path &&
      !(await this.fileSystem.exists(folder.path)) &&
      (await this.fileSystem.exists(destination.path));

    // A directory being present proves nothing about its contents — never
    // treat bare directory existence as proof this is our own prior
    // partial move. Only a matching persisted `.folder.md` id proves it.
    // No `.folder.md` (or one with no id, or a different id) means
    // identity cannot be established; fall through to the normal move,
    // which refuses to replace anything at the destination (noClobber)
    // instead of silently annexing someone else's directory. Deliberately
    // no empty-directory or other heuristic fallback.
    const alreadyMoved =
      candidateAlreadyMoved &&
      (await this.destinationMatchesFolderIdentity(destination.path, folderId));

    if (alreadyMoved) destination.onMoved?.();
    const inspected = await this.inspectFolderDocument(folder, finalFolder, alreadyMoved);

    let acknowledged = false;
    if (!alreadyMoved) {
      destination.onMoveAttempted?.();
      await this.fileSystem.moveFile(folder.path, destination.path, { noClobber: true });
      acknowledged = true;
      destination.onMoved?.();
    }

    await this.completeCapturedArchiveWrite(
      acknowledged, folder.path, finalFolder.path,
      async () => typeof inspected === 'string' && await this.destinationMatchesFolderIdentity(finalFolder.path, folderId) &&
        await this.fileSystem.readFile(`${finalFolder.path}/.folder.md`) === inspected,
      () => this.replaceFolderDocument(finalFolder, inspected)
    );

    this.vault.archiveFolder(folderId, destination.path, destination.parentId!, archivePatch);

    return { status: 'folder-archived', folder: this.vault.getFolder(folderId)! } as const;
  }

  /**
   * Confirms a directory already sitting at a would-be archive destination
   * is genuinely the folder being archived. Only a persisted `.folder.md`
   * id proves this — the same source of truth IdentityResolver already
   * treats as authoritative for folder identity elsewhere. A folder with
   * no persisted id has no stable, path-independent identity to verify by
   * design (IdentityResolver falls back to a path-derived id, which can
   * never match a real destination's own persisted id) — not a gap this
   * method needs to special-case. Any failure to confirm (no `.folder.md`,
   * unreadable, no id, or a different id) returns false, never true.
   */
  private async destinationMatchesFolderIdentity(
    destinationPath: string,
    expectedId: string
  ): Promise<boolean> {
    const metadataPath = `${destinationPath}/.folder.md`;

    try {
      if (!(await this.fileSystem.exists(metadataPath))) {
        return false;
      }

      const content = await this.fileSystem.readFile(metadataPath);
      return this.parser.parse(content).frontmatter.id === expectedId;
    } catch {
      return false;
    }
  }

  /**
   * ADR-026 §2/§3 (implemented per the amendment's follow-up milestone):
   * symmetric counterpart to runArchiveFolder — relocates the folder's
   * whole subtree back to the caller-resolved restore destination
   * (FolderPathResolver.resolveRestoreDestination, mirroring
   * MoveService.resolveRestoreDestination's page-side contract exactly:
   * keyed on the folder's own `originalPath` alone, parent-exists → exact
   * originalPath, else vault root, no Inbox, no originalParentId lookup),
   * then persists the target folder's own cleared archive metadata.
   * Descendant folders'/pages' own metadata is untouched, for the same
   * reason runArchiveFolder leaves them untouched — their new location is
   * handled entirely by the one directory move.
   *
   * Same disk-before-Vault ordering and idempotent-on-retry shape as
   * runArchiveFolder: the final `.folder.md` is built from already-known,
   * pre-mutation data and written to disk before `vault.restoreFolder()`
   * runs, and a retry after a partial failure recognizes (via
   * fileSystem.exists() + destinationMatchesFolderIdentity) that the
   * directory already moved, redoing only the `.folder.md` write and the
   * Vault commit.
   */
  private async runRestoreFolder(
    folderId: string,
    destination: Destination
  ): Promise<PersistenceResult> {
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      return {
        status: 'abandoned',
        reason: `Folder no longer exists in the vault: ${folderId}`,
      };
    }

    // Mirrors runRestore's own inline metadata clear exactly (kept inline
    // there too, per rule — no new shared restore abstraction introduced
    // just to avoid two parallel four-field literals).
    const restorePatch: Pick<
      FolderMetadata,
      'status' | 'archivedAt' | 'originalPath' | 'originalParentId'
    > = {
      status: 'active',
      archivedAt: null,
      originalPath: null,
      originalParentId: null,
    };
    // Same collision guard runArchiveFolder applies at its own destination —
    // checked before any write, since this method calls fileSystem.moveFile()
    // directly rather than a shared move helper.
    const occupant = this.vault.getFolderByPathCaseInsensitive(destination.path);

    if (occupant && occupant.id !== folder.id) {
      throw new Error(`Folder path already in use: ${destination.path}`);
    }

    const finalFolder: Folder = {
      ...folder,
      name: VaultPath.filename(destination.path),
      path: destination.path,
      parentId: destination.parentId,
      metadata: { ...folder.metadata, ...restorePatch },
    };

    const candidateAlreadyMoved =
      folder.path !== destination.path &&
      !(await this.fileSystem.exists(folder.path)) &&
      (await this.fileSystem.exists(destination.path));

    const alreadyMoved =
      candidateAlreadyMoved &&
      (await this.destinationMatchesFolderIdentity(destination.path, folderId));

    if (alreadyMoved) destination.onMoved?.();
    const inspected = await this.inspectFolderDocument(folder, finalFolder, alreadyMoved);
    if (!alreadyMoved) {
      destination.onMoveAttempted?.();
      await this.fileSystem.moveFile(folder.path, destination.path, { noClobber: true });
      destination.onMoved?.();
    }

    await this.replaceFolderDocument(finalFolder, inspected);
    this.vault.restoreFolder(folderId, destination.path, destination.parentId, restorePatch);

    return { status: 'folder-restored', folder: this.vault.getFolder(folderId)! };
  }

  /**
   * Metadata-only folder patch (favorite, ...) — no path/parentId change,
   * so unlike runArchiveFolder/runRestoreFolder there is no directory move:
   * only the target's own `.folder.md` is rewritten, mirroring runOperation's
   * 'save' branch (metadata-only, disk-before-Vault) but via
   * Vault.updateFolderMetadata() instead of replacePage().
   */
  private async runUpdateFolderMetadata(
    folderId: string,
    metadata: Partial<FolderMetadata>
  ): Promise<PersistenceResult> {
    const folder = this.vault.getFolder(folderId);

    if (!folder) {
      return {
        status: 'abandoned',
        reason: `Folder no longer exists in the vault: ${folderId}`,
      };
    }

    const finalFolder: Folder = {
      ...folder,
      metadata: { ...folder.metadata, ...metadata },
    };

    const inspected = await this.inspectFolderDocument(folder, finalFolder, false);
    await this.replaceFolderDocument(finalFolder, inspected);

    this.vault.updateFolderMetadata(folderId, metadata);

    return { status: 'folder-metadata-updated', folder: this.vault.getFolder(folderId)! };
  }

  /**
   * Folder metadata has no stored byte fingerprint. Check the same semantic
   * fields as Sync, then carry the inspected bytes (or absence) across a
   * directory move. A matching id alone is never proof of unchanged content.
   */
  private async inspectFolderDocument(
    folder: Folder,
    intended: Folder,
    alreadyMoved: boolean
  ): Promise<string | null | undefined> {
    if (!this.fileSystem.writesAreAtomic) return undefined;
    const path = `${alreadyMoved ? intended.path : folder.path}/.folder.md`;
    if (!(await this.fileSystem.exists(path))) {
      // Preserve first metadata write for a folder without a marker. A
      // disappeared marker after this point is not permission to upsert.
      if (alreadyMoved) throw new AtomicExternalChangeError(path);
      return null;
    }
    const text = await this.fileSystem.readFile(path);
    if (alreadyMoved && text === this.serializer.serializeFolderDocument(intended)) return text;
    if (!folderDocumentMatches(folder, text, this.parser, this.folderBuilder,
      id => id === folder.id || (id === undefined && folder.id === folder.path))) {
      throw new AtomicExternalChangeError(path);
    }
    return text;
  }

  private async replaceFolderDocument(folder: Folder, inspected: string | null | undefined): Promise<void> {
    const path = `${folder.path}/.folder.md`;
    const document = this.serializer.serializeFolderDocument(folder);
    try {
      await writeInspectedFolderDocument(this.fileSystem, path, document, inspected);
    } catch (error) {
      if (isWriteConflict(error) || (error instanceof AtomicNotCommittedError && error.reason === 'targetMissing')) {
        throw new AtomicExternalChangeError(path);
      }
      throw error;
    }
  }

  private async runRestore(
    current: Page,
    destination: Destination
  ): Promise<PersistenceResult> {
    const page: Page = {
      ...current,
      path: destination.path,
      parentId: destination.parentId,
      metadata: {
        ...current.metadata,
        status: 'active',
        archivedAt: null,
        originalPath: null,
        originalParentId: null,
      },
    };

    const expected = this.structuralSourceFingerprint(current);
    await this.assertStructuralSourceUnchanged(current, expected);
    await this.moveService.movePage(current, page, destination.onMoved, destination.onMoveAttempted);

    return this.writeParseRebuildReplace(page, current.source.markdown, expected);
  }

  /**
   * Guards the "one path maps to one resource" invariant at the one point
   * it actually matters for a filesystem move: before the disk write, not
   * only after. Vault.updateResourcePath() (called at the end of every
   * resource operation below) already re-checks this itself — see its own
   * assertResourcePathAvailable — but that check alone would let a
   * collision succeed on disk (fileSystem.moveFile already ran) before
   * being rejected in memory, leaving disk and Vault inconsistent. The
   * page-scoped equivalent of this same defense-in-depth shape already
   * exists in MoveService.movePage()'s own inline collision check, ahead
   * of its own moveFile call — this mirrors that, resource-scoped.
   */
  private assertResourceDestinationAvailable(
    path: string,
    exceptResourceId: string
  ): void {
    const occupant = this.vault.getResourceByPathCaseInsensitive(path);

    if (occupant && occupant.id !== exceptResourceId) {
      throw new Error(`Path already in use by another resource: ${path}`);
    }
  }

  /**
   * Renames a VaultResource in place — the resource-scoped counterpart to
   * runRename, one aggregate over. Unlike a page/folder rename, there is no
   * frontmatter to rewrite (VaultResource carries none — see §3b), so this
   * is strictly a filesystem move plus a Vault path update, nothing else:
   * no write-parse-rebuild-replace pipeline, because there is no content or
   * frontmatter to round-trip.
   *
   * If `resource` currently sits inside the reserved Archive/ folder (the
   * UI never offers Rename for one today, but this dispatch has no
   * archived-status guard of its own — same UI-only-restriction precedent
   * runDeleteResource/runDelete already establish), its
   * `.clutter/resource-archive.json` provenance record is re-keyed to the
   * new archived path via updateArchivedPath — otherwise Restore would look
   * up the *old* archived path and find nothing, silently stranding the
   * resource in Archive/ with no way back to its original location.
   */
  private async runRenameResource(
    resourceId: string,
    destination: Destination
  ): Promise<PersistenceResult> {
    const resource = this.vault.getResource(resourceId);

    if (!resource) {
      return {
        status: 'abandoned',
        reason: `Resource no longer exists in the vault: ${resourceId}`,
      };
    }

    const previousPath = resource.path;

    if (destination.path !== resource.path) {
      this.assertResourceDestinationAvailable(destination.path, resource.id);
      destination.onMoveAttempted?.();
      await this.fileSystem.moveFile(resource.path, destination.path, { noClobber: true });
      destination.onMoved?.();
    }

    if (this.isInsideArchive(previousPath) && destination.path !== previousPath) {
      await this.resourceArchiveStore.updateArchivedPath(previousPath, destination.path);
    }

    try {
      this.vault.updateResourcePath(resourceId, destination.path, destination.parentId);
    } catch (error) {
      return {
        status: 'abandoned',
        reason: `Vault rejected the renamed resource after a successful move: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }

    return { status: 'resource-renamed', resource: this.vault.getResource(resourceId)! };
  }

  /** Whether `path` sits inside the reserved Archive/ folder, if one is tracked yet. */
  private isInsideArchive(path: string): boolean {
    const archiveFolder = this.vault.getReservedFolder('archive');
    return archiveFolder !== undefined && VaultPath.isDescendantOf(path, archiveFolder.path);
  }

  /**
   * Archives a VaultResource: relocates it into the reserved Archive/
   * folder (resolveResourceArchiveDestination — same reserved-folder lookup
   * and collision-free-naming rule as a page's archive, extension
   * preserved instead of `.md` appended) and records its provenance in
   * ResourceArchiveMetadataStore's `.clutter/resource-archive.json` —
   * VaultResource carries no `status`/`archivedAt`/`originalPath` fields of
   * its own (unlike Page/Folder — see the approved Resource mutation
   * design), so this file is the sole record of where to restore to.
   *
   * Ordering matters: the provenance record is written only after the
   * filesystem move has actually succeeded — if fileSystem.moveFile above
   * throws, `record()` is never reached, so no provenance is ever recorded
   * for a resource that never actually moved.
   */
  private async runArchiveResource(resourceId: string, destination: Destination): Promise<PersistenceResult> {
    const resource = this.vault.getResource(resourceId);
    if (!resource) return { status: 'abandoned', reason: `Resource no longer exists in the vault: ${resourceId}` };
    const originalPath = resource.path;
    if (destination.path !== resource.path) {
      this.assertResourceDestinationAvailable(destination.path, resource.id);
      destination.onMoveAttempted?.();
      await this.fileSystem.moveFile(resource.path, destination.path, { noClobber: true });
      destination.onMoved?.();
    }

    await this.resourceArchiveStore.record(destination.path, originalPath, new Date().toISOString());

    try {
      this.vault.updateResourcePath(resourceId, destination.path, destination.parentId);
    } catch (error) {
      return {
        status: 'abandoned',
        reason: `Vault rejected the archived resource after a successful move: ${
          error instanceof Error ? error.message : String(error)
        }`,
      } as PersistenceResult;
    }

    return { status: 'resource-archived', resource: this.vault.getResource(resourceId)! } as PersistenceResult;
  }

  /**
   * Restores a VaultResource from Archive/ — the symmetric counterpart to
   * runArchiveResource. resolveResourceRestoreDestination (Step 3) already
   * encodes the full destination rule (original path if its parent still
   * exists, else the managed Assets/ folder) from the Gate's current
   * provenance snapshot. The Gate explicitly ensures a missing fallback
   * before resolving again and moving.
   *
   * Ordering matters, same as archive: the provenance record is removed
   * only after the filesystem move has actually succeeded — if either the
   * collision guard or fileSystem.moveFile above throws, `remove()` is
   * never reached, so a failed restore leaves the record intact for a
   * retry rather than silently losing the resource's only known original
   * location.
   *
   * No collision-free renaming at the resolved destination — Restore never
   * auto-renames, for Page/Folder or here; assertResourceDestinationAvailable
   * is what makes an occupied destination fail loudly instead.
   */
  private async runRestoreResource(
    resourceId: string,
    destination: Destination
  ): Promise<PersistenceResult> {
    const resource = this.vault.getResource(resourceId);

    if (!resource) {
      return {
        status: 'abandoned',
        reason: `Resource no longer exists in the vault: ${resourceId}`,
      };
    }

    let acknowledged = false;
    if (destination.path !== resource.path) {
      this.assertResourceDestinationAvailable(destination.path, resource.id);
      destination.onMoveAttempted?.();
      await this.fileSystem.moveFile(resource.path, destination.path, { noClobber: true });
      acknowledged = true;
      destination.onMoved?.();
    }

    try {
      await this.resourceArchiveStore.remove(resource.path);
    } catch (error) {
      // Never remove a record for a replacement occupant. Reuse the store's
      // confirmed-missing cleanup inside its own serialized merge.
      if (acknowledged) {
        try {
          await this.resourceArchiveStore.removeRecordsOfMissingFiles(
            path => confirmFileMissing(this.fileSystem, path), [resource.path]
          );
        } catch (cleanupError) {
          console.warn('Restored resource archive record remains unresolved:', resource.path, cleanupError);
        }
      }
      throw error;
    }

    try {
      this.vault.updateResourcePath(resourceId, destination.path, destination.parentId);
    } catch (error) {
      return {
        status: 'abandoned',
        reason: `Vault rejected the restored resource after a successful move: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }

    return { status: 'resource-restored', resource: this.vault.getResource(resourceId)! };
  }

  /**
   * Permanently deletes a resource — the resource-scoped counterpart to
   * runDelete, one aggregate over. Reachable only from the archived-
   * resource hover action (ResourceOperations.deleteResource()'s own doc
   * comment); this dispatch itself has no archived-status check, mirroring
   * how runDelete has none either — the restriction is UI-only, the same
   * precedent PageOperations.delete()/the Note topbar's Delete-only-when-
   * archived menu gating already establish (this class never re-derives a
   * UI-only rule).
   *
   * Also removes any `.clutter/resource-archive.json` provenance record
   * for this resource (a no-op if none exists, e.g. deleting a resource
   * that was never archived) — a deleted resource must leave no stale
   * provenance a future Restore could act on.
   */
  private async runDeleteResource(resourceId: string): Promise<PersistenceResult> {
    const resource = this.vault.getResource(resourceId);

    if (!resource) {
      return {
        status: 'abandoned',
        reason: `Resource no longer exists in the vault: ${resourceId}`,
      };
    }

    // Permanent delete is the Archive's: an active file is archived first.
    if (!this.vault.isResourceEffectivelyArchived(resource)) {
      throw new Error(`Cannot permanently delete a resource that is not archived: ${resourceId}`);
    }

    // To the Trash (ADR-072). Only after it succeeds are the archive metadata and the Vault entry removed.
    await trashThrough(this.fileSystem, resource.path);
    await this.resourceArchiveStore.remove(resource.path);

    // Deleting the file is also what the watcher reports, and Sync converges "not on disk" by
    // removing the resource itself (VaultSyncService.reconcilePath) — in a lane this per-id queue
    // doesn't share. If that echo lands before this line, the Vault is already in the state this
    // step produces, so there is nothing left to remove. Only that case is tolerated: a failed
    // delete above has already thrown, and an id the Vault never held was abandoned at the top.
    if (this.vault.getResource(resourceId)) {
      this.vault.removeResource(resourceId);
    }

    return { status: 'resource-deleted' };
  }

  /**
   * Moves a VaultResource into an arbitrary destination folder — the
   * resource-scoped counterpart to runMove, one aggregate over. Like
   * runRenameResource, this is a bare filesystem move plus a Vault path
   * update: no frontmatter, no write-parse-rebuild-replace pipeline.
   *
   * Unlike runMove, there is no archived-status guard here: an archived
   * resource is never reachable through this kind in the first place (the
   * only Move UI entry point — the sidebar/Assets row menu — is mutually
   * exclusive with the archived-row hover actions, per Resource.tsx's own
   * `archiveActions` priority), so there is nothing to defend against, the
   * same reasoning runDeleteResource/runRenameResource already apply to
   * their own UI-only restrictions.
   */
  private async runMoveResource(
    resourceId: string,
    destination: Destination,
    deferReferences: DeferReferences
  ): Promise<PersistenceResult> {
    const resource = this.vault.getResource(resourceId);

    if (!resource) {
      return {
        status: 'abandoned',
        reason: `Resource no longer exists in the vault: ${resourceId}`,
      };
    }

    // The destination policy is checked at admission. Reference protection is
    // independent of permission to leave Assets: recovery INTO Assets must
    // also preserve references when that permission is off.
    const policy = this.moveService.assetMovePolicy;
    const steps =
      destination.path !== resource.path &&
      leavesOrEntersWorkspace(this.vault.root, resource.path, destination.path)
        ? [{ resource, newPath: destination.path }]
        : undefined;
    const plan = steps ? await policy.prepareReferenceUpdates(steps) : undefined;

    if (destination.path !== resource.path) {
      this.assertResourceDestinationAvailable(destination.path, resource.id);
      destination.onMoveAttempted?.();
      await this.fileSystem.moveFile(resource.path, destination.path, { noClobber: true });
      destination.onMoved?.();
    }

    try {
      this.vault.updateResourcePath(resourceId, destination.path, destination.parentId);
    } catch (error) {
      return {
        status: 'abandoned',
        reason: `Vault rejected the moved resource after a successful move: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }

    // The file has moved. Updating what pointed at it is not undone-able with it, so the result says how it went.
    if (plan && steps) deferReferences(steps, plan);
    return { status: 'resource-moved', resource: this.vault.getResource(resourceId)! };
  }

  /** ADR-083: refuse follow-up work if a captured resource is no longer at its installed destination. */
  /**
   * The open-session broker commits synchronously, but reference targets
   * must not be physically moving at that instant. Admit its complete
   * footprint; release before any save or other awaited Gate work.
   */
  public async commitReferenceEdit<T>(pageId: string, guard: ReferenceMutationGuard, commit: () => T): Promise<T> {
    for (;;) {
      const source = this.vault.getPage(pageId);
      if (!source) throw new Error(`Page not found: ${pageId}`);
      const release = await this.inFlight.acquire([source.path, ...guard.paths]);
      try {
        if (this.vault.getPage(pageId)?.path !== source.path) continue;
        const validation = this.validateReferenceGuard(guard);
        if (validation) await validation;
        if (this.vault.getPage(pageId)?.path !== source.path) continue;
        return commit();
      } finally {
        release();
      }
    }
  }

  private validateReferenceGuard(guard?: ReferenceMutationGuard): Promise<void> | undefined {
    if (!guard) return;
    guard.assertCurrent();
    // Preserve the synchronous path for existing internal guards.
    return guard.validateAdmitted?.().then(() => guard.assertCurrent());
  }

  /**
   * ADR-084: a receipt with established uniqueness still needs positive
   * endpoint evidence at the actual mutation boundary. The caller admits
   * the entire source-absence listing and destination inspection footprint.
   * No writes, no nested lane. Case-only spelling requires separate native
   * proof and is conservatively refused here.
   */
  public async assertConfirmedRelocationOnDisk(
    kind: 'page' | 'folder', id: string, oldPath: string, newPath: string
  ): Promise<void> {
    this.assertRelocationCurrent(kind, id, oldPath, newPath);
    if (VaultPath.caseInsensitiveKey(oldPath) === VaultPath.caseInsensitiveKey(newPath) ||
        !(await confirmPathOrAncestorMissing(this.fileSystem, this.vault.root, oldPath))) {
      throw new Error(`Cannot confirm reference source absence: ${oldPath}`);
    }
    const matches = kind === 'page'
      ? await this.destinationMatchesPageIdentity(newPath, id)
      : await this.destinationMatchesFolderIdentity(newPath, id);
    if (!matches) throw new Error(`Cannot confirm reference destination identity: ${newPath}`);
    this.assertRelocationCurrent(kind, id, oldPath, newPath);
  }

  /** Shared path/identity check for every relocation reference writer. */
  public assertRelocationCurrent(kind: 'page' | 'folder' | 'resource', id: string, oldPath: string, newPath: string): void {
    const current = kind === 'page' ? this.vault.getPage(id) :
      kind === 'folder' ? this.vault.getFolder(id) : this.vault.getResource(id);
    if (current?.path !== newPath) throw new Error(`Reference relocation no longer current: ${newPath}`);
    const occupants = [
      this.vault.getPageByPathCaseInsensitive(oldPath),
      this.vault.getFolderByPathCaseInsensitive(oldPath),
      this.vault.getResourceByPathCaseInsensitive(oldPath),
    ];
    if (occupants.some(occupant => occupant && occupant.id !== id)) {
      throw new Error(`Reference source path has been reused: ${oldPath}`);
    }
  }

  private assertAssetRelocationCurrent(steps: readonly AssetMoveStep[]): void {
    for (const { resource, newPath } of steps) {
      this.assertRelocationCurrent('resource', resource.id, resource.path, newPath);
    }
  }

  /**
   * Picks only the user-editable metadata fields that are explicitly
   * present in a parsed frontmatter object — never the system-owned ones
   * (status/archivedAt/originalPath/originalParentId/created/modified),
   * and never a field the frontmatter simply omits, so an absent key can
   * never be mistaken for "clear this field" and overwrite a value another
   * concurrent write already established.
   */
  private extractEditableMetadataPatch(frontmatter: PageFrontmatter): {
    description?: PageMetadata['description'];
    icon?: PageMetadata['icon'];
    cover?: PageMetadata['cover'];
    coverCredit?: PageMetadata['coverCredit'];
    coverHidden?: PageMetadata['coverHidden'];
    coverLayout?: PageMetadata['coverLayout'];
    favorite?: PageMetadata['favorite'];
    aliases?: PageMetadata['aliases'];
  } {
    const patch: {
      description?: PageMetadata['description'];
      icon?: PageMetadata['icon'];
      cover?: PageMetadata['cover'];
      coverCredit?: PageMetadata['coverCredit'];
      coverHidden?: PageMetadata['coverHidden'];
      coverLayout?: PageMetadata['coverLayout'];
      favorite?: PageMetadata['favorite'];
      aliases?: PageMetadata['aliases'];
    } = {};

    if (frontmatter.description !== undefined) {
      patch.description = frontmatter.description;
    }
    if (frontmatter.icon !== undefined) {
      patch.icon = frontmatter.icon;
    }
    if (frontmatter.cover !== undefined) {
      patch.cover = frontmatter.cover;
    }
    if (frontmatter.coverCredit !== undefined) {
      patch.coverCredit = frontmatter.coverCredit;
    }
    if (frontmatter.coverHidden !== undefined) {
      patch.coverHidden = frontmatter.coverHidden;
    }
    if (frontmatter.coverLayout !== undefined) {
      patch.coverLayout = frontmatter.coverLayout;
    }
    if (frontmatter.favorite !== undefined) {
      patch.favorite = frontmatter.favorite;
    }
    // A losing draft-promotion attempt carrying a new alias must not lose
    // it (the PageMetadata.aliases list is user-written, like favorite).
    if (frontmatter.aliases !== undefined) {
      patch.aliases = frontmatter.aliases;
    }

    return patch;
  }

  /**
   * Structural writes use the dequeued page's inspected identity, not the
   * identity of whatever file happens to be at the destination later.
   * For a legacy/seed page without a fingerprint, only the exact canonical
   * serialization of that page is accepted; never bless an arbitrary file
   * merely because its frontmatter id matches.
   */
  private structuralSourceFingerprint(page: Page): string | undefined {
    if (!this.fileSystem.writesAreAtomic) return undefined;
    return page.sourceFingerprint ?? contentIdentity(this.serializer.serializeDocument(page, page.source.markdown));
  }

  private async assertStructuralSourceUnchanged(page: Page, expected: string | undefined): Promise<void> {
    if (expected === undefined) return;
    if (contentIdentity(await this.fileSystem.readFile(page.path)) !== expected) {
      throw new AtomicExternalChangeError(page.path);
    }
  }

  /**
   * Replaces the page's file with `document`. With a provider that replaces files whole (ADR-063) this is a
   * **conditional** replacement: the file is read, and must still be the version the saver believes it is editing
   * (`expectedDiskFingerprint`, else the Vault's own `page.sourceFingerprint`), and is then replaced only while it
   * still holds exactly the text just read. Otherwise nothing is written and `AtomicExternalChangeError` says the
   * note changed on disk. That is what stops an autosave of a stale editor from silently destroying an edit made in
   * another application, and because the expectation is the session's base and not the Vault's latest, it keeps
   * refusing every later save of the same session until the conflict is resolved. Any other provider writes as before.
   */
  private async replaceFileGuarded(page: Page, document: string, expectedDiskFingerprint?: string, inspectNonAtomic = false,
    revalidateConvergence?: () => Promise<void>): Promise<void> {
    const confirmIdentical = async () => {
      await revalidateConvergence?.();
      if (await this.fileSystem.readFile(page.path) !== document) throw new AtomicExternalChangeError(page.path);
    };
    if (!this.fileSystem.writesAreAtomic) {
      if (inspectNonAtomic && expectedDiskFingerprint !== undefined &&
          contentIdentity(await this.fileSystem.readFile(page.path)) !== expectedDiskFingerprint) {
        throw new AtomicExternalChangeError(page.path);
      }
      await this.fileSystem.writeFile(page.path, document, 'replace');
      return;
    }

    // Let the atomic writer inspect pending uncertainty and report a missing
    // target. If a file reappears before that call, only identical intended
    // bytes can be replaced: never fall back to an unconditional replace.
    if (!(await this.fileSystem.exists(page.path))) {
      try {
        await this.fileSystem.writeFile(page.path, document, { replaceIf: document });
      } catch (error) {
        if (isWriteConflict(error)) throw new AtomicExternalChangeError(page.path);
        throw error;
      }
      return;
    }

    const current = await this.fileSystem.readFile(page.path);
    const expected = expectedDiskFingerprint ?? page.sourceFingerprint;

    if (expected !== undefined && contentIdentity(current) !== expected) {
      // Not the version the saver expected — but if it is already exactly the document about to be written (for
      // instance Sync's metadata repair applied the same change first), the intended write has been made: nothing
      // is overwritten and nothing is lost, so there is nothing to refuse. Any other text is an external edit.
      if (current === document) {
        if (revalidateConvergence) await confirmIdentical();
        return;
      }

      throw new AtomicExternalChangeError(page.path);
    }

    try {
      await this.fileSystem.writeFile(page.path, document, { replaceIf: current });
    } catch (error) {
      // A conditional loser may adopt only the entire intended document.
      // Never retry the replacement, or classify uncertainty as convergence.
      if (revalidateConvergence && error instanceof AtomicNotCommittedError && error.reason === 'staleExpected') {
        await confirmIdentical();
        return;
      }
      // Changed between the read above and the rename: the same conflict, found by the writer.
      if (isWriteConflict(error)) throw new AtomicExternalChangeError(page.path);
      throw error;
    }
  }

  /**
   * Gate policy for save/restore and the create-race fallback. The shared
   * replacement helper owns the actual serialize/write/parse/rebuild/install
   * sequence; this method retains the Gate's guard and result contract.
   */
  private async writeParseRebuildReplace(
    page: Page,
    markdown: string,
    expectedDiskFingerprint?: string,
    inspectNonAtomic = false,
    revalidateConvergence?: () => Promise<void>
  ): Promise<PersistenceResult> {
    const result = await writeParseRebuildReplace(
      { fileSystem: this.fileSystem, vault: this.vault, serializer: this.serializer, parser: this.parser, rebuilder: this.rebuilder },
      page,
      markdown,
      document => this.replaceFileGuarded(page, document, expectedDiskFingerprint, inspectNonAtomic, revalidateConvergence)
    );
    if (result.status === 'install-rejected') {
      const error = result.error;
      return {
        status: 'abandoned',
        reason: `Vault rejected the persisted page after a successful write: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }
    if (result.status === 'skipped') throw new Error('Guarded page replacement was skipped');
    return { status: 'saved', page: result.page };
  }
}
