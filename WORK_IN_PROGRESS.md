# Work in progress — Today task view

## Scope/status — 31 December 2026

- Objective: implement the approved Today task page within the existing
  collection page frame and preserve the existing pane-local day navigation.
- Approved UX: flat list of all tasks whose Core due-day projection matches the
  selected day, including completed tasks. No source-note label or grouping;
  defer owning-note context to the task component details slot. Week, Inbox and
  global Tasks page bodies remain deferred.
- Branch: `work/structured-ui-shell`; starting head
  `9b1ef5dffdd3cbcf2cb36b008367216b84e39677`.
- Phase: implemented, source-reviewed and published to the authorized branch.
  Source review confirmed the Core day filter/pagination path, template exclusion,
  completed-state projection, existing guarded workspace actions, and reuse of
  the collection frame and shared task row. No tests, builds, lint, typecheck,
  Storybook, browser or native checks run, following the standing instruction.
  No visual or interaction acceptance is claimed.

## Decisions and owners

- Reuse `CollectionPage`, `TaskPeriodControls`, Core `task.list` with
  `filter: { type: 'day', day }`, and the existing SidebarTaskEntry/Entry/
  Checkbox composition. Do not introduce a second task query or mutation owner.
- The day query includes completed and incomplete tasks; checkbox state reflects
  the accepted completion value. Opening and completion/reopen use the existing
  WindowWorkspace methods.
- The task row omits due-date trailing text (the page already represents the
  selected due day) and does not expose note ownership.
- A source-note label/details slot, note grouping, Week body and global Tasks
  body are outside this slice.

## Source and impact

- `packages/ui/src/features/collection/ViewPane.jsx`: Today page body mount;
  keeps existing title/date navigation and collection frame.
- `packages/ui/src/features/tasks/TaskDayView.jsx`: paginated Core day read,
  refresh subscription, task ordering, loading/error/empty states and guarded
  workspace actions.
- `packages/ui/src/features/sidebar/SidebarTaskEntry.jsx`: shared task row now
  supports checked state and optional due-date display while preserving defaults
  for existing sidebar callers.
- `docs/foundation/rebuild/stage3-ux.md`: records the newly approved Today
  body decision as the lasting UX authority.
- Existing Core task query excludes template-owned tasks and returns current
  task state; no Core/schema/CLI/MCP change is required.

## Verification and next action

- Source-only review: confirm query filter, pagination, completed state,
  workspace command ownership, existing component defaults, package direction
  and exact diff. Runtime, Storybook, browser, accessibility and native checks
  remain UNRUN; do not claim verified/accepted behaviour.
- Implementation + ledger commit: `19408ddd34bd2e467bebc483ef708ccc52eb5c51`.
  Remote branch head verified at that commit; the commit contains exactly the
  five scoped files listed above. Ledger checkpoint update is published in the
  follow-up commit. Runtime/visual checks remain UNRUN.
