# Structured architecture

Accepted direction (F010): Tauri2 hosts one shared React web UI; ProseMirror/Yjs owns
the editable document and context history; TypeScript Core owns semantics; SQLite
plus immutable media implements local storage. Mac first, Windows through explicit
platform seams, future browser composition shares UI/contracts. No separate Swift UI
or OS-specific feature implementation. The closed host-comparison research is not a
prerequisite to further development and does not establish performance rankings.

| Package | Responsibility | Excludes |
| --- | --- | --- |
| apps/desktop | Tauri window/navigation/close bridge, native startup/build composition | Page/task/save rules |
| packages/core | Command catalogue/client, SpaceService, sessions, grants, revisions and storage/editor ports | DOM/React, Node/SQL/filesystem, framework imports |
| packages/editor | PM/Y schema/history/binding, headless engine and browser/backend codec entries | Product navigation/UI, storage ownership |
| packages/ui | React product layout, primitives, window-local page navigation and editor surfaces | SQL/filesystem/OS APIs, duplicate document reducers |
| packages/desktop-runtime | SQLite store, immutable media, transport, headless owner, peer CLI/MCP composition | Independent semantic operations or product UI |

Editor/UI/runtime depend on Core. UI imports editor's browser entry; runtime composes
its backend entry. Editor never imports UI/runtime. The browser bundle excludes Node,
SQLite and backend codec modules. Public package entries and source graph checks make
these directions visible. Shared modules contain real implementations, not empty stubs.

Follow the [required repository structure](../AGENTS.md#required-repository-structure)
for file placement, names, and the dependency direction between features and shared UI.

Core's catalogue defines runtime validation and inferred command types together. The
new page.list read uses the same admitted/serialized Core path as peer operations.
It returns current accepted heads/title/kind/sequence and, when the page has one, its cover
(the same Unsplash, link or `{ provider: "asset", attachmentId, hash }` reference `page.read` returns; no
bytes), projected from the same head as the title so a list needs no second read and no cached copy.
A collection table draws its Cover image column from it. Pages are ordered by page identity with
keyset pagination (default50, maximum100). It is an index of the real store, never a
UI-maintained page database. Folder membership comes from current note metadata. Unfiled notes belong to
their Space's Inbox (`unsorted` collection view, no parent); the Folders tree
contains real folders and their active placed notes. Templates root can contain
both template folders and template notes. Core's `pageCollectionArea` and
`isActiveCollectionPage` define the membership for displayed notes, guarded
manual order and folder placement. Manual-order inputs must identify actual
active typed siblings; moving and permanently deleting a page removes its old
order reference. Trash hides a resource while preserving its prior order for
restore until an explicit order replaces it. Page indexing, reads and editor
navigation retain unfiled notes independently.
Title projection decodes bounded current roots; it is not
a qualified full-text search/large-library performance implementation.

React renders sidebar, header and surrounding editor controls. PM exclusively owns
the editable document DOM; there is no React copy of body JSON/text. Independent
metadata fields are UI controls, not document nodes. A page workspace retains
EditorSessions when its views unmount. Context identity hashes space + window + page + pane into a stable bounded ID.
A window close freezes/settles/protects every retained page, including inactive pages.
An unknown create outcome retains/retries the same operation and blocks unsafe close.
UI/CLI/MCP call the same Core; a detached Node owner outlives the desktop window. Rust
asks the shared guard and acts on its nonce-bound answer; it does not decide what saved
means. No app-to-CLI business subprocess or second Rust page implementation.

The approved Mac termination adapter owns a Cocoa delegate proxy and retains/
forwards the framework delegate's other callbacks. Stock menu/Cmd+Q, Dock and
ordinary system termination can enter the same nonce/all-window guard. Cocoa
termination is deferred until that guard allows/refuses; Core/shared UI still
decides saved/protected. No framework class mutation, second save pipeline or
Force Quit/power-loss guarantee. Native entry-point acceptance remains scoped in
the [lifecycle review](foundation/rebuild/view-lifecycle-review.md).

Desktop runtime uses the selected Core storage port and SQLite adapter, not the old
Markdown vault, filesystem-note index or Persistence Gate. Temporary marked
development fixtures create real pages through page.create. The shared profile storage API uses one SQLite content
database and one writer connection for multiple logical Spaces, with media
beside the database. Current pages, access and media grants are scoped to their owning Space.
The current Structured profile is schema 28. The existing SQLite owner
admits only the explicitly supported earlier profile schemas 4–27, plus
schema 3 through the marked disposable-store path (not an installed profile).
Profile upgrades use the same ordered historical steps and converge on the
same current resource-column checks under their existing transactions.
The collection constraint repair also inspects the actual table definition
in schema 28. The folder-cover constraint repair uses the canonical fresh
folder table, indexes and activity trigger, retaining all existing rows and
requiring the Space-scoped cover foreign key before commit. The marked v3
import applies the same page metadata backfill after importing saved heads;
legacy creation and edit dates remain unknown. Every accepted note head must
have its metadata row. Reopen verifies that reverse relationship as well as
SQLite foreign keys; a missing current row refuses with BROKEN_STORE instead
of hiding the note or guessing its lost role, placement or lifecycle.
Only the admitted historical import/upgrade backfill may supply unknown defaults.
A version marker alone cannot prove canonical stored property
choices, constraint equivalence, or receipt/history equivalence. Preserve
data-bearing readers, upgrade steps and durable replay identities until
scoped equivalence evidence and retirement approval exist. This is not
support for migration from the retired Markdown application.

Schema 21 separates immutable history provenance (original Space and sequence)
from the current Space on revisions and protections. Future accepted commits
allocate a profile-wide monotonic sequence in the existing SQLite transaction;
older sequence values and exact receipts remain unchanged. The current Space
controls reads, not the original history Space. Space deletion retains commit
records still referenced by transferred pages and purges unowned ones. Minimal
operation and page tombstones prevent stale replay or recreation after purge.
Shared transactions may retain revisions across several current owners.
Minimal retired revision references preserve verification of immutable receipts
after purging a subset; content bytes are removed. These references disappear
with the commit once no live page/protection/prepared-media reference remains.
This preserves the existing one-Core/one-writer save path; the clock is internal
ordering, not a product version number or a cross-device sync protocol. Core assigns each new Space an immutable `createdAt` UTC
ISO timestamp. Schema 10 stores it with the Space and its creation receipt;
retries, renames and avatar edits preserve it. Older Spaces expose null because
their actual creation time was not recorded. Core/CLI/MCP expose the metadata;
the graphical UI currently keeps it hidden. Space profiles include an optional avatar. The Core
catalogue accepts emoji, supported image links, and uploaded image bytes.
Uploaded avatars share the immutable media store with note attachments.
The profile transaction records the Space-scoped asset reference and
operation receipt together. Avatar reads require the owning Space and
the current avatar hash. Fresh macOS development builds resolve their per-user
app-data profile and create the first Space from its name. Installed startup and
CLI/MCP discover the same private per-profile connection, and can attach to or
start that one owner without a window. Its kernel-exclusive listener and the
existing SQLite fence prevent a second writer. Device-local credentials can be
rotated or revoked and may grant reads only. Runtime rechecks credentials per
request and Core enforces the admitted scopes. A bundle change may stop an idle
owner only; live windows or requests refuse handover. OS account ownership is
the local trust boundary. Physical alias fencing, broader security/durability
qualification and distribution remain open. See the
[storage comparison and verification](foundation/rebuild/space-storage-research.md).
Schema 11 adds folder records to the same profile. Each folder has a stable ID,
owning Space, area and nullable parent folder ID. SQLite constrains parents to
the same Space and area. Schema 22 removes sibling-name uniqueness: folder
identity is its ID, and identical names are allowed at every parent. Normalised
names remain a sort key only. Core shares creation, listing and scoped icon reads across
desktop, CLI and MCP. Creation commits the folder, icon reference and retry
receipt together. The live Notes sidebar reads those records and keeps its
navigation state with the window. See the [folder commands](development.md#folder-commands).
Schema 12 adds guarded folder metadata operation receipts. `folder.rename` and
`folder.update` use an expected revision and commit metadata, icon reachability
and the receipt in the existing profile transaction. Exact replay returns the
original result even after later edits. A nonempty update patch can edit name,
description and icon together, advancing the revision once. Omitted fields are
preserved; null clears description/icon. `folder.rename` is a convenience using
the same validation and transaction. These edits preserve the folder ID, parent,
descendants and creation date. The sidebar Edit action prefills the shared
creation dialog, and Change icon uses the row-anchored IconPicker, with all changes
routed through the same Core used by CLI/MCP. Close waits for admitted folder
changes and image preparation; unresolved outcomes retain their retry identity.
`folder.move` uses the same schema12 receipts and profile transaction, so no new
writer or migration is needed. Core checks profile read/write access; storage
checks the source revision, destination Space/area and cycles.
The transaction keeps folder IDs and creation dates, reparents the root, transfers
every descendant to the new Space and registers uploaded icon reachability there
before updating ownership. Cross-Space transfers advance all affected revisions;
within one Space only the moved root changes. A same-location request records a
no-op. Exact retries return the saved result before inspecting the current folder
location; receipts remain scoped to their source Space and are removed with it.
WindowWorkspace shares its pending-folder mutation/close guard across edits and
moves. Sidebar selection, human CLI and named MCP all call this catalogue command.
The picker filters impossible choices for presentation; storage revalidates them
transactionally. Current folders hold subfolders and placed notes. Transfer includes every
contained note and owned task, including historical, inactive and protected data.
Area conversion and durable folder activity remain separate capabilities.

folder.move accepts optional position (anchorFolderId, edge, expectedViewRevision).
Core's placeResource applies the current sibling sort and placement; the existing
profile transaction materializes those siblings and atomically commits hierarchy,
destination Manual/order, old-parent order cleanup and the original actor-bound
receipt. Same-parent placement does not edit the folder. UI, CLI and MCP share
this operation; there is no drag-specific writer or second transaction coordinator.
The pure folderMoveError policy supplies both hover eligibility and transactional
validation, while database constraints remain final. No schema change is needed.

Schema 16 adopts one recoverable folder lifecycle: Active, Trash and
permanent deletion. The temporary schema15 archived flag is folded into
trashed_at (an existing Trash date wins); the archived column, command and
reply fields are retired. Core resolves inherited Trash from the same hierarchy:
each folder retains its own UTC trashedAt; restoring a trashed ancestor does
not restore independently trashed descendants. Normal folder.list reads active
rows, with trashed/all filters for headless access and the future Trash view.
Core guards permission, expected revision and exact retry; purge requires
effective Trash and exact current folder name. Hidden folders retain names,
favorites, hierarchy and collection settings until purge. ProfileSpaceStore
retains operation IDs, and ProfileSpaces serializes admitted profile requests
so retired IDs cannot republish an icon before their transactional rejection.

Permanent purge uses the existing profile transaction and durable asset
cleanup queue. It removes subtree rows, activity, views, manual-order references
and obsolete receipts; minimal tombstones prevent stale recreation. Candidate
icon hashes are checked against every Space grant, current/historical folder
and Space-avatar references, saved page links and prepared-media receipts.
Only unreferenced candidates are removed by the existing filesystem owner.
Schema21 extends this purge to contained notes, owned tasks and their history. The shared
sidebar catalog's Move to Trash uses folder.trash via WindowWorkspace's existing
pending-operation and close guard. The immediate action’s Undo toast uses the
existing move-feedback owner and undo guard; Undo invokes folder.restore using
the accepted revision and captured operation ID. CLI and named MCP use the same command.
The Trash collection view remains deferred; Note placement and lifecycle
wiring are described below.

Schema 13 separates item dates, activity and container views. Existing folder
createdAt/updatedAt remain authoritative. PageOperations supplies a validated UTC
commit timestamp; the existing root/head transaction writes page_metadata dates
for changed accepted heads, preserving independent metadata fields. Creation stays immutable, no-op/protection/read paths
do not edit dates, and historical page times remain null. resource.metadata.list
projects the same createdAt/lastEditedAt/lastOpenedAt contract for folder and page
identities; notes and tasks already use the page path, with future page forms
reusing it rather than introducing another writer.

Schema 17 adds current note description and an independent guarded metadata
revision to page_metadata. ProfileSpaces admits page.metadata.list/update
through the existing profile resource path; SqliteProfile updates the metadata
row, last-edited date and resource operation receipt in one transaction.
New and existing notes start without description, revision 1. Accepted patches
increment that numeric revision, not the document head or sequence. Content
saves preserve metadata; historical page.read remains the historical document.
The saved-note title-section menu reveals/focuses the Markdown-main description
primitive below the title. Its public ProseMirror widget is a non-document
React host: no description node, editor remount or version-history mutation.
WindowWorkspace owns the per-note pending text, displayed revision, debounce,
flush and exact receipt recovery. A peer conflict preserves the draft and
blocks close until resolved; Escape discards unadmitted text, not admitted
operations. Clearing hides the field and restores the menu action. No success
toast. Task metadata, version-restoration UX and page placement are outside
this slice.

Schema 18 extends current note metadata with a nullable icon and a scoped
uploaded-image hash. The existing guarded page.metadata.update admits a
nonempty patch of description and/or icon; omitted fields are preserved.
Existing notes and historical metadata receipts from schema 17 receive a null
icon without changing the recorded revision or dates. Emoji, supported linked
images and validated uploaded images use the same avatar contract and immutable
media store as folders and Spaces. page.icon.read authorizes the current note
and hash, not arbitrary objects or historical receipts. Folder purge accounts
for current note icon reachability and historical note metadata receipts.
The existing title-section controls and picker are shared with the preview;
saved icons render in the header and breadcrumb from the current metadata
projection and scoped image bytes. WindowWorkspace serializes icon admission
and description drafts, retains exact uncertain writes and drains them before
close. Icon-only edits do not change document content/head/sequence. No success
toast or separate metadata save action.

Schema 19 adds a checked default-false favorite field to current note metadata
and upgrades older metadata receipts to their original unfavorited state.
The existing page.metadata.update, revision and resource operation transaction
accept explicit favorite true/false alongside icon and description. Like
folder metadata, accepted changes advance the metadata revision and Last
edited date; they do not change document head, sequence, creation date,
opening activity or context history. WindowWorkspace shares one admission
and close guard for non-description metadata actions and coordinates pending
description drafts. Topbar button and sidebar menus call the same guarded
operation; Favorites is a window projection of current note metadata and
page index alongside favorite folders, ordered by shared typed name sort.
No persisted Favorites list or membership writer is added.

Recents is the same kind of window projection, under Favorites and above Folders: the notes and templates most recently
*edited* (the resource's `lastEditedAt`, the Last edited column, so opening or browsing never reorders it; a favorite, icon,
description or move also counts as an edit). Daily Notes and Trash are left out, at most ten are listed
(`RECENT_MAX` in `features/sidebar/notes/recentNotes.mjs`), and nothing is stored for it. Favorites and Recents each show five
rows (`SIDEBAR_PREVIEW`) and end with the shared "N more" / "Show less" row (`ShowMoreEntry`); the choice is window state in
`limits.favorites` and `limits.recent`, and `sections.recent` is its collapse flag (a state saved before Recent existed reads
as open).

Schema 20 prepares note placement in the current page_metadata owner with a
nullable parent_folder_id referencing the actual folder identity, indexed by
Space and parent. Existing notes and historical metadata receipts have null
location (conceptual Inbox); the strict page metadata list/update result
includes parentFolderId, but the metadata patch does not admit placement.
Profile reopen validates that non-null membership belongs to a note and a
Notes-area folder in the same Space; the folder foreign key protects parent
existence. Schema21 enables atomic creation/movement with inherited lifecycle and
retained-context settlement. Membership stays with this metadata owner,
without fabricating a content revision or a second location writer.

WindowNavigation can represent an empty pane without inventing a page. Its
confirmed-unavailable reference reconciliation retains existing tabs/panes,
uses eligible history and checkpoints the resulting layout before publication.
WindowWorkspace and SurfaceRegistry do not prime an editor for an empty pane.
The shared app shows the existing empty Space surface instead of note
controls for that pane. Lifecycle operations must settle affected contexts
and supply confirmed identities before using this path; a missing list
entry is not sufficient. Daily Notes fallback remains deferred.

New subfolder is a catalogue creation-group action, available in folder
menus through the existing creation dialog and folder.create. The
folder-row + creates a note directly in that folder; heading + creates a
root folder. Safe membership and dependent movement/lifecycle share Core. Copy link changes only
the existing copy-path catalogue label; no command or link resolver is added.

resource.opened records explicit actual page-opening activity separately, with
an exact retry receipt and a nondecreasing timestamp. It never changes content
heads, revision history or last-edited dates. Passive reads, editor preparation,
restoration, search and caret expansion do not count. Current folder rows only
open their folder page and select it; opening a folder page does not yet record
`resource.opened`, so Last opened stays note-only until that is wired.
The profile's activity is shared by its windows and remains separate from future
shared content/sync. Folder moves atomically transfer their activity and attached
container settings; deleting a Space purges the new records as well.

collection.view.list/update shares one guarded configuration per Space, area and
nullable parent. Each level has independent Name, Created, Last edited, Last
opened and Manual selection. A level with no saved choice is ordered by Last
edited, newest first (Core's `defaultCollectionSort`); dragging an item saves
Manual. Names start A–Z, dates newest first, and choosing
an active nonmanual key reverses it. Missing dates stay last in both directions;
ties use name and typed identity. A manual order is a saved sequence of typed
folder/page IDs, retained through other sorts; new/unlisted items follow by name.
UI, human CLI and named MCP share this contract and Core's sortResources helper.
The UI reads every keyset page before sorting a container. The next drag adapter
must call this view operation; no drag implementation is part of this slice.

WindowWorkspace owns a version2 opaque window-state envelope containing the
unchanged WindowNavigation snapshot plus validated sidebar state. Active sidebar
view, section/folder disclosure, Show more, selected row, visibility and width
persist through its existing debounce, revision, checkpoint and close guard.
These remain per-window/per-Space; they do not force another window's disclosure.
Existing version1 navigation snapshots load into this envelope on the next save.
WindowNavigation still owns navigation only; WindowStateStore stays opaque.

Structured canonical roots are not .md; Markdown remains a future interchange path
with explicit loss reporting, not a retained full/compact renderer or dual writer.

The current schema2 document has one structured title followed by paragraphs,
H1–H6 headings, separators, ordered/unordered list rows, inline-task references,
image references or tables. Top-level blocks have stable identities, explicit
indent and optional visual parent identity. Tables contain stable row, cell and
text-container identities in the same document; the parent PM view owns editable
table content while its NodeView owns axis-button chrome. Title
and body share one Y fragment and one origin history. Plain title is derived; UI,
CLI and MCP write the same structured content contract. The `page.update`
`patch.title` shortcut is translated by Core into that existing structured title
node, preserving its ID and body and refusing to flatten rich inline content.
It is an input convenience, never a second stored title or history owner.
Optional guarded `metadata` on the same command reuses the profile metadata
write in the existing root/receipt transaction; both head and metadata guards
must pass. Metadata-only edits retain `page.metadata.update` and its independent
history semantics. Shared inline reference/date/
link schema exists;61 adds the shared React slash menu and deterministic block
insertion. Flat list transforms, derived markers, body hard breaks and shared
formatting are implemented. Task remains an independent page kind, referenced
inline until explicit page conversion. Full body/cover/embed/property UI scope
remains a target beyond this slice. Table insertion, keyboard modes, axis
addition and history/rebase guards are described in
[table insertion](foundation/rebuild/table-insertion.md). Tables and other content components
must implement the retained product/keyboard contracts. No existing-user migration,
legacy façade or old-layout controller must survive for its own sake.

Retired: apps/app in full (including both Markdown renderers, old domain/vault/native
persistence), automation tied to that app, old Foundation demo entry/package names,
duplicate draft-only DesktopSession, proof-only native host, research executables and
obsolete app architecture/governance documentation. Selected mechanisms moved once;
useful media/stdio test fixtures moved into runtime tests. Git history is the archive.

## Tasks milestone boundary

Tasks already use their own `kind: task` in the same page/root, Core and
EditorSession path; ordinary notes, Daily Notes and templates use `kind: note`
with different note roles. A note's task block references the existing task
entity. `pageEnabled` controls availability of its full task page, not inline
title editability or its existence as a separate note. Page-enabled task titles
remain editable through the same retained inline session; only the trailing
action opens the page and the body stays hidden inline. `TaskState` now admits either
the existing noteId/blockId placement or null for both (Inbox); Inbox is always
active and page-ready. Core `page.create kind:task` defaults to initial Inbox state,
and `task.update` shares guarded completion/reopen with note-owned tasks.
Both codecs use Core's initial-state policy when an older standalone root lacks
the field, without rewriting its bytes/head/history. The first semantic write
persists current state through the existing root/receipt transaction. No SQLite
schema or secondary task writer is introduced. `CoreClient` validates task state
on reads; editor updates cannot independently change it.

Human `tasks create/complete/reopen` and named MCP `clutter_task_update` use that
same catalogue. Optional `page.create.inNote { noteId, expectedHead, blockId }`
creates a page-ready task and appends its block to a note in one guarded commit.
The existing note/task planner owns both roots; the receipt's primary page is
the new task. Omission means Inbox. Invalid, stale or trashed destinations refuse
without fallback. Profile creation sources and the existing host resource group
settle retained destination edits first; exact receipt replay needs no new hold.
A head made stale by settlement still refuses. Note role eligibility and task
nesting restrictions are unchanged.

`task.move` is a profile command because it can span Spaces. ProfileSpaces and
pure task-placement planning validate the task, current placement and explicit
source/destination heads. Creation and movement share the append helper. PM/Y
uses the existing structural deleteBlocks transform for removal, including the
identified final-body paragraph fix. The profile transaction transfers existing
history/media/protections with transferPages and invokes the existing root writer
for each affected Space before storing one public, Space-qualified move result.
There is no second task history table or writer. Same-note moves keep their
block and position; Inbox is always page-ready. Host admission settles affected
task/source/destination notes in both Spaces. Only the transferred task becomes
unavailable in source windows. Accepted task-owner changes notify retained page
breadcrumbs/read-only state even if the list has already published the same head.
Human tasks move, raw/generic peers and named clutter_task_move share the command.
TaskState now carries optional due: a date-only calendar day or fixed UTC
instant/original named zone. Existing page.create/task.update owns set/clear,
including selected-note creation, without extra tables or writers. Both codecs
validate the shared state; old roots omit due unchanged. Core taskDueStatus takes
explicit now/current zone and derives dueToday/overdue through the shared
library-backed calendar-day conversion;
no timer or overdue flag is stored. UI date-fns/formatting/clock ownership is
unchanged. Repeat and accepted-state task discovery are implemented; graphical
creation/Move/date/sidebar wiring remains a later slice. Future initiating-page navigation must use existing guarded Space/window
switching; an external transfer never switches unrelated windows.
See the [current source audit and proposed slices](foundation/rebuild/stage3-implementation-plan.md#tasks-milestone--27-december-2026-architecture-audit).
Do not introduce a new task service, note role, copied body, independent
completion table or UI-only scheduling policy merely to fill those gaps.
The [latest task UX](foundation/rebuild/stage3-ux.md#task-workspace-and-creation--approved-26-december-2026)
and product behaviour replace earlier separate-date/empty-repeat-body proposals.

## Accepted task queries

`task.list` is a Space-scoped read in the existing catalogue/SpaceService path.
It projects current accepted task roots, with all/Inbox/note/day/Focus filters and
an optional completion filter. The task query owner shares one membership policy
with CoreClient reply validation, and uses taskDueStatus/taskDueDay for all date
facts. Results carry title, task state, cover reference, head and sequence from
the same root, with dueToday/overdue. There is no body, stored query index or UI
copy of accepted task data. Clients can refresh through the existing accepted-change hints;
queries themselves do not write revisions, receipts or opening activity.

Inactive tasks are excluded. SpaceStore.noteStatus reads the owning note through
the existing SqliteProfile metadata/inherited folder lifecycle resolver, so a
trashed note or ancestor hides its tasks. Inbox is the task's null note placement,
including tasks with dates. Missing referenced ownership refuses instead of
returning a fabricated empty result. Daily Note ownership remains eligible. The single Core taskOwnerAllowsDiscovery
predicate excludes template-owned tasks using the existing pageRole port, for
all task.list filters and generic page.list task roots. Template content remains
editable through explicit reads and commands; new copies owned by ordinary/Daily
Notes are discoverable. No role checks belong in individual views, and no
visibility flag or task.active semantic change is stored. WindowWorkspace refreshes
task summaries through Core page.list rather than admitting editor checkouts
straight into the shared discovery index (including Recently opened).

Day selects the current due calendar day in the supplied/current local zone.
Focus selects only incomplete due-today/overdue tasks. It does not synthesise
future repeat occurrences or completion history. Core captures one now/zone
context and returns it; explicit read-only overrides allow consistent day and
paging reads without rescheduling anything. Identity-keyset pagination defaults
to50 and caps at100, with per-row revisions rather than a historical snapshot
across requests. Sidebar display order and Today section layout remain UI work.

The Tasks sidebar reads tasks through this same all/Focus catalogue. Notes reads
omit the optional completed filter so completed/total progress uses both states
from the same paged projection; Focus retains completed:false. The transient
Notes groups join task.noteId to the existing page/metadata projections,
exclude Inbox placement and use the shared name sorter/date presentation. They
do not depend on the active page. Note opening stays with WindowWorkspace; task
completion/conversion stays with the retained EditorWorkspace command queue.
Notes render the existing SidebarNoteEntry without a per-note disclosure or
inline task children. It retains note/Daily Note identities and opens the note;
its trailing slot holds shared Progress with completed/total counts. Groups keep
only transient counts, not child rows or body copies, and retain the existing
open-task membership rule: completed-only notes leave the section. Note expansion
state, caret identities and hierarchy handlers are retired from this sidebar.
SidebarNoteEntry shares one presentation between plain navigation and its
existing menu-enabled callers; absent menus do not mount a fabricated menu/picker.
Revalidation preserves a successful read, including an empty Focus, until its
replacement settles; it does not render another initial-loading state on each
save hint. Rows decorate their Core query titles with WindowWorkspace's existing
live title presentation without changing query heads, ownership or due facts.

Focus tasks use the feature-owned SidebarTaskEntry, composed
from one Entry with a leading Checkbox and trailing due label. Entry owns the
entire row's layout, indentation, hover/selection and activation. Its shared
nested-control guard leaves completion to Checkbox; row controls inherit the
row's sequential eligibility and focus recovery rather than adding a second
task navigation identity. The feature supplies existing Core-backed callbacks.

`components/progress/Progress` owns a stateless filled pie data mark and the
value/max caption. It takes generic numeric value/max and an accessible label,
clamps out-of-range/non-finite input, and renders empty/full states without an
invalid arc or zero-range ARIA progressbar. It has no feature/native dependency,
task semantics, timers, stored counters or writes. Token CSS pairs the 14px mark
with 12px caption text on a 16px line, 4px gap and shared icon stroke; the sector
and its inset outer circle use the existing accent and tertiary text palette.
App.css owns its stylesheet registration. Its production story covers empty,
partial, half, full and bounded values; the existing sidebar spec covers placement,
hover visibility and computed sizing. Execution status belongs in the task ledger.

## Shared recurrence calculation

`DateValue` is Core's single calendar-day/fixed-instant-and-zone value; task due
fields reuse it without a storage-format change. `recurrence.ts` owns the pure
next-occurrence calculation, exposed through the existing catalogue as
`recurrence.next`, admitted by ProfileSpaces and validated by CoreClient. No
Space is required and no page, receipt, history or clock is written. UI, raw CLI
and named/generic MCP use the same calculation. The original anchor and explicit
cutoff are independent, so skipped or clamped dates never replace the anchor.

Pinned public rrule-temporal/Temporal APIs own calendar arithmetic, intervals,
weekday filtering, count/until and zone transitions. `invalidDate: previous`
selects Gregorian SKIP=BACKWARD for the approved monthly last-valid-day rule;
otherwise invalid dates are omitted. The query has bounded work and refuses a
failed calculation instead of inventing a date or pretending the schedule ended.
Only this Core module may import these browser-safe dependencies; Core still
excludes framework/platform imports. `calendarDayAt` shares the library-backed
local-day conversion between classification and repeat completion.

TaskState.repeat retains the original anchor and shared rule in the same task
root. Existing page.create/task.update accept configuration; task.update completion
advances due and leaves the same task incomplete, or completes its final finite
occurrence. The existing root/receipt transaction makes replay safe. Core captures
its injected/default clock once and uses that same timestamp for advancement and
commit; local-date completion uses the injected/current local timezone. No new
SQLite schema, scheduler, completion-log owner or occurrence page. Text/conversion
history stays with its retained context; repeat completion does not register an
Undo action, and old ordinary completion actions refuse against a repeating task.
Graphical picker/sidebar discovery and wiring remain subsequent work.

## Shared date presentation

The reusable UI SchedulePicker composes Calendar with replacement ScheduleTimeMenu
and ScheduleRepeatMenu views in one panel. Their choices stage a local draft;
only the calendar's Done applies it. The caller owns the Overlay lifetime and
receives {date, time, repeat} input. The shared Menu owns navigation/back and
Overlay owns dismissal/focus. The Time input's native pattern owns syntax;
timePresets projects admitted hour/minute prefixes onto the existing choices.
Live selection keeps raw text/focus and the menu open; clear removes time, while
Back retains the current draft. Complete custom times remain supported. Existing
MenuItem selected props paint the chosen row; no custom keyboard owner is added.
Optional Enter admission reuses the shared composition/modifier/repeat-key guard. Custom
repeat expands inline with the existing OverflowMenu unit picker and weekday
buttons; the final UI has no ending controls. Shared Input.css hides native
number steppers without replacing number validation or its min/max/step rules.
Custom rule validation reuses Core's public parser; no recurrence calculation,
time-zone conversion, command, storage or task state is added to shared controls.
Daily Note callers continue to use the date-only Calendar. The current catalogue
is a component preview with synthetic state, not graphical task scheduling wiring.

The existing calendar date helpers in `packages/ui/src/components/calendar/dates/`
own UI date presentation. `dateDisplay.mjs` is the only formatter for collection
timestamps, Daily Note titles, date atoms, task due labels and ordinal create-card badges;
native Intl supplies localised date/relative labels, and pinned UI-only
date-fns supplies calendar date arithmetic and ordinal formatting. Structural
calendar labels remain independent of activity/date title policy. See the
[approved date UX](foundation/rebuild/stage3-ux.md#date-presentation--25-december-2026).
`dateClock.mjs` owns one minute-aligned timer per UI realm, refresh on focus
and visibility change, and calendar-day-only subscriptions for title and date
atom updates. It stops when unused. Activity labels refresh at minute resolution.
No date storage, sorting or Core/CLI/MCP contract changes: time stamps remain
UTC instants, date-only values remain calendar days. The editor receives UI
formatting and clock callbacks through its existing browser composition options;
the PM date NodeView preserves the raw ISO attribute and body serialization,
while the Daily Note date is normal read-only React heading text driven by the
same calendar-day subscription, outside the body editor. The schema's immutable
empty title node is hidden and skipped by public PM selection/navigation APIs;
it no longer generates the date label or subscribes to title redraws. Read-only
card bodies use the shared inline date view.
No app-wide duplicate stored clock, extra history owner, task scheduler or
native/platform-specific formatter is introduced.

## Mandatory architecture rules

Confirmed by the user on 2026-12-18. These rules formalize the existing
Structured foundation and apply to every implementation, import, fix, and
refactor.

### Authority when using Markdown main

Use this document for Structured architecture, root AGENTS for file placement,
and the [working rules](foundation/AGENTS.md) for implementation and verification.
The [product contracts](foundation/product-contracts.md), [Stage 3 UX](foundation/rebuild/stage3-ux.md),
and [table contract](foundation/table-interaction-contract.md) own approved behavior.

Markdown main is a reference for layout, components, tokens, CSS, labels, and
interactions. Evaluate its code and tests against the Structured contracts
before adapting them. Its folder structure, domain services, persistence,
editor controllers, and agent instructions belong to that implementation.
The implementation target here is the Structured package and ownership map above.
Resolve a conflict in behavior or architecture with the user before changing
an accepted contract. A reference implementation or passing test alone confers
no authority to change that contract.

### Existing owners every change must respect

1. **Shared document operations.** UI, CLI, and MCP are clients of the same
   Core command catalog and operation path. A new document or task operation
   belongs in Core and its existing ports. Each adapter handles its transport and
   presentation. Core validates requests, permissions, revisions, and domain
   rules. Keep retry identity, uncertain outcomes, and conflicts with their
   existing owners.
2. **Editing and history.** ProseMirror/Yjs and the existing EditorSession
   path own editable content, selection, and context history. React owns
   surrounding UI. Use the retained surface and session lifecycle when
   composing the page. Durable edits follow the existing Core/session path.
3. **Windows and context.** WindowNavigation and WindowWorkspace own tabs,
   panes, and navigation. Capture the clicked resource or originating editing
   context when invoking an action. Async results must respect target identity,
   lifecycle, and the current publication/focus policy. Close and quit guard
   pending work in all retained contexts.
4. **Storage and platform.** Desktop runtime implements the existing storage
   and transport ports. Tauri and native adapters own OS mechanisms. Route
   product semantics to their shared owner. Shared UI, editor, and Core keep
   their declared package and platform boundaries.
5. **UI composition.** Reuse shared components, tokens, interactions, overlays,
   and resource menu definitions. Features supply product-specific content and
   callbacks. Follow the [shared resource menu rules](#shared-resource-menus)
   for labels, availability, grouping, and ordering. A window or local display
   action uses its UI owner. Its scope determines whether a Core command is
   appropriate.

### Required review for each task

Before implementation, identify the live entry point, existing owner, affected
callers, relevant contracts, and checks. For code adapted from main, inspect its
imports, hooks, controllers, styles, assets, and tests. Port the component files
and their styles for the authorized slice. Preserve the approved layout and
interactions while mapping dependencies to Structured's existing owners.
Review visible states, input feedback, keyboard behavior, and focus against
the source before reporting completion.

During an authorized UI preview, keep sample state with its feature. When live
wiring is in scope, reuse the existing operation or implement the missing
operation in Core before enabling the document-changing action. The live New
tab's Task creation and Search remain visible and disabled with an unavailable
reason until their real discovery/creation wiring exists; live task/tag views
must not imply that unimplemented discovery has returned an empty result.
Sample states belong to previews, not accepted data.

Core's substantive body-content predicate owns Daily Note activity; the
editor's structural body-preview predicate owns renderability. A blank
heading or list can be rendered without counting as substantive activity.
Do not use one predicate to substitute for the other.

Before reporting completion, review the actual diff for duplicated semantics,
state, write paths, histories, and imported legacy dependencies. Verify the
affected entry points and run `npm run check:boundaries` for source changes.
The checker enforces package directions, shared UI independence, and retired
source/dependency removal. Source review and behavior checks cover ownership
and semantics beyond those mechanical checks. Extend the existing checker
when a change introduces a new mechanically enforceable boundary.

Record evidence and remaining checks in the existing task ledger. Scale checks
to the changed behavior and distinguish source, automated, and native results.
A change to accepted architecture needs the user's explicit decision and a
coordinated update to the affected owners, contracts, tests, and documentation.

### Shared component contracts

A control in `packages/ui/src/components/` is a contract shared by every
caller, not a detail of its first one. Adding or changing one requires:

1. **A story that renders the production component.** Stories live in
   `tools/storybook/stories/`, import the component and `App.css`, and cover
   its supported variants, sizes and states in both themes. A story never
   copies markup, styles, state or interaction logic. Presentation scaffolding
   stays in `tools/storybook/storyHelpers.jsx`. The boundary checker fails a
   component folder that no story renders.
2. **Contracts for the behavior it owns**, asserted where that behavior can be
   observed (see the verification table in the
   [working rules](foundation/AGENTS.md#shared-component-verification)):
   - *Popup triggers* (menu, popover, picker, dialog launcher) set
     `aria-haspopup` and a boolean `aria-expanded` that follows the open
     state. A trigger inside a hover- or focus-revealed slot stays revealed,
     and keeps its hover treatment, for as long as it is expanded. The
     component that hides the slot owns this, so callers do not re-implement it
     with their own prop. A picker handed off from a menu (`useMenuHandoff`)
     anchors on the same trigger after the menu has closed, so the trigger stays
     expanded through the handoff (`OverflowMenu` `handoffOpen`).
   - *Overlays* dismiss the topmost layer first on Escape and dismiss on an
     outside click unless they are not dismissible. Focus returns to the opener
     only when the overlay was opened and closed with the keyboard. An action
     that hands focus to a field it mounts suppresses that return once. A modal
     contains focus. A picker (icon, cover, destination) is modal: it carries
     its accessible name on the Overlay, not on an inner element, so Tab cannot
     leave it. Only a menu is non-modal. A menu and the picker it hands off to
     stay separate overlays but read as one surface: `useMenuHandoff` captures
     the outgoing one and `Overlay` (`useOverlayMorph`) resizes a shared backing
     while the content changes, in both directions. Callers add no motion.
     `Overlay` owns the entrance and exit of every surface and its scrim. A
     closed overlay stays mounted and inert until its exit ends. Opening or
     closing by keyboard has no motion, and reduced motion keeps only the fade.
     A caller that renders an overlay only while it has a target wraps it in
     `OverlayPresence`, which keeps the last content until the exit ends;
     without it, removing the overlay closes it at once.
   - *Keyboard navigation* skips disabled rows, supports Home and End, and
     activates with Enter and Space. A nested control owns its own activation
     and never activates its row. Disabled rows are inert.
   - *Errors* beside a control or flow use `InlineMessage`, which owns the
     danger caption and `role="alert"`; the caller owns only placement. Loading,
     empty and recovery text belongs to its container, and app-level feedback
     uses Toast. The boundary checker rejects a hand-written `role="alert"`
     in the UI outside those owners.
3. **Tokens, not copies.** A literal that equals an existing token uses the
   token. Focus-ring offsets and hover recipes that differ between components
   are intentional until the user decides otherwise: do not merge CSS because it
   looks alike. Consolidate only where the computed result is identical, and
   show that it is.
4. **One implementation.** Search for an existing owner before adding a
   component, style, state or interaction. Retire the superseded copy in the
   same change.

5. **Icon artwork carries no stroke width.** `AppIcon` owns the stroke
   (`DEFAULT_ICON_STROKE_WIDTH`, mirrored by `--icon-stroke`, 1.2) and draws it
   in screen pixels at every size. A file in `components/icon/svg/` sets only
   `stroke="currentColor"`, never `strokeWidth`, `stroke-width`,
   `vector-effect` or inline `style`, so one change to the default restyles
   every icon. A thick bar or dot is drawn as a filled `rect` or `circle`, not
   a wide stroke. The canvas is `0 0 16 16` and colour is `currentColor`; the
   few exceptions are listed in `icon-svg.test.mjs`, and a new exception needs
   an explicit user decision. A new icon is imported only by `iconRegistry.ts`. Sizes, keylines, the radius scale and gap rules are in
   [foundation/icon-guidelines.md](foundation/icon-guidelines.md); `npm run check:icons` measures them.

A contract failure is fixed at the owning component. Do not weaken the test,
and do not add a new violation to the accessibility allow-list in
`tools/playwright/catalogue.spec.mjs`; that list records existing production
findings with a reason, and an entry that no longer occurs must be deleted.

### Window disposition after Space deletion

The runtime owner tracks live window connections independently of content data.
Its Space admission mechanism registers folder moves against both affected
Spaces before starting work. Space deletion refuses new work and waits for
all admitted requests involving its Space, whether source or destination.
Core remains the owner of permission, transaction and lifecycle semantics.
After the shared Core deletion succeeds, it sends a close disposition to windows
showing that Space. When every open window showed it, retain the initiating UI
window, or the first connected affected window for a headless deletion. The
survivor uses its own most-recent available Space, then the first listed Space,
then Welcome. The existing window-state store persists visited Space IDs.

Shared UI disposes the deleted Space’s editing contexts before following the
disposition. Native window closure uses the scoped bridge and ordinary close
guard. WindowNavigation and WindowWorkspace retain their tab, pane, history
and view responsibilities. CLI and MCP adapters retain their transport role.

## Note placement and lifecycle

`page.create` accepts an optional Notes folder and commits membership with the
new root and receipt. Invalid/inactive destinations refuse creation; no Inbox
fallback. `page.move` checks metadata revision and content head and uses the
same transaction and transfer mechanics as folder moves. Identity, historical
roots, task ownership and media remain intact; current ownership controls access.

`page.trash` and `page.restore` change metadata only. Effective status derives
from the note's own Trash date and its folder ancestry. Accepted editor, task,
metadata and media writes recheck that status through Core and at commit;
protection can retain a pending draft without editing accepted content. Permanent
purge requires effective Trash, current metadata revision/head and explicit
confirmation, and shares the folder purge/asset-cleanup mechanism.

The installed owner reserves affected Spaces, drains earlier admitted operations,
and asks every live source window to settle the Core-projected note/task group
before Trash, purge or cross-Space transfer. Editor saves remain admitted during
settlement; new placement changes wait. A refusal, disconnect or timeout cancels
the mutation. WindowWorkspace freezes/flushes affected retained contexts using
existing sessions and exact pending operations. Reversible Trash preserves all
views and shows the shared banner in read mode. Confirmed purge or cross-Space
transfer reconciles local navigation and retires saved source contexts through
the existing surface registry. Failed transport retains pending state for exact
retry/reconciliation. The host supplies coordination mechanisms only.

A note's `role` is `note`, `daily-note` or `template`, and it decides its area: a template lives in Templates (`folders.area = 'templates'`, or the top level of Templates), every other note in Notes. A Daily Note has no folder, is not movable or duplicable, and a Trash restore refuses while its day is taken. Core and the store share one destination check (`assertNoteDestination`).

## Resource duplication

Note and folder Duplicate use `page.duplicate` and `folder.duplicate` through
ProfileSpaces. Core projects the whole copy and remaps folder, page, owned-task,
block and attachment identities using the existing PageEngine codec; SQLite
guards source snapshots and commits the subtree, current metadata, remapped
container sorts, fresh page history and retry result in one profile transaction.
The existing root/head/reference writer joins that transaction. Immutable asset
bytes are reused with new attachment identities and independent reachability.
Only the selected root receives the literal `Copy of ` prefix. An untitled note's
copy stays untitled (the UI shows its placeholder), so Core never stores a bare
`Copy of ` or the UI's placeholder word. Child names,
rich content, task values and outgoing note-reference targets are preserved.
Core explicitly sets favorite=false for every copied note and folder, including
descendants; source metadata remains unchanged. The typed duplication plan
carries that policy to the existing SQLite writer for all clients.
Only active folders and notes are eligible. A trashed folder excludes its whole
branch, and directly trashed notes are omitted. One Core selection policy owns
planning, source settlement and the transaction's membership guard. Copied
manual orders omit excluded resources. Task completion, dates and properties
remain unchanged for included notes.
No revision history, opening activity, contexts or navigation state are copied.
Normal name/content size limits still apply and a refused copy writes nothing.
The installed owner settles retained source note/task groups through its existing
window coordinator before taking the snapshot. WindowWorkspace retains exact
uncertain requests under its existing pending-operation/close guard. UI refreshes
the projections without expanding or renaming the result. Sidebar Duplicate
keeps the current view; the note topbar opens the accepted copy in its invoking
pane through existing navigation, unless newer user navigation supersedes it.
An uncertain retry retains the exact operation and reveal intent. Accepted
receipts replay without settling or reinspecting sources. The folder page
top bar offers Duplicate through the same Core command. CLI/MCP never change
graphical navigation.

Ordinary `page.create` (content and properties omitted) resolves the destination Notes folder's active default template in Core; it copies the same note/owned-task identity plan in one transaction under the requested new page ID and original creation receipt. Explicit content or properties bypass the default. An explicit template selection is `page.duplicate` with `fromTemplate { parentFolderId, role? }`: the copy has the template's title, fresh identities and no favorite. An omitted role or role note creates an ordinary note in Notes; role template creates a template in Templates. Null denotes the chosen area's top level. Core and the store guard the active destination against that role. CLI `pages from-template --template` and the named MCP duplicate tool use this same operation; the original template and any folder default remain unchanged. Duplicating a template or a Templates folder keeps the copy a template, and a folder copy never keeps the original's default template.

Create, Rename, Edit, Move and Duplicate consistently allow identical folder
names. Schema 22 drops the old unique index on existing profiles; parent, area,
Space, lifecycle, revision and ID constraints remain authoritative.

## Shared resource menus

Define shared menu actions in `packages/ui/src/features/resource-actions/`.
`resourceActions.ts` owns the action IDs, labels, icons, groups and default
order. `resourceMenuProfiles.ts` lists the action IDs each resource type
offers. Edit a profile to add or remove an action from all menus for that
resource type. Edit the catalog to change a shared label, icon, group, or
default position. The catalog sets the group order and the order of actions
within each group.

Create, the Space selector, and Help have launcher profiles in
`resourceMenuProfiles.ts`. Their builders use the same catalog order and
group dividers. Launcher handlers receive no resource ID. The sidebar controls
the triggers and open state. The Space selector shows the current Space
before the catalog actions in the shared menu body.
Apply this structure when bringing menus over from Markdown main. Use main
to check labels, icons, order, and interaction behavior.

The page title section has a separate profile for Change icon, Cover image,
Description, and Properties. The visible icon opens the picker directly.
Change icon appears in the title-section menu when the sample has no icon.
The title-section and note profiles use the same catalog and menu builder.

`buildResourceMenu.ts` applies the profile to the catalog order, adds
dividers between visible groups, and binds each enabled action to the
supplied resource ID. The item's current state and available handler
determine availability. Sidebar, page topbar and collection use this
builder and the shared Menu and Overlay components. Each screen owns
its trigger, menu placement and focus return.

When the same note and capabilities are available, every single-note menu uses
the same items and order. Put any approved screen-specific exception in the
shared menu rules. Pass the clicked note's ID for a context menu, even when
another note is open. Build multi-selection menus from the actions that
explicitly support a batch and apply to the entire selection. Keep controls
such as the Folders heading's Sort by menu with the UI whose state they change.

Menu action IDs identify UI intent. A handler for a real note change calls
the existing Core command. Add any missing data operation to Core before
enabling it in production. The app, CLI and MCP use that same operation
subject to their permissions. Core checks the resource state at execution.
Opening a tab belongs to the window, and revealing a file belongs to the
platform host. Sample operations belong with the sample data and operate in
the current window session.

When adding, removing, or renaming a resource action, edit its shared
definition and verify the affected menu entry points. Check that the action
is enabled only when it is available, calls the intended resource once, and
uses the same Core path as other authorized clients for a saved change.

The shared menu handoff captures the actual invoking More button, never the
transient focused menu item. Notes and folders retain row affordances and
active trigger styling while Move or Change icon replaces the menu. Pickers
reuse the root menu alignment, Overlay positioning/focus and its Escape API.
On a collection page a right-click menu has no button: `useContextMenu` runs the
same handoff from the point it opened at (`openChild`), so the picker takes the
menu's place, the item stays marked and focus returns to the item.
Escape returns to the invoking resource menu; dismissal and accepted choices
finish the flow. This is UI presentation state, not a second command owner.
Inbox's count derives from active unfiled notes in the existing page/metadata
projection; its live collection page uses the same saved-view and resource
projection as other collections. Read-mode page identity keeps its
appearance with pointer/tab/click interaction disabled; Restore uses the shared
outline button and PageBanner foreground-on-danger treatment.

## Page covers

The rounded page__document owns clipping of its opaque retained descendants
with overflow:clip. The existing page content/pane scrollports remain the
scroll owners; document clipping does not create another scroll container.
This preserves both document-side curves against the overlapping side cover.

The shared Unsplash picker uses the authenticated desktop host to browse the
existing Cloudflare Worker. The Worker owns the provider key. The app starts
browsing when the user opens the Unsplash source. The WebView loads images
from the two Unsplash CDN hosts. Search, Editorial cache, thumbnail readiness,
and display quality are presentation concerns. They do not change the document.

A saved page changes its cover through `page.update`: an Unsplash photo,
`{ provider: "link", src }` for an ordinary HTTP(S) image URL without
credentials, or `{ provider: "upload", name, mime, payload }` for an image
file (base64 input, existing 20 MiB asset limit). Local uploads use the
existing immutable asset publication and single revision-owned `cover`
attachment role, preserving original bytes and image MIME. Both codecs
derive `{ provider: "asset", attachmentId, hash }` from that attachment;
the UI displays it through the owner media URL described in Shared media
presentation. The upload payload is not document content or icon metadata.
Replacing or clearing any cover changes its attachment and external
reference atomically; historical roots retain their original links. The
existing media import/replace commands for the cover role clear an external
cover in the same revision. Historical roots that had both sources retain
their explicit external cover until a subsequent cover change.
Folders use the same shared picker, `PageWithCover` host and cover vocabulary
(Unsplash, link, upload, none) through `folder.update` patch `cover`, with
`clutter folders cover` and `folder.cover.read` for CLI/MCP. An upload is stored
as an asset reference like the folder icon; duplicate copies the cover and a
cross-Space move registers it in the destination. Linked and uploaded images retain
the existing image probe, error/retry and scoped pending-write path. They
never enter Unsplash reporting or acquire invented provider attribution.
Core checks the revision and admits the same change for UI, CLI, and MCP.
The editor codec preserves the reference with the accepted root. Editor
content updates cannot change it. An accepted Unsplash selection triggers provider
download reporting once per operation in the running owner. The saved cover
does not depend on the result of that report. Exact operation replay does
not trigger another report.

The picker uses small thumbnails. A selected cover checks its initial
display image before replacing the current cover. Shared image presentation
keeps the loaded tier on screen while a larger image decodes. Resizing changes
display URLs without modifying the stored photo reference or its credit.
Every occurrence, including a revisit, first shows the light initial tier. The
session quality hint only lets the first upgrade jump straight to the
sharpest tier already seen. Revisits used to start at that remembered tier (up
to about 7 MP). WebKit had often evicted its decoded bitmap, so the cover
stayed blank for roughly 70–190 ms while it re-decoded (measured in the native
app, 22 December 2026).

### Shared media presentation

Stored media (page icons, folder icons, Space avatars and page image
attachments, which include uploaded covers and editor image blocks) is
displayed through one owner-served URL contract. Every present and future
surface that shows stored media uses it; no surface reads bytes, creates Blob
URLs or invalidates media.

**Reference codec.** `@clutter/core` `media-reference.ts` defines the
`MediaReference` union and its one path codec,
`/media/v1/<kind>/<spaceId>/<owner ids…>/<sha256>`. IDs are restricted
to `[A-Za-z0-9_-]{1,128}` and the hash to 64 lowercase hex digits; anything
else is `INVALID_MEDIA_REFERENCE`. `mediaReadCommand` maps a reference to the
existing scoped Core read (`page.icon.read`, `folder.icon.read`,
`space.avatar.read`, `media.read`). A new media kind adds a union member and its
existing read; it never adds a second delivery path.

**Metadata-only authorisation.** Those four reads accept `payload: false`.
Core then performs the identical reference, scope and attachment checks and
returns the file metadata (`mime`, `bytes`, `hash`) without reading the vault
object. `payload: true` is not a valid value. `CoreClient` rejects a
metadata reply that carries a payload, and a full reply whose payload length
or SHA-256 does not match.

**Owner route.** The detached owner serves `GET /media/v1/...` on its loopback
origin. The route requires the HttpOnly, SameSite=Strict, `Path=/media/`
`clutter_media` cookie. The owner sets this cookie, with a random value per owner
process, on every reply authenticated with the UI token. Admin, automation and
unknown tokens never receive it, and the cookie is not a bearer credential for
`/api`. Each request runs the mapped Core read as the UI peer with read scope,
inside the owner's request context and drain tracking:

- A query string, a malformed path, an unauthorised or missing reference, or a
  reply whose hash or `image/*` MIME does not match gives `404` with
  `Cache-Control: no-store`. No cookie gives `403`, and draining gives `503`.
- `If-None-Match` equal to the content `ETag` is authorised with
  `payload: false` and answered `304`. Otherwise the full read's bytes are
  returned.
- Successful replies carry `ETag "<sha256>"`, `Cache-Control: private,
  no-cache`, `X-Content-Type-Options: nosniff`,
  `Cross-Origin-Resource-Policy: same-origin` and the CSP
  `default-src 'none'; sandbox`.

So the WebView's HTTP cache serves warm bytes, but every display revalidates
through Core. A removed, moved or purged reference stops displaying on its
next request without any UI invalidation. Identical content shares cached
bytes only after its own reference is authorised; a matching hash alone never
grants access.

**WebView storage is a disposable cache.** The Tauri window uses the
app-private persistent WebKit data store (it is no longer `incognito`), so
cached media survives relaunch and a cold open of uploaded media is a local
revalidation. Nothing durable may live in WebView storage; deleting it only
costs a refetch. Linked and Unsplash images keep their canonical remote URLs
and the browser HTTP cache. Unsplash's hotlinking terms forbid proxying, so
offline display of remote images depends on that cache and is not guaranteed.

**UI resolver.** The host (`apps/desktop/web/main.mjs`) supplies
`mediaUrl(reference)`. Shared UI consumes it only through
`components/image-picker/mediaUrl.tsx`:

- `MediaUrlProvider`, mounted around the workspace with the window's Space as the
  default `spaceId`.
- `useMediaUrl(reference)` for one slot.
- `useMediaUrlResolver()` for lists and imperative owners.

An invalid reference resolves to `undefined`, and its slot keeps its fallback.
`useResourceIconSource(icon, owner)` returns a linked icon's `src` or the
media URL for page and folder icons. Its consumers are sidebar notes and
folders, favourites, breadcrumbs, the page header, details forms and move
destinations. `SpaceAvatar` resolves `space-avatar`. Covers resolve
`page-attachment`. EditorWorkspace injects the same resolver into editor
image NodeViews, so the editor neither imports UI nor allocates display URLs.
Temporary upload previews and export/download URLs remain explicit,
short-lived local resources, not stored media identities.

Known icon/cover references reserve their fixed slots and have a display URL
on their first render; loading does not first display a different system
identity. Native load/error/decode events are authoritative. The bounded
`imageReadiness` hint (512 URLs) lets presentation avoid hiding an already
decoded URL on remount. Failed icons keep their slot and existing
fallback/recovery controls. Editor image blocks show "Waiting for image" after
a load error and retry on the workspace refresh, at most three times per
reference, before showing "Preview unavailable", so an undecodable image is
not refetched forever. Editor image blocks have no persisted dimensions, so
cold-load body aspect ratios cannot be reserved without a future metadata
contract.

The emitted CSP permits `'self'` (owner media URLs) and the existing HTTP(S)
linked-cover contract in `img-src`, and only the exact Tauri IPC origins in `connect-src`, alongside self. Image
requests use no-referrer. This does not permit remote scripts or cross-origin
application API connections. The WebKit devtools IPC fallback warning is distinct
from a Core/HTTP command error.

The shared PageTitleSection uses the same content-width and maximum-width
tokens for preview title and live note controls/retained editor surface.
The outer full-width selection canvas retains the existing pane's hit targets;
no second editable title is mounted. Both page scrollports share the section
gap and trailing clearance. The title/body boundary remains in the same
ProseMirror root for ordinary notes/tasks (the description is its existing
non-document widget). Daily Notes render their date as a normal h1 in the shared
title row above the retained body editor; their immutable empty schema title
remains internal and has no visible or editable surface. Page-title presentation
and section spacing follow the shared design.
The shared PageBanner accepts a message, neutral/danger appearance and
caller-supplied actions, with inset layout preceding a visible top cover
and full-width layout otherwise. No lifecycle command is connected merely
by adding this presentation component.

The Page cover menu uses the shared action catalog and cover profile.
The top cover sits in the active note pane's scroll area. The side cover
collapses around its fixed-width image. Placement, visibility, and crop
positions belong to the window UI. PageWithCover owns one mounted cover
presentation and one stable React portal host. Page and the active pane
provide physical layout slots; movement of that host between them does not
recreate the cover, image element, or shared progressive loading state. The
slots and host contribute no layout boxes of their own. Cover actions and layout
belong to the current page, while the mounted image belongs to its source.
Opening a duplicate with the same image keeps the decoded element and quality
state. A stored cover's presentation identity is its content hash: a copy's
own authorised URL loads while the identical decoded image stays on screen
(`useDisplayImage` scope = identity, reference = URL). A linked cover's identity
is its URL. Different content replaces the occurrence. A copy URL that fails
to load never keeps the previous page's bytes (`retainOnFailure: false`); the
cover shows its recovery, and Retry reloads that URL. Progressive
quality rollback applies only to quality candidates, never to a replaced
reference.
Resizing may request
a sharper tier, while the existing presentation retains the decoded visible
image until the replacement is ready. Input within the top cover follows the
active pane's existing focus-intent path, including two views of one note.
EditorWorkspace publishes the accepted initial checkout and authoritative
rebases using the same Core summary projection as page.list. The exact root's
title, cover, head and sequence advance together, and late reads cannot
replace newer accepted summaries. Local and recovered draft titles decorate
the tab/sidebar presentation only; they do not mutate the accepted index.
An accepted index read may arrive before its retained editor rebases. That
editor's live title stays visible until the rebase publishes its accepted base
and current title together, including text typed beyond an in-flight save.
Task summaries still enter discovery only through Core page.list. Folder reads
and local update receipts likewise cannot replace a newer accepted metadata
revision, in either Notes or Templates; receipt replay is not a new projection.
While a folder rename is admitted, its existing resourceWrites entry supplies
the display name across the page, sidebar and tabs. Canonical folder records and
expected revisions remain unchanged until acceptance; refusal removes that
presentation and an uncertain write retains its original retry identity. There
is no second draft-name store or persistence path.
The active note cover is read from that index, not a separate cover map. An
accepted cover mutation reuses a sufficiently recent index projection or
reads current state once, regardless of its input provider, so a replaced
cover or replay cannot overwrite a newer accepted revision. Saved covers
resolve on reopening without a second document reader. Neither placement nor presentation creates a Core
write or media attachment. The cover credit stays on
one line and opens the photographer's profile and Unsplash through the existing host
link action. Export produces a PNG of the displayed image. The desktop
download handler accepts cover downloads from its own window origin and
saves them to Downloads.

## Page title section, divider and collection actions

Every page draws its header through the shared `PageTitleSection`. A page with
its own title (a folder or system view) renders the title and an optional
`actions` slot in one row; the slot sits on the right of the title, is one
title line tall (`--lh-page-title`) and centers its content. A Daily Note likewise
uses this normal read-only date row, separate from its body editor. On ordinary
notes/tasks the title is a ProseMirror heading, so the same slot is a non-document
widget floated to the right of it. The host page passes `titleActions` to
`PageWithCover` and every page kind receives it. Nothing is reserved when no
actions are passed.

Today/Week task headers compose TaskPeriodControls from three medium icon Buttons:
caretLeft and caretRight each have their own raised ButtonGroup, as in collection
Preferences; calendarToday/calendarDots (reset) is a standalone ghost Button.
The feature wrapper owns only alignment and the shared button gap. ViewPane owns separate
local day/week browsing positions per pane. Unset/reset positions follow the
shared current day; movement reuses date-fns-backed calendar math and the shared
Sunday-first default week boundary. Headings use the existing date display owner.
Week's sidebar/view glyph is the same calendarDots asset. These controls only
change the header's browsing period; task view bodies/creation remain deferred.

`mountPageHeaderSlot` is the one owner of the non-document widgets at the title
boundary: `actions` (before the title, floated right), `description` and
`divider` (after it, in that order). The React note attachment groups these
portal hosts by page ID and the navigation owner's existing view key. Metadata
renders retain their hosts; navigation to another page or pane gets its own
hosts without replacing the retained editor or its history. SurfaceRegistry
continues to attach/detach the actual editor. Editor focus follows the
window's accepted focus revision and live pane/page ownership at effect time,
not a new callback on each render. `PageDivider` is page layout, not
Markdown: it is drawn between the title/description and the body of a note or
daily note in the solid, wavy or dotted shape (default solid), never saved in
the document. There is no divider setting or Settings control yet, and
collection pages draw none.

`ButtonGroup` and `ButtonGroupDivider` (`components/button/`) are the shared
raised group for a control made of several buttons; the child button size sets
the group height. `CollectionHeaderActions` (`features/collection/`) fills the
slot for a folder page with Preferences, then Create, as in Markdown main.
Create's plus makes a note in the folder (`page.create` through the window
workspace, as the sidebar does). Notes folders' caret menu is Empty note, New
folder (the existing dialog), From template, then the separate Default template
group. Templates root and template folders use Empty template, New folder, From
template, without the Default template group. Applying a template there makes
a template, never a Notes note. Preferences has Layout,
Properties, Sort by and Reset view; Sort by is the folder's own order written
through `collection.view.update`, shared with the notes sidebar; the page top bar menu no longer repeats Sort by or New subfolder. Both menus are
built from the resource action catalog (`collectionPreferencesMenuProfile` and
`collectionCreateMenuProfile` in `features/resource-actions/`): the catalog owns
the actions, their order, groups and dividers, and the component only supplies
handlers. Sort by and Properties are panels that stay open between choices. The choices
inside Sort by (and the one list of valid sort keys) live in
`features/resource-actions/sortChoices.mjs`, shared by the sidebar and the folder page. An
entry is live only when its handler is passed. Layout (Table, Gallery and List), Properties and
Reset view are live on a folder page, and so are From template and the default template (a Notes folder's `defaultTemplateId`, schema 27; both folder and sidebar plus use ordinary page.create, as do CLI and MCP; the always-visible Empty note option bypasses the default). The Templates page is the same collection page for the `templates` area. The Inbox (the notes with no folder; its view id and view area stay `unsorted`, and the task view is "Task inbox") is the same page (`FolderPane` with `rootView="unsorted"`): no subfolders, no From template or default template, Create is the plus alone, and the empty state offers New note. It keeps its own saved view in the `unsorted` view area (schema 28, which only saved views use: no folder is stored there), so it never shares the Folders header's sort. The other system views do not get the controls yet.

### Collection table and list

A folder page's body is its notes as a table or a list, whichever layout the folder has
saved (Table until chosen; see Collection layout below). `Table`
(`components/table/`) is one shared control: the columns are the single source of
the grid (header and rows repeat one column template, so no width depends on a row's cells), a cell is plain content (a string is a
muted value), a sortable column is one with an `onSort` handler, and a row with
`onOpen` opens on click or Enter/Space. It knows nothing about notes. The feature
supplies the meaning in `features/collection/`: `noteTableData.mjs` selects and
orders a folder's notes (active, not Daily Notes, with Core `sortResources`, the
folder's saved sort and manual order) and declares the columns (Name, Created,
Last edited, Last opened, Cover image; a column's id is its Core sort key);
`noteTable.jsx` maps a note to a row. Data comes from the model's existing page
list (which carries each note's cover), page metadata and resource dates, never a
second store. A header click and the Preferences menu share one sort writer,
`model.setCollectionSort` (`collection.view.update`), and a row opens through
`model.open`, as a sidebar click does. Subfolders are not rows; they get their own
card layout later.

The list is `List` (`components/list/`), one shared control in the same spirit: a column
of rows, each an icon, a title with its muted description beside it and any number of
trailing values (a string is a muted caption; a pill or thumbnail is drawn as given); a
row with `onOpen` opens on click or Enter/Space and a row without it is inert. It knows
nothing about notes either. `noteList.jsx` maps a note to an item with the same
`folderNotes` data, the same property registry and the same icon and cover cells as the
table (`NoteCells.jsx`), so the two layouts cannot disagree about what a note shows.
In the list the description sits beside the title and the dates follow in registry order;
a note with no value for a property (never opened, no cover) simply has no such value.

### Collection properties

A collection property is a column a user can show or hide (Name, Description, Created, Last edited, Last opened,
Cover image). `packages/core/src/collection-properties.ts` is the one place they are defined: the declaration order of
`COLLECTION_PROPERTIES` is the canonical order for the Properties menu, the table columns and the Sort by choices (there
is no second ordering list), and each property carries its label, type and, when it can order a collection, the Core sort
key it stands for. A `CollectionDefinition` is policy only: which properties a kind of collection offers, which are on by
default and which are required (Name is always shown), the same for every layout. `FOLDER_COLLECTION` starts every layout as Name,
Description, Cover image and Last edited; Created and Last opened are offered but off until turned on.
`resolveProperties` is the pure function every consumer reads (available, visible, locked, sortable), and
`setPropertyVisible` produces the user's overrides: intent only, shared by every layout, never a copy of a default and never a
choice for a required property. Sort by (`features/resource-actions/sortChoices.mjs`) and the table columns
(`noteTableData.mjs`) are derived from the registry. The choice is saved through Core, so the app, the CLI and MCP share it:
`collection.view.update` takes an optional `properties` (`{ visibility, order }`, shared by every layout; omitted keeps the saved
choices, null clears them, an object replaces them) or an optional `propertiesPatch` (the same shape, but omitted visibility IDs and order remain unchanged; an empty order restores the default order). The two are mutually exclusive. Core resolves the partial intent within the existing revision-guarded store transaction after exact receipt lookup, using the same canonical property policy as replacement. The CLI and UI send the original partial intent rather than a reconstructed snapshot, preserving retry identity across intervening peer writes. No additional stored fields or operation layer. `sort` is optional, so either can change on
its own and neither disturbs the other or the manual order (schema 25, a `properties` column on
`collection_views`; a folder copy carries it). Only known layouts and property ids are accepted. The shared
client validates the effective canonical settings in a reply against what was requested, so a properties-only request is checked
without a sort. The accepted write removes required/default visibility overrides and canonical order;
a nondefault order is represented by the complete resolved sequence. The operation request fingerprint
remains independent of the stored choices, preserving exact historical receipts. `clutter folders properties` and `folders set-properties` are the CLI. In the app, the
collection Preferences menu has one Properties panel, the same in every layout: the shared `ReorderList` (rows from
`features/resource-actions/propertyChoices.mjs`), an eye on each property to show or hide it, Name locked on, and every row dragging (or Alt+Arrow) into a new order. The layouts differ only in how they draw the shared set: a table draws Description under the title (no column) and the other properties as columns in order; a list puts the properties above Name in the row's leading slot and those below it in the trailing slot (Description is a text value cut at a maximum width); the gallery stacks Name, Description and the dates in order above the cover, which is always the banner. The order is saved with the property choices (`properties.order`, so it needs no schema change and survives a restart) as intent only: the registry order stores
nothing and a property the user never placed follows in registry order. `resolveProperties` applies it and `setPropertyOrder` normalizes it; the table
columns and the list values follow it, while Sort by stays in registry order. Choices saved per layout before the layouts shared them (`{ table: {...}, list: {...}, order: { table: [...] } }`) are read as the shared choices of the folder's layout (`upgradePropertySettings`, on read in `sqlite-store.ts`; the rest are dropped). A choice goes through
`WindowWorkspace.setCollectionProperty` or `setCollectionPropertyOrder`, the same `collection.view.update` writer, and the folder table (`FolderPane`) draws the columns from `resolveProperties`, so a
fresh folder shows Name, Last edited and Cover image with the description under each title. Reset view
(`resetCollectionView`) clears the sort and the properties in one write and keeps the manual order; it is unavailable
while the view has no saved choice.

### Collection layout

The SQLite collection-view table has one current definition in
`sqlite-schema.ts`. Fresh profiles and older Structured profiles that still
allow the former card layout or lack the Inbox area use the same table
definition; a single transactional rebuild retains saved views and converts
the old layout name to gallery. Existing schema 28 profiles with old CHECK
constraints still require this upgrade on open. No user-data migration from
the retired Markdown foundation is introduced.

A folder's layout is part of its saved collection view, like the sort and the property
choices. `collection.view.update` takes an optional `layout` (`table`, `gallery` or `list`;
omitted keeps the saved one, null returns to the default; schema 26, a `layout` column on
`collection_views`; a folder copy carries it). The registry's `FOLDER_COLLECTION` says
which layouts a folder offers (Table, Gallery and List, in that order) and its default (Table); `resolveLayout`
falls back to the default for an unknown or not-offered layout. Notes and subfolder cards can be dragged onto a visible, writable subfolder card in the same folder area, including in another visible pane, or onto a Notes sidebar folder row to move them into it. A drag captures its originating collection and selection, not global resource matches: retained hidden panes and other folder areas are excluded from hit testing. Every drop revalidates that origin, current selection membership and the destination; the existing Core move commands remain authoritative. One shared drop feedback store and the existing multi-viewport autoscroller serve the drag, including compatible destination scrollports. Dragging only folders over the sidebar tree (`data-folder-drop-root`) also places them between rows with the tree's own resolver (`resolveFolderDropTarget`: a line before or after a row, at its level, and below the last row), and the folder lands there in the manual order (`folder.move` with a position, read again after each move); the Folders header is not a target (`features/collection/useCollectionMoveDrag`, the sidebar drag's pointer drag, ghost and indicator; a checked item drags the whole selection; an item already in the destination stays put). One toast reports the move and its Undo puts every item back, last move first (`showFolderMovesToast`). While anything is selected the title actions slot shows the selection group before Preferences (a select all or deselect all checkbox, the count, favorite, Move to, Trash); Move to moves the whole selection through the move dialog's batch source, with the same one-toast Undo. Dragging on empty space draws a marquee (`interaction/useMarqueeSelection`, rectangle styled by `interaction/marquee.css` with main's rule and the shared tokens `--border-accent`, `--surface-selected-accent`, `--z-overlay`) that selects the items it touches; Ctrl or Cmd adds, Escape restores, a click on empty space leaves selection mode. In selection mode a right-click on any item (an unchecked one is added first) opens one menu for the selection (`buildCollectionSelectionMenu` in `features/resource-actions/`, profile `collectionSelectionMenuProfile`), the same four actions as the selection group: the "N selected" checkbox row (select all or deselect all), Add to or Remove from favorites, Move to… and Move to Trash. Each runs the single-item handler per item; outside selection mode an item keeps its own menu. Delete or Backspace trashes the selection while selecting. Items on a folder page can be selected, as in main: one selection (`interaction/useItemSelection`, ported from main) across the subfolder cards and the notes in drawn order, never saved. The icon slot of a table row, list row or card is shared with a checkbox (`SelectableLeading`): the box shows on hover or focus inside, stays while the item is checked, and shows on every item once any is checked; the checked look is the accent tint (`--surface-selected-accent`), as the editor's block selection. While selecting, a plain click (or one on a nested control such as the cover) toggles the item instead of opening it; Ctrl or Cmd click toggles, Shift click selects a range, Ctrl or Cmd+A inside the body selects all, and Escape clears. Right-clicking a note (a table row, a list row or a card) or a subfolder card opens its actions menu at the pointer (`useContextMenu`, the "More actions" menu body opened at a point): Edit (the one identity action, never Rename or Change icon), Favorite, Duplicate, Move to, Save as template, Copy link and Trash for a note, with Empty note, New subfolder, From template first for a Notes folder (Empty template in a Templates folder). These are the same catalogue actions for a folder row or favorite. The handlers are the window's own (`itemActions` in `app.jsx`: the same dialogs and model commands as the sidebar; the folder edit patch is `folderEditUpdate`, shared with the sidebar), and a frozen window has none. A folder's active subfolders are a row of compact header-only cards (`FolderCardGrid` over the shared `Card` and `CardGrid`, one row high, title and "N Subfolders" and "N Notes" side by side with a gap, no separator) above the notes in every layout, in the folder's saved sort; a card opens the folder (`model.openFolder`) and there is no create card (a folder is made from the header). The Gallery layout (`NoteCardGrid` over the shared `Card` and `CardGrid`) stacks Name, Description and the two dates in the user's saved order (the shared `Card` takes an `order` of header parts) above the cover banner, which has one place: a card offers every property the other layouts do (Last opened is a date line like the others), only Cover is pinned, so its Properties panel lists the four header parts in a reorderable group and Cover below a divider with an eye and no grip. A property that cannot be switched off (Name, `required`) shows no eye in any layout, and the body area under the cover is the `NotePreviewBody` seam: a loading skeleton (animated while reading, still while off screen) until the note body replaces it; an empty or unavailable preview draws no skeleton. The body is the note itself drawn by the editor package's non-editable `createReadOnlyBody` (a ProseMirror view of the note schema with the table and image node views, no Yjs, history or editing plugins) at 480px (main's snapshot layout is 420; 480 makes the text slightly smaller), scaled to the card and faded at the bottom; the first 40 blocks are drawn. `notePreviewSource` reads the exact requested revision with `page.read atHead` only when its card is on screen or near it (IntersectionObserver), validates the returned head, then caches the bounded preview by `pageId` and `head` (the pinned LRUCache, 80 entries, 3 reads at a time, failures not cached), and a card that scrolls far away lets its view go. Main renders that area as a captured native snapshot; Structured has no capture path yet, and the seam lets one replace this later. The default is stored as
no choice, so changing it reaches everyone who has not chosen. All layouts use
the same saved property visibility and order; switching layout only changes
presentation. The Layout menu writes through
`WindowWorkspace.setCollectionLayout`, the same writer; Reset view clears sort and
properties (with their order) in one write and keeps the chosen layout. `clutter folders layout` and `folders set-layout` are the
CLI, and `clutter_collection_view_update` takes `layout` for MCP. The Preferences button
shows an accent dot while the sort or the properties differ from their defaults (the chosen layout does not count).

## Tab-owned navigation (P-40, implemented54)

WindowNavigation is the shared UI owner of tabs, split panes, active selection and
per-pane Back/Forward page-reference histories. Normal note activation navigates
within the current tab's active pane. Explicit note-menu actions create a new tab
or add a split in the active tab. Different and identical notes are supported;
ordinary opening never implicitly switches to another tab just because that note
is open there. Selecting a tab restores its own split layout and active pane.

Each tab/pane has a separate stable ID. A note's editing context hashes Space +
window + page + the tab/pane view key. EditorSession retains document/context history;
Back/Forward only chooses notes, never rolls back accepted content or issues another
save policy. Detached views retain contexts and in-memory selection/viewport bookmarks.
Navigation snapshots retain IDs for visited notes even after forward-history branching.
The page top bar's Back and Forward buttons (`PageTopBar`, `canGoBack`/`canGoForward`/`onBack`/`onForward`) step through the *active pane's* history: the app asks `WindowNavigation.canTravel` and calls `WindowWorkspace.back()` / `forward()`, so a split pane never moves another pane. Keyboard shortcuts are not wired yet.

A window keeps its last five closed tabs (`MAX_CLOSED_TABS`, newest first) in the saved layout's optional `closed` list, so they survive a restart and belong to that window only. `WindowNavigation.closeTab(id)` moves a tab there (a tab with no location other than the transient New tab is not kept) and selects the next tab, or the previous one when it was last; `reopenClosedTab(index = 0)` puts one back as the last, active tab with its panes and histories under new tab and pane ids, because the old ids belonged to views released at close. Confirmed unavailable notes and folders are pruned from closed tabs too, and one left with nothing to show is dropped. A layout with no closed tabs saves exactly as before (no `closed` key). `WindowNavigation.closePane(tabId, paneId)` closes one pane of a split tab and keeps the tab with the others; the closed pane joins the recently closed as a tab of its own only if it has a location beyond New tab, and a tab's only pane closes with `closeTab`. `WindowNavigation.closeTabs(ids)` closes several tabs as one change, for the tab's right-click menu (Close others, Close tabs to the right, Close tabs to the left). `WindowWorkspace.closeTab` / `closeTabs` / `closePane` / `reopenClosedTab` run through the same navigation path. The tab strip is the shared `components/window-tabs/` component (`WindowTabs`, `WindowTab`), drawn in the app by `features/window-tabs/WorkspaceTabs.jsx` from `WindowNavigation.tabs`. A tab paints its background, hover and selected look around one `Entry` (`plain`, so it paints none of its own) per pane; split tabs use the same cells, compact from three panes. Tabs hug their title up to a maximum width; when they no longer fit, the strip scrolls and fades its edge. Each pane has a named selection button with pressed state and a sibling close button, visually swapping the leading 20px icon slot on hover or keyboard focus. These are independent actions in the named Open tabs group rather than a tab role containing presentational descendants: multiple split panes can be visible together. Shared roving focus moves only across pane-selection buttons; sequential Tab reaches both controls. Pane IDs remain stable through split-to-single changes, and closing a focused dismiss hands focus to the pane before the existing recovery owner handles removal. Selecting another tab's particular pane captures both IDs in one WindowWorkspace/WindowNavigation intent, with no intermediate selection or duplicate command. Selecting a pane already within the active tab retains the immediate selection path. Auto hide tabs is a checked menu action with the existing shared menu keyboard/activation owner. Recently closed history and reopen operations are retained, but there is no live all-tabs picker; the unreachable prior presentation is retired. Tabs are window state, so they have no Core, CLI or MCP command.
A pane's history may also hold a folder or system-view location (22 December 2026). A note
stays its plain page ID; a folder or view is a prefixed entry (`folder:<id>`, `view:<name>`).
Only notes are visited and have editor contexts, so a collection entry never creates, retains
or protects an editor view and `page()` is null there. A folder pane shows the shared collection page; its name, icon
and description write through the same `folder.update` as the sidebar, CLI and MCP. Snapshots are version 2; version 1
(note IDs only) still loads. A confirmed folder deletion prunes its entries like an unavailable note.

A UI-injected window-state port loads/checkpoints versioned layout/ID/history JSON.
The desktop runtime stores opaque snapshots in the private development session or local profile,
outside the Space content database. It never decides navigation policy or
stores copied bodies/titles/credentials in those UI snapshots. The endpoint is UI-only
within the existing private authenticated owner; revisions are monotonic and exact
retries idempotent. Files use private atomic writes and directory synchronization.
Profile windows retain a selected Space ID and a separate layout for each Space.
A switch reuses the window close guard before publishing the target shell and
mounting its editor. Failed guards keep the original workspace open. The first
Space keeps its existing layout file keys. UI, CLI and MCP content commands
route by explicit Space ID to a scoped service backed by the shared database.

New identities are checkpointed before their views become editable, and the window
close guard waits for navigation/creation writes plus protection of all retained
contexts. A metadata write failure leaves already-registered views usable, blocks
unregistered new views and exposes retry. Unreadable/invalid metadata is not reset or
silently replaced. Restoring saved IDs makes protected work addressable after reopen
and owner restart. These are development mechanisms; installed identity/registry,
native durability/security and release qualification remain open.

Current bounds (64 tabs,8 panes/tab,128 history entries,1024 visited references/pane,
512KiB serialized layout) are explicit development admission limits, not final
product UX commitments. Pane history is the one exception to refusal (user decision,
22 December 2026): like a browser, opening a note in a full pane drops the oldest
Back entries (`MAX_PANE_HISTORY`) and keeps its visited references, so navigation
never stops working. Refusing that open left a window unable to open any note once
ordinary use reached 128 entries. Decoding still rejects a stored history over the
bound. Other limit refusals do not truncate or silently discard contexts. Tab/pane closing/reordering/resizing, native navigation gestures and complete
multi-window UX are outside54. Stage3 editor/familiar-UI UX must be discussed with the
user one question at a time before implementation. Current UI is still provisional.

## Page location

The top bar breadcrumb (`PageBreadcrumb`, `variant="path"`) shows where the open page lives. `features/page/pageLocation.mjs` is
the one owner of that path; `app.jsx` only names, draws and opens its entries. A note sits under its folders, or under Inbox or
Templates when it has none. A task sits under the note that owns it (`Folder / Note / Task`): `WindowWorkspace.ownerNoteId` reads
the task placement Core projects into the open editor, so the UI stores no second copy. A Daily Note has no parent. A location
that is not known yet is left out, never shown as Inbox. From four entries the middle collapses into `…`, whose menu lists only
the hidden ones.
`PageBreadcrumb` renders only with a parent (at least two path entries). System
views supply their own location entry and follow that same rule, without an app-level
special-case hide. SidebarHistory hosts Back/Forward after Search, with the same
WindowWorkspace callbacks and availability; PageTopBar only hosts location/page actions.
Create is in the sidebar footer, and Help/open-Trash are catalogue-driven Space menu
entries. Help composes its existing catalogue menu through OverflowMenu panel navigation.

Each breadcrumb segment uses `--height-md` (28px), Entry's `--radius-lg`
(10px), and `--space-6` inline padding on both sides, including the collapsed
path trigger. Window-tab panes use the same height, radius and inline padding.
The breadcrumb's path/menu behavior and icon sizing are independent of this geometry.

## Window top layout

`.workspace` in `Workspace.css` owns the window's top layout. The WindowTabs
strip uses the same real flex-space expansion/collapse as the sidebar and side
cover, with the shared `--layout-transition-duration`, expand and collapse
easings. It occupies 40px (28px entries plus 6px padding above and below) and
a 6px bottom gutter when shown; both its flex basis and gutter become zero
when hidden. The page and its cover fill the reclaimed space: no translation
or overlay duplicates the document layout. The shell keeps its 6px outer
margin. Hidden and revealed page tops are therefore 6px and 52px respectively.

The window's saved `autoHideTabs` preference belongs to WindowWorkspace and
its existing layout checkpoint. When off, tabs stay visible. When on,
`useTabStripReveal` owns temporary pointer reveal only, listening to in-window
pointer events while the workspace has tabs. Its reveal band reads the page
area’s computed top margin (currently 6px in Workspace.css), with no separate
hover-height constant; once shown, the strip, intervening gutter and actual
page topbar form the keep-open region. Moving below the topbar or outside
the page region closes it; a fast upward exit may reveal from the exit event
without sampling the global cursor. A keyboard-focused tab or active tab
context menu keeps the strip revealed until focus/menu returns. Open overlays
retain their anchor geometry; hover does not move the layout behind them. No native
proximity thread, global callback, timer, invisible hit surface or additional
persistent state is required. Reduced motion disables the layout transition.

Sidebar controls start at 12px when pinned. The collapsed sidebar temporarily
floats with its existing 6px inset; pinning keeps that same panel mounted and
in place while the existing flex spacer grows beside it. Workspace.css owns
one absolute panel layer and uses one x/y transform with the shared sidebar/cover motion tokens in
both modes. Hidden panels are inert; a separate collapsed toggle remains
available to keyboard/touch users. Temporary reveal stays in useSidebarReveal;
only visibility and width use the existing WindowWorkspace saved state.
Native-header pointer exits retain the floating panel; real window exit or
blur dismisses it, with existing overlay, keyboard focus and resize holds.

The desktop web composition observes this declared sidebar geometry/state and
sends one bounded, monotonically sequenced motion plan per change through the existing nonce/window-scoped
bootstrap bridge. Shared React does not call native globals. Rust uses public
NSWindow standard buttons, NSView coordinate conversion and NSAnimationContext.
The actual panel CSSTransition owns progress, readiness and duration, including
shortened reversals; getComputedTiming supplies eased progress and the desktop
adapter recovers its start pose from rendered geometry. An absent/unresolved
transition alone must not produce an instant end-pose plan: a zero-duration plan
is admitted only when measured sidebar controls match their declared end pose
within half a device pixel. Public transform transitionrun/start/cancel/end
events retry that observation alongside the existing ready/finished promises.
Child or pseudo-element transitions do not settle the sidebar. These are event
subscriptions, not polling or an extra animation driver. Plans carry from/to,
epoch start, actual duration and curve. Native accounts for bridge elapsed time
and subdivides the same cubic for the remaining animator segment, rather than
restarting its full duration/curve. Browser and native do not run new easing
drivers or per-frame synchronisation loops. Buttons retain their original hierarchy;
no replacement buttons, framework class mutation, native product-state owner,
global cursor polling or JavaScript per-frame IPC is introduced. Native-only
presentation state caches the latest accepted sequence/plan, original button
spacing and an in-window anchor. A fully off-window settled group is explicitly
hidden with NSView.hidden and its frames are parked at that anchor; negative
coordinates alone are not visibility state. The exit remains animated until it
settles, and the initial reveal pose is written directly to the NSView frame,
with implicit animation disabled, before unhiding. Only the remaining motion
uses the animator proxy; staging a parked control is not an animation. An owned,
window-scoped NSObject observes public resize, live-resize-end and fullscreen-exit
notifications synchronously inside AppKit's tracking loop. It invokes the same
presentation owner without replacing the framework delegate. Destruction removes
the observer. System recording/sharing indicators remain system-owned; the app
does not enumerate, hide or reposition private system views. Focus/scale and
native resize notifications reapply the same phase, with no WebView round trip
or zero-duration override of an active motion. Unchanged
WebView geometry sends no duplicate request. The builder's custom traffic-light
inset is removed so it cannot compete with this owner; no-op settled frame writes
are skipped. Fullscreen chrome stays system-owned; cached plans can settle after
exit, and window destruction drops the presentation state. Native build fingerprints
include the adapter module. macOS compilation,
tracking/tiling, resize, rapid reversal and fullscreen presentation remain pending
native qualification; Linux/browser tests cannot establish those behaviours.

## Stable surfaces and scoped operations (56)

WindowWorkspace coordinates window topology/intent, not document semantics. Its
operation queue captures stable destinations, rebases structural changes and uses
per-route generations to prevent obsolete publication/focus. Same-pane supersession
can bypass slow obsolete preparation; such work remains tracked by the close guard.
Only real close freezes the window. Normal creation/navigation/split preparation does
not disable unrelated controls or toggle existing editor editability. Creation has
explicit pending/uncertain/failed states and exact operation retry.

React shell, tab hosts and pane hosts have stable identities. Pane identity is its
pane ID, not page ID. Sidebar/index, topology, lifecycle/focus and status subscriptions
are scoped. SurfaceRegistry prepares actual PM views in inert/hidden containers with
editor geometry/styles before route publication. A pane attaches a ready DOM surface
synchronously in a layout effect; it never renders an empty async editor destination.
PM owns editable children, the registry owns their surface container/lease, and React
owns the surrounding slot. This resource map contains no mirrored body JSON or
independent semantic writer. Tab switching detaches/restores surfaces without
rebuilding the shell. Up to16 inactive surfaces are retained after preparation settles,
plus active/preparing views. Evicting a surface unmounts its PM view and retains its
EditorSession, mapped selection bookmark, history and protection obligations.

New view recovery identities remain durably registered before editing. Metadata
writes remain serialized/idempotent; warm bookkeeping is coalesced. Close checkpoints
latest visible navigation after settling queued creation/navigation, ALL outstanding
preparation (including superseded work), and every hidden/retained editor context.
A cancelled reveal never cancels accepted Core work. Focus follows current intent,
not late callbacks. No Core/editor/storage/host/format/dependency redesign in56.
Actual Mac paint/geometry/IME/caret behavior still requires scoped observation;
passing DOM tests do not qualify presentation latency or guarantee zero flicker.

## Window destinations and split admission (57)

allowDuplicateNoteInTab defaults false in the shared navigation constructor. The
split command and canSplit both inspect currently displayed pages of the target
tab; queued/rebased intents cannot bypass it. The menu reflects the same rule.
Existing layouts are preserved; histories/cached contexts and other tabs are not
counted. Ordinary open/Back/Forward behavior is unchanged. Enabling the option
preserves the engine's qualified independent same-note contexts.

New window is a UI-injected host mechanism, separate from normal navigation. The
Tauri host creates a fresh native window against the same Space owner endpoint,
not another owner or CLI semantic path. Unique window IDs scope layout and editor
contexts. The initial page applies only to an empty window record; saved navigation
wins on reopen. The bridge validates IDs, correlates request/reply and binds native
events to window ID/boot nonce. Native close guards are per-window; quitting waits
for all live window guards, and refusal resumes already-frozen peers. Shared UI
retains save/protection decisions. Native request replay and close barriers avoid
untracked asynchronous window creation. Scoped native observations are recorded
in the [verification record](foundation/NATIVE-TEST-PROGRESS.md).

Child locator files contain the window ID, initial page ID and, for profile
windows, the source Space ID. They are scoped under developer session identity and
written privately before reveal. Explicit developer reopen by
window ID preserves protected-context addressability. Finished automatic window
restoration/recents and installed Windows support remain later UX/platform work.
No Core/editor/storage format/dependency graph change is required by this slice.

## List hierarchy64

List rows are editable inline blocks in the same PM/Y document. Ordered/bullet markers
are view projections, never Markdown text or a second ordered-list store. Stable IDs,
indentation and explicit visual parentId define operation scope. Parent-before-child
and lower parent indentation rule out cycles without demanding a nested/depth-first
DOM tree. A branch can outdent while later siblings retain their existing parent,
indentation and order. UI and CLI/MCP share the same accepted validation.

Tab/ShiftTab transform the targeted explicit subtree. Enter splits one item into an
immediate sibling and transfers direct children to it; empty Enter and Backspace keep
children at their existing indent as detached rows under the old parent/free roots.
These are visual list relationships, not semantic task ownership. History stays in
the one retained context, including foreign-text protection for list containers.

## Declarative insertion policy

Editor block-definitions.mjs owns declarative node type/attrs, menu identity and
empty/nonEmpty/focus policy. The defaults convert empty and filled text blocks in place, retaining
content, block identity, indentation and mapped selection. Separators use
the selected-object policy described below.
insertionPolicies is a mount/workspace prop forwarded to the replica. No UI/OS switch
implements those rules. Invalid config is rejected before edits; definitions are
immutable snapshots, not a second content store.

createInsertionTransaction is the common PM transaction builder. Slash is a thin
live-query/range adapter. Stable conversion identity preserves child references;
shared block-structure selectors serve lists/insertion. Dispatcher handles insertion
history boundaries for any entry point. Core still validates accepted roots and owns
entity/media semantics; task and image preparation use the shared Core admission and ownership rules.
React renders choices, PM owns editable DOM, OS mechanisms stay in desktop adapters.

66 moves all body text Tab/Shift+Tab into one block-indentation transform/plugin;
list interactions no longer own a separate Tab path. Shared graph selectors own
hierarchy. Paragraph vertical margins no longer override derived indent styling.

## Selected atomic objects67

Registry focus:selected selects supported atomic block targets through the same
insertion executor. Empty separator source converts; filled source inserts after its
subtree. object-interactions owns shared click/Enter/Backspace/Delete for selected
atomic BODY objects. Continuation is an explicit normal paragraph, not inherited
heading/list formatting. Deletion reparents direct unselected children at unchanged
indent and chooses nearby body text/object, never title.

node-selection-bridge uses public Y before/afterAllTransactions and PM selection APIs
to shield relative NodeSelection restoration when the selected target disappears.
A synchronous temporary AllSelection is view-local, unsaved and selection-only;
canonical block ID restores a surviving target, shared body fallback handles removal.
Do not set addToHistory:false on this bridge: the binding can carry that flag into
the actual pending content transaction. No binding-internal changes/dependency fork,
second document/history manager, saved selection styling or OS-specific feature path.

## Shared editor block presentation and catalogue

Global document/page typography uses text-page/lh-page/ls-page roles in
UI design-system/tokens.css. Editor indentation uses editor-indent; shared
link decoration uses text-underline-offset/thickness. The old Markdown-named
roles and unused Markdown marker/block-selection/overhang tokens were retired
with user approval on 29 December 2026, with no compatibility aliases. That
namespace retirement preserved typography values and heading roles; the current
approved three-heading scale is described below.
Medium-size tokens such as radius-md/height-md are unrelated and remain intact.

Body blocks share identity, indentation, selection presentation and the existing
external gutter/handle system. The handle layer is a sibling of the editable
ProseMirror document and associates controls through canonical block IDs and
rendered bounds. Bullets, derived numbers and task checkboxes stay with content.
Semantic text markup and rich NodeViews need not have identical internal DOM;
do not introduce a universal React editable block or a saved wrapper node.
ProseMirror/Yjs retains editable content, selection and context history.

Paragraph/Heading/Quote/List/Task/Divider use global editor-block roles in UI
tokens.css. The current 30 December trial uses 28px minimum, 24px slots/body
line height, derived 2px vertical padding, separate space-6 horizontal padding,
15px body text, 8px leading-content gap and 4px radius. Content/markers have no
inline padding. Paragraph text and Quote rail start at 6px. A default Checkbox
has a 16px glyph centred in its 20px target and 24px slot: SVG top clearance 6px,
left clearance 10px. This trial intentionally does not claim equal optical
clearance. The prior compact 20px-line/20px-slot trial is superseded.
Shared content holds text and optional details in existing semantic spans or
Task's retained title host. Details keep their existing caption/alignment/gap
rules. Text has no internal vertical padding. Headings keep level-specific
line heights and grow naturally beyond the 28px minimum.
The creation catalogue offers H1–H3: 24/32px, 20/28px and 16/24px respectively
(font size/line height). One existing heading node and its level supply those
three variants; no separate editable renderer is introduced. Existing H4–H6
documents/schema acceptance remain intact without automatic content conversion;
their reserved typography roles are retained.
Quote uses textBlockDOM with semantic blockquote/inline content and standard
attrs. The 3px foreground-tertiary rail aligns left in its 24px slot, stretches
with text and uses radius-xs. Its top/bottom clearance is 2px and left clearance
6px, without separate local padding/offsets. Normal gaps/selection apply.
Divider refines the existing separator atom's native hr, not its stored type or
behaviour. Its toDOM adds the shared editor-block/divider-block frame and normal
indent projection; no child/content-hole wrappers or NodeView are needed. A
pointer-transparent ::before paints the restored straight 1px line at the 28px
frame's vertical centre, inset 6px each end. editor-divider-stroke-height aliases
space-1 and editor-divider-mask defaults to none. Common top margins, 4px radius
and surface-selected-accent apply to NodeSelection and block selection. The
external handle owner centres refined atomic frames while retaining first-line
alignment for text and the prior fallback for unrefined objects. Existing
objectInteractions owns selection, Enter continuation, deletion and history.
The compact drag ghost shares the paint roles. The original pen-drawn option is
retained in hr-handdrawn-mask: one open 2px stroke with round caps/joins, a small
initial gesture and gentle drift, without taper or texture. The PenDrawn story
opts into that mask and an 8px band using the same production CSS; SVG
non-scaling-stroke preserves thickness/caps. Default stories, Comparison and
read-only previews use the straight line. No schema/NodeView or new interaction.
Header PageDivider variants stay unchanged. Paint contracts remain UNRUN.
Theme role editor-divider-color preserves main 2b79cbb's actual editor rule paint:
neutral-600 dark / neutral-300 light. It replaces the provisional structural body
rule, not the separate PageDivider header role; no retired md token is restored.

Image refines the existing image_block atom/figure through imageBlockView. It uses
editor-block for common gaps, indentation, default 4px block radius and selection,
with 6px padding on all four sides and no row slots. Image pixel radius is an
explicit 2px (space-2), shared by the selected pixel overlay. It is not derived
by subtracting padding from the block radius.
The figure fills
available indented width; the image fills its content box and preserves natural
aspect ratio. A pointer-transparent overlay inset by the same 6px
paints surface-selected-accent above opaque image pixels for either PM node or
block selection; the old offset accent outline and local rem margins are retired.
Existing host media resolution, loading/error status and bounded retries remain.
An optional renderImageControls adapter mounts UI-owned ImageBlockActions into a
non-editable NodeView target; the editor never imports React/UI. It reuses ButtonGroup,
Small icon-only Buttons and 14px AppIcons: Replace/refresh, Download/download,
Delete/trash with ghost-danger. Group is 12px from block top/right: 6px frame
padding plus 6px inside the image. Its instance radius is radius-sm (6px);
ButtonGroup derives 4px child radii through its existing 2px padding. No global
button/group style changes. Buttons are 24px square and the group is 28px high.
It reveals on hover or keyboard focus within, with no reflow. Read-only views
omit actions.
NodeView stopEvent isolates control events and destroy disposes the adapter.
Only the catalogue supplies action callbacks, reporting preview requests; no live
replacement/download/removal workflow or Core/storage/history owner is introduced.
Resize, More menu, copy, crop, caption and larger preview remain deferred. The
Image stories and mixed Comparison use production nodes/controls and existing
offline sample media. New geometry/keyboard contracts are authored but UNRUN.
The space-3 primitive is 3px. Relevant UI spacing/offset/shake values consume it;
calibrated semantic shadow recipes and derived editor frame padding remain owned
by their existing definitions. No other component geometry changes in that audit.
The former list-interactions module is now text-block-interactions, installed at
the same replica priority after table/selection/slash/indent owners. It retains
list continuation and marker conversion, shares that conversion with
Quote, and explicitly handles Shift+Enter once for same-parent body text ranges.
Page and inline Task titles retain their single-line guards. Quote Enter uses
PM splitBlockAs with a Paragraph destination, preserves the left Quote/type and
leaves ID allocation to the retained replica's original local transaction.
Insertion's generic Backspace guard delegates marked List/Quote to this owner.
JSON/XML validation and the existing Y history protected-node set include Quote;
UI/CLI/MCP still use the same content/session/history paths. No codec version,
second writer, new dependency or persistence mechanism is added.
The retained replica installs one textPlaceholders plugin using ProseMirror node
decorations for empty page titles, inline task titles, body headings and Quote. Body
prompts inherit their normal typography and text-column origin; pointer-transparent
pseudo-elements paint them without document content, schema attributes, clipboard
text or history entries. Inline task bodies receive no body prompts. Existing
titleInteractions retains hidden-title locking and inlineTaskTitle retains its
text-band decoration and editing behaviour. Storybook uses the existing padded
EditorStage frame as its single selection canvas, excluding captions/status via
data-editor-ui; the production marquee gesture and shared paint remain unchanged.
The old heading/list natural-line compensation and positional list-marker CSS
are retired. Root editor-block class owns the common flex row without adding
stored wrapper nodes, attributes, custom text NodeViews or React editors.
Native wrapped-caret behaviour is not yet qualified for this trial.
No node type, stored attribute,
codec/root schema or history representation changes. A view-only decoration
gives the actual inline Task h1 the same text-band class as Paragraph,
alongside 24px leading and 24px-minimum trailing slots. The leading-content gap
is 8px; trailing clearance remains a direct 72px margin. Slot children centre
except Quote. Editor tasks now use the default shared 16px Checkbox glyph; its
reusable large size remains available elsewhere. Bullets stay 4px circles.
Number labels centre in fixed, unpadded 24px slots. No reference string, hidden
sizing pseudo-element, Grid sizing, font measurement or column growth remains.
Tabular numerals and ordinary flex alignment retain stable marker/text centres.
Oversized paint uses standard ellipsis inside the column, while data-marker
retains the full derived label; the document still supports more than 99 items.
This is a presentation constraint, not a semantic list limit.
The pure list-markers plugin remains the sole derived counter projection for
normal replicas and bounded read-only previews. Existing grouping/reset rules
and text-block editing/history remain intact; no saved widths or extra wrappers.
Markers are noneditable/aria-hidden outside the inline content hole. Gutter
positioning reads the actual first-line height, with existing object fallback.

Shared body spacing is owned by Editor.css and five global design-system roles:
editor-block-gap (space-4), editor-heading-1/2/3-gap-before (space-24/20/16)
and editor-heading-gap-after (space-4, retained as a separate role). The following refined body block owns
one margin-block-start; bottom margin stays zero. Ordinary Paragraph/Heading/
List/Task boundaries use 4px. Heading exit uses 8px; entering H1/H2/H3 replaces
that/default with 24/20/16px, including adjacent headings. First body blocks,
document titles and nested inline task editors are excluded from these sibling
rules; page-title clearance keeps its existing owner. Spacing stays outside the
selected surface and does not add internal padding, wrapper/spacer nodes,
widgets, stored attributes or a JavaScript pixel resolver. Nested lists retain
the common gap and existing horizontal indentation until relationship-specific
spacing is approved. The same production CSS supplies app, read-only body
rendering and Storybook; there is no catalogue-only inter-block gap override.
Unrefined media/table/divider layout is outside this spacing slice.

Inline task views use public EditorView {mount: target}: the existing title slot
is the ProseMirror root, not a host around another editor div. The slot owns no
vertical compensation; the actual text band owns its minimum/leading. Ordinary
page mounts stay unchanged. The canonical task document remains `title block+`;
only its title and separate presentation controls/details are shown inline;
every body block stays hidden. Full task pages
use the same retained task data/history. Library destroy clears the mounted
container, while the task NodeView owns the container's removal. No new schema,
custom paragraph NodeView, alternate editable surface or manual teardown path.
Task titles remain editable after page conversion, including with a non-empty
body. The obsolete alternate title-link DOM/CSS and pageEnabled editability
gate are retired. The existing PM editable callback and title-only transaction
filter keep read-only, inactive, exiting and body-edit protection with their
current owners. Converted-page structural exit guards remain unchanged.

The UI-owned renderTaskCheckbox adapter injects the real shared Checkbox into
the non-editable leading slot, using public React root render/unmount. Replica
composition requires that renderer when task attachment is supplied; the app
and Storybook supply the same adapter, with no native-input fallback. Editor
never imports React/UI or copies the Checkbox's styles, state or glyph.
Accepted task state and completion intent retain their existing binding/Core path.

The parallel UI-owned renderTaskControls adapter renders TaskBlockDetails and
TaskBlockActions into the NodeView's details/trailing slots. It reuses Progress
and one shared Button action at xs (20px), centred within the 20px
minimum width/height trailing slot. At pointer rest, hasContent shows the existing
NoteCard variant="task" directly: its 20px-high miniature page owns its surface,
checkbox and shadow, without another filled circle. The Button uses ghost paint
for that resting visual; without
content the action is concealed but its geometry is reserved. Hover anywhere
on the task row replaces the card with AppIcon arrowRight at its default 16px,
reusing the existing round-icon-button/foreground CSS classes unchanged.
Keyboard focus uses the existing input-modality owner to reveal the same arrow.
There is one button and one Tab stop; changing icon/appearance retains its DOM
and focus. The UI adapter observes native pointer/focus/key events on its owning
row, renders only controls and removes those listeners on disposal. Concealed
empty actions are transparent and non-pointer-interactive, keyboard reachable.
Retry uses xs height with intrinsic label width. hasContent remains a Boolean
presentation input; this slice does not derive body content. Revealed foreground
fill uses foreground-primary with the surface-primary inverse glyph, at
opacity-high (75%) until button hover/focus (100%). Its existing opacity
transition is retained. No new RoundIconButton prop or copied SVG/paint recipe
is introduced: Button accepts the custom resting NoteCard content while the
same DOM action retains the existing round-arrow styling. The experimental
secondary-foreground recipe remains retired. RoundIconButton no longer overrides xs
icons to 12px: all its sizes use AppIcon's existing default. Disabled state keeps
shared Button behavior.
Default/white image appearances and brand Primary are unchanged. The action
invokes the same existing conversion/open
callbacks; retry remains with the existing binding. No new Core operation.
Progress counts and hasContent are explicitly caller-supplied presentation:
Storybook supplies synthetic examples, while current live composition supplies
neither progress counts nor a content-derived flag. No Core wiring, inferred
semantic subtasks, body copy or fake progress is introduced. Later due-date or
content/progress wiring needs its own approved slice. PM never imports UI/React.

TaskBlockDetails also accepts caller content after Progress; renderTaskControls
passes the optional renderDetails result into that slot, without document/model
changes. The editor preview provides a controlled SchedulePill with sample state.
The live adapter supplies no scheduling editor until real command wiring exists.
SchedulePill reuses Button filled/xs for the calendar, due date and repeat control,
and the final SchedulePicker in the shared modal Overlay. Feature CSS reveals an
undated control on task hover/focus and retains it while aria-expanded; dated
controls stay visible. A rounded wrapper uses surface-hover, like breadcrumb
parent hover. Caption and calendar glyphs are 12px; true 12px glyph slots plus
equal space-4 end padding make the empty xs control a 20px square. Control fill,
hover, disabled and activation remain Button-owned; no new size/appearance API.
Shared dateDisplay/dateClock own labels and rollover. Picker input remains a
calendar date plus optional wall time: localising its clock face does not turn
it into a stored UTC deadline. No recurrence calculation, new timer, Core write,
optimistic task store or document/history mirror is introduced.

Paragraph/Task and body-block multi-selection use surface-selected-accent without
the additional block outline. Other atomic renderer refinements remain outside
this slice. The host UI's existing interaction/marquee.css owns one paint recipe
for body-marquee and collection-marquee: shared tint, 35% accent border, radius-xs
and z-overlay minus one. It is non-document chrome delivered through App.css;
PM membership/gesture state does not move into the collection selection hook.

Editor catalogue stories mount the production replica and renderers, with the
production styles and controls. Synthetic initial documents and controlled
task samples belong only to Storybook scaffolding. No private Space is opened,
no backend codec enters the browser and no preview is a second persistence path.
Recreating a running document from React state or copying editable markup into
stories is prohibited. Preview state coverage does not qualify Core task commands,
durable saves, peer clients or native caret/IME presentation.

## Shared formatting69

formatting-spec.mjs owns stored mark names, safe link validation and preset IDs/values.
Schema, strict JSON model and raw Y validation use it; clients cannot add arbitrary CSS
or unknown mark fields and have them silently discarded. Body text supports bold,
italic, underline, strike, link, text_color/highlight marks and nullable preset block
background. Title retains link-only marks; reference/date/break atoms remain unmarked.

createFormattingTransaction is the one toolbar/shortcut executor. Replica dispatcher
uses the existing origin context history boundaries and focus path for formatting and
insertion. React toolbar owns controls/input/geometry only, outside editable DOM; it
has no copied body, persistence callback or independent history. View-local selection
is retained/mapped, palette controls preserve it, and inactive/read-only/removed ranges
refuse toolbar commands. Block background is kept by text conversion/list outdent;
indent and graph selectors retain their existing ownership. Core catalogue, SQLite,
revision/conflict protection, native adapters and dependencies remain unchanged.

## Toolbar focus ownership70

Shared formatting lifecycle claims toolbar interaction from pointer capture or
keyboard focus transfer before editor blur. activeElement alone cannot establish
outside intent: native popup/focus transitions may temporarily yield body/null.
Keep controls mounted through that interval; release on actual outside pointer/focus,
Escape, invalid selection or view editability/inert guard. Existing live PM range is
still the single view selection; no copied document, separate range store, timer,
platform/per-control branch, new command or persistence/history path. URL draft is
ordinary toolbar input state and survives the focus interval. Disposal removes listeners.

## Explicit body selection71

BodyBlockSelection is the single PM view selection for explicit flat block IDs,
document-ordered and title-filtered; an empty instance is inactive/no-caret mode.
It maps by canonical IDs, produces only selected blocks for copy, and never stores
membership in Y/Core, React body state or document attrs. Keyboard, marquee and handles use the same public selection constructor.

OriginHistoryContext bookmarks and existing public Y transaction selection guard
recognize this mode (no second Undo manager/accepted writer). bodyBlockInteractions
handles select-all stages, title isolation, Escape/click/typing/delete behavior;
formatting text-range toolbar hides when mode switches. deleteBlocks is shared with
single-object deletion, reparenting only surviving children to nearest surviving
ancestor while preserving indentation/content/format. Object67 retains its body-caret
destination; bulk mode remains no-caret until text click. Marquee and handles use this selection model. Handle reordering uses the
shared block move planner. Table cells retain the library's separate cell
selection type.

## Text re-entry and Y selection-guard scope72

The body-block adapter transitions to normal text on mouse-down, resolving public PM
hit positions through TextSelection.near (empty block boundary included). The inactive-body adapter restores editable text selection before focusing
the view; default native dragging/multi-click keeps
running. handleClick uses the same fallback helper, not a second cursor algorithm.
Body whitespace cannot select title; atomic-object/nested modes keep their handlers.

createViewSelectionGuard replaces guardNodeSelections, scoped by replica document
updates, accepted remote apply and context history operations. Selection/focus-only
updates no longer normalize through internal AllSelection protection. Actual changes
still protect node/body-block bookmarks through existing public Y events and stable
IDs. No private binding mutation/dependency fork, separate state owner, saved selection,
production timer or synthetic caret blink/colour. Bulk deletion stays no-caret; normal
click re-enters text. Native caret painting remains an actual platform check.

## Opt-in native caret observation73

Development host bootstrap optionally injects a bounded metadata-only observer on
same-session reopen. Source runner flag CLUTTER_CARET_TRACE=1; disabled by default.
Existing immutable browser/native bundle and Core owner remain unchanged. Public DOM
focus/selection methods are temporarily wrapped only while user explicitly records,
then descriptors restored on stop/time/cap. No editor transactions, content/SQL/RPC,
network or persistence path is added. Report is in-memory, explicitly copied by user;
no notes/IDs/URLs/tokens/literal characters. This is diagnostic, can affect timing,
and establishes event sequence rather than pixels/latency. Default bootstrap origin
guard still applies. Remove temporary hook after diagnosis unless a justified dev tool.

## Native caret result

[The caret record](foundation/rebuild/inactive-caret-74.md) documents the
failed earlier attempts and the build 75 correction. The user passed the
build 75 macOS retest. The inactive-body view restores an editable text
selection before focus, releasing and reacquiring focus when that view
already holds it. That scoped observation is recorded separately from
automated model and event tests.
