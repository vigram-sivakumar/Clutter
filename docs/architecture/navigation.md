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

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [8. Navigation / Intent Router](frozen-specification.md#8-navigation--intent-router)
