# Work in progress — Tasks architecture and Core

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the existing product, architecture and UX documents.

## Objective, Git and phase

- Authorised 26 December 2026; resumed 27 December (IST): capture the agreed
  Tasks design, compact this ledger, **publish the plan first**, then complete
  step 1 audit and the subsequent authorised Core slices. Current action is
  simple task repeat integration after the published shared recurrence foundation.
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
- Current phase: **task repeat integration published; task queries next**.
  Due Core is published at `92f80301ac163d0282f3d7a99f480dd2e18c296e`, starting
  from clean `a44dd956a74d6612bc6f932b7aefda81c3cccd4f`. Task movement is published
  at `078aa4da093258420566fb0037739d84788d6260`, based on
  `af2a5da810792e443b313916d73ebe5040f1509b`. Selected-note creation is published
  at `67e8f2e3a25ffaa049407d00533cd96cfdaaac4f`, based on
  `9f3003aead090b06c2ea4a62153e083e96629e85` (published first-slice handoff).
  First Core slice is published at `6b17a50b89a59afc2ee3c25f7141a7f507d9f7b5`.
  Existing `page.create` now supports guarded note destination through note/task
  root planning, one transaction/receipt and existing resource settlement.
  Task movement and due Core are published. Simple repeat is published at `c4dcccec`; discovery,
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
- Monthly anchor confirmed: due on the 12th, completed on the 15th, next due
  on the 12th of the following month. Completion does not shift the monthly day.
  Existing immutable revisions retain the original deadline. Short-month policy is
  confirmed: use the last valid day, then restore the original anchor (31 January
  → 28/29 February → 31 March). Missed months are skipped: due 12 January,
  completed 15 March → next 12 April, retaining the original anchor.
- Official reference: https://help.superlist.com/en/articles/78873-repeating-tasks
  says all task details persist and the completed task reopens with a new due
  date. This supports the chosen model, not every recurrence edge case below.
- Latest user simplification removes completion-history/Undo work from repeat.
  Preserve the same body and use the shared engine, with no custom recurrence
  arithmetic or notification work.

## Superseded guidance and open decisions

The audit reconciled the latest explicit user decisions into the existing
durable authorities. These earlier alternatives are superseded:

- The old P-28 distinct-occurrence/fresh-empty-body policy is replaced with
  same-task/body-preserving repeat; the later no-repeat-Undo/log simplification is authoritative.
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
| Recurrence picker | Shared rule vocabulary and Core configuration are implemented; graphical preset/custom controls remain to compose. No after-completion mode. |
| Missed repeats | Monthly original-day anchor and skip-missed policy confirmed: 12 January completed 15 March → 12 April. Other task-frequency edge cases remain open. |
| Date/time semantics | Date-only next-local-day and undated never-overdue are approved. Timed original-instant preservation is approved. Wall-time-to-instant input ambiguity and yearly leap-day picker choices remain open. Core uses the shared engine, explicit rule calendar policy and finite end; rule edits retain anchor while due edits re-anchor. Reuse date-only/instant distinctions. |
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
| 3. Due date/time — published; shared recurrence foundation — published at 9900e2c7; task repeat — published at c4dcccec | Existing Core/task fields, canonical editor root and SQLite writer; supported library date APIs | Finalise unresolved recurrence/time/history rules first. Add guarded date/repeat/completion through same owners, preserve bodies and receipts; verify retries, history/undo, date edges and reopen. No notifications. |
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
Calendar/icon/user changes are retained. Due Core is implemented; repeat,
discovery and graphical creation/Move/date/sidebar remain to implement. Live unavailable states must remain
honest; no sample data treated as real tasks. Notifications remain excluded.

**Next action:** implement task queries before graphical wiring. Repeat source
`c4dcccec8ecea6bdc103111ca26deefa654f5ff4` is published. User explicitly removed the repeat Undo and
completion-log proposal; do not ask that resolved question again. Shared engine
source `9900e2c7` and handoff `c409783a` remain published.

## Published task movement checkpoint

Source `078aa4da093258420566fb0037739d84788d6260`, handoff
`800b941334de9b77d14339d56ea21c92a886a2b8`. Core/CLI/MCP Inbox/note moves span
Spaces atomically through existing transfer/root writers, retaining task identity,
body/history/media. Shared structural deletion and accepted-owner notification
fixes were regression-tested. No new schema/writer/service or hidden Space switch.
All 26 blobs/tree matched the staged candidate; expected-head non-forced update
and local fast-forward were verified. **267 distinct affected cases** had passing
evidence across scoped runs; not a whole-repository or native pass. Exact impact,
commands and limitations are [archived at the published handoff](https://github.com/vigram-sivakumar/Clutter/blob/800b941334de9b77d14339d56ea21c92a886a2b8/WORK_IN_PROGRESS.md)
and in the existing implementation plan.

Graphical creation/Move/date controls and initiating cross-Space follow-navigation
remain future UI work. Do not describe the foundation as a shipped task-page menu.
Notifications remain outside scope. Date-only and timed travel UX are now approved.

### Due-date decision checkpoint — 27 December 2026

Resumed from clean published handoff `800b941334de9b77d14339d56ea21c92a886a2b8`.
User confirmed next-local-day overdue and explicitly added undated never-overdue.
Recorded in existing Stage3 UX and product behaviour; scheduling code is not yet
implemented. Inspected current Core task state (no due field) and date dependency
placement (date-fns remains UI-only). No runtime, schema, dependency, UI component
or notification changes. Doc-only diff reviewed; diff check is the relevant
verification. The later timed-deadline decision below resolves travel semantics.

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

### Due local implementation and verification checkpoint

- Decision/impact plan published first at 13b55539; local/remote trees matched
  and the checkout fast-forwarded cleanly. No unrelated work was present.
- Two initial regressions failed for missing taskDueStatus and rejected due
  requests. Both now pass. A fixture comparison was corrected for the existing
  null-prototype parsed JSON objects; no implementation assertion was weakened.
- Implemented optional TaskDue date/time state, task-only creation, guarded
  task.update set/null-clear and pure explicit-clock classification. Original
  utcTimestamp validator was moved/reused unchanged; named zones use native Intl.
  No schema/dependency/clock/UI component changes. Existing PM/Y task metadata,
  context scope guards, SQLite transaction and receipts remain the only owners.
- Core/SQLite due suite passes 5 cases: local-day/instant/travel/DST/year edges,
  no-date/completed/inactive, rollback/lost acknowledgement, exact replay/history/
  reopen, note creation/copy/conversion/move, invalid shape/date/zone, read-only/
  Trash and editor semantic-forgery refusal. Classification edge assertions (inactive tasks and the exact deadline boundary)
  were included in the final passing run.
- Extended emitted browser/backend codec equivalence passes (2 cases), including
  old standalone, dated Inbox and timed inline roots. Extended retained-editor
  peer completion/due case passes (1): pending body text survives due-state rebase.
- Actual installed help and CLI/named/generic due create/set/clear cases pass 2/2.
  Dates, original zones, old receipt replay, body/completion, stale/read-only and
  mutually exclusive flags are covered. Named count remains 36.
- Actual packaged app/owner/SQLite retained-task date case passes 1/1: peer timed
  update and clear preserve a dirty body and retained editor, without date UI.
- Final `node --test --test-concurrency=3 packages/desktop-runtime/test/task-dates.test.mjs packages/desktop-runtime/test/task-move.test.mjs packages/desktop-runtime/test/templates.test.mjs packages/desktop-runtime/test/editor-boundaries.test.mjs`: **32/32 pass**.
- `node --test --test-name-pattern='task|Task|MCP|catalogue' packages/desktop-runtime/test/runtime.test.mjs`: **22/22 pass**.
- `node --test --test-name-pattern='semantic CLI-style writes and task pages|inline task editor|mixed task|Undo and Redo.*task' packages/desktop-runtime/test/editor.test.mjs`: **4/4 pass**.
- `node --test --test-name-pattern='installed task due dates|installed CLI help and MCP discovery' packages/desktop-runtime/test/cli.test.mjs`: **2/2 pass**.
- `node --test --test-name-pattern='bundled task due updates' packages/desktop-runtime/test/foundation-desktop.test.mjs`: **1/1 pass**.
- All checks on Node24.24.0/Linux: **61 distinct affected cases pass**; typecheck,
  467-source boundaries and diff check pass. No production change followed these
  checks, only docs/ledger. No whole-repository, native, UI picker, real-browser,
  Storybook/axe, repeat or live task-view acceptance is implied.
- Mandatory architecture review: catalogue/PageOperations owns semantics;
  TaskState plus PM/Y codecs owns accepted data; existing SQLite root/receipt
  transaction and retained EditorSession owns saves/history/uncertainty. No second
  date writer, UI scheduling policy, clock, schema migration, dependency or shared
  component was added. UTC validation is reused unchanged; CLI only maps flags.
  Actual packaged app/CLI/MCP paths and both emitted codecs are checked. Date
  classification is exported Core policy for future discovery, not live views.

### Due Core publication and current handoff

Source `92f80301ac163d0282f3d7a99f480dd2e18c296e`, parent
`13b55539af433e7c07bdc46129a0d2345bb7bf93`. All 17 published blobs and tree
`2226ec2360651cdd5adb6caabba8c252253127ca` matched the reviewed staged candidate.
Compare was one commit ahead with the exact paths; expected-head non-forced
update succeeded. Local checkout fast-forwarded to the same source/tree and was
clean before this ledger-only handoff. No tested production code changes in it.
This due-only handoff was followed by the approved monthly decisions and shared
recurrence foundation below. Date picker/task discovery/graphical controls remain
outside the due slice; notifications are deferred and no merge is authorised.

### Recurrence decisions and earlier research

Monthly original-day decision published as `29bf183a`; short-month policy as
`f07b86db`. Earlier uninstalled RRule research did not establish a usable pinned
integration. It is superseded by the public-API selection and executed evidence
below. The latest explicit user answer also approved skipping missed months.
Yearly task leap-day, task DST, history/undo and rule editing remain separate.

### Shared recurrence foundation — 27 December 2026

Baseline `f07b86db1f4a04eb8a0b4544c9f7e4db7f36d93a`, clean. The user confirmed
skip-missed months, then requested simple global logic for future recurrence
presets shown in Apple Reminders. Keep one implementation in existing Core:
frequency + interval + optional weekdays, original anchor, explicit cutoff and
optional end. Presets are rule data, not separate schedulers. Rename the existing
date/instant value to generic DateValue without changing its JSON representation.

| Impact | Owner and planned verification |
| --- | --- |
| Global next occurrence | Core `recurrence.ts`, library public constructor/next; anchor retained, strict cutoff skips missed slots, no ambient clock or stored overdue flag. Monthly invalid dates explicitly use library previous-valid-day policy; yearly policy stays explicit for future callers. |
| Validation and peers | Existing catalogue/ProfileSpaces/CoreClient read path; named/generic MCP and raw CLI use the same query. Validate dates, intervals, filters, ends and reply shape; no Space/body/history mutation. |
| Dependencies and delivery | Pin rrule-temporal 2.3.2 and temporal-polyfill 1.0.9 in existing Core; MIT public APIs/types inspected. Boundary checker admits only these browser-safe imports in recurrence owner. Built browser and packaged owner/CLI/MCP checks. |
| Task integration | No repeat field or completion writer in this foundation. Later guarded transaction must preserve body, record original deadline and advance once under retry/undo. Picker, notifications, reset and task history decisions remain outside this slice. |

Primary docs: https://github.com/ggaabe/rrule-temporal and
https://github.com/fullcalendar/temporal-polyfill (Context7 plus pinned package
README/public types). Library supplies Gregorian RSCALE/SKIP=BACKWARD, weekdays,
intervals, count/until, timezone/DST and bounded next(). Executed public-API proof:
Jan31→Feb28→Mar31; leap February→29; Jan12 with Mar15 cutoff→Apr12. No custom
calendar arithmetic, dependency patch or fallback. Library defaults omit invalid
dates; explicit previous-valid-day option implements the approved monthly rule.
Integrated source verification on pinned Node24.24.0/Linux:

- 7 recurrence cases pass: original anchors/clamping/skipped periods, all pictured
  frequency/interval/weekday combinations, finite ends and explicit calendar
  policies, timed/millisecond/DST library behavior, refusals, read-only Core and
  forged replies, and executed browser Core bundle with no platform imports.
- 3 actual packaged CLI/MCP cases pass: new raw/named/generic recurrence parity,
  preserved note head, read-only access and finite end; offline help/discovery;
  protocol negotiation/injected fields. Named catalogue now has 37 tools.
- 7 existing due/editor browser/backend boundary cases pass. 2 actual Core
  human CLI/named MCP Note/Trash regressions pass. **19 distinct scoped cases**,
  no failures/skips. No full suite/native/UI picker/Storybook claim.
- Strict Core/runtime typecheck and 468-source package boundaries pass.
  Logs are local `.git/tasks-recurrence-{model,cli,regression,peer-regression,types,boundaries}.log`.

Review: one generic DateValue replaces TaskDue without an alias or JSON change;
there is one library adapter and one existing catalogue/admission path. No new
package/service, stored schedule, TaskState repeat field, history/body writer,
UI component, platform branch, timer or notification. Tokens/themes untouched.
Read existing Core catalogue/client/ProfileSpaces, runtime owner/stdio/raw CLI
routing, date owner, browser/backend and installed peer tests. No shared UI
component was used or changed. Dependencies locked with integrity, only the
recurrence module admits their imports; built browser and packaged owner checks
exercise delivery. Source published as `9900e2c76308f9dc4ce5c2138590ab3fb48dc915`, tree
`fbd19702ee600cbd117b8422d8fa0c455edbb7d9`. All 18 blobs and complete tree
matched the reviewed staged source; compare was exactly one commit ahead with
those paths. Expected-head non-forced publication succeeded. Local fetch and
fast-forward reached the identical remote commit/tree with a clean worktree.
This ledger-only handoff records that observed publication; no tested source
changed and no full-suite/native acceptance is inferred.

### Simple task repeat integration — 27 December 2026

Baseline `3bfff70a523a9bcd4b51e781ebe61dcb320e3bbf`, clean. User rejected repeat
Undo and the proposed completion entries: completion just schedules the next due
date on the same task. Prior pending-question review is archived at that baseline;
it is superseded. No product-history feature, snapshots, occurrence pages or
second writer. Existing immutable revisions and receipts remain intact.

| Impact | Existing owner and evidence to establish |
| --- | --- |
| Configuration/accepted state | Catalogue adds repeat rule to task create/update; stored TaskState retains original anchor/rule. Due required, monthly last-valid-day policy, clear/re-anchor behaviour; codecs/client share validation. No SQLite schema/table. |
| Completion | PageOperations.task.update uses shared nextRecurrence, current Core clock and local-zone context; cutoff is later of existing due and completion, preserving original anchor/body. One root/receipt transaction; retry, rollback, reopen, stale/Trash/read-only and finite end checks. |
| Existing inline interaction | EditorWorkspace skips semantic completion undo for repeat tasks and refuses replaying old ordinary-completion history against a now-repeating task. Conversion and text history remain owned by existing retained contexts. Built app and editor checks. |
| CLI/MCP | Existing tasks create/complete plus small rule configuration adapter, named/generic task.update/page.create share Core. Actual packaged clients validate date advancement and receipt parity. No adapter date calculations. |
| Shared dates | Library-backed calendar-day extraction shared by overdue classification and repeat completion, no independent calendar algorithm or stored clock. Pin unchanged; boundary/browser delivery checks. |

Implementation scope: Core repeat rule/anchor, configure/clear and completion
advancement with no repeat Undo/log feature. If a finite rule has no next slot,
complete the task and retain its final due value. Ordinary due edits re-anchor;
clearing due clears repeat. Use existing ContextOptions.now and local timezone
context (injectable for deterministic tests), never the requester's clock. Keep
same bodies/checkbox content; no notification, picker or live sidebar work.

Before UI: finish repeat integration and task queries (Inbox, Tasks, per-day,
current note and Focus). Creation, placement, movement, due and shared recurrence
foundation are implemented. No new estimate of full-suite/native acceptance.


### Integrated verification and completion review

32 distinct scoped cases pass on pinned Node24.24.0/Linux:

- 18 Core recurrence/due/repeat cases: shared library behavior, same task/body,
  monthly anchors/clamping/skipped periods, strict cutoff and local-day/instant,
  finite end, configure/clear, rollback, lost receipt/retry/reopen, stale scope,
  inherited Trash/read-only, editor forgery, moves/copies and both codecs.
  After the final rule-edit anchor preservation change, all 6 repeat cases were
  rerun and passed, including keeping Jan31 when editing the rule in February.
- 8 existing task-move and browser/backend boundary cases pass.
- 2 actual packaged CLI/MCP cases pass: repeat create/configure/complete/clear,
  raw/named/generic receipt parity and body preservation; ordinary due regression.
- 1 built application case passes: peer repeat completion advances the due date
  while a retained body is dirty, then the same body/context saves and clears
  due/repeat through the normal close guard. No editor remount.
- 1 isolated real EditorWorkspace/PM task checkbox case passes: completion keeps
  checkbox incomplete at next due, preserves body, registers no repeat Undo and
  refuses old ordinary completion history against a repeat task.
- 2 existing editor cases pass: semantic peer writes/task pages and ordinary
  inline completion/conversion Undo/Redo.

Initial concurrent packaged runs hit fixed subprocess timeouts; the isolated
rerun passed. The first new editor fixture omitted openTask, which is the actual
workspace option that enables interactive task NodeViews; the test now supplies
it and owns its browser realm through cleanup. Failed draft cleanup/filter runs
are not passing evidence. No production clock workaround or existing test-file
rewrite retained. Existing editor.test.mjs is unchanged. Read task-block-view,
replica composition, EditorWorkspace attachment and its existing live caller.
No shared visual component, CSS, token or theme changed.

Global calendar-day extraction is now the same library-backed helper for repeat
completion and overdue classification. Task policy is a thin adapter over the
one recurrence engine. The clock is captured once in Core and reused for the
existing root/receipt transaction; date-only local zone is injectable/current.
No SQLite schema, second writer, completion log, occurrence body, timer or
notification. Existing editor semantics reject forged repeat updates. Current
root/history and peer receipt owners remain authoritative.

Strict Core/runtime typecheck and final 469-source package boundaries pass.
Whitespace/diff review passes. Source published as
`c4dcccec8ecea6bdc103111ca26deefa654f5ff4`, tree
`ba23c76d1eb6bbfee5ad7932e8fadc8f3efd5a7a`. All 19 blobs and the complete tree
matched the reviewed staged snapshot; compare was exactly one commit ahead
with those paths. Expected-head non-forced publication succeeded, then local
fetch/fast-forward reached the identical remote commit/tree with a clean worktree.
This ledger-only handoff records that publication; no tested source changed. Scoped
logs are private `.git/tasks-repeat-*.log`; no full-suite, Storybook, native Mac,
real browser presentation or graphical picker/sidebar qualification is claimed.
After publication, **task queries are the one remaining Core step before UI**:
Inbox, Tasks, per-day/current-note and Focus from accepted task state, excluding
inherited Trash. No merge authorised.
