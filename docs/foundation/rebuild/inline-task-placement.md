# Inline task placement

The Task block is a note-only reference. Its attributes contain the block ID,
task ID and normal block hierarchy. The task page owns its title, body,
properties and placement state. Existing independent task pages keep their
previous representation and behavior.

Core compares the accepted note's task slots with the proposed note. Adding a
new ID creates the task and its placement in one transaction. Removing the slot
archives the task, which keeps its historical revisions available. Restoring the
same slot restores the task's current data. A different owner or slot cannot
claim the ID. Same-note reordering keeps the existing placement. The task page
schema excludes task blocks, so visual hierarchy in a note cannot create a
semantic subtask.

`page.create`, `page.update` and `editor.apply` use the same placement planner
and atomic store commit. Use a `task_block` with
`attrs: { blockId, taskId, indent, parentId }` in the note body. Assign a new
task ID for a new task and retain IDs when reordering existing slots.
`task.update` applies completion and explicit page
conversion with an expected-head guard. Normal task title and property editing
uses the existing page/editor path. Raw editor updates cannot replace task
placement or completion fields. `page.list` excludes archived tasks, while the
Pages sidebar also hides active tasks until they are converted. Historical
`page.read` can still read their retained revisions.

The scoped automated checks exercise the actual editor save and note-context
Undo/Redo, independent views, CLI placement, MCP conversion, rollback, exact
retry after an uncertain acknowledgement, duplicate placement refusal and
restoration of task title and completion. Both scoped tests passed. Core and
runtime type checks, package boundaries and the desktop web bundle passed.
The full suite recorded 222 passes and 17 tests blocked by the sandbox's
localhost listener restriction. The later scoped user acceptance is recorded below.

## Editor workflow

The shared slash executor creates the note's slot. Its NodeView mounts a title-only
ProseMirror surface over the task's own retained EditorSession. The note retains
only the reference. The task's title, placement and checkbox/page state all use
Core saves. A note-context action sequence orders its own edits with the inline
title history and the Core commands for completion and conversion. Undo of
conversion checks the task's accepted content, properties and attachments
against the conversion revision before returning it to inline mode.

Enter creates a sibling task with the same indentation or turns an empty task
into a paragraph. Backspace at the start replaces the task with a paragraph
containing its title and archives the original task. Shift+Enter does nothing.
The converted title opens the task page. The checkbox works independently.
A lost completion acknowledgement retains the original command for exact retry.

The desktop launch and peer-client check scripts resolve their own Structured
checkout and its development session without requiring a branch name.

## macOS acceptance

Use a synthetic Space with `npm run desktop -- --new`.

1. In an empty or indented paragraph, type `/task`. Confirm the new title is
   focused. Type a title, press Shift+Enter, then Enter. Confirm a new sibling
   task is focused and the previous title is intact.
2. Press Enter in the empty task. Recreate a task at the same indentation,
   type a title, move to its start and press Backspace. Confirm both actions
   produce a paragraph and Backspace preserves the title and indentation.
3. Undo and Redo a mix of title and placement edits. Convert a task using its
   icon, go Back and check that the title opens the same page. Toggle completion
   from the note and check that it does not navigate. Confirm Undo and Redo
   respect the order of the earlier actions.
4. Open the note in another view and confirm saved title and completion updates
   arrive. Close and reopen the synthetic Space and confirm the task, title and
   conversion state are still available.

The automated editor test covers those title, keyboard and history paths, plus
a lost completion acknowledgement and refusal to undo conversion after a peer
adds task-page content. It drives real editor views and SQLite Core in jsdom.
The earlier CLI/MCP placement test still covers operations across the same
accepted roots. The pinned Node v24.22.1 suite passed 223 of 240 tests. The other
17 could not start their localhost listener in this sandbox. Strict TypeScript
and package-boundary checks passed. The macOS bundle compiled and passed
signature verification. The same listener restriction blocked its launch,
so that run did not establish native focus, pointer behavior or reopen.
The subsequent user acceptance is recorded below.

## User acceptance

On 2026-12-16 the user replied “done proceed to next” after the scoped Mac
test checklist was presented. Record that as the user's acceptance of the
inline-task capability, not an independently observed native result or
installed-data/shipping qualification. Image insertion was subsequently
implemented and accepted in its own report.
