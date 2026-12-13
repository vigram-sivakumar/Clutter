# ADR-078: The Tasks page uses four action-oriented tabs

**Status:** Accepted (product decision, Vigram, 2026-11-20). Amends [ADR-051](./051-tasks-page-tabs-select-the-dataset.md), supersedes the standalone Overdue tab in [ADR-068](./068-tasks-page-gets-an-overdue-tab.md), and retains the completed-task rules in [ADR-077](./077-completed-tasks-have-a-dedicated-view.md).

## Context

The Tasks page's six tabs (All tasks, Today, Overdue, Upcoming, Unplanned and Completed) create unnecessary navigation. All tasks is a broad catch-all, while Overdue is better treated as work that already needs attention today. The four remaining tabs provide clearer action-oriented destinations without losing task visibility.

## Decision

1. **Tab order:** Today, Upcoming, Unplanned, Completed.
2. **Today:** Include all active tasks with a valid due date on or before the current local calendar day. This combines overdue and due-today tasks. Keep overdue tasks visually distinguishable using the existing overdue due-date treatment; when grouped by due date, retain the overdue group marker.
3. **Upcoming:** Include active tasks with a valid due date after today. Do not include overdue or undated tasks.
4. **Unplanned:** Include active tasks without a valid explicit due date.
5. **Completed:** Include every completed task, regardless of due date or source note.
6. **Default and legacy selection:** A first launch opens Today. Persisted values of `all` or `overdue` (and any other unrecognised value) resolve to Today. The selected tab continues to persist in `.clutter/workspace.json`.
7. **Sidebar:** Its existing Today, Overdue, Upcoming and Unplanned sections remain unchanged. This decision changes only the Tasks page tab strip and its selected datasets.
8. **References and Inbox:** The References ordering and the separate Inbox collection's legacy completion preferences remain unchanged.

## Consequences

- The Tasks page has four tabs and no separate All tasks or Overdue tab.
- No task is hidden by the consolidation: overdue tasks appear in Today, future-dated tasks in Upcoming, undated active tasks in Unplanned, and completed tasks in Completed.
- Existing internal view identifiers and navigation identities remain intact; this is a presentation and dataset-membership change, not a workspace migration.

## Amendment: date-group order (2026-11-29)

Owner approved Today’s due-date groups to default to newest first (today before overdue days, most recent overdue first); Upcoming defaults to oldest first (nearest scheduled date first). An explicit Due date sort controls group order in either view. Name and Source order rows within groups; Unplanned remains undated. Completed defaults to due-date grouping oldest first and additionally offers Completed date newest first (ADR-076/077 amendments). No date is always last. Sidebar ordering and all tab memberships are unchanged.

## Amendment: Unplanned sidebar visibility (2026-12-02)

Owner approved making the existing Unplanned sidebar section visible whenever it contains active tasks without a valid explicit due date. All four sidebar groups are available by default. Ignore legacy `unscheduled` hidden-group entries in AppLayout and never hide Unplanned in the renderer; do not rewrite persisted workspace data. Retain legacy Overdue/Upcoming overrides pending a separate preference review. Today remains always visible; Unplanned remains independently collapsible and uses the existing item limit and Show more behaviour. Empty Unplanned and completed tasks remain absent. No new setting, navigation identity, task classifier, state owner, or mutation path. Task page tabs, collection sorting/grouping, source provenance, and Today/Overdue indicator are unchanged.

Post-migration UI/Features (frozen spec §12; architecture rules 6, 7, 13, 14; workflow §7). Impact: default and persisted visibility resolution (positive: Unplanned available in fresh and legacy-hidden Spaces; negative: retain other legacy overrides); sidebar presentation (positive: existing active undated rows, collapse and cap; negative: completed and empty section absent, no due-task indicator for undated tasks). Updated default/renderer tests and real AppLayout sidebar integration coverage; existing grouping, collapse, limit, persistence and indicator tests retained. Source-reviewed candidate on testing/css-refinements atop `3969d948f4231d7cd0ecf9e24163f0bad6f1599a`; build, targeted tests, native acceptance and full regression gate outstanding. No release.

## Amendment: drag an active sidebar task to Today (2026-12-02)

Owner approved rescheduling only: drag an active Overdue, Upcoming or Unplanned task onto the visible Today section (including its empty state). Append today's local `@YYYY-MM-DD` to an undated task or replace the existing due-date token through the existing date mutation. Preserve legacy syntax, existing due time if present, original task source, completion state and date/time/title sorting. Today tasks need no drag operation; no other section accepts a drop. No manual order, new storage, task creation, note relocation, new date grammar or collection-page drag. Cancelled, invalid and interrupted drags must not mutate or activate a task. Preserve ordinary row click, keyboard, checkbox and menu actions. Reuse the shared pointer-drag lifecycle, selection/click guard, snapshot ghost, drop feedback and auto-scroll. The Tasks panel owns only its payload and destination policy; no folder movement/reorder or shared drag CSS change.

Post-migration UI/Features (frozen spec §12; rules 1–7, 12–14; ADR-031, ADR-044, ADR-081 and workflow §7). Verified source baseline `70f41bdde3d2cba7a4222803b3dc06c12c2f5a81`: 18,610/18,610 tests, 982 files, 9/9 policy tests. Behavioural impact matrix recorded before editing:

| Contract / owner | Approved delta and preservation | Positive / negative assertions | Evidence |
| --- | --- | --- | --- |
| ADR-044 explicit dates; TaskOperations.setDate via createTaskActions | Append/replace only the due-date token under existing mutation semantics; retain time and legacy form; no relocation, completion change or manual order | Real sidebar drag of undated, past, future, legacy, timed and invalid dates; exact body and path; Today membership | Source audit; candidate unexecuted |
| ADR-031 / ADR-081 PageOperations.mutateBody and SourcedTask provenance | Pass original sourced occurrence; preserve dirty content and exact duplicate identity; no blind offsets or direct writes | Real AppLayout closed/open source, duplicate selection, stale replacement refusal; existing provenance tests retained | Source audit; regression pending |
| Shared pointer drag and visuals | Only new task payload/Today destination, reuse threshold, ghost, suppression, scrolling and cancellation | Valid feedback, invalid drop, Escape, pointer cancel, blur, no-op Today, ordinary click and checkbox guard; existing notes/shared drag tests retained | Source review; actual native pointer and scrolling checks pending |
| ADR-078 sidebar datasets/order | Regroup through existing live projection, empty Today valid, existing caps and section expansion retained | Today membership, due indicator, completed absence, existing grouping/cap/visibility tests intact | Full build, regression, policy and native acceptance pending |

No application/domain API, filesystem, persistence, source grammar, editor history, task collection or ordering architecture changes. On release use the last shown target, revalidate its visibility and source attachment, and dispatch the existing changeDueDate action. A disconnected drag source cannot commit. Native drag and focus require real WebKit acceptance; source review is not executed test evidence. Isolated testing branch only; no release.


### Regression investigation (2026-12-02)

Owner's full-run log after the shared opacity refinement: 18,621 passed / 18,627, six failures in Sidebar.test.tsx, all at the active-page assertion after exact durable Markdown and source-path assertions succeeded. 981/982 files, 238.52s. Test fixture closed the only page and left Workspace.activeView null; Application's existing Vault reconciliation subscriber calls openFallbackPage whenever a Vault event leaves no active view, so a successful closed-note write opens today's Daily Note. This is the ADR-025 startup/fallback contract, not a new task navigation requirement. Keep it and the shared release-click guard unchanged. Establish a real Workspace view after closing the source, verify the whole activeView remains equal, assert no PageOperations.open call and no source DocumentSession, retain exact body/path, Today membership and cleanup assertions. Cancel/invalid tests also assert the full active view. Only test setup/assertions and this record change; no production changes, skipped tests or weakened navigation assertions. Targeted and full regression, policy checks and final native acceptance outstanding; do not promote until verified.

## Amendment: destination label (2026-12-13)

Owner approved renaming the visible All tasks destination to Tasks across sidebar shortcut, breadcrumb/top bar and page title. The existing system presentation registry owns the label; preserve `tasks-all`, `all-tasks`, `view:tasks`, navigation/history/session identity, icon, Inbox label, four tabs and all membership and persistence behaviour. No migration or new presentation owner. Source-reviewed candidate; automated and native visual verification pending.

## Amendment: Tasks sidebar count (2026-12-13)

Owner approved a small CountBadge on the Tasks shortcut showing all incomplete occurrences from the existing effective task projection and tasksForView('tasks-all'). Include Inbox and all date groups, independent of grouping, hidden sections, item limits and selected tab; retain existing source eligibility (no archived/template tasks). Reuse Notes sidebar hover/keyboard-focus reveal, opacity transition, trailing slot, zero suppression and 99+ cap. No count state, new CSS, new badge component or task membership changes. The sidebar tab dot and native Dock badge continue to represent due-today/overdue tasks only. Source-reviewed candidate; execution and native verification pending.
