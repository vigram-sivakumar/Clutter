# Confirmed product behaviour

Status: confirmed directions from the 2026-11-14 question sequence. Later answers
replace earlier alternatives. Technical mechanisms below are constraints to design,
not claims of implementation. Requirement IDs are defined in [product contracts](product-contracts.md).

## Properties and collection views — P-25

Notes, daily notes and task pages can own arbitrary typed custom properties.
Definitions/values belong to the individual entity; there is no global property
registry that silently updates all notes. Types include the agreed text, number,
date, checkbox and selectable-option concepts; the complete type list is not frozen.

Collections have a predefined field set appropriate to their purpose. They do not
inspect arbitrary note properties to generate columns, reconcile same-label types,
or add properties to notes. The earlier dynamic database/Books-table proposal and
its mismatch handling are withdrawn. No relationship/rollup/formula feature follows
from this conversation.

The current Tasks milestone uses one optional due date with optional time
(26 December 2026 decision). Separate scheduled/start dates and notifications
are deferred. Tasks also support custom properties like notes. Standard fields
may appear empty for convenience; default visibility is still a UI decision.
Displaying an empty field does not itself require creating arbitrary custom data.
Custom properties stay on the entity until the user explicitly adds/changes them.

## Tasks, pages and location — P-26, P-27

A task has a stable identity, standard fields, custom properties and its own
editable body capability. Its full page is the same task entity, not another note.

Stage3 UX clarification (2026-11-17): a task inserted in a note starts in inline
editing mode. Clicking its title edits it in place. Only clicking the adjacent
conversion icon converts it to a full task page; afterwards, clicking the title
opens that page, while its checkbox still toggles completion independently.
Conversion preserves identity/status/properties and ownership; do not create a
second task. Unconverted-task routing in the global Tasks view will be agreed in
that view’s UX stage. See [Stage3 UX](rebuild/stage3-ux.md) for inline keyboard rules.
Body text is not a separate note copy. A task has exactly one owning location:
one note, or the independent Inbox. The global Tasks list is a projection,
not an additional owning location. Tasks are not referenceable from multiple notes.

Global discovery rule (27 December 2026): a task owned by a template note is
blueprint content and is excluded from every task view/list, regardless of its
completion or due state. Core task.list and generic page.list share one role-based
predicate, inherited by UI, CLI and MCP. The template and its canonical task
content remain editable/readable for authoring and copying. Copies owned by a
regular note or Daily Note, or tasks explicitly moved into Inbox, are eligible
under the ordinary task rules. Do not add per-view template exclusions or persist
another task visibility flag.

The global New task flow defaults to Inbox and can instead target a note in
the current Space. Creation accepts the task and placement together and opens
the created task page, never Inbox or the destination note. Inbox tasks are
page-ready from creation. An inline task is already a task entity before its
full-page presentation is enabled; opening/conversion does not create a note
copy or change its identity. An Inbox task can move into a note as a block,
or back into Inbox, preserving its body, fields, history and link. There is no
automatic daily-note insertion. Existing inline keyboard rules remain in force.

Explicit Move to… can target Inbox or a note in another Space as well as the
current Space (27 December 2026). Existing eligible note roles remain eligible;
folders contain destination notes rather than directly owning tasks. One atomic
operation removes the old placement, appends the new one and transfers the same
task's history/media ownership as needed. Stale heads, Trash and identity/media
collisions refuse without fallback. Same-note moves keep their position; moving
to Inbox enables page presentation. The initiating page retains the task after
accepted navigation, while external moves respect each window's current Space.

| Action                              | Required result                                                                                           |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Cut/paste to another note or inbox  | Move the existing task; preserve ID, body, fields and history; remove the old placement                   |
| Copy/paste                          | Independent task with a new ID and copied body/properties; changes/completion no longer affect the source |
| Delete the task block from its note | Delete the task entity, with recovery; it does not remain active as an invisible orphan                   |
| Delete its owning note              | Delete its owned tasks; restoring the note restores them subject to identity-safe reconciliation          |
| Archive its owning note             | Hide owned tasks from active task views and suppress its reminders                                        |
| Restore the owning note             | Return tasks to applicable views; resume future reminders only                                            |
| Visually indent a task              | Change layout/list indentation only; never create a subtask relationship                                  |

There are no subtasks or parent-task completion/date dependencies. A task's page
body can contain ordinary content. Whether it can contain further independent task
entities needs an explicit schema rule; indentation is not permission to introduce
a subtask model. All remaining task nesting/cut-and-copy details must preserve this
single-location contract.

Proposed schema invariant: separate task identity/content from its sole placement
so views never duplicate it. Choose the canonical storage representation in D-02;
this is not authorization to keep two independently editable copies of the body.
Moves and restore must not leave duplicate ownership, including after sync.

## Repeating tasks — P-28

Latest decision, 26 December 2026: follow Superlist's same-task model. Completing
a repeating task advances its due date and leaves/reopens the same task as
incomplete. Preserve the task/page identity, body, details and link. This
supersedes the earlier separate-occurrence/new-empty-body policy.

Monthly schedule approved 27 December 2026: due on the 12th, completed on the
15th, next due on the 12th of the following month. The original deadline remains
the 12th in the existing prior revision; the next active deadline advances.
Do not shift the monthly anchor to completion day. For a shorter month, use its last valid
day and retain the original anchor: 31 January → 28/29 February → 31 March.
Missed months are skipped: due 12 January and completed 15 March → next
12 April, retaining the original anchor. Yearly leap-day cases remain unresolved.

Simplification approved 27 December 2026: completing a repeating task only
reschedules that same task to its next due date. No repeat-specific Undo,
completion log, completed-occurrence pages or body snapshots feature. Preserve
body content, including its existing checkboxes. Ordinary immutable document
revisions and exact operation receipts remain the existing infrastructure; do
not delete or rewrite them. This replaces the earlier completion-entry/undo
proposal. The old due value remains available in existing historical revisions,
without introducing another completion-history owner.

Repeat advancement uses the existing guarded Core transaction/receipt path so
an uncertain retry cannot advance twice. Keep the original schedule anchor,
use the next slot after both the current due date and completion day/instant,
and skip missed slots. Rule edits preserve the original anchor; a due-date edit
sets a new anchor. If a finite rule has no next occurrence, the current task
is completed with its final due value retained. Clearing due also clears repeat. Rule configuration
uses the shared recurrence vocabulary; no after-completion schedule mode or
notification work is included. Remaining picker choices do not authorise a
second scheduling implementation.

## Templates — P-29

Applying a template copies content and properties to a note/daily note. There is
no continuing template reference, update tracking or propagation. Later edits to
the template do not alter existing notes. Task/page/block identity-bearing content
must get appropriate new IDs when copied, not alias the template's entities.

## Convert to page and embed — P-30

Convert selected text or a whole block into a new page; move the selected content
into it and leave a clickable reference at the original location. This does not
create shared editable content in two places. General page references are allowed;
the no-multiple-note-reference rule is specific to tasks.

Live page embeds are read-only projections. Clicking opens the original page for
editing. Updates to the original refresh the embed. The embedding note cannot
become a second body owner or nested editor/history authority. Circular embeds,
missing targets, export fidelity and selection boundaries need explicit handling.
Images and PDFs are initial media embed types; page embeds are not excluded by
that media scope decision.

## Dates, reminders and archive — P-31, P-32

Date mentions such as @today/@tomorrow resolve to fixed calendar dates when
inserted. The display label is relative: today's fixed date displays Yesterday
the next day. Do not advance the stored date merely because its label changes.

Any block may have a reminder. A date mention alone does not notify; the calendar
date picker has an explicit reminder toggle in that future reminder scope.
The current Tasks milestone instead uses one optional due date and optional
time. Separate scheduled/start dates and task notifications are deferred; do
not expose reminder controls or implement a scheduler as part of task dates.

Approved 27 December 2026: a task with no due date never becomes overdue. A
calendar-date-only task becomes overdue from the beginning of the following day,
using the current local time zone. This is classification for active task views,
not a notification or a persisted overdue flag. Timed deadlines preserve their
original instant: retain UTC and the original time zone, converting only their
local display during travel. Incomplete tasks become overdue after that instant;
completed tasks are excluded from active overdue classification. This does not
choose recurrence advancement or notification behaviour.

Archive suppresses reminders for the note and its owned content. Restoration does
not emit missed reminders; future reminders resume. Specify date-only versus timed
values, user time zone/DST, repeated reminders and multi-device notification
ownership before scheduler implementation. Restoration must not backfill repeating
task instances for missed archive periods under a hidden policy.

## Comments and sharing — P-20, P-33

The agreed comment contract is anchored page/block/text threads with replies and
resolution. When an entire block is deleted, its thread leaves current content
but remains attached to the historical/deleted content. Undo or a version restore
that restores that content restores its discussion. Do not move the thread to
unrelated content or present it as an active orphan thread.

Product support is recorded; the initial release timing for comments is not yet
settled. Model/history design must preserve their anchors and restoration path.

Individual-page viewer/commenter/editor sharing is a future cloud-service scope.
Public publishing is deferred. No current sharing UI, membership server or remote
permission enforcement is implied by local/provider file access.

## Scope corrections

The dynamic property-based collection proposal, subtask hierarchy, automatic
creation in today's daily note, shared editable embeds and initial mandatory live
collaboration were all superseded during clarification. They must not reappear as
requirements through older draft text. See the changelog and acceptance matrix.
