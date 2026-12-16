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

Unplanned persists as `unscheduled`; invalid or missing selection resolves to Today. The selected tab is controlled from the existing view configuration store, not a local mirror ([consolidation ledger](../archive/legacy/tasks-tab-state-consolidation-progress.md)). Internal compatibility datasets do not imply additional exposed tabs. Sorting does not determine membership.

## Creation and managed Inbox

[ADR-074](../adr/074-task-inbox-and-default-task-location.md) defines three creation destinations: today's Daily Note, due date's Daily Note (today if undated), or Inbox (current default and reset value per ADR-074's explicit follow-up). An absent stored key previously could mean Today; it now resolves to Inbox, without relocating existing tasks. The pinned [preference owner](../../apps/app/src/shared/preferences/defaultTaskLocationPreference.ts) confirms this. Contextual Inbox creation uses Inbox. Editing a due date does not relocate the task. The managed `.clutter/inbox.md` source is a reserved Markdown exception; it uses normal Page identity/body and task mutation ownership, not an independent task store. Inbox membership is source identity, respecting its own Show completed preference.

Tidy up is explicit. Include all valid dated Inbox tasks, and completed undated tasks with valid completion dates; due date wins. Preserve entire task lines and other source content. The durable transfer plan, destination receipts, refusal of ambiguous changes and retry semantics are governed by ADR-074; see [application](../architecture/application.md) and [durability](../architecture/durability.md). Do not introduce another transfer owner.

## Presentation

[ADR-076](../adr/076-task-collections-group-by-due-date.md), [ADR-077](../adr/077-completed-tasks-have-a-dedicated-view.md) and ADR-078 amendments govern grouping. Tasks and Inbox are List only; earlier Table support is superseded. Today defaults to newest due-date groups first, Upcoming oldest first, Completed due-date grouping oldest first; Completed also offers Completed date grouping newest first. Explicit Due date sort controls due-date group order; Name and Source order rows within groups. No date is last. This does not change Markdown.

## Evidence

Tab identity and membership checked against pinned source. Creation, transfer recovery, grouping, sidebar membership and provenance require exact source/test reconciliation. Historical sidebar navigation and grouping sections must not be conflated.

## Source-verified action and transfer boundaries

[TaskOperations](../../apps/app/src/core/application/task/TaskOperations.ts) requires SourcedTask for every selected mutation. Original recognized raw text and offsets are validated in the original immutable snapshot. Current exact source or proven initial-open bridge permits position; stale revisions may relocate only a unique recognized match in both sources. Missing or ambiguous results refuse rather than changing a similar task. See [read provenance](../architecture/read-models.md).

Tidy up verifies that the target is still the managed Inbox; concurrent requests share one pending promise. Before planning, drain earlier source mutations via mutateBodyAndSave. Persist a versioned transfer record with exact before/after source, identity and destination receipts. A mismatched Inbox id, invalid after-image, unexpected source text or inconsistent destination list refuses. Resolve each dated destination through non-activating ensureAtPath; preserve full task lines, record destination writes and clear source only through the existing guarded mutation broker. The already-cleared source plus saved receipts is recoverable without appending again. The complete recovery protocol remains in ADR-074; no new transfer mechanism is authorised.

[taskDueDate.ts](../../apps/app/src/features/tasks/helpers/taskDueDate.ts) treats missing or calendar-invalid values as unscheduled, never rolls invalid dates into invented real days. Comparisons use local calendar day and ignore source-note date. [groupByTaskDueDate.ts](../../apps/app/src/features/tasks/helpers/groupByTaskDueDate.ts) uses exact date groups, stable item order, missing/invalid last, with direction supplied by collection policy. The [tasksForView](../../apps/app/src/features/tasks/helpers/tasksForView.ts) function is generic over the supplied occurrence type, retaining provenance. The legacy tasks-overdue dataset is internal only. The [TaskOperations](../../apps/app/src/core/application/task/TaskOperations.test.ts) and [TasksCollectionBody](../../apps/app/src/features/tasks/page/TasksCollectionBody.test.tsx) suites are located; not rerun here. The full destination receipt/failure matrix is still to be extracted.

## Owner-approved sidebar default — 2026-12-03

Group by due date is Off by default in the Tasks sidebar, including missing/invalid stored values and Reset Settings. The app-wide preference retains its existing storage key and explicit true/false overrides. Earlier default-On selections that were represented by an absent key cannot be distinguished from an untouched preference and now resolve to Off; no migration or new state. Today, Overdue, Upcoming and Unplanned remain separate sections. Sorting, due-date labels, item limits, membership, drag/actions and the Tasks collection's independent grouping/sorting are unchanged; when grouping is enabled, the existing date-group order remains oldest first. Tests for preference default, explicit choices, persistence, notifications, storage failures and Settings toggle/item limit interactions updated; existing renderer tests cover both grouped and flat lists. Reset already delegates to the default constant. See sidebar refinement checkpoint in [tags](tags.md).

## Owner-approved task-row presentation — 2026-12-12

Owner-approved task-row presentation (2026-12-12): Edit stays beside the title. A dated task displays a clickable `@date` (including due time when present) in the trailing slot, then the source wiki link. The date opens the existing TaskDatePicker; the title calendar appears only when there is no visible date control (undated tasks or a retained explicit hidden-date preference). Due-date grouping no longer masks the due-date property: the trailing value is an action, not merely repeated metadata. Source is visible by default for task collections except the source-fixed Task Inbox. Saved explicit property choices, grouping, sorting, membership and persistence remain unchanged. Locked tasks have read-only date text and no editing actions. Reuse the shared Button for the editable date with compact metadata typography, standard focus outline and hover states; retire the custom CollectionEntryProperties action surface and its 1px inset ring. The `@` is presentation only. No editor widget or additional task write owner. See ADR-076's latest amendment.

## Markdown editor overdue presentation (owner-approved 2026-12-12)

In the main note body (editable or locked), an incomplete, recognised task whose explicit valid due date is before the current local calendar day uses `foreground-danger` for its unchecked checkbox outline and its rendered due-date reference only. The actual occurrence follows the existing task-line grammar: legacy `@due:` takes precedence, otherwise the first bare date wins. Other date references, including identical later occurrences, retain their ordinary presentation. Legacy metadata has no special Date widget and its raw presentation is unchanged. Today, future, invalid, undated and completed tasks retain their existing styles. An ordered-list checkbox not recognised as a task by the existing task-line grammar is not newly classified as one. Local-day changes and live edits refresh this derived presentation without source, selection, history or persistence changes.

The main editor's stable rendering configuration explicitly enables this state; passive note embeds, reference previews, sidebar, task collections and raster collection-card snapshots keep their existing appearance. No new palette token, shared checkbox variant, date syntax, task mutation or collection classification policy. Reuse the task-line scanner's source occurrence, the existing local-day classifier and shared presentation refresh. The current implementation candidate is source-reviewed only; execution and native appearance verification are pending.

Owner exception (2026-12-12): explicitly approved fast-forward promotion to main before regression verification. Native appearance and regression remain unverified; the screenshot showed a neutral checkbox beside an overdue-coloured date. No additional CSS change is included in the promotion.

Owner amendment (2026-12-13): the overdue unchecked checkbox retains its dedicated `cm-task-overdue` class and selector but uses `foreground-tertiary` at rest and on hover, like an ordinary unchecked checkbox. The rendered overdue due-date reference remains `foreground-danger`. This supersedes only the checkbox-outline colour above. Keep classification, occurrence, refresh, source, interaction and passive-context exclusions unchanged. Interactive editor task checkboxes share the existing Checkbox glyph hover/focus fill (unchecked fill per the [13 December checkbox contrast amendment](../design-system/README.md#unchecked-checkbox-fill-contrast--owner-approved-2026-12-13); existing brand hover for checked), with no geometry or focus ownership change. Source-reviewed candidate; native appearance and regression evidence pending.
