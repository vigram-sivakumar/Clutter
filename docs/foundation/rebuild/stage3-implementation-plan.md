# Editor and surrounding UI implementation plan

Use the [editor UX decisions](stage3-ux.md) for approved behavior, the
[current checkpoint](../START-HERE.md) for implementation status, and the
root branch ledger for the active task and exact next action.

## Implemented foundation

The shared title/body editor, text blocks and formatting, block selection,
handles and reordering, inline tasks/page conversion, image insertion, and
preset tables are implemented. Core, CLI, and MCP share the accepted command
and persistence path. Scoped results and pending native observations are
recorded in the [verification record](../NATIVE-TEST-PROGRESS.md).

The first surrounding UI slice includes system themes, startup feedback,
native window chrome preparation, and sample Notes, Daily Notes, Tasks and
Tags sidebars. The sidebar resource menus share the action catalog and
resource profiles. Navigation and editor sessions retain their existing owners.

## Continuing the UI

| Slice | Required outcome |
| --- | --- |
| Page and topbar | Compose the shared page design around the retained editor host, with stable pane and editing context identities |
| Sidebar command wiring | Replace sample data and operations incrementally through Core and the existing window navigation path |
| Shared menus | Reuse the resource catalog, profiles, builder and handlers across sidebar, page and collection |
| Editor chrome and styling | Integrate shared controls and tokens with slash, toolbar, task, image and table presentation |
| Collections and properties | Implement the agreed resource views and property rules through the shared domain and query paths |
| Remaining navigation | Add the approved tab, pane, window and session-restoration UI |

Agree new UX decisions before implementing the corresponding slice. Preserve
already approved behavior and scoped native passes. Task collection routing,
search, history, interchange, and generic embeds retain their own planned scope.

## Note milestone — proposed delivery plan, 19 December 2026

The user requested a source-reviewed plan following folder implementation,
with its existing Core/CLI/MCP/UI ownership. The
[creation entry points](stage3-ux.md#note-creation-and-nested-folders--19-december-2026)
are approved; the technical plan below is proposed. Resolve remaining UX
decisions one capability at a time before implementation. This milestone
extends the existing Structured page model, not a new note service or editor.
Inbox and Trash views, full Tasks and Daily Notes UI, interactive CLI browser,
interchange and search remain separate scope unless explicitly agreed.

### Note placement/lifecycle implementation — 20 December 2026

The continuation implements the approved folder-row Note creation and metadata,
placement, direct Note Move/Trash/Restore/purge, and contained-note safety for
folder operations. Core and SQLite retain identity/history/tasks/media; the
installed owner coordinates live windows and the shared UI uses the existing
picker, banner, confirmation and resource action catalogue. Schema21 separates
history provenance/current ownership. See [architecture](../../architecture.md#note-placement-and-lifecycle)
and [usage](../../development.md) for the current contract.
The tables below retain the earlier planning baseline, not current gap claims.

Copy link semantics, Inbox/Trash collection views, Daily Notes, retained-version
UI and note pointer dragging remain separate work. Existing folder dragging
preserves mixed note siblings; Note Move uses the shared explicit picker.
Native presentation and installed/pinned-runtime qualification remain separate
from the current Linux automated evidence in WORK_IN_PROGRESS.md.

### Current reusable foundation and gaps

Review baseline: work/structured-ui-shell at 6ebfd4e0.

| Capability | Folder reference | Note foundation and gap |
| --- | --- | --- |
| Create/read/edit | Shared folder.create/list/update; guarded combined edit and receipts | page.create/list/read/update and editor.apply exist; human CLI list/read only, no named page MCP tools; preserve the empty structured title and editor lifecycle. |
| Dates | Folder createdAt/updatedAt and resource.opened | page_metadata already records creation/accepted edits; actual note opening records independent activity. Reuse resource.metadata.list and resource.opened; preserve unknown historical dates. |
| Icon/image/description/favorite | Persisted combined metadata, scoped icon reads, immutable media | Saved page icon, description and favorite missing. Existing sample UI is not a store. Existing saved properties and Unsplash cover remain in their current owner. |
| Placement and Move | Guarded folder.move, shared Move picker and positional order | Page membership/move absent. Typed sorting exists but actual sibling validation excludes unfiled pages; extend it to persisted membership. |
| Trash/restore/purge | Shared status, own UTC trash time, inherited status, guarded Undo and permanent deletion | Page lifecycle missing. Contained notes and owned tasks must participate in folder operations, including inactive and historical data. |
| History | Numeric metadata revision and replay receipts, not product version history | Existing content head, sequence, roots and historical read. P-17 retained-version list/compare/pin/export/restore remain to implement. |

Actual owners: the [Core catalogue](../../../packages/core/src/contracts.ts)
and [Core client](../../../packages/core/src/client.ts) serve all clients.
[ProfileSpaces](../../../packages/core/src/profile-spaces.ts) admits folder
and profile operations; [SpaceService/PageOperations](../../../packages/core/src/core.ts)
admits page/editor operations. Both use existing ports and one
[SQLite profile](../../../packages/desktop-runtime/src/sqlite-store.ts).
The [owner](../../../packages/desktop-runtime/src/host/owner.mjs) dispatches
requests; [human CLI](../../../packages/desktop-runtime/src/cli.mjs) and
[named/generic MCP](../../../packages/desktop-runtime/src/stdio.ts) are
transport/presentation adapters, not independent writers. MCP schemas come
from the catalogue. The UI uses the same Core through
[WindowWorkspace](../../../packages/ui/src/window-workspace.mjs);
ProseMirror/Yjs and EditorSession retain canonical title/body and context
history. Do not make a separate note-name field. Note titles and folder names
may repeat; IDs define identity. No new top-level package or legacy Markdown controller.

### Proposed delivery sequence

| Slice | Required work and completion boundary |
| --- | --- |
| 1. Core and peer-client parity | Complete human CLI and named MCP conveniences for existing page create/read/list/edit, including shared date projection. Validate through actual existing Core/SQLite, read/write grants, expectedHead, durable replay and reopen. Preserve current UI create, empty title and editor focus. No new placement yet. |
| 2. Persistent Note metadata | Agree version/date semantics and ownership; wire icon, description and favorite through shared validated commands and stored projections. Reuse the existing icon picker, avatar/image validation and immutable media reference mechanism, including scoped read and cleanup. iconImage is a derived display URL, not another persisted image field. Retain cover/properties and context history. |
| 3. Placement and movement | Agree the shared location, revision, access and transaction design. Implement persisted Note membership, atomic create plus destination, same-Space reparenting, cross-Space transfer, mixed sibling sorting/manual order, shared Move picker/drag, sidebar rows and the approved creation affordances. Enable folder-row + only after dependent folder operations are safe for actual contained notes. |
| 4. Lifecycle | Implement Active → Trash → Restore or Permanently delete, including direct Note and inherited folder status, independently trashed descendants, all owned tasks and applicable reminders, pending/protected editing contexts, version/media retention and irreversible purge. Reuse shared menus and guarded contextual Undo, with dedicated destructive confirmation UX agreed before wiring. Expose through CLI/MCP; no new Archive/Unarchive API. Finalise dependent data-plane behavior with slice 3 before releasing note membership. |
| 5. Retained versions | Implement version inspection/list/compare/pin/export/guarded restore via existing root/revision/commit path, with all peer clients and agreed UI. Restore is a new revision; respect owned-task identity, assets and context rebase/protection. No second history manager. |

One capability at a time: implement, source-review, verify and record
acceptance before advancing. Slices 3 and 4 can be developed/tested
incrementally; they are not independent release gates. Existing folder move,
Trash, restore and purge must handle contained notes before exposing
membership. A temporary unsafe partial release or disabling accepted folder
features is not part of this plan.

### Safety and design dependencies

- Preserve stable page and task IDs and creation dates. Null placement means
  conceptual Inbox, distinct from the top-level Folders tree. No synthetic
  folder or duplicate task location. Folder destinations must be active,
  within the target Space and Notes area; validate at the transaction boundary.
- ProfileSpaces and SpaceService currently have distinct admission queues;
  the host tracks in-flight requests and drains them for Space deletion.
  This is a source-level coordination dependency, not evidence of a reproduced
  race in the current unfiled model. Before enabling folder membership, agree
  coordination of operations affecting both owners/Spaces, including in-flight
  editor saves, media ingress and replay, retained context grants and protected
  drafts. Recheck location/status and relevant guards at commit. One database
  transaction alone cannot protect asynchronous preparation.
- Existing folder transfer is not sufficient for note transfer. Roots,
  revisions, commits (possibly changing several pages), heads, recovery,
  asset grants and context identities are Space-scoped, and sequences are
  Space-wide. Design atomic transfer preserving history/version identity,
  references, media reachability, tasks, operation receipts and activity;
  no duplicate live page or silent loss of dirty work. Protect against stale
  requests or media journals resurrecting permanently deleted data.
- Keep expectedHead for concurrent document edits. A resource metadata
  revision for placement/favorite/lifecycle is proposed; decide its exact
  guard and scope before schema work, including both relevant guards where
  an operation affects content. Do not confuse these concurrency tokens
  with browsable versions. No-op, reorder and opening do not fabricate
  document edits; align metadata and Last edited semantics with the agreed
  folder behavior. Version list should select actual accepted changed page
  revisions, not every Space-wide commit or recovery/media receipt.
- Derive effective Trash from own lifecycle and containing ancestors.
  Preserve independent child Trash, placement, history and media on reversible
  removal. [Approved Trash UX](stage3-ux.md#open-notes-in-trash--20-december-2026):
  keep already-open notes in their current views, showing saved content in read
  mode with a Trash page banner. Do not use the cross-Space navigation fallback
  for Trash. Core must enforce effective status for writes through all clients;
  editor read mode alone is not an access guard. Preserve pending work through
  the existing settlement/protection path. The shared PageBanner is now available;
  the Note completion increment uses its Restore action. Permanent deletion
  uses shared explicit confirmation with Cancel default and current revision/head
  guards; no unique-title assumption or folder-name confirmation is applied.
  Reuse the current durable cleanup mechanism and account for all current,
  historical, pinned, protected and prepared-media references.
- Preserve current approved editor/session/navigation semantics and review
  imported Markdown main components, dependencies, styles and tests against
  the mandatory architecture rules. Reuse shared menus/controls and existing
  libraries' public APIs rather than copying legacy persistence or handlers.

### Required acceptance evidence for each slice

| Boundary | Required checks |
| --- | --- |
| Core and storage | Validation, scoped access/read-only, exact retries, stale guards, no-op semantics, atomic rollback, durable reopen and no resurrection; extend existing tests. |
| Shared resource operations | Mixed subtree/sibling identity and ordering, all move/Trash/restore/purge paths, independent child status, unchanged creation history, owned-task and shared-media retention/cleanup. |
| Editor and views | Retained and dirty multiwindow contexts; saves/media in flight, failure and recovery protection, stale grants, no lost work or obsolete focus; for reversible Trash, retained view identities, readable content and disabled edits for direct/inherited Trash, restoration respecting independent Trash; version restore rebase and history. Trash UI verification waits for banner components. |
| Clients | UI, human CLI and named MCP for the same catalogue, actual Core-backed peer interleavings and installed owner/headless checks, with raw command path retained. |
| Presentation and architecture | Built application/CSS/icons, shared menu labels and focus, scoped native observation, typechecks, package boundaries and final source/diff review for duplicate or retired owners. |

Use the branch ledger for exact evidence and unresolved work per slice. Keep
native observation distinct from automated and build evidence. The earlier
folder lifecycle and date verification remains at its recorded scope; no Note
implementation or new test pass is established by this plan.

## Tasks milestone — 27 December 2026 architecture audit

The [approved task UX](stage3-ux.md#task-workspace-and-creation--approved-26-december-2026)
and [task/repeat contracts](../product-behaviour.md#tasks-pages-and-location--p-26-p-27)
govern this milestone. This is an audit and implementation plan, not implemented
task discovery, recurrence or UI. Notifications and unrelated sidebar work are
excluded. Source reviewed at `2390df202bdf88510796713f71bffbec1b93fa85`, whose
only change from `8e816c18` is the plan ledger.

### Existing owner and gap matrix

| Boundary | Current implementation | Required extension / preservation |
| --- | --- | --- |
| Identity and page types | Core `contracts.ts` distinguishes `kind: note/task`; note roles are note/daily-note/template. Both kinds use the same roots/heads/revisions, PageOperations and EditorSession. | Keep task as its existing page kind, not a new note role/service. Full-page opening is presentation, not entity creation. |
| Task state | Core `TaskPlacement` requires noteId/blockId plus active/completed/pageEnabled. `PageOperations.pageChanges` creates this state when accepting a new note task block. | Completion and page readiness must exist for Inbox tasks too; location must represent Inbox or one note. Do not manufacture an owning note to obtain completion state. |
| Inbox creation | `page.create kind:task` and `WindowWorkspace.create(...,{kind:'task'})` already create/edit/open task content but create no task state. | Extend existing task-kind creation and its canonical root state. A disposable probe confirms subsequent task.update currently refuses INLINE_TASK_REQUIRED. No second stored body or generic property named “completed”. |
| Placement and move | `pageChanges` atomically accepts note block plus new task, or makes a removed inline task inactive; rejects duplicate placements. An existing standalone task cannot be attached this way. | Accept guarded Inbox/note destination and task plus block in one existing commit; later move affects source/destination/task together. Do not compose two client writes or repurpose folder parentFolderId as a note ID. |
| Editor and history | `engine.mjs`, both codecs, task NodeView and `EditorWorkspace` share task identity and context-ordered actions. Backend rejects direct editor changes to semantic task state. pageEnabled controls inline/title-link presentation. | Preserve title/body IDs, independent dirty contexts, conversion refusal after foreign body edits, exact uncertain task commands and close protection. New global task creation starts page-ready; ordinary inline insertion retains approved editing behaviour. |
| Task body schema | `taskSchema` deliberately excludes task_block; rich ordinary content/images/tables are supported. | Do not silently add nested tasks or semantic subtasks. The page-body decision must precede any schema expansion. |
| Due/repeat | Task state has no canonical due/time/repeat fields. Generic custom date properties are not standard task scheduling. No recurrence operation/history exists. | Define typed Core-owned fields and rules once; update browser/backend codecs, reply validators and exact retry/history together. Agree recurrence/time semantics and inspect pinned library support first. |
| Discovery | page.list provides identity/title/head/sequence/cover and optional pageEnabled, not task completion/location/date. Current task sidebar uses preview-only data; live mode explicitly reports unavailable. | Add accepted-state task projections for Inbox, Tasks, current note and daily/Focus views through Core; exclude inherited Trash. Retire preview grouping as a live policy, never turn samples into a second store. |
| Lifecycle/storage | `SqliteStore.commitRoots` guards all supplied heads and lifecycle targets in one root/receipt transaction. ProfileSpaces/host settlement includes note-owned tasks in transfer, Trash and purge. | Reuse transaction and multiwindow settlement. Audit standalone lifecycle/access and task transfer before exposing move; current note-only lifecycle commands cannot be assumed to cover Inbox tasks. Preserve receipts, protected work and media references. |
| Clients | Raw CLI JSON and generic MCP expose the catalogue. Named page MCP supports kind task via page.create; named task.update and human task commands are absent. | Add human/named conveniences over the same catalogue, not adapter-specific task logic. Preserve raw path and scoped read/write access. |
| UI composition | Shared Calendar supports controlled day selection, week/month browsing, keyboard movement and Today. DailyNotesView is a live caller. SidebarSection/Header accept Entry props for leading media. | Reuse these with Overlay/menu/focus owners, existing resource icons/media resolver and retained page host. Time/repeat footer is not currently a ready-made date-picker API. Read component/styles and live callers before wiring. |

### Proposed first implementation slice

1. Complete **canonical Inbox task state and completion parity** in the existing
   Core catalogue/PageOperations and editor codec root. Preserve note-owned task
   state and keep existing accepted/historical roots readable; determine the
   smallest safe evolution after reviewing the strict root parser and receipts.
   No parallel task table or independent completion writer is implied.
2. Expose that behaviour through existing raw/generic clients and human/named
   task conveniences. Keep expectedHead, scoped access and exact operation replay.
   Verify body/media preservation, read-only/conflict refusal, reopen and existing
   inline conversion/history before exposing the creation UI.
3. Then implement atomic destination-aware creation/placement and move using
   existing root planning, storage guards and settlement. The creation form can
   only be enabled once the selected note path is safe, not with a two-write
   temporary implementation. Due/repeat, discovery and UI follow as ledgered
   slices after their open UX decisions are settled.

The target is one task entity with canonical semantic state and one location;
the block stores its task reference and visual placement. Opening its page
does not create the task. The task page uses the same PM/Y body and session as
other pages. Inbox has no invented note/container page. Views never own task
copies, and runtime/native adapters never advance repeat rules themselves.

### Audit verification and limits

On Node24.24.0/Linux with a fresh locked `npm ci --ignore-scripts` installation:
three existing editor task cases and four runtime task cases passed. They cover
task-page content, placement/identity, inline history/conversion, raw CLI/generic
MCP integration, inherited Trash refusal and cross-Space history/media retention.
These are selected baseline checks, not a full-suite or new-feature pass.

A disposable actual Core/SQLite probe confirmed task creation and exact replay,
then reproduced missing Inbox completion (INLINE_TASK_REQUIRED), attachment of
an existing Inbox task refusal (TASK_PLACEMENT_CONFLICT with no owner note
written), due-field rejection and task-body nested task rejection. Body/head
remained unchanged. No private profile was opened. Mechanical boundaries passed
for 465 shared sources. No production code, schema, lock or shared UI changed;
browser/native and future task acceptance remain unverified. Exact commands,
publication status and next action are in the branch ledger.

### First Core slice — 27 December 2026

Implemented canonical Inbox task state and completion in the existing catalogue,
PageOperations and PM/Y root path. `TaskState` replaces the narrower internal
TaskPlacement name without keeping a parallel alias/setter. Its strict union
keeps the existing note placement shape and admits Inbox only with noteId and
blockId both null, active true and pageEnabled true. Completion remains a guarded
task.update; no additional task service/table or SQLite schema change.

New task-kind creation saves that state explicitly. Existing roots lacking the
field use Core's known initial Inbox state in both backend and browser codecs;
passive reads retain original bytes/head/sequence and exact operation receipts.
The first accepted semantic edit writes current state. Historical note-owned
task shapes and context-ordered inline conversion/completion remain intact.
CoreClient validates task read replies and editor.apply cannot change semantic
completion state through body editing.

Human `tasks create/complete/reopen` and named MCP `clutter_task_update` use the
same page.create/task.update commands as raw CLI, generic MCP and UI clients.
Body/properties/cover/media remain unchanged by completion. The new conveniences
do not claim graphical navigation, listing, selected-note placement or date/repeat
support. Those remain separate slices; no creation UI was enabled prematurely.

New regressions first failed for missing Inbox state/completion and missing
human task commands, then passed after the owner changes. Focused disposable
Core/SQLite tests cover rollback, lost acknowledgement, exact receipt replay,
stale/read-only refusal, malformed states, retained body/media and reopen.
Additional peer tests cover human/named MCP and the actual packaged CLI/owner;
editor checks preserve unsaved body work across peer completion and reject
forged semantic state writes. Bundled backend/browser projections agree for
older standalone, initial/completed Inbox and note-owned roots. The pinned Linux full run finished 554/556, with no task failures. Its
local-socket refusal-helper failure passed in isolation. A pre-existing static
icon mismatch from the user's 1.2 stroke change was reconciled to that value,
and all seven icon source tests passed afterward. This covers all 556 distinct
cases across runs, not a clean one-shot final-tree result. Typecheck and
465-source boundaries passed. Exact publication status is in the branch ledger;
no native/UI acceptance is inferred. Notifications, task nesting, date/repeat, discovery and note
placement/movement are not implemented by this slice.

### Selected-note creation — 27 December 2026

Implemented in the existing `page.create` catalogue and PageOperations. Optional
`inNote { noteId, expectedHead, blockId }` supplies one explicit destination in
the same Space. The existing note/task root planner receives the new task's
content and appends one task_block using the canonical engine update. Both roots
and one receipt commit together; no task service, storage schema, duplicate body
or custom editor insertion handler. The task starts page-ready and is the receipt's
primary page. Existing inline insertion still creates inline presentation.

Core refuses stale/missing/task/Trash destinations and duplicate block identity
without creating a task elsewhere. Note roles retain their existing inline-task
eligibility; task bodies still reject task blocks. ProfileSpaces.creationPageIds
replaces the narrower default-template-only source helper, preserving default
copy settlement and exact replay. The host uses the existing resource group to
settle retained note edits. The creating window may settle only its correlated
destination while waiting; unresolved results and close/save guards remain.
The explicit note head is checked after settlement, so a newly saved dirty note
can require a reviewed new attempt rather than overwriting its work.

Human `tasks create --note --note-head` and named/generic `page.create` expose
the same command. The human adapter derives stable task/block IDs; it does not
implement placement policy or graphical navigation. Global creation UI, movement,
due/repeat and discovery remain subsequent slices. Scoped verification and
publication references are maintained in the branch ledger. On Node24.24.0/Linux,
74 navigation/template/host/codec cases and 22 focused task/editor/installed-peer/
packaged-app cases passed. This includes refusal without losing retained edits,
stale-after-flush conflict, atomic append, rollback/reopen and exact replay after
later edits. Purge retains the existing PAGE_DELETED operation retirement guard.
Typecheck and 465-source boundaries pass. This is affected automated/emitted-app
evidence, not a full-suite rerun or native/real-browser presentation acceptance.

### Task movement — 27 December 2026

User authorised other-Space Inbox/note destinations, including existing eligible
note roles. Core task.move extends ProfileSpaces and the existing catalogue;
it requires current task head, fromNote (null for Inbox or note ID/head), an
explicit destinationSpaceId and inNote (null for Inbox or note ID/head/block ID).
The pure task-placement module now owns the shared create/move append helper and
slot inspection. Removal uses the existing PM structural deletion transform.
An all-body deletion regression exposed PM's schema-default paragraph with null
block ID; the shared helper now uses public replaceWith plus the existing ID
supplier for that case, preserving every interactive caller's content invariant.

The existing SqliteProfile transaction composes current ownership transfer and
per-Space SqliteStore root commits, followed by one public result with scoped
changes. All current task/note heads and memberships are guarded before writing,
including no-op note heads. History, media/protections and original provenance
are transferred, not reconstructed. Same-note moves keep their block; Inbox is
page-ready. No stored schema/table or alternate writer was added. TaskMove read
validation checks the exact scoped changed-page set and task placement.

Existing host admission/resource groups now settle both affected Spaces for a
task move. Only the task is unavailable in the source after cross-Space success;
source and destination notes retain their views. Exact replay needs no holds.
Retained page ownership is updated on accepted roots and explicitly publishes a
change when list polling already installed the same head, keeping breadcrumbs
and read-only state current. Graphical Move/creation/Space follow-navigation are
still a separate UI slice. Human move and named clutter_task_move expose the
same catalogue; named discovery intentionally grows from 35 to 36 tools.

On Node24.24.0/Linux, 81 model/navigation/templates/host/codec cases, 158 existing
editor cases, 22 focused runtime/MCP cases, 2 installed CLI/MCP cases and 4
emitted-app resource cases passed. The final accepted-owner/resource-hold timing
fix was rechecked in the 81-case group and the actual packaged task-move case.
The latter covers three dirty windows, save refusal, stale-after-save conflict,
retained Inbox task page, correct breadcrumbs and task-only source invalidation.
Typecheck and 466-source boundaries pass. These are 267 distinct affected cases
across scoped runs, not a whole-repository suite run or native/real-browser
presentation acceptance. Publication status is in the active ledger. Existing
inline conversion/history and broader lifecycle qualification retain their own
recorded scope. No notifications, due/repeat or nesting expansion is included.

### Due date/time Core — 27 December 2026

Approved date-only next-local-day overdue, undated never-overdue and fixed UTC
instant/original-zone preservation during travel. This slice adds optional
TaskState.due with strict date or time variants and extends existing page.create
(task-only) and task.update (null clears). No schema/table or new writer. Existing
accepted roots omit due without rewriting; codecs/client validate the same field.
Selected-note creation now retains the provided task state when assigning its
placement, preserving due. Completion/conversion/move/copy retain it through
existing owners. Body editor updates cannot forge semantic due state.

Native Date/Intl public APIs cover UTC validation, named-zone validation and
Gregorian local-day extraction. taskDueStatus is pure Core classification with
explicit now/current zone, no timer, stored flag, UI dependency or label policy.
It excludes completed/inactive tasks from active overdue facts. UI clock, calendar
formatting and date-fns placement remain unchanged. Wall-time-to-instant input
resolution and recurrence DST/missed-date/monthly/history decisions remain later.

Human tasks create/due uses --due or --due-at plus --time-zone, with --clear only
for updates. Existing named/generic tools expose the same catalogue; no new tool
count. Set/clear retain opaque operation identity, heads, body and history. Repeat,
discovery and graphical date/creation/Move controls are not implemented here.
On Node24.24.0/Linux, 32 model/codec/move/template, 22 focused runtime/MCP, 4
editor, 2 installed CLI/MCP and 1 emitted-app cases passed (61 distinct affected
cases). This covers local midnight/DST/year/travel classification, guarded
persistence/replay/reopen, placement/copy/conversion, invalid inputs and semantic
scope refusal, plus a retained dirty body during a peer due update. Typecheck
and 467-source boundaries pass. No full-suite rerun, native/real-browser, picker,
repeat or live-task-view acceptance is inferred. Publication checkpoint is in
the branch ledger.

## Integration and acceptance

React owns the surrounding UI. ProseMirror owns the editable document DOM.
Use the existing surface registry, editing contexts, ordered history, and
Core save/protection path when changing layout or controls. Verify emitted
styles and assets, retained views, Undo/Redo, and relevant real peer-client
behavior. Native focus, caret, selection, layout and OS gestures require
scoped observation on the target runtime.

Installed format, identity, security, durability, scale and distribution,
plus Windows/browser qualification, remain separate release work.


### Task query foundation — 27 December 2026

The existing SpaceService read catalogue now supports task.list for all, Inbox,
note, due-day and Focus projections. It reuses current roots, task date policy,
existing metadata/inherited Trash resolution and peer admission. Responses are
revision-tagged summaries without bodies, with bounded identity pagination and
one returned date context. No query database, schema migration, timer or writer.
Human tasks list and named/generic MCP map to the same read. Graphical task
creation/sidebar/day-page wiring is the next slice; this API is not a claim that
those live views are enabled. Scoped verification/publication is in the ledger.
