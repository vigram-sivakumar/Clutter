# Spaces and Workspace

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

A Space is the selected filesystem root and application-level lifecycle context. Workspace owns live navigation/view and UI session state, never domain files. WorkspaceSessionStore persists the approved snapshot of its runtime owners rather than owning their live state. Space registry and switching are distinct from per-Space state. See [navigation](navigation.md) and [composition root](composition-root.md).

## Reconciliation before cutover

[Workspace](../../apps/app/src/core/workspace/Workspace.ts) exposes view history, expansion and sidebar state; [WorkspaceSessionStore](../../apps/app/src/core/application/workspace/WorkspaceSessionStore.ts) declares `notes`, `daily-notes`, `tasks`, `tags` as current tabs and `search` as legacy. Search is a launcher, not a persisted normal tab. [Space registry](../../apps/app/src/app/spaces/spaceRegistry.ts) still uses localStorage; ADR-073's proposed Rust coordination and multi-window design are not current implementation and must not be presented as accepted. Reconcile exact restore/default/invalid-state behaviour, fold/References ownership, Space rename/root-loss/write admission and stored preferences with ADR-006/021/033/035/052/056/060/064/073 and the accepted Phase 1/7/8–10 records.

## Runtime state and persisted snapshot

[Workspace.ts](../../apps/app/src/core/workspace/Workspace.ts) exposes ActiveView as page id, folder id or filtered-view payload, mutually exclusive with null when no active view. openPage/openFolder/openFilteredView take history options. activePageId and activeFolderId are derived; openPages tracks page IDs only. History equality is structural, including tagName. peekBack/peekForward inspect, discardBackEntry/discardForwardEntry discard invalid entries, popBackForReplay/popForwardForReplay transfer the recordable current view without a new push. Closing active page falls back to last open page or null, closing active folder to null; neither invents history or a domain fallback. subscribe/refresh expose settled state. Expanded folders, collapsed sections and sidebar visibility/tab setters belong here, not Vault. Folders start collapsed, and layout/presentation preferences have their existing separate owners.

[WorkspaceSessionStore.ts](../../apps/app/src/core/application/workspace/WorkspaceSessionStore.ts) owns version 1 workspaceSession sibling key in .clutter/workspace.json, not live navigation. Snapshot fields: optional activeSidebarTab, activeView nullable, optional sidebarVisible, collapsedSections, expandedFolderIds, optional dailyNotesEarlierExpanded/dailyNotesUpcomingExpanded. Load tolerates missing/corrupt/unsupported version, validates each field independently; undefined optional fields defer to runtime defaults. Current tabs notes, daily-notes, tasks, tags; legacy search maps to Notes, unrecognized values ignored. The exact allowed FilteredViewKind record is exhaustive over the seven current kinds (see [navigation](navigation.md)).

Lifecycle is load -> seed chrome/expansion through existing owner setters (only eligible existing folders) -> restore/fallback through Application and NavigationRouter -> attach subscribers -> debounced persistence (400 ms) -> flush -> dispose. isPersistableView excludes unpersisted drafts; no draft resurrection or persisted open-tabs/history list. Same serialized snapshot skips redundant write. Workspace-state merge queue owns the infrastructure file's sibling-key serialization, not the Gate's domain mutation path. Distinguish app preference (startup content), Workspace session, persisted collection/task presentation and per-Space profile. Multi-window proposal ADR-073 remains a proposal, not current native coordination.

Source inspected for Workspace and WorkspaceSessionStore; actual Space registry/rename/root loss, fold/Reference storage, snapshot invalid-field cases and native/test coverage still need full reconciliation.

## Existing specification extraction

The following preserves the original section of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

## 10. Workspace

### Responsibilities
Own transient navigation UI state: active page/folder, open pages, expanded folders.

### Public API

```ts
+ class Workspace {
    openPage(pageId: string, options?: { recordHistory?: boolean }): void;
    openFolder(folderId: string, options?: { recordHistory?: boolean }): void;
    openFilteredView(view: FilteredView, options?: { recordHistory?: boolean }): void;
    closePage(pageId: string): void;
    toggleFolderExpanded(folderId: string): void;
    isPageOpen(pageId: string): boolean;
    isFolderExpanded(folderId: string): boolean;
    get activePageId(): string | undefined;
    get activeFolderId(): string | undefined;
    subscribe(listener: () => void): Unsubscribe;
    refresh(): void;

    // Navigation history (ADR-027) — mechanical stack bookkeeping only;
    // NavigationRouter.back()/forward() own the traversal policy.
    get canNavigateBack(): boolean;
    get canNavigateForward(): boolean;
    peekBack(): ActiveView | undefined;
    peekForward(): ActiveView | undefined;
    discardBackEntry(): void;
    discardForwardEntry(): void;
    popBackForReplay(): void;
    popForwardForReplay(): void;
  }
```

### Internal collaborators
None — this is already a minimal, self-contained subsystem (unchanged from today). This remains true after [ADR-027](../adr/027-navigation-history.md): navigation history is stored as `ActiveView` snapshots (already a `Workspace`-owned type) and validated only mechanically (stack push/pop/peek), never by checking `Vault` existence — that check, which would require a real dependency, is deliberately kept in `NavigationRouter` instead.

### Lifecycle
Constructed once at the Composition Root, lives for the app session. `Workspace` itself is in-memory only and has no filesystem or storage dependency — it never reads or writes persisted state. Per [ADR-035](../adr/035-persist-workspace-session-state.md), a defined subset of its session state (active sidebar tab, active view, sidebar visibility, section/folder collapse) is persisted across restarts by a separate owner, `WorkspaceSessionStore`, through the `workspaceSession` key of `.clutter/workspace.json`: the store seeds `Workspace` through its public setters at boot, and subscribes to it only after startup restoration completes. The same snapshot also carries Daily Notes sidebar Earlier/Upcoming expansion, whose runtime owner is `DailyNotesSidebarState`, not `Workspace` — a persistence requirement never by itself makes `Workspace` the owner of unrelated UI state. Open tabs and navigation history remain session-only. Editor fold state is persisted separately again, by [ADR-033](../adr/033-fold-state-persistence.md)'s `FoldStateStore`, also outside `Workspace` (fold state is editor content state, not navigation state). Per-note References display preferences (visibility and expansion) are likewise persisted outside `Workspace`, by [ADR-052](../adr/052-references-display-preferences.md)'s `ReferencesDisplayStore`, through the `referencesDisplay` key of `.clutter/workspace.json` — best-effort, outside the Persistence Gate and outside the durability stages.

### Invariants
- Exactly one of `activePageId`/`activeFolderId` is set at a time (opening a page clears the active folder and vice versa).
- `Workspace` is the only mutator of `activeView`, through exactly five call sites, all private to `Workspace.ts`: `openPage()`, `openFolder()`, `openFilteredView()`, `closePage()`, `closeFolder()` ([ADR-027](../adr/027-navigation-history.md)). No other file assigns `activeView` by any path.
- History recording and replay are mutually exclusive: `options.recordHistory === false` never triggers a stack push or a `forwardStack` clear; the default (`true`, or the option omitted) always does, subject to two guards — there must be a current `activeView` to remember (none at boot or right after everything closes), and the new target must differ from the one already active ([ADR-027](../adr/027-navigation-history.md)).
- A recorded navigation (the default `recordHistory: true` path) always clears `forwardStack` — browser-style branching: navigating anywhere new after `back()` permanently discards the redo path.
- `closePage()`/`closeFolder()` never touch the history stacks — restoring the last-open tab, or clearing to `null`, is tab lifecycle (ADR-025's Responsibilities split), not a recorded navigation.

### Concurrency model
Synchronous, single-threaded — no async operations, no races possible.

### Ownership
Owns navigation UI state. Must never own persisted product data or write logic.

`refresh()` is a general-purpose "external state changed, re-evaluate" notification, distinct from every other method here — it fires `notify()` without Workspace itself mutating any owned field. Per ADR-006's amendment, it may be called only when both hold: (1) the changed state has no other observable owner reachable from the UI (persisted-page state notifies through `Vault`; editor content notifies through `DocumentSession` — `refresh()` is never a substitute for wiring to an owner that already exists), and (2) the change concerns a target Workspace already tracks (the active page/folder, or another currently open page) — not a domain event unrelated to what Workspace tracks. `refresh()` must never become a default "make the UI update" convenience.

### Extension points
Workspace session persistence exists as of [ADR-035](../adr/035-persist-workspace-session-state.md) (`WorkspaceSessionStore`, a sibling store observing `Workspace` — never I/O inside `Workspace`). Persisting further `Workspace`-owned state (e.g. open tabs, navigation history) extends `WorkspaceSessionStore`'s versioned `workspaceSession` shape, decided deliberately when it becomes a product requirement; don't half-build it speculatively. `.clutter/workspace.json` (the file this extension point originally named) is no longer entirely dead: [ADR-033](../adr/033-fold-state-persistence.md)'s `FoldStateStore` is its first real reader/writer, scoped narrowly to fold state and deliberately not generalized into a `WorkspaceSnapshot` covering every field above — see that ADR for why, and for the shape a future extension here should follow (a sibling top-level key or a sibling store, not a rewrite of `FoldStateStore`). [ADR-052](../adr/052-references-display-preferences.md) is the second use of that extension point (a sibling store, `ReferencesDisplayStore`).

### Testing strategy
Unit tests for the mutual-exclusivity invariant and subscriber notification.

### Example
```ts
workspace.openPage(pageId);
useWorkspace(workspace).activePageId; // pageId
```

