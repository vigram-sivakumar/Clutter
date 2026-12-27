# Work in progress — Tasks architecture and Core

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the existing product, architecture and UX documents.

## Objective, Git and phase

- Authorised 26 December 2026; resumed 27 December (IST): capture the agreed
  Tasks design, compact this ledger, **publish the plan first**, then complete
  step 1: inspect the existing task architecture across Core, editor, storage,
  UI, CLI and MCP and record the implementation gaps and first safe slice.
- Branch: `work/structured-ui-shell`. Starting/reviewed HEAD:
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
- Current phase: **first Core slice published at 6b17a50b89a59afc2ee3c25f7141a7f507d9f7b5**. Canonical
  Inbox task state, guarded completion and human/named peer conveniences only;
  destination-aware placement/move, date/repeat, discovery and UI remain later.
- User authorised audit publication and the first Core implementation slice
  on 27 December 2026 ("Push and proceed"). No merge, main switch,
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
| 1. Architecture audit — complete, local docs | Core catalogue/SpaceService and ports; PM/Y engine and EditorSession; SQLite profile; WindowWorkspace; live task/sidebar/new-tab paths; human CLI and named/generic MCP | Trace create/read/update/complete/placement/page conversion/lifecycle/date/repeat/discovery; map existing tests and missing operations. Reconcile approved contracts. Record owner/gap/retirement/acceptance matrix and exact first implementation slice. No task production code in this audit step. |
| 2. Task creation and placement — Inbox state slice implemented, qualification running | Existing task operations, accepted root/receipt transaction, retained context settlement | Implement missing page-ready Inbox/note creation through one Core command path and peers. Verify same identity/body, exact retry, stale/conflicting placement, read-only/Trash refusal, atomic rollback, reopen, retained edits and no duplicate/orphan. |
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
  the current first slice. Existing Inbox-to-note attachment still refuses
  TASK_PLACEMENT_CONFLICT; atomic placement is the next implementation slice.
- **Remaining gaps:** no canonical due/time/repeat/history/discovery API;
  page.list lacks fields for task navigation. Human and named completion
  conveniences are implemented in this slice. Live sidebar remains explicitly
  unavailable; preview state is not real data.
- Task pages currently reject task blocks; preserve no-semantic-subtask policy.
  Existing task page body/conversion semantics and newer Calendar/icon changes
  are retained. “Task becomes a page when opened” refers to presentation only:
  it is already a task entity, not a note role or copied page.
- Current slice: canonical Inbox state/completion through PageOperations, root
  codecs and task.update plus peer conveniences. Next is atomic destination-aware
  creation/move. Do not enable the form with unsafe split writes or add notifications.

## Prior audit evidence and next action

Audit baseline `2390df20`: 3 focused editor tests and 4 Core/storage tests passed,
plus disposable gap probes and 465-source boundaries. The offline install first
refused a missing cached lru-cache tarball; ordinary locked npm installation
then succeeded with no lock changes. Audit publication is `4b5d18c9`; its seven
baseline test results are not claims about the new task slice. See the existing
implementation plan and archived ledger at that checkpoint for exact commands.

**Next action:** implement atomic selected-note task creation/placement through
existing PageOperations/root planning and storage guards, preserving the published
Inbox foundation. Agree any new destination/body UX before its affected slice.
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

### First Core slice status and evidence

Implemented, source-reviewed and published at `6b17a50b89a59afc2ee3c25f7141a7f507d9f7b5`:

- Core TaskState replaces TaskPlacement and admits paired null Inbox placement;
  no parallel alias/setter. Creation saves initial state, completion/reopen uses
  the existing task.update/root transaction, and Inbox conversion undo refuses.
- Browser/backend codecs use the same initial-state policy for older roots;
  old bytes, historical heads/receipts and note-owned state remain intact.
  CoreClient now validates task state on every task read. No SQLite schema,
  request fingerprint, UI body or dependency lock changes.
- Human tasks create/complete/reopen, existing pages read/edit, raw CLI,
  named clutter_task_update and generic MCP share Core. Named discovery grows
  from 34 to 35 tools; the four existing count assertions were intentionally
  updated, and help/schema and installed discovery are tested.
- Three new model/storage regressions failed on baseline (missing state and
  INLINE_TASK_REQUIRED); the new human peer case failed on missing tasks
  command. All four focused new runtime cases pass after implementation.
- `node --test --test-name-pattern='installed CLI help and MCP discovery|installed Inbox task CLI' packages/desktop-runtime/test/cli.test.mjs`:
  **2/2 passed** against the actual packaged CLI, named MCP and shared local
  owner (Linux, Node24.24.0). This includes preserved bodies, guarded stale
  heads and old completion receipt replay after reopening the task.
- Existing editor task cases passed; the task-page case now also preserves
  pending body text during peer completion and rejects forged completion in
  editor.apply. The exact extended case passed after fixing its test read
  request to omit editor-only contextId.
- `node --test packages/desktop-runtime/test/editor-boundaries.test.mjs`:
  **2/2 passed**, actual browser/backend bundles including older standalone,
  fresh/completed Inbox and note-owned state projection agreement.
- `npm run typecheck` and `npm run check:boundaries` passed (465 sources).
  No retired TaskPlacement/parser/setter references remain in packages.
- Full `npm test -- --test-concurrency=3` on pinned Node24.24.0/Linux
  completed in 576.1s: **556 tests, 554 passed / 2 failed, zero skipped/cancelled**.
  All task/peer/editor/storage cases passed. The two failures and follow-ups
  below remain explicit; this is not a clean one-shot suite pass. An initial
  early run was interrupted to correct the new fixture read shape; not a pass.
- Full-run failure 1: existing native refusal helper reported fetch failed /
  UND_ERR_SOCKET (local socket closed). The exact unchanged helper passed in
  isolation: **1/1**, 60.0s. No runtime guard, test timeout or assertion was
  weakened. The socket failure's underlying cause is not established; retain
  it as an integration flakiness finding, not native acceptance.
- Full-run failure 2: the static icon parity test found default 1.2 versus token
  1.25. Test/default/token blobs were identical to parent 4b5d18c9, proving
  this predates task changes. User commit 8e816c18 explicitly selected default
  1.2; align only --icon-stroke with that decision and update the architecture
  value. AppIcon/defaults/CSS and live CalendarHeader caller were read; a
  complete UI search found no active variable consumer besides the definition.
  Current SVG appearance stays at its existing 1.2; no token/theme definition
  removed or consolidated, no theme edit. The exact static case failed before
  and **7/7 icon source tests passed** afterward, without test changes.
- Final check scope: all 556 distinct cases now have passing evidence across
  the full run and these follow-ups, not a one-shot final-tree pass. The only
  production change after the full run is the approved token alignment above;
  task/Core/editor/runtime source is unchanged. No further full-suite rerun,
  browser/axe/icon geometry or macOS presentation pass is claimed.
- Final typecheck/boundaries passed (465 sources); exact diff, related paths
  and local documentation links reviewed. 21 changed paths include one token
  value correction, no native or dependency-lock changes. All 21 remote blobs
  and tree beefc193a3f04d2c857a46fd8160d5fc36218b57 matched the local staged
  candidate. Compare was exactly one ahead of audit 4b5d18c9 with those paths;
  expected-head non-forced update and resulting remote ref verified. Local
  checkout fast-forwarded to exact 6b17a50b and was clean. This final handover
  edit is ledger-only and does not change the tested source or claim new tests.
