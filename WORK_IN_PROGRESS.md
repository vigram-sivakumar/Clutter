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
- Current phase: **step 1 architecture audit complete**. Six documentation files
  are modified locally (this ledger, architecture, product behaviour/contracts,
  Stage3 UX and its implementation plan). No production code/schema/lock changed.
  The audit documentation is reviewed and ready for the authorised publication;
  canonical Inbox task state/completion is the next implementation slice.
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

The latest explicit user decisions above supersede contrary older guidance.
Step 1 must reconcile the **existing** durable authorities, not add a second
specification system or silently change accepted implementation:

- `product-behaviour.md` P-28 currently describes distinct occurrences with
  fresh empty bodies. Replace this with same-task/body-preserving repeat when
  documenting the current approved model; retain history policy as unresolved.
- P-31 and the corresponding behaviour text separate scheduled/deadline dates.
  Record the newly approved due-only scope and notification deferral.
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
| 2. Task creation and placement — planned | Existing task operations, accepted root/receipt transaction, retained context settlement | Implement missing page-ready Inbox/note creation through one Core command path and peers. Verify same identity/body, exact retry, stale/conflicting placement, read-only/Trash refusal, atomic rollback, reopen, retained edits and no duplicate/orphan. |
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
- **Reproduced gaps:** standalone page.create kind task has no task state;
  task.update refuses it with INLINE_TASK_REQUIRED. Placing an already-created
  Inbox task into a note refuses TASK_PLACEMENT_CONFLICT and rolls back the note.
- **Source-confirmed gaps:** no canonical due/time/repeat/history/discovery API;
  page.list lacks fields for task navigation. Human task commands and named
  task.update MCP are absent, while raw/generic commands share Core. Live
  sidebar remains explicitly unavailable, preview state is not real data.
- Task pages currently reject task blocks; preserve no-semantic-subtask policy.
  Existing task page body/conversion semantics and newer Calendar/icon changes
  are retained. “Task becomes a page when opened” refers to presentation only:
  it is already a task entity, not a note role or copied page.
- First implementation slice proposed: canonical state and completion for Inbox
  tasks through existing PageOperations/root codecs and task.update, plus peer
  conveniences. Then atomic destination-aware creation/move. Do not enable the
  form with unsafe split writes or start recurrence/notifications in that slice.

## Verification and exact next action

Executed on exact plan source `2390df20`, Node24.24.0/Linux; later edits are
only the six documentation files named above:

- `npm ci --ignore-scripts --offline` initially failed ENOTCACHED for lru-cache;
  ordinary locked `npm ci --ignore-scripts --fetch-retries=0 --fetch-timeout=15000`
  succeeded (340 packages), with no tracked lock changes.
- `node --test --test-name-pattern='semantic CLI-style writes and task pages|editor Undo and Redo archive and restore the same accepted task placement|inline task editor creates and edits tasks' packages/desktop-runtime/test/editor.test.mjs`:
  **3 passed / 0 failed / 0 skipped**.
- `node --test --test-name-pattern='real Y root persists once|inline task placement is atomic|inherited folder Trash guards note and owned-task|populated folder transfer retains original history' packages/desktop-runtime/test/runtime.test.mjs`:
  **4 passed / 0 failed / 0 skipped**; includes actual raw CLI/generic MCP
  adapters, not installed-owner/native evidence.
- Disposable inline Node Core/SQLite probe: task creation/exact replay pass;
  absent standalone completion state and placement refusal reproduced; date
  field rejected, nested task block rejected, failed writes preserve task body
  and head and create no owner note. No new test files or private data.
- `npm run check:boundaries`: **passed, 465 shared source files**.
- Documentation final gate: `git diff --check` **passed**; local relative-link
  check **passed, 59 links across six changed Markdown files**; exact diff and
  changed-path review confirms documentation only. No full
  runtime, typecheck, UI build/browser/native rerun for documentation-only work;
  prior 551-case qualification remains at its recorded historical scope.
- **Next action:** publish the six-path audit checkpoint, then implement
  canonical Inbox task state and completion parity using the existing
  Core/root/session owners. Recurrence/time/empty-state UX
  questions remain deferred to the affected slices. No merge authorised.
