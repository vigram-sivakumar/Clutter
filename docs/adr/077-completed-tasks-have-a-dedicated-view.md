# ADR-077: Completed tasks are separated from active task views

**Status:** Accepted (product decision, Vigram, 2026-11-20). Amends [ADR-046](./046-task-views-are-datasets-of-one-task-collection.md), [ADR-051](./051-tasks-page-tabs-select-the-dataset.md) and [ADR-068](./068-tasks-page-gets-an-overdue-tab.md). The tab structure is further amended by [ADR-078](./078-tasks-page-uses-four-action-oriented-tabs.md).

## Context

The Tasks page now has a dedicated Completed tab. Keeping completed tasks visible in active task lists and exposing Show completed / Auto-sort completed preferences creates two competing ways to find completed work. The sidebar is an action-oriented surface and should contain only tasks that still need attention.

The page References section has its own ordering rule: open dated tasks, open undated tasks, then completed tasks, with completed tasks ordered by completion date newest first. That ordering is independent of task collection and sidebar preferences.

## Decision

1. **Tab order at the time:** All tasks, Today, Overdue, Upcoming, Unplanned, Completed. Completed was the final tab; ADR-078 subsequently replaces this with four tabs.
2. **Active task datasets:** All tasks, Today, Overdue, Upcoming and Unplanned contain incomplete tasks only. Completed contains every completed task, regardless of due date or source note.
3. **Tasks sidebar:** Today, Overdue, Upcoming and Unplanned contain incomplete tasks only. Completing a task removes it from the sidebar; it remains in its original Markdown source and is available in the Completed tab.
4. **No completion display controls:** Remove Show completed and Auto-sort completed from Tasks settings and the Tasks collection Configure menu. The sidebar does not auto-sort completed tasks because it never displays them.
5. **References are unchanged:** The References section keeps its independent task ordering, including completed tasks newest-completed-first. This is implemented by `getPageReferences` / `byTaskOrder`, not by the removed display preferences.
6. **Visible terminology:** The user-facing label is Unplanned. The internal `unscheduled` classifier, `tasks-unscheduled` view identity, persisted section key and existing saved navigation state remain unchanged; no workspace migration is needed.

## Consequences

- Completed tasks have one obvious destination in the Tasks page and do not clutter active task views or the sidebar. The four-tab arrangement is defined by ADR-078.
- The References section continues to show completed tasks in its existing completion-date order.
- Existing `showCompleted` and `autoSortCompleted` values in `.clutter/workspace.json` are tolerated for backward compatibility. They no longer control sidebar visibility; the separate Inbox collection retains its existing persisted behaviour.
- Renaming Unscheduled to Unplanned is presentation-only and does not alter due-date classification or task metadata.

## Amendment: review by completion date (2026-11-29)

Completed offers None, Due date (default) and Completed date grouping; only Completed offers the third choice. Completion-date groups are newest first, and tasks with absent or invalid completion metadata remain visible in the last group. No new completion-date sorting property: existing Name, Due date and Source sorts apply within groups, with due-date sorting controlling the section order only when grouped by due date. Grouping intent is independent from active tabs, with shared sort and property preferences retained. See ADR-076's grouping amendment. Completion recording and References/Inbox behaviour are unchanged.
