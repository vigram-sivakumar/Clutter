# Work in progress — Today and Week task views

## Week task view — implemented and source-reviewed

- Implement the Week page as seven equal-width day columns, using the existing Today page frame, pane-local week navigation and `DEFAULT_WEEK_START` (Sunday).
- Each column reads the Core day projection for its ISO date and includes completed tasks, matching Today. Reuse the existing task row, due-date and owning-note detail; Inbox tasks have no note detail. No grouping, drag/drop or task rescheduling is in scope.
- Columns fill the available collection content width. Each column has a 160px minimum; the grid scrolls horizontally when seven columns do not fit. Keep the shared trailing-slot margin unchanged; revisit it separately later.
- Week-specific layout only. Do not change the shared Entry trailing slot, editor spacing tokens or other collection views.

## Scope/status — 31 December 2026

- Implement the Today task page within the existing collection page frame and
  preserve the existing pane-local day navigation.
- Current approved body: a flat list of every task whose Core due-day projection
  matches the selected day, including completed tasks. Show the due date followed
  by the owning note detail when `task.noteId` is non-null. Inbox tasks have no
  note detail. No note grouping.
- Note detail: owning note emoji/glyph/image at 12px, title capped by
  `var(--top-bar-item-max-width)` (same token as breadcrumb items). Clicking it
  opens the note directly through WindowWorkspace `open(noteId)`; no reveal or
  scroll-to-task behaviour.
- Week is implemented as seven Core-backed day columns; Inbox and global Tasks page bodies remain deferred.
- Branch: `work/structured-ui-shell`.
- Earlier Today-view implementation: `19408ddd34bd2e467bebc483ef708ccc52eb5c51`;
  ledger checkpoint: `880db884069c9a57cab727541dd46a26f9b88dd9`.
- Current follow-up: implemented and source-reviewed. Tests, builds, lint,
  typecheck, Storybook, browser, accessibility and native checks remain UNRUN
  under the standing instruction. No visual or interaction acceptance is claimed.

## Decisions and owners

- Reuse `CollectionPage`, `TaskPeriodControls`, Core `task.list` with
  `filter: { type: 'day', day }`, and the existing SidebarTaskEntry/Entry/
  Checkbox composition. Core remains the owner of task membership and state.
- The day query includes completed and incomplete tasks; checkbox state reflects
  accepted completion. Opening and completion/reopen use existing
  WindowWorkspace methods.
- Owning-note presentation resolves from the existing page and page-metadata
  snapshots. It does not alter task ownership or discovery.
- The note control is a separate nested destination and stops propagation so it
  does not activate the task row. It opens the note, not the task's position.
- Due-date and note detail are displayed in that order. Existing sidebar task
  callers retain their default row presentation; Today opts into note detail.

## Source and impact

- `packages/ui/src/features/collection/ViewPane.jsx`: Today body mount and
  passes the existing pages/pageMetadata snapshots to TaskDayView.
- `packages/ui/src/features/tasks/TaskDayView.jsx`: paginated Core day read,
  refresh subscription, task ordering, loading/error/empty states, guarded
  workspace actions, and note lookup by `task.noteId`.
- `packages/ui/src/features/sidebar/SidebarTaskEntry.jsx`: shared row composes
  due date then optional note detail; existing checkbox and row behaviour remain.
- `packages/ui/src/features/tasks/TaskRowDetails.jsx/.css`: shared compact due
  date component and clickable note detail; 12px icon/image and breadcrumb-token
  title cap.
- `packages/ui/src/App.css`: imports TaskRowDetails styles.
- `docs/foundation/rebuild/stage3-ux.md`: records the latest approved Today
  row details and note-opening behaviour.
- No Core/schema/CLI/MCP changes. Core's existing query excludes template-owned
  tasks and returns the owning note ID.

## Verification

- Source review confirms Inbox/null note IDs render no note control; note
  presentation uses existing page metadata; the note button opens the owning
  note directly and does not trigger row activation; due date precedes note;
  icon/image size is 12px; title cap uses the breadcrumb token; the Today view
  continues to use the Core day projection.
- Runtime/build/test/Storybook/browser/accessibility/native checks are UNRUN.

## Week task view implementation — 31 December 2026

- Added `TaskWeekView` in `packages/ui/src/features/tasks/`. The existing pane-local week navigation supplies the Sunday-start ISO week; seven columns each query Core `task.list` with the corresponding day filter and include completed tasks, matching Today membership.
- Reused `SidebarTaskEntry`, `TaskDueDate`, `TaskNoteDetail`, and the existing WindowWorkspace open/complete paths. Note details remain absent for Inbox tasks; note clicks open the note directly. No new Core command, writer, drag/drop, grouping or rescheduling behavior.
- The grid uses seven equal columns with a 160px minimum and a horizontal scroll viewport. It fills the existing collection content width when there is room. No shared Entry margin, editor token or global collection inset was changed.
- Source-reviewed: week navigation passes the current Sunday-start week; every column uses the Core day projection; completed tasks remain visible; row completion/open and owning-note actions reuse Today behavior; horizontal scrolling is owned by the Week grid only.
- Runtime/build/test/lint/typecheck/Storybook/browser/accessibility/native checks remain UNRUN under the standing instruction. No visual or interaction acceptance is claimed.


## Task priority — implemented, source-reviewed

- Add optional priority (low, medium, high) to the shared Core task state. None is represented by the absence of the field; the guarded task.update command accepts null to clear it.
- Add priority to the Core task update path. Existing task completion, due-date, repeat and conversion behaviour is preserved.
- Expose the same Core command through the CLI (tasks priority <task> --head <hash> --priority none|low|medium|high) and MCP (clutter_task_update schema and description).
- Add a priority control to TaskBlockDetails: None uses the outline flag; Low, Medium and High use the filled flag in yellow, orange and red. The menu is titled Priority, contains text-only options, and uses the Schedule picker menu's checkmark selection treatment.
- The live task block passes the accepted Core priority into the control and writes changes through its existing inline task binding. The due-date picker and its wiring are unchanged and remain out of scope.
- Source-reviewed only. Runtime/build/test/lint/typecheck/Storybook/browser/accessibility/native checks remain UNRUN; no visual or interaction acceptance is claimed.
