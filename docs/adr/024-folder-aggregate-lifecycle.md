# ADR-024: Complete the Folder Aggregate Lifecycle — Delete, Rename, Move, and Their Sync Counterparts

**Status:** Accepted (design frozen; implementation may proceed against this contract)

## Context

Two independent audits (the architecture audit preceding ADR-023, and the Phase 1 review preceding this ADR) traced the same root observation from different angles: `Folder` is not a complete aggregate. `Page` has a full lifecycle — create, save, archive, restore, delete, move — each with exactly one facade method, one Gate operation kind, and full Sync coverage for the externally-triggered case. `Folder` has only *create* and *open*. Specifically, confirmed by direct code inspection (not inferred from the spec):

- `Vault` has `addFolder`/`moveFolder` but no `removeFolder`. `VaultChangeEvent`'s union has no variant that could represent a folder's removal — the type system cannot express the event even if a method existed.
- `FolderOperations` has exactly two methods, `open()` and `create()`. Its own docstring states plainly that `move()`/`rename()` don't exist because *"no backing Persistence Gate operation kind exists yet for either."*
- `PersistenceOperation`'s union has exactly one folder-scoped kind, `'create-folder'`. There is no delete/move/rename equivalent.
- `VaultSyncService.handleDeleted()`/`handleMoved()` resolve exclusively against `vault.getPageByPath()` — a folder path never matches, so external folder deletion and external folder move/rename are both silent no-ops today. Restart is the only thing that reconciles them, because `VaultBuilder` performs a full rescan.
- `VaultSyncService.handleCreated()` returns immediately for any path not ending in `.md` — external folder *creation* is not handled either, even though `VaultScanner` already treats every directory as a `Folder` regardless of whether it has a `.folder.md` (confirmed: `.folder.md` supplies only optional presentation frontmatter, never identity or existence — `FolderBuilder`'s `IdentityResolver.resolveFolder(frontmatter?.id, path)` already has a path-based identity fallback for the no-frontmatter case, the same pattern `Page` identity uses).

Two things already work and should not be rebuilt:

- **`Vault.moveFolder(folderId, path, parentId)` already exists and already cascades correctly** — it recomputes every descendant folder's and page's path, and refuses if the destination collides. It is the one Vault-level primitive both an app-initiated move/rename and an externally-triggered one can share; it needs new callers, not new logic.
- **`LocalFileSystem.moveFile()` already works for directories**, not just files — it's a thin wrapper over the Tauri fs plugin's generic `rename()`, an OS-level rename that doesn't distinguish files from directories. No Platform interface change is needed for move/rename.

One thing does not already work: **`LocalFileSystem.deleteFile()` calls `remove()` with no `recursive` option**, which will not correctly delete a non-empty directory. Folder deletion cannot be implemented as "call `deleteFile` on the directory path" the way page deletion is `deleteFile` on a single file path.

This ADR's job is the same kind of job ADR-020 and ADR-023 did: name the missing responsibility, decide where it lives, and freeze its contract, following the existing architecture's shape rather than inventing a new one.

## Decision

### 1. Scope: one new Vault mutation, two new Gate operation kinds, full Sync parity — no new subsystem

Per `docs/engineering/implementation-workflow.md` §6 ("when a new subsystem is justified... not merely because an existing subsystem feels crowded"), this is **not** a new subsystem. It is `Folder` catching up to `Page`'s existing shape, inside the existing five: `Vault` (one new mutation method), Vault Ingest (no change — `FolderBuilder`/`IdentityResolver` already handle the no-`.folder.md` case), Persistence Gate (two new `PersistenceOperation` kinds), Sync (three new/extended handlers), `FolderOperations` (two new facade methods). No new class of subsystem is introduced.

### 2. `Vault.removeFolder(folderId: string): void`

Mirrors `removePage`, one aggregate over, with the one structural difference `moveFolder` already established a precedent for: it must cascade.

**Cascade behavior (mirrors `moveFolder`'s existing descendant-collection pattern exactly):** collect every descendant folder (via the same `VaultPath.isDescendantOf` walk `moveFolder` already does) and every page whose `parentId` is in that folder-id set, remove all of them from their respective id/path maps, then remove the target folder itself. One `refreshProjections()` call if any pages were removed (matching `moveFolder`'s existing `if (pagesInSubtree.length > 0) { this.refreshProjections(); }` guard). One `notify({ type: 'folder-removed', folderId })` at the end — **not** a notification per descendant; downstream consumers already re-render wholesale off a single Vault notification (confirmed: no component diffs event payloads for granular updates), so a single event per removal operation is consistent with `page-removed`'s existing shape and with how `moveFolder` itself emits one `folder-moved` regardless of how many descendants moved.

**New `VaultChangeEvent` variant:** `{ type: 'folder-removed'; folderId: string }`, added to the existing union in `Vault.ts`. This is the one change that makes the missing capability *expressible*, not just implementable — before this, no method could correctly notify a folder's removal even if one were written.

**Invariant:** callable only from `vault/persistence/` and `vault/sync/`, per rule 3, identical restriction to every other mutation method.

### 3. `FolderOperations.delete(folderId: string): Promise<void>`

Mirrors `PageOperations.delete()`'s shape: no existence check of its own (relies on the Gate's dequeue-time guard, same as page delete's "abandoned if missing" behavior), enqueues one Gate operation, done.

```ts
public async delete(folderId: string): Promise<void> {
  await this.coordinator.enqueue(folderId, { kind: 'delete-folder' });
}
```

### 4. `FolderOperations.move(folderId, destinationFolderId)` / `FolderOperations.rename(folderId, name)`

Two facade methods, **one Gate operation kind** — matching the fact that `Vault.moveFolder()` is already one method for both cases (same parentId + new path = rename; new parentId = move). Introducing two Gate kinds for one underlying Vault operation would be the exact fragmentation rule 12 exists to prevent ("no capability may have more than one write path" — here inverted: one write mechanism must not be artificially split into two).

```ts
export type PersistenceOperation =
  | ...
  | { readonly kind: 'delete-folder' }
  | { readonly kind: 'move-folder'; readonly destinationFolderId: string | null; readonly name?: string };
```

`destinationFolderId: string | null` (null = vault root, matching `Folder.parentId`'s own type and every other folder-facing nullable-parent signature already in the codebase). `name?: string` is present only for a rename (new name, same parent) or a combined move+rename; absent, the folder keeps its current name under the new parent.

`FolderOperations.move()` supplies `destinationFolderId` only; `FolderOperations.rename()` supplies the *current* `folderId`'s existing `parentId` as `destinationFolderId` plus the new `name`. Both dispatch through the same `runMoveFolder` at the Gate.

### 5. Gate dispatch: `runDeleteFolder` and `runMoveFolder`

**`runDeleteFolder`** (mirrors `runDelete`, extended for cascade):
1. Resolve the folder from `vault.getFolder(folderId)`; abandon (no-op, matching `runDelete`'s missing-page behavior) if not found.
2. Collect every descendant page and folder the same way `Vault.removeFolder()` will (see §2) — needed here too because disk deletion must happen bottom-up, and the Gate is the only place with `fileSystem` access.
3. Delete every descendant page's file (`fileSystem.deleteFile`, one call per page — reuses the existing single-file primitive, no Platform change).
4. Delete every descendant folder's `.folder.md` (if present) and then the now-empty directory itself, **innermost first** — this is why no recursive-delete Platform capability is needed: by construction, by the time an ancestor directory is deleted, every path still inside it has already been removed.
5. Call `vault.removeFolder(folderId)` — single Vault mutation, single notification, per §2.

**`runMoveFolder`** (mirrors `runMove`'s page-scoped shape, one aggregate over):
1. Resolve the folder; abandon if not found.
2. Resolve the destination path via a new `FolderPathResolver` method (`resolveMovePath`/`resolveRenamePath` — a collision-free path under `destinationFolderId`, reusing `resolveCollisionFreeName`, mirroring `FolderPathResolver.createFolderPath`'s existing shape exactly).
3. `fileSystem.moveFile(currentPath, newPath)` — already directory-safe (§ Context).
4. `vault.moveFolder(folderId, newPath, destinationFolderId)` — the existing, already-correct cascade.

### 6. Sync: `handleDeleted`, `handleMoved`, `handleCreated` all gain a folder branch

Each currently resolves only against `vault.getPageByPath()`. Each gains a **folder-path check first** (a deleted/moved/created path is a folder if it resolves via `vault.getFolderByPath()`, or — for `created` — if the corresponding filesystem entry is a directory rather than ending in `.md`), then dispatches to the folder-shaped handling instead of falling through to the page-shaped handling. The two paths never overlap (a path is either a page's `.md` file or a folder's directory, never both), so this is an `if/else` branch, not a new coordinator or a second queue.

- **`handleDeleted`**: folder branch calls `vault.removeFolder(folder.id)` directly — no disk write (the external deletion already happened), same asymmetry `handleDeleted`'s existing page branch already has (`vault.removePage`, no `fileSystem.deleteFile` call, since sync only reacts).
- **`handleMoved`**: folder branch calls `vault.moveFolder(folder.id, absoluteTo, resolvedParentId)` directly — same reasoning, the cascade Vault already implements handles every descendant.
- **`handleCreated`**: gains an early branch on `change.isDirectory` (new field, § "Resolved product decisions" #3) — when true, build a `Folder` via `FolderBuilder` (mirroring the existing page branch's use of `PageBuilder`) and call `vault.addFolder()`, instead of falling through to the `.md`-only page path.

No new `VaultSyncCoordinator` behavior — the existing per-path/per-page exclusive-queue mechanism already generalizes to folder paths with zero changes, since it keys on path/id, not on "page-ness."

### 7. What must never own this (per rule 5, mirrored from every prior ADR)

- **`MembershipSelector` (ADR-023) is not touched by this ADR** and must not gain folder-removal logic — it's a pure read-side classification layer over whatever `Vault` currently contains; once `Vault.removeFolder()` correctly removes a folder, `MembershipSelector`'s existing queries automatically stop returning it, with no code change on its side. This is the payoff of ADR-023 having been completed first, as scoped correctly.
- **The Persistence Gate decides *how* the delete/move happens, never *whether*.** Any future business rule ("don't allow deleting Daily Notes' root folder," "warn before deleting a non-empty folder") belongs in `FolderOperations`, per rule 5, exactly like `PageOperations`'s archive/restore validity checks.
- **Sync never originates a write for folders any more than it does for pages** — `handleDeleted`/`handleMoved`'s folder branches only mutate `Vault`, never touch `fileSystem`, matching the existing page branches' asymmetry exactly.

## Resolved product decisions

Raised as open questions during drafting, resolved before acceptance:

1. **App-initiated deletion of a non-empty folder requires a confirmation step.** Unlike `Page.delete()` (no confirmation, matching its existing no-undo behavior), `FolderOperations.delete()`'s UI entry point must confirm before enqueueing when the target folder has any descendant page or folder — the blast radius of a folder delete is unbounded and silent data loss at that scale is a materially different risk than deleting one page. This is a **UI-layer** decision only: the confirmation check (has this folder got descendants?) can be answered by the existing `VaultQuery`/`MembershipSelector` read surface before the user confirms; `FolderOperations.delete()` itself and the Gate's `runDeleteFolder` (§5) remain an unconditional cascade once called — the facade does not gain a "count descendants and refuse" precondition of its own, consistent with rule 5 (a facade doesn't duplicate a check the UI has already resolved by the time it calls in). Implementation note: the confirmation dialog's descendant count comes from a new, narrow read added alongside `FolderOperations.delete()` — not a new business rule, just a `VaultQuery`-shaped structural count (e.g., every descendant folder/page under a given folder id), reusing the same descendant-collection logic `Vault.removeFolder()`/`Vault.moveFolder()` already have internally. If that logic needs to be exposed for the UI count without duplicating it, a small `VaultQuery.countDescendants(folderId)` (or equivalent) is the right shape — decided at implementation time, not re-litigated here.

2. **Open-session cleanup on cascade delete matches existing (not new) behavior for each trigger.** Confirmed by re-reading `VaultSyncService.handleDeleted()`'s existing page branch: it does **not** close any `DocumentSession` today — `vault.removePage(page.id)` only, no `documentRegistry` interaction. The folder cascade's sync-triggered path (§6) matches this exactly — no new session-cleanup behavior is introduced for the external-deletion case, because none exists for a single external page deletion today either; inventing one for folders specifically would be an inconsistency, not a fix. The **app-initiated** path is different and already has a precedent to mirror: `PageOperations.delete()` closes the session before enqueueing. `FolderOperations.delete()` therefore closes every open descendant session (via `DocumentRegistry`) before enqueueing the `'delete-folder'` operation, the same ordering guarantee `PageOperations.delete()` already provides for one page, extended to however many descendants are open.

3. **`VaultFileChange`'s `created` variant gains an `isDirectory: boolean` field**, set by the Rust watcher (`vault_watcher.rs`) at the point of classification — `notify`'s event already carries this information (`std::fs::metadata(path).is_dir()` or equivalent, resolved once in Rust rather than probed redundantly on the TS side per event). This is a Platform-contract change (`VaultFileChange`'s public shape, defined in both `vault_watcher.rs` and the TS-side `VaultFileSystemWatcher` types) but a minimal, additive one — every existing consumer of `created` events that doesn't care about directories is unaffected. `VaultSyncService.handleCreated()` branches on this field directly instead of probing the filesystem at handle-time, avoiding an extra read on every single created-file event (including the common page-creation case).

## Amendment (implementation sequencing): defer `move` until the Folder Picker UI exists

Raised before implementation began: the frontend is under active redesign and does not yet have a Folder Picker dialog, a Move modal, destination-selection UX, or destination-validation UX. Implementing `FolderOperations.move()`/the app-initiated move write path now would have no UI that could exercise it. This is an **implementation-sequencing decision, not an architectural one** — §4's original design (one unified `'move-folder'` Gate kind for both move and rename, since `Vault.moveFolder()` is already one method for both) remains the target end state and is not being replaced. This amendment records how that target state is reached in two steps instead of one, without the interim step becoming a second, permanent kind of fragmentation.

**Deferred, not implemented in this phase:** `FolderOperations.move()`, the unified `'move-folder'` `PersistenceOperation` kind as originally specified in §4/§5, the Folder Picker dialog, destination-selection UX, destination-validation UX, and any other frontend move workflow.

**Implemented now, as an explicitly interim, narrower kind:** `FolderOperations.rename(folderId: string, name: string): Promise<void>`, backed by a new `'rename-folder'` `PersistenceOperation` kind — `{ readonly kind: 'rename-folder'; readonly name: string }` — scoped to a same-parent path change only (it never reparents; there is no `destinationFolderId` in its shape at all, so it cannot express a move even by caller error). `runRenameFolder` resolves a collision-free destination path under the folder's *current* `parentId` (a new `FolderPathResolver.resolveRenamePath` method, reusing `resolveCollisionFreeName` exactly like `createFolderPath` already does), then calls `fileSystem.moveFile()` and `vault.moveFolder(folderId, newPath, currentParentId)` — the same already-correct, already-cascading Vault primitive §5 always intended to reuse. Nothing about `Vault.moveFolder()`, its cascade, or its notification shape changes; only the Gate's operation-kind vocabulary is temporarily narrower than §4's target.

**This is a time-boxed interim, not a second permanent write path.** When `FolderOperations.move()` ships (Folder Picker UI landing), `'rename-folder'` must be retired and merged into the unified `'move-folder'` kind exactly as §4 originally specified, with `FolderOperations.rename()` switching to call the unified kind (passing the folder's existing `parentId` as `destinationFolderId`). This retirement is required cleanup at that time, not optional — leaving both kinds live afterward would be exactly the "two Gate kinds for one Vault operation" fragmentation Alternative A below already rejects. Tracked here so it isn't forgotten once the picker UI exists.

**External rename and external move are not deferred, and cannot be separated.** `VaultSyncService`'s folder-`handleMoved` branch (§6) calls `vault.moveFolder()` directly — Sync never goes through the Persistence Gate or its `PersistenceOperation` vocabulary at all (confirmed: existing page `handleMoved` already calls `vault.updatePagePath()` directly, no Gate involvement), so the `'move-folder'` deferral above does not restrict it. More fundamentally, the filesystem watcher cannot distinguish an external rename from an external move — both a renamed and a reparented directory arrive as exactly one `moved` event (`{fromPath, toPath}`, confirmed in this ADR's Phase 1 review: `vault_watcher.rs` has no `is_dir` branching and no rename/move distinction of any kind), and `Vault.moveFolder()` itself doesn't care which one occurred. Implementing "external folder rename synchronization" therefore *is* implementing "external folder move synchronization" — there is one code path, not two, and it ships in this phase. This is not part of the deferred *workflow* (the in-app Folder Picker and its Gate-level write) — it is passive reconciliation of a fact that already happened on disk, exactly parallel to how external page moves already reconcile today with no in-app "Move" UI for pages existing either.

**Folder archive is confirmed out of scope for this ADR, not merely deferred.** `folderTopBarMenu.config.ts`'s existing comment already states this independently of ADR-024: *"'archive' and 'move-to' are deliberately absent: FolderOperations has no archive concept in the frozen spec at all (a permanent impossibility, not a deferred one)."* `Folder.metadata` does structurally carry `status`/`archivedAt`/`originalPath`/`originalParentId` fields (mirroring `PageMetadata`'s shape), but no business rule, facade method, or Gate operation kind exists anywhere for using them, and none is introduced here. If folder archiving becomes a real product requirement, it needs its own ADR — this one does not silently imply it.

## Amendment (delete invariant correction): physical subtree deletion replaces tracked-descendant enumeration

§5 step 4's original justification for needing no recursive-delete Platform capability was: *"by construction, by the time an ancestor directory is deleted, every path still inside it has already been removed"* — i.e., the bottom-up cascade over `Vault.getDescendantFoldersAndPages()` was assumed to leave each directory physically empty before its own non-recursive `deleteFile()` call.

**This premise was empirically false.** `Vault.getDescendantFoldersAndPages()` only enumerates Vault-*tracked* pages and folders. Physical directory contents are not guaranteed to equal that set: OS artifacts (`.DS_Store`, editor swap files), files dropped in by external tools, and — notably — `Assets/`'s own image files (`Assets` is ordinary, unreserved, user-visible vault content, populated by a documented non-Gate write path in `importAsset.ts`) can all be physically present without ever becoming a tracked `Page`. Any folder containing such content threw `ENOTEMPTY` (os error 66) on delete, with no rollback, leaving the folder's `.folder.md` deleted but its directory and Vault record still present — an inconsistent, silently-corrupted state, not just a failed no-op.

**Corrected invariant:** permanently deleting a folder removes its entire physical subtree — tracked or not — via one recursive `VaultFileSystem.deleteFile(folder.path, { recursive: true })` call, strictly scoped to the folder's own path, followed by `Vault.removeFolder()`'s existing full in-memory cascade (unchanged — it already reconciles every descendant `Page`/`Folder` record independent of disk state). `PagePersistenceCoordinator.runDeleteFolder()` no longer enumerates descendants for the disk operation at all; `getDescendantFoldersAndPages()` remains in use elsewhere (`FolderOperations.delete()`'s pre-enqueue session cleanup, `Vault.removeFolder()`'s own internal cascade) for its original, still-valid purposes.

**This directly revisits Alternative B below**, previously rejected. That rejection was conditioned on the bottom-up and recursive approaches being "equally correct" — a premise this bug disproves outright, not merely a preference to reconsider. Its two stated concerns are addressed, not overridden: (1) the Platform-interface-minimalism concern is satisfied by extending the *existing* `deleteFile` primitive with an additive `{ recursive?: boolean }` option rather than introducing a new `deleteDirectory` method — no new abstraction, no new write path, rule 1/4 unaffected; (2) the crash-atomicity concern (a crash mid-cascade leaving a partial deletion) applies equally to the old per-descendant loop, which was never atomic either — a crash between two `deleteFile()` calls in the old cascade left exactly the same kind of partial state a crash mid-recursive-delete would. Recursive deletion does not trade away an atomicity guarantee the bottom-up cascade actually provided; it simply also closes the untracked-content gap the bottom-up cascade never covered.

§5 step 4's original text above is left as the historical record of the initial (incorrect) design; this amendment is the current authority for the `delete-folder` operation kind's behavior.

## Alternatives Considered

**A — Two separate Gate kinds, `'rename-folder'` and `'move-folder'`.** Rejected: `Vault.moveFolder()` is already one method for both; splitting the Gate kind in two when the Vault-level operation is already unified would be introducing fragmentation the architecture doesn't have today, purely to mirror `PageOperations`'s current split between `move()` (Gate-backed) and `rename()` (not yet implemented at all, per the frozen spec's own §6 note) — a page-side gap this ADR should not import into the folder side just for surface symmetry.

**B — Extend `VaultFileSystem` with a recursive-delete method (`deleteDirectory`).** Considered as the more "obviously correct" fix for the non-empty-directory deletion problem. Rejected in favor of the Gate-level bottom-up cascade (§5) because it avoids a Platform interface change entirely — rule 4's enforcement mechanism ("no subsystem outside Platform touches disk directly") isn't at risk either way, but a smaller, more conservative change is preferred when both are equally correct, per the smallest-correct-change principle. If a future need arises for genuinely atomic directory deletion (a case the bottom-up approach can't provide — a crash mid-cascade could leave a partial deletion), that's a reason to revisit this specific choice later, not now.

**C — Fold folder lifecycle into `PageOperations`/the existing page-shaped Gate kinds, treating a folder as "a page-like thing with children."** Rejected outright: `Folder` and `Page` are already modeled as distinct aggregates throughout the architecture (separate `Vault` maps, separate builders, separate `VaultChangeEvent` variants) — this ADR extends that existing separation, it doesn't blur it.

## Non-Goals

- **Does not implement `Page.rename()`.** Still not implemented, per the frozen spec's own note (`docs/architecture/frozen-specification.md` §6) — unrelated to this ADR, not touched.
- **Does not add folder-level undo, trash, or soft-delete.** Matches `Page.delete()`'s existing hard-delete-only behavior, per `docs/architecture/durability-contract.md`'s explicit current scope. *(Clarified by [ADR-072](./072-delete-permanently-moves-the-item-to-the-macos-trash.md): a permanent delete now moves the folder to the macOS Trash. That is the operating system's Trash, not an app-owned trash, soft-delete or undo, so this statement about Clutter's own scope stands.)*
- **Does not change `MembershipSelector`'s contract** (§7).
- **Does not implement the confirmation dialog's UI itself** — only names that one must exist for a non-empty folder (§ "Resolved product decisions" #1); the dialog's copy/component is implementation work, not an architectural decision.

## Consequences

- `Folder` becomes a true first-class aggregate with the same lifecycle shape `Page` has: create, delete, move, rename, all through exactly one facade (`FolderOperations`) and one Gate.
- External folder deletion, rename, move, and creation all reconcile incrementally — no restart required, closing the gap the original audit's Issue 2 identified (generalized from "sync doesn't handle folder deletion" to "sync now has full folder lifecycle parity with pages").
- `docs/archive/legacy/architecture-target.md`'s Ownership Diagram and Capability Map both gain rows for folder delete/move/rename, mirroring the existing page rows.
- No existing frozen contract changes shape except the two additive extensions named above (`VaultChangeEvent`'s new variant, `PersistenceOperation`'s two new kinds) — `Vault.moveFolder()`, `LocalFileSystem.moveFile()`, `FolderBuilder`, and `MembershipSelector` are all reused exactly as they already exist.

## Why This Approach Is Preferred

It completes `Folder`'s lifecycle by extending exactly the same shape `Page`'s lifecycle already uses — one facade, one Gate, symmetric Sync handling — reusing two already-correct primitives (`Vault.moveFolder()`'s cascade, `LocalFileSystem.moveFile()`'s directory-safety) rather than rebuilding either, and introducing only the two pieces that were genuinely absent (`Vault.removeFolder()`, the Gate's delete/move-folder operation kinds). It names its open product decisions explicitly instead of resolving them by implementation-time judgment call, the same discipline ADR-020 and ADR-022 both followed for their own deferred questions.

**ADR-083 amendment (owner-approved 2026-11-29):** supersedes resolved decision #2's app-initiated early session disposal. Hold the admitted affected edit identities during the physical deletion; close descendant sessions/cancel timers only after successful Trash and Vault removal. Preserve surviving sessions on refusal or failure. The external Sync trigger is unchanged. See ADR-083 structural edit protection amendment.
