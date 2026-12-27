# Work in progress — Tasks architecture and Core

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the existing product, architecture and UX documents.

## Objective, Git and phase

- Authorised 26 December 2026; resumed 27 December (IST): capture the agreed
  Tasks design, compact this ledger, **publish the plan first**, then complete
  step 1 audit and the subsequent authorised Core slices. Current action is
  atomic selected-note task creation after the published Inbox foundation.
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
- Current phase: **selected-note creation published at 67e8f2e3a25ffaa049407d00533cd96cfdaaac4f**, starting from clean
  `9f3003aead090b06c2ea4a62153e083e96629e85` (published first-slice handoff).
  First Core slice is published at `6b17a50b89a59afc2ee3c25f7141a7f507d9f7b5`.
  Existing `page.create` now supports guarded note destination through note/task
  root planning, one transaction/receipt and existing resource settlement.
  Move, date/repeat, discovery, creation form and sidebar wiring remain later.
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
| Date/time semantics | Date-only end-of-day, timed overdue, time zone/travel/DST, monthly 29/30/31, end-repeat and rule edits. Reuse date-only/instant distinctions. |
| Context/Focus rows | Empty states, completed visibility, duplicate task in both sections, order, click/checkbox actions, active task-page context and long/untitled note headings. |
| Today page | Exact day browsing, overdue placement and completed history. Same Core date policy as Focus; no UI-only competing classification. |
| Inbox membership | Outside-note location is agreed; dated tasks remaining in Inbox is the proposed consequence, not a separate “processed” status. |
| Task page body | Existing schema/placement restrictions, especially tasks within task pages; no implicit new hierarchy. |

## Ordered plan and impact matrix

| Step / status | Existing owner to inspect/extend | Outcome and required evidence |
| --- | --- | --- |
| 0. Plan — published at 2390df20 | Root ledger on authorised branch | Compact obsolete completed transcripts, preserve scoped history links, review exact doc-only diff, commit and push before step 1. |
| 1. Architecture audit — published at 4b5d18c9 | Core catalogue/SpaceService and ports; PM/Y engine and EditorSession; SQLite profile; WindowWorkspace; live task/sidebar/new-tab paths; human CLI and named/generic MCP | Trace create/read/update/complete/placement/page conversion/lifecycle/date/repeat/discovery; map existing tests and missing operations. Reconcile approved contracts. Record owner/gap/retirement/acceptance matrix and exact first implementation slice. No task production code in this audit step. |
| 2. Task creation and placement — Inbox published; selected-note creation published at 67e8f2e3 | Existing task operations, accepted root/receipt transaction, retained context settlement | Implement missing page-ready Inbox/note creation through one Core command path and peers. Verify same identity/body, exact retry, stale/conflicting placement, read-only/Trash refusal, atomic rollback, reopen, retained edits and no duplicate/orphan. |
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

## Step 1 findings and first implementation boundary

Full owner/gap matrix and baseline evidence are now in the existing
[implementation plan](docs/foundation/rebuild/stage3-implementation-plan.md#tasks-milestone--27-december-2026-architecture-audit).
The existing product/Stage3 documents now capture the agreed due-only,
same-task/body-preserving repeat, four navigation items, creation destination
and create-to-task-page behaviour. No second audit/specification file created.

- **Already implemented:** task is its own page kind; task blocks reference its
  stable identity; inline creation/placement is atomic; completion/conversion
  and context history go through Core and the retained editor/session path.
- **Baseline gaps:** missing standalone task state/completion is corrected in
  the current first slice. Existing Inbox-to-note movement still refuses
  TASK_PLACEMENT_CONFLICT; new selected-note creation is implemented locally.
- **Remaining gaps:** no canonical due/time/repeat/history/discovery API;
  page.list lacks fields for task navigation. Human and named completion
  conveniences are implemented in this slice. Live sidebar remains explicitly
  unavailable; preview state is not real data.
- Task pages currently reject task blocks; preserve no-semantic-subtask policy.
  Existing task page body/conversion semantics and newer Calendar/icon changes
  are retained. “Task becomes a page when opened” refers to presentation only:
  it is already a task entity, not a note role or copied page.
- Published Inbox state/completion uses PageOperations, root codecs and task.update
  plus peer conveniences. Selected-note creation is now implemented locally.
  Movement remains next; do not enable the
  form with unsafe split writes or add notifications.

## Prior audit evidence and next action

Audit baseline `2390df20`: 3 focused editor tests and 4 Core/storage tests passed,
plus disposable gap probes and 465-source boundaries. The offline install first
refused a missing cached lru-cache tarball; ordinary locked npm installation
then succeeded with no lock changes. Audit publication is `4b5d18c9`; its seven
baseline test results are not claims about the new task slice. See the existing
implementation plan and archived ledger at that checkpoint for exact commands.

**Next action:** implement guarded task movement between Inbox and notes through
the existing task operation/root planner and resource settlement. Preserve task
identity, body/history, source/destination heads and exact retry. The creation
form remains disabled until its full prerequisites are implemented.
Recurrence/time/empty-state UX questions remain for their affected slices.
No merge authorised.

## First Core slice — impact and implementation decisions

| Boundary | Change / preservation | Evidence required |
| --- | --- | --- |
| Core task state | Extend existing task root state to Inbox (null note/block together, active and page-ready) or note placement; rename TaskPlacement/parser/setter to TaskState to describe their actual ownership. | Strict paired-location validation; non-task rejection; existing inline completion/conversion unchanged. |
| Existing roots | The shared Core initial-state policy supplies the former standalone task's known initial Inbox state when old roots lack the task field; readers do not rewrite bytes/history. New creation explicitly saves state through PageOperations and the engine setter. | Backend/browser projections agree; original heads, bytes, historical roots and exact receipts unchanged by reads/reopen; first semantic edit persists current state. No SQLite schema change/backfill. |
| Completion | Same task.update expectedHead, lifecycle/access, root transaction and durable receipt owner for both kinds of placement. | Create/complete/reopen, stale and read-only refusal, rollback and lost acknowledgement, body/properties/cover/assets preserved. Inbox cannot undo conversion to inline presentation. |
| Peer clients | Human tasks create/complete/reopen and named clutter_task_update use existing page.create/task.update catalogue. Existing pages read/edit exposes body. | Actual human CLI, named/generic MCP, UI-facing CoreClient, matching help/schema/receipts and exact retry across reopen. |
| Editor | Reuse existing PM/Y root/metadata setters and both codecs; keep scope guard and context history. | Existing inline/history and task-page tests, backend/browser build equivalence, reject semantic state mutation through editor.apply. No new shared component/gesture or library replacement. |

No recurrence/date API, task nesting, notification, task listing or creation UI
is added by this slice. Shared date and UI library integration work is deferred.

### Published Inbox foundation evidence

Source checkpoint `6b17a50b89a59afc2ee3c25f7141a7f507d9f7b5`; detailed evidence
and handoff are archived in [9f3003ae ledger](https://github.com/vigram-sivakumar/Clutter/blob/9f3003aead090b06c2ea4a62153e083e96629e85/WORK_IN_PROGRESS.md).
Canonical TaskState, root defaults, completion and human/named conveniences are
implemented. Existing conversion/history, protected edits, old bytes/receipts
and media ownership remain intact; no schema or dependency changes.

The pinned Linux full run was **554/556**, not a clean final-tree pass:
unchanged local-socket refusal helper failed once, then passed in isolation
(underlying flakiness unproven); a pre-existing 1.2/1.25 icon parity mismatch was
proved against the parent and aligned to the user's accepted 1.2. Seven icon
checks then passed. All 556 distinct cases have passing evidence across runs;
no one-shot final-tree or native claim. Focused runtime/editor/codec and installed
CLI/MCP checks, typecheck and 465-source boundaries also passed at that scope.
Raw private logs remain uncommitted in .git; durable scope is in the existing
implementation plan/development docs. Do not replay unrelated qualification.

## Selected-note creation impact and acceptance

User authorised the next slice with “Proceed”. Existing inline tasks already
allow note, template and Daily Note bodies; retain this kind-note eligibility
and forbid task-page destinations. No new destination UI policy is inferred.

| Contract | Owner / change | Evidence required |
| --- | --- | --- |
| Single creation intent | Catalogue `page.create.inNote` with note ID, expected head and block ID | Actual Core/SQLite success, exact replay after later edits/reopen, mismatched retry refusal |
| Atomic placement | Existing PageOperations note/task planner and engine update | Preserve note body/IDs/properties/cover; independent task body; both roots/receipt roll back together |
| Destination guards | Existing SpaceStore lifecycle/head checks | Missing/other-Space/task/Trash/read-only/stale/duplicate-block refusal; no Inbox fallback |
| Retained edits | Existing profile creation sources, host resource group, WindowWorkspace settlement | Flush/freeze affected note, refuse unsafe saves, preserve close guard; own correlated create only |
| Peer parity | Human tasks create destination flags; existing named/generic page.create MCP schema | Installed CLI/MCP same identity/receipt, original head and operation retained on retry |

No stored schema changes, new service, second writer or custom editor insertion
handler. Core appends structured task_block through the existing engine update;
PM/Yjs schema validation and canonical block mapping remain the content owner.

### Selected-note final local evidence and review

Implemented, source-reviewed and published at
`67e8f2e3a25ffaa049407d00533cd96cfdaaac4f`, based on `9f3003ae`. Source owners remain the existing catalogue/PageOperations,
PM/Yjs engine, SQLite transaction/receipt, profile source projection, host
resource group and WindowWorkspace. Human/named/raw/generic peers share them.
No new semantic service, alternate writer/history/body owner or stale helper
alias remains. Full diff reviewed against mandatory architecture rules.

- Two new Core/storage cases failed on baseline because inNote was unavailable.
  Both now pass: two-root rollback/lost-response replay, retained note fields and
  block IDs, task body/properties/page readiness, stale/missing/task/duplicate/
  read-only refusal, exact retry after edits, mismatched intent and reopen.
  Canonical PM background:null normalisation is reflected in the test comparison.
- Existing purge policy retires affected creation operations with PAGE_DELETED;
  the lifecycle fixture now asserts that tombstone guard instead of expecting
  replay after deletion. Required delete head/confirm were added to the fixture.
  No lifecycle implementation was changed to satisfy a contrary expectation.
- `node --test --test-concurrency=3 packages/desktop-runtime/test/navigation.test.mjs packages/desktop-runtime/test/templates.test.mjs packages/desktop-runtime/test/window-host.test.mjs packages/desktop-runtime/test/editor-boundaries.test.mjs`:
  **74/74 passed**, Node24.24.0/Linux. Covers correlated creation settlement,
  unsafe flush/close guards, template defaults, actual role/Space/Trash/purge
  behaviour, and browser/backend emitted-codec equivalence. Earlier run 73/74
  exposed the incorrect purge fixture expectation, corrected as above.
- `node --test --test-concurrency=3 --test-name-pattern='task|Task|default creation|default template|default-template|installed CLI help and MCP discovery' packages/desktop-runtime/test/runtime.test.mjs packages/desktop-runtime/test/editor.test.mjs packages/desktop-runtime/test/cli.test.mjs packages/desktop-runtime/test/foundation-desktop.test.mjs`:
  **22/22 passed**, same environment. Actual packaged CLI/named MCP retry parity,
  default-template creation, old inline conversion/history, task/lifecycle peer
  operations and packaged app/owner/SQLite destination settlement are included.
  Unsaved destination refuses SAVE_REQUIRED without loss; flush makes old head
  CONFLICT; reviewed head appends one block and resumes the retained editor DOM.
- `npm run typecheck`, `npm run check:boundaries` (465 sources) and
  `git diff --check` passed. Production code did not change between these checks
  and final review; subsequent changes were fixture correction and docs/ledger.
- WindowWorkspace plus its live resource-settlement callers were read before
  editing. No shared component was used or changed. Existing engine setContent
  uses y-prosemirror public updateYFragment and PM validation; no custom library
  fallback or gesture/insertion handler was introduced. Tokens/themes/locks and
  stored schema remain untouched.
- **96 distinct affected tests pass**, not a full-suite rerun. No native, real
  browser/Storybook/axe or visual acceptance claim. UI form/navigation/sidebar,
  movement, due/repeat and discovery remain future capabilities. Notifications
  remain excluded. Raw logs are private .git files, not delivery artefacts.

Publication: all 16 remote blobs and tree `dc179350540990c9b0e5dd479d867b82bde29a93`
matched the staged candidate. Compare was one commit ahead on the intended
branch; expected-head non-forced update succeeded. Local checkout fast-forwarded
to `67e8f2e3`, with matching tree and a clean worktree before this ledger-only
handoff update. This update changes no tested production code.

Next implementation capability: guarded task movement between Inbox and notes,
retaining the same task/body/history. No merge or unrelated capability begun.
