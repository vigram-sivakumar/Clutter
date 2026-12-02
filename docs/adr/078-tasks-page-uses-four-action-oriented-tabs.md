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
