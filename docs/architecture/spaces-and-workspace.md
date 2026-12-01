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

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [10. Workspace](frozen-specification.md#10-workspace)
