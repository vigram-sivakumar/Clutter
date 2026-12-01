# Navigation and intent routing

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

NavigationRouter resolves and dispatches view intents and replays history via existing application facades and Workspace. Navigation is not a persistence trigger; resolve-or-draft opens existing content or a temporary draft. Workspace owns navigation state, not page identity or domain mutation policy. See [spaces and workspace](spaces-and-workspace.md) and [application](application.md).

## Reconciliation before cutover

[NavigationRouter](../../apps/app/src/core/application/navigation/NavigationRouter.ts) exposes back/forward, restore and current collection/tag intents. The old task-view intent catalogue must be reconciled with ADR-050/051/074/077/078 and actual public methods; current Tasks tabs are not all independent navigation intents. Preserve fallback, history replay without recursive recording, stale-entry handling and reserved-view eligibility. Keep Rule 9 and existing intent/facade boundaries; review unconditional forwards rather than introducing new APIs.

## Current public intents and replay rules

[NavigationRouter.ts](../../apps/app/src/core/application/navigation/NavigationRouter.ts) exposes void back(), forward(), openArchive(), openInbox(), openTemplates(), openAssets(), openWorkspace(), openFavorites(), openTaskInbox(), openAllTasks(), openTasksUnplanned(), openTag(name). restore(view: ActiveView) returns Promise<boolean>. No openSomedayTasks, openCompletedTasks, openAllTags or openAllNotes method in the pinned source.

The actual filtered-view union in [Workspace.ts](../../apps/app/src/core/workspace/Workspace.ts) is workspace, favorites, tasks-all, tasks-inbox, tasks-unscheduled, assets, tag (tagName payload). These are route identities, not the Tasks tab datasets Today/Upcoming/Unplanned/Completed. The old independent task navigation methods below are historical. Workspace and Favorites are query views without synthetic folder IDs. Assets is a filtered view; the actual membership is local Assets-zone library (ADR-079), not the older broad-catalog description in NavigationRouter's comment.

Archive/Inbox/Templates go through ensureReservedFolder then FolderOperations.open: these navigation intents may materialize required reserved folders, but they do not create knowledge content or directly write files. Task Inbox is its own filtered-view intent. Page and folder open remain existing facade actions; the router must not wrap every single call without actual intent policy.

History replay loops over stale entries, discards absent page/folder targets, retains existing archived/renamed identities and live drafts, then pops for replay and reopens via normal facade with recordHistory false (filtered view via Workspace). It does not invoke fallback merely because stack is exhausted. An emptied tag history view can reopen as empty. Startup restore is stricter: persisted page or folder must exist, draft never qualifies, tag must still be in durable catalogue. False means caller chooses fallback; no history push or fallback inside restore. The application owns active-view loss policy. The exact history error and draft abandonment matrix still needs consumer/test reconciliation.

## Existing specification extraction

The following preserves the original section of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

## 8. Navigation / Intent Router

### Responsibilities
Translate named, view-level user intents into `Workspace` state changes and/or `VaultQuery` reads, for intents that don't correspond to a single `PageOperations`/`FolderOperations` call.

### Public API

```ts
+ class NavigationRouter {
    openArchive(): void;
    openInbox(): void;
    openTemplates(): void;
    openFavorites(): void;
    openAllNotes(): void;
    openAllTasks(): void;
    openSomedayTasks(): void;
    openCompletedTasks(): void;
    openAllTags(): void;
    back(): void;
    forward(): void;
  }
```

Note what is **absent** compared to the former `NavigationService`: `openNote`, `openDailyNote`, `createNote`, `createTask`, `createTag` are not router methods. Page creation/opening belongs to `PageOperations`; task and tag creation use their existing feature dialogs and owning operations, not navigation. ADR-012's deferred stub removal is now complete.

`back()`/`forward()` ([ADR-027](../adr/027-navigation-history.md)): walk `Workspace`'s navigation-history stacks one step, skipping any entry whose target no longer exists in the `Vault`, and reactivate the first valid one through `PageOperations.open()`/`FolderOperations.open()`/`Workspace.openFilteredView()` — each called with `{ recordHistory: false }` so the replay is never itself recorded. A no-op when the relevant stack is empty. Neither method is a bare forward (each combines a `Workspace` stack read, a `Vault` existence check, and a facade call), so their presence here does not reopen the "no unconditional forwards" finding that removed `openNote`/`openDailyNote`/`openFolder` in Phase 4.

### Internal collaborators
`Vault`/`VaultQuery` (read-only, for filtered views), `Workspace` (state changes and history-stack reads), `PageOperations` (reactivating a page history entry — added by ADR-027; the class lost this dependency in Phase 4 for the unrelated reason above and regains it here for a genuinely non-forwarding use).

### Lifecycle
Constructed once at the Composition Root. Stateless beyond its collaborators.

### Invariants
- No method body here is ever a bare forward to a single `PageOperations`/`FolderOperations` call — if it becomes one after a refactor, the method is deleted and callers redirected (enforced by code review, not tooling).
- Never calls the Persistence Gate directly — if an intent needs to mutate a page/folder, it delegates to `PageOperations`/`FolderOperations`, it doesn't reimplement the mutation.
- `back()`/`forward()` ([ADR-027](../adr/027-navigation-history.md)): a stale history entry is skipped via a plain `Vault.getPage()`/`getFolder()` existence read, never via a caught exception, and never by invoking `Application`'s delete-time fallback policy (ADR-025) — traversal and fallback are separate concerns. Committing a replayed entry always passes `recordHistory: false`; there is no code path by which `back()`/`forward()` cause a stack push.

### Concurrency model
None needed — pure read/navigate operations, no writes.

### Ownership
Owns cross-cutting/view-level navigation intent. Must never own an aggregate's lifecycle logic.

### Extension points
A new "view" (e.g., "open recently edited") is a new method here backed by a new `VaultQuery` method — no new subsystem.

### Testing strategy
Each method tested against a fixture `Vault` for correct `Workspace` state after the call.

### Example
```ts
router.openAllTasks(); // workspace.activeView = 'all-tasks'; UI reads vault.tasks() filtered accordingly
```

