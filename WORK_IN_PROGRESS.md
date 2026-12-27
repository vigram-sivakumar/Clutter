# Work in progress — Tasks architecture and Core

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the existing product, architecture and UX documents.

## Objective, Git and phase

- Authorised 26 December 2026; resumed 27 December (IST): capture the agreed
  Tasks design, compact this ledger, **publish the plan first**, then complete
  step 1 audit and the subsequent authorised Core slices. Current action is
  the approved due date/time Core slice after published task movement.
- Branch: `work/structured-ui-shell`. Task starting baseline:
  `8e816c1874d26645c4914aa797c6061711fab1e4`. Connected GitHub and recovered
  local checkout agree. Working tree was clean before this ledger edit.
- Active checkout: `/workspace/scratch/848cb15164d7/Clutter-tasks`. Earlier scratch checkout
  was removed by workspace maintenance; recovery is from published Git. No
  claim that unsaved work or private development profile state was recovered.
- Preserve newer user commits `bda1e2d9` (Calendar Today control) and `8e816c18`
  (default icon stroke). Do not revert approved geometry, tokens or themes.
- Plan published as `2390df202bdf88510796713f71bffbec1b93fa85` after exact
  one-parent/one-path compare and expected-head non-forced remote update. Git
  push lacked shell credentials; the connected GitHub writer published the
  identical reviewed tree. The earlier local-only commit `6981e2a9` remains
  untouched in the recovery clone; the active checkout is a fresh clean clone
  of the actual published branch, without reset or history rewrite.
- Audit and reconciled contracts published as `4b5d18c98e6bb855f40a9c815da20cd512bae356`.
  Six blobs and complete tree matched the local staged snapshot; compare was
  exactly one commit ahead, expected-head non-forced update succeeded and local
  checkout fast-forwarded cleanly to that remote commit.
- Current phase: **due date/time Core planning and implementation**, starting
  from clean `a44dd956a74d6612bc6f932b7aefda81c3cccd4f`. Task movement is published
  at `078aa4da093258420566fb0037739d84788d6260`, based on
  `af2a5da810792e443b313916d73ebe5040f1509b`. Selected-note creation is published
  at `67e8f2e3a25ffaa049407d00533cd96cfdaaac4f`, based on
  `9f3003aead090b06c2ea4a62153e083e96629e85` (published first-slice handoff).
  First Core slice is published at `6b17a50b89a59afc2ee3c25f7141a7f507d9f7b5`.
  Existing `page.create` now supports guarded note destination through note/task
  root planning, one transaction/receipt and existing resource settlement.
  Task movement is published; date/repeat, discovery,
  creation form and sidebar wiring remain later.
- User authorised audit publication and successive Core slices
  on 27 December 2026 ("Push and proceed", then "Proceed"). No merge, main switch,
  history rewrite, notifications or unrelated Notes/Tags/sidebar redesign.

## Approved task experience

### Navigation and contextual sections

Exactly four navigation entries, in order:

1. **+ New task** — creation action.
2. **Inbox** — tasks outside notes.
3. **Today** — a day-based task page with navigation between days; Superlist's
   Today page is the visual/interaction reference, not an imported data owner.
4. **Tasks** — all tasks in the current Space.

Below navigation:

- Reuse the existing sidebar section with the active note's **own title and
  icon/emoji/icon image** as its heading. Do not add “Current note” above it.
  Its rows show that note's tasks. Update when the active note changes.
- **Focus** shows incomplete tasks due today and overdue. It is automatic,
  not the earlier proposal of a manually curated/pinned list.
- No separate Upcoming entry, saved views, task lists/projects, manual Focus
  feature or additional navigation is implied by the competitor research.
- Proposed empty-state/order/duplicate-row details remain in the questions
  below; the conversation did not explicitly accept every earlier suggestion.

### Task identity, placement and page content

- One permanent task identity with one owning location: Inbox or one note.
  Today, Tasks, Focus and the contextual section are projections, not placements.
- A task in a note can be a block and can open as its own page. Inbox tasks
  are always task pages. Opening the page must not create a separate note or
  second task/body owner. Preserve existing inline editing/keyboard contracts
  unless a later explicit decision changes them.
- Moving an Inbox task into a note inserts its task block and retains its page
  content, link, identity, fields and history. Moving it back removes the note
  placement and retains the same task page. No invisible active orphan.
- Edits/completion through any presentation update the same accepted task.
- Existing no-semantic-subtask rule remains. Visual indentation does not
  establish task dependencies. A task body containing other tasks is an
  explicit schema question, not implicit permission for nested task ownership.

### Creation and calendar

- Creation offers title, destination (**Inbox by default**, or a note in the
  current Space), and optional **Due date** with optional **time**.
- Due date opens the shared calendar/date-picker component; Add time belongs
  at its bottom. Superlist/Notion are references for the picker; inspect actual
  shared components and their live callers before composing them.
- Create accepts task plus selected note placement atomically. Invalid/trashed
  destination refuses rather than silently creating in Inbox.
- After successful Create, **open the newly created task page**, regardless
  of destination; do not open Inbox or the selected note. Respect newer window
  navigation intent and existing uncertain-operation/close guards.
- No automatic daily-note insertion. Append-to-note position was proposed and
  acknowledged in the creation discussion; review canonical insertion/placement
  before implementing it, preserving other content and retained contexts.

### Due dates and repeat

- Approved 27 December 2026: **no due date means never overdue**. A date-only task
  becomes overdue from the start of the following day in the current local time
  zone. This resolves the pending question; do not ask it again. Timed deadlines now preserve their original UTC instant plus original zone;
  local display converts on travel. User authorised this with “Ok push the works
  and proceed” after the India/UTC explanation.
- Current scope has **one due date and optional time**. Separate scheduled/start
  date and deadline are deferred. No notification delivery, reminder controls,
  scheduler, alarm, permission prompt or background notification work.
- Approved Superlist-style repeat: completing a recurring task advances its due
  date and leaves/reopens **the same task**, preserving its body and details.
  Same task/page/link, no fresh empty page or duplicate body each occurrence.
- Official reference: https://help.superlist.com/en/articles/78873-repeating-tasks
  says all task details persist and the completed task reopens with a new due
  date. This supports the chosen model, not every recurrence edge case below.
- Completion history, rule vocabulary, missed slots, reset behaviour and time
  zone rules need explicit designs before their implementation. They are not
  settled merely by choosing Superlist as the reference.

## Superseded guidance and open decisions

The audit reconciled the latest explicit user decisions into the existing
durable authorities. These earlier alternatives are superseded:

- The old P-28 distinct-occurrence/fresh-empty-body policy is replaced with
  same-task/body-preserving repeat; completion history remains unresolved.
- The old P-31 separate scheduled/deadline proposal is replaced by current
  due-only scope and notification deferral.
- Existing stage3 inline-to-page interaction is implemented. The new global
  creation path creates page-ready tasks; do not remove inline title editing,
  Enter/Backspace behaviour or conversion history by inference.
- Do not resurrect Archive. Existing Active -> Trash -> Restore/Purge and
  inherited note/folder lifecycle govern tasks where currently implemented.

Before the affected implementation slice (one question at a time):

| Open decision | Earlier proposal / issue to resolve |
| --- | --- |
| Recurrence options | Daily/weekly/monthly/yearly, selected weekdays/custom intervals proposed; “after completion” not approved. Inspect existing library support first. |
| Missed repeats | Original-schedule next future slot, skipping missed dates, is an older contract; confirm alignment with chosen repeat model and existing fields. |
| History and undo | Separate completion records versus body snapshots; daily past/completed presentation; undo must restore next-date advancement consistently. No duplicate editable occurrence body. |
| Body checkboxes | Preserving their state proposed; reset/propagation is not approved. No semantic subtasks implied. |
| Date/time semantics | Date-only next-local-day and undated never-overdue are approved. Timed original-instant preservation is approved. Wall-time-to-instant ambiguity handling for future picker, recurrence DST/monthly 29/30/31, end-repeat and rule edits remain open. Reuse date-only/instant distinctions. |
| Context/Focus rows | Empty states, completed visibility, duplicate task in both sections, order, click/checkbox actions, active task-page context and long/untitled note headings. |
| Today page | Exact day browsing, overdue placement and completed history. Same Core date policy as Focus; no UI-only competing classification. |
| Inbox membership | Outside-note location is agreed; dated tasks remaining in Inbox is the proposed consequence, not a separate “processed” status. |
| Task page body | Existing schema/placement restrictions, especially tasks within task pages; no implicit new hierarchy. |

## Ordered plan and impact matrix

| Step / status | Existing owner to inspect/extend | Outcome and required evidence |
| --- | --- | --- |
| 0. Plan — published at 2390df20 | Root ledger on authorised branch | Compact obsolete completed transcripts, preserve scoped history links, review exact doc-only diff, commit and push before step 1. |
| 1. Architecture audit — published at 4b5d18c9 | Core catalogue/SpaceService and ports; PM/Y engine and EditorSession; SQLite profile; WindowWorkspace; live task/sidebar/new-tab paths; human CLI and named/generic MCP | Trace create/read/update/complete/placement/page conversion/lifecycle/date/repeat/discovery; map existing tests and missing operations. Reconcile approved contracts. Record owner/gap/retirement/acceptance matrix and exact first implementation slice. No task production code in this audit step. |
| 2. Task creation and placement — published at 078aa4da | Existing task operations, accepted root/receipt transaction, retained context settlement | Implement missing page-ready Inbox/note creation through one Core command path and peers. Verify same identity/body, exact retry, stale/conflicting placement, read-only/Trash refusal, atomic rollback, reopen, retained edits and no duplicate/orphan. |
| 3. Due date/time and repeat — planned | Existing Core/task fields, canonical editor root and SQLite writer; supported library date APIs | Finalise unresolved recurrence/time/history rules first. Add guarded date/repeat/completion through same owners, preserve bodies and receipts; verify retries, history/undo, date edges and reopen. No notifications. |
| 4. Discovery and projections — planned | Core read catalogue/storage projection and existing window subscriptions | Inbox/Tasks/date/current-note results from accepted state, scoped and revision-aware; active/inherited Trash exclusion, real CLI/MCP parity, peer refresh. No copied UI task database. |
| 5. UI integration — planned | Existing creation, Calendar, sidebar sections, resource menus, Page/EditorSession/navigation | Wire four entries, contextual note media/tasks, automatic Focus, per-day Today and creation-to-task navigation. Read components/styles/live callers and upstream public APIs first. Verify built app, keyboard/focus/retry/close, shared controls and native presentation at actual scope. |

Implement one safe capability at a time after the audit. Source changes require
actual Core/editor/storage, CLI/MCP, boundary and relevant built-application
checks. Schema changes require fresh/upgraded constraint, history/receipt and
reopen equivalence on disposable fixtures. Never inspect or repair private data.
Keep task writes inside existing Core/session admission, permission/conflict,
transaction and durable receipt paths. No new top-level package, parallel task
service, React body mirror, second writer or history manager. Inspect pinned
library APIs before custom interaction/date work; stop on unavailable required
library behaviour under the existing working rule.

## Prior work retained at its actual scope

- The completed architecture-integrity/qualification transcript is preserved at
  [8e816c18 WORK_IN_PROGRESS.md](https://github.com/vigram-sivakumar/Clutter/blob/8e816c1874d26645c4914aa797c6061711fab1e4/WORK_IN_PROGRESS.md).
  This edit removes stale “push next”, “verification pending” and repeated phase
  text from the active ledger; it does not erase Git history or qualification.
- Last permanent runtime evidence: [development record](docs/development.md)
  and [CLI/MCP research](docs/foundation/rebuild/cli-mcp-interface-research.md).
  Exact `508c869c9ab51c82fdc18540e739cc2c9c079b53`, Node24.24.0/Linux,
  clean npm install, typecheck/boundaries and **551/551 tests passed** in
  [run 51957195633](https://github.com/vigram-sivakumar/Clutter/actions/runs/51957195633).
  Historical recorded result, not rerun or a qualification of the new task plan
  or subsequent Calendar/icon changes.
- [Storage evidence](docs/foundation/rebuild/space-storage-research.md):
  metadata-integrity refusal and marked historical import tested at their scoped
  fixtures; missing current metadata is refused, not guessed/backfilled.
- Storybook/browser/axe/icon geometry/native presentation were excluded in the
  prior qualification pass; no pass inferred. No component changes in steps 0–1.
  Preserve these open gates; establish affected verification scope at UI work.
- Folder-open activity, Tags, standalone Trash UI, copy-link semantics, retained
  version UX, sync/interchange and release/security/durability/scale/platform
  qualification remain separate work. Notes sidebar naming is not changed here.

## Published checkpoints and retained evidence

- Architecture audit and reconciled contracts: `4b5d18c9`, after the plan-first
  commit `2390df20`. The existing implementation plan owns the durable owner/gap
  matrix. Audit baseline had 3 editor and 4 runtime passes, not feature acceptance.
- Inbox foundation: `6b17a50b89a59afc2ee3c25f7141a7f507d9f7b5`.
  TaskState/initial root policy, completion and human/named peers are implemented.
  [Detailed handoff at 9f3003ae](https://github.com/vigram-sivakumar/Clutter/blob/9f3003aead090b06c2ea4a62153e083e96629e85/WORK_IN_PROGRESS.md).
  The prior full Linux run was 554/556, not a clean one-shot final-tree pass:
  unchanged local-socket helper passed in isolation after one socket failure;
  proved pre-existing icon stroke mismatch was aligned to the user's 1.2 and
  all 7 icon checks passed. Underlying socket flakiness remains unproven.
- Selected-note creation: `67e8f2e3a25ffaa049407d00533cd96cfdaaac4f`;
  clean published handoff `af2a5da810792e443b313916d73ebe5040f1509b`.
  Existing page.create.inNote atomically accepts both roots, guards destination,
  retains edited contexts and exact retries. 74 navigation/templates/host/codec
  and 22 focused runtime/editor/installed/app cases passed (96 distinct), plus
  typecheck and 465-source boundaries. No full-suite/native acceptance inferred.
  [Archived exact commands and evidence](https://github.com/vigram-sivakumar/Clutter/blob/af2a5da810792e443b313916d73ebe5040f1509b/WORK_IN_PROGRESS.md).

Task remains its own page kind, not a note role; task pages still reject task
blocks. No semantic subtask expansion. Body/history/inline editing contracts and
Calendar/icon/user changes are retained. Dates/repeat/discovery and graphical
creation/Move/sidebar remain to implement. Live unavailable states must remain
honest; no sample data treated as real tasks. Notifications remain excluded.

**Next action:** publish the accepted timed-deadline decision, then implement
canonical due state, guarded create/update/clear and Core classification through
the existing roots/catalogue and peers. Repeat, discovery and picker remain
separate slices; do not infer their unresolved choices. No merge authorised.

## Task movement — authorised 27 December 2026

User approved other-Space destinations and instructed push/proceed with a current
ledger. Move destinations remain Inbox or a note, including existing eligible
note roles inside folders; a folder is not a new task owner. Page Move UI will
retain the open task after its own accepted navigation, using existing Space/
window guards. Current slice implements the shared command/transfer foundation,
not the future picker or a silent Space switch caused by an external peer.

| Boundary | Existing owner / extension | Acceptance |
| --- | --- | --- |
| Placement | Core task.move in ProfileSpaces; shared pure task-placement planning and PageOperations insertion | One task, guarded source/task/destination heads, remove/append exactly once, Inbox always page-ready |
| Content | PM/Y engine update and existing deleteBlocks transform | Preserve independent body/state/media and remaining note hierarchy; final-body deletion remains valid |
| Atomic transfer | Existing SqliteProfile transaction and transferPages plus SqliteStore root writer | All per-Space revisions plus one public operation result in one profile transaction; full rollback, historical ownership/reopen/media/protections, collisions refused |
| Admission | Existing resource groups and Space admission | Settle/freeze affected task and source/destination notes in both Spaces; failed saves refuse; only transferred task becomes unavailable in source |
| Peers | Shared catalogue/CoreClient, human task move and named MCP | Actual installed clients, retries before fresh validation, read-only/conflict refusal and scope-aware result validation |

No new stored schema/table, semantic service, parallel history writer, notification
or shared component. Internal per-Space history groups use the existing root
writer inside the same outer profile transaction; public task.move has one durable
result with Space-qualified changes. Inspect PM deletion and live callers before
using it. Keep same-note moves stable rather than reordering the block.

### Movement final verification and architecture review — published 078aa4da

- Existing command baseline rejected task.move with INVALID_REQUEST. New actual
  Core/SQLite tests now pass for Inbox/note/cross-Space movement, history/media
  after reopen and source Space deletion, rollback after source writes, stale/
  scope/Trash/collision/read-only refusal, same-note stability and completion/
  inline state. A random-image fixture was corrected to compare the same bytes.
- The final-task-only note first failed INVALID_CONTENT. Existing deleteBlocks
  was emitting PM's default paragraph with null block ID; the shared helper now
  uses public replaceWith and its existing application identity supplier. No
  custom deletion/selection fallback or per-screen repair. Existing helper and
  object/block-selection live callers were read.
- A stronger emitted-app breadcrumb check failed after moving to Inbox: accepted
  owner was initially captured only at mount, and later list equality could
  suppress a notification. Accepted root publication now updates that same owner
  and notifies WindowWorkspace of an owner change, refreshing breadcrumbs and
  read-only status without copying task state. EditorWorkspace and WindowWorkspace
  sources/live callers were read. The strengthened three-window test then passed.
- Installed help/named discovery and task-move CLI/named/generic MCP: **2/2 pass**.
  Named discovery intentionally grows from 35 to 36 tools; four count assertions
  changed for the added command, not weakened. Read-only refusal is exercised.
- Final command/result guards and source/destination lifecycle/head checks pass
  typecheck and **466-source boundaries**. git diff --check passes.
- `node --test --test-concurrency=3 packages/desktop-runtime/test/task-move.test.mjs packages/desktop-runtime/test/templates.test.mjs packages/desktop-runtime/test/navigation.test.mjs packages/desktop-runtime/test/window-host.test.mjs packages/desktop-runtime/test/editor-boundaries.test.mjs`: **81/81 pass** on Node24.24.0/Linux.
- `node --test packages/desktop-runtime/test/editor.test.mjs`: **158/158 pass**,
  after accepted-owner notification changes; full existing editor scope includes
  inline history, deletion, tables, images, formatting and retained contexts.
- `node --test --test-name-pattern='task|Task|MCP|catalogue' packages/desktop-runtime/test/runtime.test.mjs`: **22/22 pass**. Actual peer processes, completion/creation,
  schema/catalogue framing, transfer/lifecycle and duplication remain intact.
- `node --test --test-name-pattern='installed task moves|installed CLI help and MCP discovery' packages/desktop-runtime/test/cli.test.mjs`: **2/2 pass**, actual installed CLI,
  named/generic MCP and owner, guarded cross-Space return to Inbox and read-only.
- `node --test --test-name-pattern='bundled task moves|bundled folder Move|bundled default template|bundled selected-note task creation' packages/desktop-runtime/test/foundation-desktop.test.mjs`: **4/4 pass** against emitted app/owner/SQLite.
  Three windows retain independent dirty task/source/destination text; unsafe
  save refuses, saved old heads conflict, reviewed move preserves notes and
  releases only the transferred task view. Same-Space Inbox keeps its task page.
- Final review added a timing regression for accepted ownership arriving during
  a live resource hold. It first failed because a transient hold could latch
  into permanent read-only state. The owner callback now applies only the existing
  persisted Trash policy; the live hold independently guards editability. The
  final 81-case run includes its pass, and the packaged task-move case was rerun
  after this correction: **1/1 pass**. No unrelated full suite rerun.
- **267 distinct affected cases have passing evidence across these scoped runs**,
  with final timing fix rechecked at the affected unit/packaged boundaries. This
  is not a single whole-repository suite run or native/browser acceptance.
- Actual diff reviewed against mandatory architecture: one Core catalogue and
  placement plan; existing PM/Y update/deletion/history; one SQLite profile
  transaction and root writer; existing host/retained-context admission; peer
  parity. Superseded local taskSlots/append logic and old transferFolderPages
  name are retired; no alias/service/writer/React body copy added.
- Malformed mutation replies intentionally yield OUTCOME_UNKNOWN under the existing
  CoreClient uncertainty policy; its test expectation was corrected accordingly.
- No shared component, CSS/token/theme, dependency lock, stored schema, native or
  notification changes. No real-browser/Storybook/axe or native acceptance claim.

### Movement publication and current handoff

Published source `078aa4da093258420566fb0037739d84788d6260` on the authorised
branch, parent `af2a5da810792e443b313916d73ebe5040f1509b`. All 26 remote blobs and
tree `7d9641cb22525ad6e843d9ff64a68c6ee6fe23e5` matched the reviewed staged
candidate. Compare was exactly one commit ahead with the expected paths;
expected-head, non-forced update succeeded. Local checkout fast-forwarded to the
same source/tree and was clean before this ledger-only handoff update. No tested
production code changed in this handoff; no merge or unrelated feature started.

Date-only and timed travel questions are now resolved. The current next slice
is due date/time Core implementation, not a failed movement check.
The graphical creation/Move picker and initiating cross-Space navigation remain
future UI work; the implemented command/transfer foundation must not be described
as a shipped task-page menu. Notifications remain outside scope.

### Due-date decision checkpoint — 27 December 2026

Resumed from clean published handoff `800b941334de9b77d14339d56ea21c92a886a2b8`.
User confirmed next-local-day overdue and explicitly added undated never-overdue.
Recorded in existing Stage3 UX and product behaviour; scheduling code is not yet
implemented. Inspected current Core task state (no due field) and date dependency
placement (date-fns remains UI-only). No runtime, schema, dependency, UI component
or notification changes. Doc-only diff reviewed; diff check is the relevant
verification. The next timed-date question is how deadlines behave when travelling.

### Due date/time implementation boundary — 27 December 2026

Approved fixed timed instant after the UTC explanation; user authorised push and
proceed. Existing utcTimestamp/isCalendarDay validation and native Date/Intl
public APIs cover this slice: persist already-resolved UTC instants with their
original zone, derive Gregorian local days with Intl.formatToParts, compare
instants. Native API probe confirms 03:30 UTC = 9 am India = 7:30 am Dubai.
No custom wall-time conversion, DST disambiguation UI or new date library needed;
Core remains independent of UI-only date-fns. No recurrence implementation yet.

| Boundary | Existing owner / change | Required evidence |
| --- | --- | --- |
| Canonical due | Optional strict task state due: calendar date or UTC instant/original zone; absence means no date | Browser/backend agreement, old roots/history unchanged on read, invalid dates/instants/zones refused |
| Writes | Existing page.create and task.update (null clears) with expected heads/receipts | Inbox/note/inline creation, exact retry, stale/read-only/Trash, rollback/reopen, retained body/history/media |
| Classification | Pure Core task date helper using explicit now/current zone, no persisted flag/timer | No date never overdue, date-only next local day, timed after instant, completed/inactive excluded from overdue, travel/year/DST edges |
| Retention | Existing task placement/copy/conversion and PM/Y semantic scope guard | Due survives note placement, moves/copies/completion/conversion; editor body writes cannot forge due |
| Peers | Human CLI due flags/update convenience; existing named/generic MCP schemas | Actual installed clients share values/receipts and body; no adapter scheduling rule |

Not in this slice: recurrence rules/history, local picker input resolution, task
views/discovery, graphical date picker, notification/reminder work or UI clock
changes. Read-only inspection confirmed the existing UI minute clock remains
its owner; this Core helper takes time explicitly instead of creating a clock.
