# Persistence Gate

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not use this draft to resolve a disagreement by changing runtime behaviour.

## Current operation and ordering contract crosswalk

The discriminated union and runtime dispatch in [PagePersistenceCoordinator.ts](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.ts) resolve stale earlier operation lists. The only entry for normal durable domain mutation is enqueue(id, operation): Promise<PersistenceResult>. The union has these 19 distinct kind strings; save has two mutually exclusive input shapes.

| Aggregate | Operation kinds |
| --- | --- |
| Page | save, create, archive, restore, delete, move, rename |
| Folder | create-folder, delete-folder, move-folder, archive-folder, restore-folder, update-folder-metadata, ensure-reserved-folder |
| Resource | rename-resource, archive-resource, restore-resource, move-resource, delete-resource |

There is no rename-folder kind. The reserved-folder ensure has fixed path identity and no speculative marker file; dependencies are ensured before dependent admission. Resource create/duplicate/media ingress use their sanctioned provider/Sync paths, not invented Gate kinds.

Save body input carries content, optional transform(current Markdown, actual PageSource), optional metadata patch, optional expectedDiskFingerprint and sessionContext/referenceGuard. Metadata-only input carries metadataTransform(current Page): Partial<PageMetadata> or null; content, body transform, captured metadata and fixed disk base are mutually forbidden. A null transform result is a no-op saved result. A session-owned base and a fixed fingerprint cannot coexist. SaveSessionContext.getBase supplies the current fingerprint or null refusal; acknowledge records the installed fingerprint and inspected base inside the existing execution boundary. A diverged metadata edit cannot overwrite a newer body.

Result statuses: saved (Page), deleted, abandoned (reason); folder-created/deleted/renamed/archived/restored/metadata-updated; resource-renamed/archived/restored/moved/deleted. Entity-bearing results carry the installed entity. Folder-renamed and resource-moved may additionally carry referenceUpdate; they are not proof that all dependent rewrites completed.

### Admission and queue separation

[InFlightPaths.ts](../../apps/app/src/core/vault/providers/InFlightPaths.ts) owns no domain state or I/O. It canonicalises path keys using VaultPath.normalizeForMatch and caseInsensitiveKey; equality and ancestor/descendant boundaries conflict. All requested paths are installed atomically before a promise resolves. An earlier blocked conflicting request cannot be bypassed; disjoint requests may proceed. Release is idempotent. acquireScope returns an AdmittedScope whose require rejects uncovered paths with ScopeExpansion and rejects use after release. runScoped releases the whole set and retries after expansion. covers is diagnostic observation only, not permission to mutate.

Gate enqueue keeps identity FIFO (rejection does not poison later requests). It resolves admission using current identities, ensures dependencies, acquires the complete footprint, resolves again, and retries if paths changed. Empty/no-longer-existing scope produces abandonment. Structural source/destination proof and edit holds are checked before physical mutation; archive collisions choose a fresh admitted candidate only before relocation. Require-archived is checked at dequeue so an earlier restore cannot be undone by a later queued permanent delete. StructuralEditProof.expected carries exact page/folder/resource ids; assertReady is synchronous application proof, not a callback that flushes/enqueues while held.

A physical move followed by failed install/metadata handling must reconcile the observed endpoints. When possible, recovery uses the actual held scope without a nested Sync lane; otherwise defer recovery until release, but before a subsequent same-id physical request can read stale state. A failed IPC response is not itself proof of a failed move. A separate asset reference follow-up runs after the physical identity tail/scope release; it can report incomplete. hasPendingOperations/whenIdle include outstanding Gate follow-ups, not just physical queue entries.

ReferenceMutationGuard declares paths, assertCurrent, optional validateAdmitted and convergeIdentical. Endpoint inspection stays within declared admitted footprint. Confirmed external reference maintenance can converge only exact intended bytes; no replay of stale source. A guard is not a second writer. See [ADR-082](../adr/082-queued-page-write-intent-and-session-base.md), [ADR-083](../adr/083-overlapping-path-operation-admission.md), [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md).

Representative located regression sources: [admission](../../apps/app/src/core/vault/providers/InFlightPaths.test.ts), [archive concurrency](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.archiveConcurrency.test.ts), [resource operations](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.resource.test.ts), [folder atomic metadata](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.folderMetadataAtomic.test.ts), [restore idempotence](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.restoreIdempotent.test.ts). No new execution; exact per-kind effects, native outcomes and all tests must be mapped before final cutover.


## Contract summary

**Owner:** `PagePersistenceCoordinator`, with one shared `InFlightPaths` instance injected by Application. Application facades decide whether and what to mutate; the Gate decides how to perform durable domain mutations safely. Ordered identity tails and admitted path scopes are separate, complementary guarantees. Exact current paths and source identities are revalidated after waits. Native atomic replacement, conditional content checks and no-clobber semantics remain distinct from process-local admission. Do not introduce a direct page/folder writer or a second queue to bypass the Gate.

See [synchronisation](sync.md) for external facts, [document lifecycle](document-lifecycle.md) for open-session acknowledgement and [durability](durability.md) for guarantee terminology. Relevant decisions: [ADR-082](../adr/082-queued-page-write-intent-and-session-base.md), [ADR-083](../adr/083-overlapping-path-operation-admission.md), [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md), [ADR-063](../adr/063-atomic-vault-saves.md).

## Reconciliation before cutover

Source at the pinned revision: [Gate](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.ts) exposes `ReferenceMutationGuard`, `SaveSessionContext`, `StructuralEditProof`, typed persistence operations/results, `enqueue`, `whenIdle`, structural edit observation and admitted reference editing; [admission](../../apps/app/src/core/vault/providers/InFlightPaths.ts) exposes scope acquisition and `runScoped`. The original public API example below is incomplete relative to the source (including folder/resource variants and admitted guard APIs). Reconcile the exact signatures and all consumers before declaring this page authoritative. The original extension-point example suggesting a new duplicate Gate operation needs review against ADR-028/029's provider-owned copy and existing admission/reconciliation. Do not interpret it as approval for a new writer. Native and independent-instance evidence must retain the limits in the [acceptance ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md).

## Existing specification extraction

The following preserves the full original section 5 of the [frozen specification](frozen-specification.md), including its historical wording and examples, with decision links adjusted for this location. It is a temporary review working block, not a second permanent specification. Reconcile every API, amendment and cross-reference before retiring the old section.

### Responsibilities
Be the only mechanism that writes a page/folder to disk and mutates the Vault on the app's behalf, with per-page serialization guaranteeing no two operations on the same page race.

### Public API

```ts
+ class PagePersistenceCoordinator {
    enqueue<T>(pageId: string, operation: PersistenceOperation): Promise<T>;
  }

+ type PersistenceOperation =
    | { kind: 'save'; content: string; transform?: (markdown: string, source: PageSource) => string; metadata?: Partial<PageMetadata>; expectedDiskFingerprint?: string; sessionContext?: SaveSessionContext; metadataTransform?: never }
    | { kind: 'save'; metadataTransform: (current: Page) => Partial<PageMetadata> | null; sessionContext?: SaveSessionContext; content?: never; transform?: never; metadata?: never; expectedDiskFingerprint?: never }
    | { kind: 'create'; path: string; content: string }
    | { kind: 'delete' }
    | { kind: 'move'; destinationFolderId: string }
    | { kind: 'rename'; title: string }
    | { kind: 'archive' }
    | { kind: 'restore'; conflict?: 'inbox' };
```

ADR-082: `SaveSessionContext = { readonly getBase: () => { readonly fingerprint: string | undefined } | null; readonly acknowledge: (fingerprint: string | undefined) => void }`. Both save branches run in the existing Gate tail. Metadata-only transforms calculate the patch (or null for a no-write success) from the dequeued Page and retain its exact durable body. PageOperations captures the exact session, samples its disk base at dequeue and acknowledges an installed base inside the tail before the next operation, only if the captured session remains current and its sampled base is unchanged. A diverged session's metadata write refuses, preserving ADR-063; body writes retain existing conditional/byte-identical success. No-op, failed, abandoned and stale-session operations do not acknowledge. FolderOperations delegates template-marker maintenance to PageOperations.syncTemplateMarker through Application's existing callback composition; no direct descendant page writes. Recheck metadata archive eligibility at dequeue.

### Internal collaborators
`- writeParseRebuildReplace` (shared with Sync), `- MoveService` (invoked internally when `kind` implies a path change: move/archive/restore), Vault Ingest's `FrontmatterSerializer`/`FrontmatterParser`/`PageRebuilder`, `Vault` mutation methods.

### Lifecycle
Constructed once at the Composition Root, after the Vault exists (it needs a `Vault` reference to mutate). Holds one queue per page id, created lazily on first `enqueue` for that id, garbage-collected implicitly once empty (no explicit cleanup needed — queues are plain promise chains, not persistent objects).

### Invariants
- **Every** disk write for a page — save, create, delete, move, rename, archive, restore — enqueues through this one class. No other file calls `fileSystem.writeFile`/`deleteFile`/`trashFile`/`moveFile` for page content.
- A user's permanent delete (`delete`, `delete-folder`, `delete-resource`) calls `trashFile` (ADR-072), through `trashThrough`, and only after it resolves removes the Vault entry, the resource's archive metadata and the derived caches. A rejection leaves all of them in place and propagates; nothing falls back to `deleteFile`. `deleteFile` remains for internal cleanup and rollback.
- Durable mutations enqueued for the same identity execute in enqueue order; mutations for different identities execute concurrently only when their filesystem scopes are disjoint. Overlapping path scopes are mutually exclusive with one another and with Sync reconciliation (ADR-083).
- Every operation that changes a page's path (move/archive/restore) delegates path computation and the actual `moveFile` call to `MoveService`, never inlines it.
- On any step failure (write fails, parse fails), the queue for that page rejects the current operation and continues processing subsequent ones — one failed save never wedges the queue.
- **`create-folder` accepts the registration Sync made first, and only that** ([ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md)). After its create-only `.folder.md` write, if the `Vault` already holds a folder at the exact path, the Gate returns it when the id is the same, and replaces it with the persisted identity just written when it is only the early registration of this create: a derived identity (id equal to its path, which the identity resolver documents as transitional), under the same parent, with nothing registered under it. The replacement (`removeFolder`, `addFolder`) happens in one synchronous turn. Every other occupant of the path (a folder with its own persisted id, a different parent, any content under it, a case-variant path) refuses the create as before. This mirrors Sync, which already skips a folder the Gate registered first.
- **`create` resolves the target id's existence at dequeue time, not before** ([ADR-017](../adr/017-draft-page-lifecycle.md) §4). Once a page's persistence can be deferred (a draft, see §6), a second `create` can be enqueued for an id an earlier queued operation already persisted — e.g. two rapid `save()` calls on the same still-unpersisted draft. If `vault.getPage(pageId)` already resolves when `create` actually runs, it is dispatched as a save against the existing page (via the same `writeParseRebuildReplace` helper `save` uses) instead of writing a second file and calling `Vault.addPage` a second time. This is the one dequeue-time guard `create` needed to match every other kind, which already had one.

- **`restore`'s metadata rewrite tolerates an already-applied correction.** The move and the rewrite are two steps, and Sync's archive-metadata repair (in this or another instance) can apply the same rewrite in between. `replaceFileGuarded` therefore treats a fingerprint mismatch as done, with no write, only when the file on disk is exactly the document about to be written. Any other difference still throws `AtomicExternalChangeError`, and the `replaceIf` conditional write is unchanged ([ADR-063](../adr/063-atomic-vault-saves.md)).

### Concurrency model
One `Promise`-chain queue per identity, plus the existing Composition Root-shared `InFlightPaths` as the sole in-process filesystem scope admission collaborator ([ADR-083](../adr/083-overlapping-path-operation-admission.md)). Atomically reserve the complete canonical, case-insensitive source/destination/target scope; equality and ancestor/descendant boundaries conflict, not string-prefix siblings. Conflicting waiters retain admission order while disjoint work may proceed. Re-resolve/revalidate current identity and actual paths after waiting, and reacquire the complete scope before mutating if it changes, including collision retries. Release in finally and clean settled entries. Reserved-folder ensures run before dependent admission. Structural queue tails cover physical mutation and Vault installation, not awaited application callbacks that enqueue other identities; the public promise still awaits the validated reference follow-up summary. Superseded relocation reports incomplete instead of rewriting to an obsolete destination. Archive preflush remains application-owned. The owner-approved ADR-083 structural edit proof checks exact current affected identities and clean body/title/description/name channels after final scope admission; the Gate holds those identities read-only until the physical operation settles. Refusal preserves sessions. Permanent delete disposes only after successful removal (or a never-persisted draft's ordered missing-id abandonment). Never wait on a conflicting save or callback while holding the structural scope. Native conditional writes/no-clobber, provider seal and independent cross-instance reconciliation remain in force. This is not multi-file atomicity or an external-process lock.
ADR-084: reference maintenance from confirmed external relocations uses the existing guarded application follow-up, after structural scope and identity tail release, with lifecycle tracking. Validate source content and target identity/location at admitted mutation, including external disk evidence; refuse stale or ambiguous mappings and report incomplete results. Conditional writes remain authoritative across processes; no exactly-once distributed guarantee. B3 integration captures the application reference-source baseline before the first proven identity transition of an admitted observation. After scope release, the coordinator's synchronous release notification hands off confirmed facts before its idle waiters resume. Application registers the continuation in its existing active-write drain; it can finish already admitted reconciliation during quiescing, but not after sealing or root loss. Normal close drains Sync, the registered continuations and Gate together before sealing (within its existing deadline). No callback waits on a Gate write while holding Sync admission or a lane. Unrepresentable targets remain unchanged and use the existing incomplete-reference summary. D2: confirmed external maintenance may adopt an already-installed result on a conditional provider only when the entire serialized intended document exactly matches the durable bytes, including metadata and any sampled live edits. Revalidate the relocation and lifecycle guard before adoption; do not retry the write, bless unrelated bytes, advance a divergent editor base or classify an uncertain write as success. This applies to stale source preflight and a conditional staleExpected refusal. Reuse the same admitted replacement/install pipeline. For discovery and receipt proof, share a complete actual directory observation and its identity reads within an admitted scope; a permissive parsed scan that can omit unreadable documents does not prove uniqueness. Fresh endpoint validation remains mandatory.

### Ownership
Owns *how* a write happens safely. Must never own *whether* a write should happen (that's `PageOperations`'s job — the Gate has no concept of "should this draft promote," it only knows "write this content").

### Extension points
A new operation kind (e.g., `duplicate`) is a new variant on `PersistenceOperation` plus a new `case` in the internal dispatcher — the queue mechanism itself doesn't change.

[ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `PageOperations.mutateBody()`'s no-open-session branch (§6) is an ordinary caller of this queue via the existing `'save'` kind — routing an app-initiated body mutation (task completion, formatting commands, bulk transforms, etc.) through the Gate when no `DocumentSession` is open requires no new `PersistenceOperation` kind and no change to this class.

### Testing strategy
This is the subsystem where concurrency tests matter most: enqueue a `save` and a `delete` for the same page back-to-back and assert they resolve in order with a consistent final Vault state; enqueue operations for two different pages with disjoint scopes and assert they don't block each other (explicit instrumentation). ADR-083 additionally requires deterministic overlap, revalidation, failure-release, nested callback, archive proof and Gate/Sync interleaving tests.

### Example
```ts
await coordinator.enqueue(pageId, { kind: 'save', content: newMarkdown });
await coordinator.enqueue(pageId, { kind: 'archive' });
```


## Page and folder mutation matrix

Current admitted resolution and dispatch are in [PagePersistenceCoordinator](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.ts). This matrix reconciles the remaining page/folder kinds with ADR-017/024/026/030/041/042/072/082/083. For resources use [resource lifecycle](resource-lifecycle.md#resource-operation-contract-and-failure-matrix). Do not derive new storage or mutation rules from the superseded illustrative APIs.

| Kind | Admission / policy | Physical and installed result |
| --- | --- | --- |
| create | Re-resolve parent identity and requested basename after waiting; refuse archived parent; existing identity uses actual installed path | Create-only serialized document; parse/build with actual file times and source fingerprint; install Page. A second create for the same promoted id becomes a save of parsed body and explicitly present editable metadata, not a second file. |
| save | Dequeued current Page; actual session base or fixed fingerprint, not both; synchronous intent; applicable reference guards | Serialize/conditionally replace, parse/build/install and acknowledge within queue. Null metadata intent does not write or acknowledge a new base. |
| move | Active non-Daily Note, editable destination, existing move zones | No-clobber path relocation, install identity/path; saved result. Facade reconciles template marker and guarded reference follow-up. |
| rename | Active page; facade rejects known sibling name collision; Gate resolves actual path | Same-parent path relocation, saved result; guarded reference follow-up uses actual chosen path. |
| archive | Current active identity, ensure Archive outside dependent scope; structural proof and held edits | Capture originalPath/originalParentId/archivedAt, relocate to collision-free Archive path then conditionally write provenance and install. |
| restore | Effectively archived and directly in Archive; explicit destination or recorded original location; conflict detected before move | Clear archive provenance, relocate and install; original parent gone falls back to root. Inbox conflict answer uses existing Move resolver; Replace is separate facade delete followed by restore. |
| delete | Normally requireArchived; queued earlier restore wins with abandonment; explicit active replacement exception | Native Trash, then domain removal; deleted result. Surviving session stays on rejection/abandonment. |
| create-folder | Current parent identity and basename; refuse archived parent; existing folder identity returns existing | Directory then create-only .folder.md; install parsed folder; recognize proven Sync-first echo rather than duplicate registration. |
| ensure-reserved-folder | Fixed reserved path; existing registered identity returns existing | Ensure directory, build/register reserved folder, no speculative metadata marker. |
| move-folder | Active folder outside opaque Daily Notes; editable destination; reject self/descendant and invalid zone | No-clobber subtree relocation and Vault cascade; folder-renamed result also represents move. Optional asset follow-up after release. |
| archive-folder | Active subtree, ensure Archive; complete current target proof | Move subtree once, write root folder archive metadata against inspected marker, install cascade. Descendants inherit effective archive membership from location. |
| restore-folder | Directly archived folder; explicit destination or original record, root fallback if original parent missing | Resolve without implicit overwrite of recorded target, relocate subtree, conditionally clear root marker provenance, install cascade. |
| update-folder-metadata | Current folder and guard footprint; actual inspected marker | Merge patch onto dequeued metadata; create-only if marker absent, conditional replacement if present; install updated folder. |
| delete-folder | Normally requireArchived and exact captured subtree; queued earlier restore wins | Trash directory as a unit if present; remove domain subtree; folder-deleted result. Existing absent-folder branch is not an alternative hard delete. |

Normal Move/Rename does not introduce a new writer; the reference and template follow-up owners may issue existing save intents. Explicit destination restore uses the normal destination resolver (and its collision policy), unlike restore to a recorded exact path. Missing provenance is a caller choice, not a guessed destination. Restore is not permitted separately for a page/folder archived only through its ancestor. Resource behavior is distinct. Archived Daily Note type derives from current path plus archived originalPath under [ADR-042](../adr/042-archived-daily-note-identity-and-restore-conflict.md); clearing archive metadata outside Daily Notes yields a normal note.

### Conditional save and structural failure boundaries

[ADR-082](../adr/082-queued-page-write-intent-and-session-base.md) and [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md) retain one save kind. Sample the exact session's base at execution, refuse null or divergent actual metadata writes, and use dequeued body unchanged for metadata intent. Null patch is no-write success, not proof of a new base. For a guarded body transform inspect persisted identity and bytes before applying to known source; divergent bytes are not a new transformation input. Only the explicitly enabled conditional identical-convergence path may adopt a complete serialized intended document that equals actual bytes, after revalidation; do not converge an unrelated body or uncertain outcome. If guarded transform changes nothing, validate inspected fingerprint before acknowledgement, with no rewrite. Acknowledge actual installed fingerprint and inspected base before next identity-tail request. No second session owner.

Archive and restore relocate then update provenance; this is not an atomic two-file transaction. Archive may finish its own captured metadata write after acknowledged move only under the unchanged identity/content and confirmed source-absence conditions in completeCapturedArchiveWrite. Lost acknowledgement requires independent endpoint and identity evidence; same name alone is insufficient. Partial failure retains original error and reconciles actual endpoints using the existing admitted recovery path. Missing provenance is not fabricated from location, and there is no durable archive-intent journal or automatic rollback. Folder marker inspection distinguishes absent marker, exact previously installed marker and externally changed content; a conditional conflict or targetMissing maps to AtomicExternalChangeError instead of clobbering. Preserve remaining native refusal/uncertainty semantics in ADR-063; do not claim all external filesystem races are eliminated.

### Located regression families

Page Gate: [create](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.create.test.ts), [move](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.move.test.ts), [rename](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.rename.test.ts), [archive](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.archive.test.ts), [archive concurrency](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.archiveConcurrency.test.ts), [restore idempotence](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.restoreIdempotent.test.ts), [delete](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.delete.test.ts), [queue concurrency](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinatorConcurrency.test.ts).

Folder Gate: [create](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.createFolder.test.ts), [Sync-first create](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.createFolderSyncFirst.test.ts), [reserved ensure](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.ensureReservedFolder.test.ts), [move](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.moveFolder.test.ts), [archive](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.archiveFolder.test.ts), [restore](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.restoreFolder.test.ts), [delete](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.deleteFolder.test.ts), [conditional marker](../../apps/app/src/core/vault/persistence/PagePersistenceCoordinator.folderMetadataAtomic.test.ts). These are located source families, not newly executed tests or complete branch-by-branch coverage.
