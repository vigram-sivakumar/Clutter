# Tasks and Inbox

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Membership and tab identity

Tasks are occurrences in Markdown notes; due dates are explicit, not implied by their source Daily Note ([ADR-044](../adr/044-task-due-date-is-explicit-never-implied-by-its-note.md)). [ADR-078](../adr/078-tasks-page-uses-four-action-oriented-tabs.md) supersedes the separate Overdue tab. [TasksTabs.tsx](../../apps/app/src/features/tasks/page/TasksTabs.tsx) defines the four tabs; [tasksForView.ts](../../apps/app/src/features/tasks/helpers/tasksForView.ts) owns membership.

| Tab | Membership |
| --- | --- |
| Today | Active, due today or overdue |
| Upcoming | Active, valid future due date |
| Unplanned | Active, no valid explicit due date |
| Completed | Completed, regardless of due date or source within the supplied eligible occurrence set |

Unplanned persists as `unscheduled`; invalid or missing selection resolves to Today. The selected tab is controlled from the existing view configuration store, not a local mirror ([consolidation ledger](../tasks-tab-state-consolidation-progress.md)). Internal compatibility datasets do not imply additional exposed tabs. Sorting does not determine membership.

## Creation and managed Inbox

[ADR-074](../adr/074-task-inbox-and-default-task-location.md) defines three creation destinations: today's Daily Note (default), due date's Daily Note (today if undated), or Inbox. Contextual Inbox creation uses Inbox. Editing a due date does not relocate the task. The managed `.clutter/inbox.md` source is a reserved Markdown exception; it uses normal Page identity/body and task mutation ownership, not an independent task store. Inbox membership is source identity, respecting its own Show completed preference.

Tidy up is explicit. Include all valid dated Inbox tasks, and completed undated tasks with valid completion dates; due date wins. Preserve entire task lines and other source content. The durable transfer plan, destination receipts, refusal of ambiguous changes and retry semantics are governed by ADR-074; see [application](../architecture/application.md) and [durability](../architecture/durability.md). Do not introduce another transfer owner.

## Presentation

[ADR-076](../adr/076-task-collections-group-by-due-date.md), [ADR-077](../adr/077-completed-tasks-have-a-dedicated-view.md) and ADR-078 amendments govern grouping. Tasks and Inbox are List only; earlier Table support is superseded. Today defaults to newest due-date groups first, Upcoming oldest first, Completed due-date grouping oldest first; Completed also offers Completed date grouping newest first. Explicit Due date sort controls due-date group order; Name and Source order rows within groups. No date is last. This does not change Markdown.

## Evidence

Tab identity and membership checked against pinned source. Creation, transfer recovery, grouping, sidebar membership and provenance require exact source/test reconciliation. Historical sidebar navigation and grouping sections must not be conflated.
