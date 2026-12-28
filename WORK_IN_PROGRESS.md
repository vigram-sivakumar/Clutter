# Work in progress — Tasks architecture, Core and sidebar

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the existing product, architecture and UX documents.

## Objective, Git and phase

- Authorised 26 December 2026; resumed 27 December (IST): capture the agreed
  Tasks design, compact this ledger, **publish the plan first**, then complete
  step 1 audit and the subsequent authorised Core slices. Current action is
  investigating native traffic-light/sidebar motion timing after the published
  reusable progress work.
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
- Current phase: **Traffic-light motion correction published, source-reviewed; native acceptance pending**.
  Source `0757ef6bd8b8696b472d71fbb4eeaea2a980b9c6`, tree
  `62f2d5c4c74b3dbc73583a47e82932cc19376f32`, published from `445b80f8`.
  Exact 12-path scope and complete staged tree matched GitHub; comparison was
  one commit ahead/zero behind. Expected-head non-forced update, trusted-CA fetch
  and local fast-forward succeeded; local/remote HEAD/tree matched and worktree
  was clean. No tests/builds or macOS visual/input checks ran. This follow-up is
  ledger-only; all implementation and regression contracts remain unexecuted.
  Current HEAD/origin is `445b80f8`, confirmed by fetch; starting worktree clean.
  No production source changes, tests/builds or native reproduction for this inquiry.
  Filled Progress remains published, source-reviewed; runtime checks unrun.
  Source `37af20b77774dbb81d8abd1d59e74aa02bab730c`, tree
  `09c080f6df8e04a443b1776087325fb268a02a86`, is published from `6264e258`.
  All 16 reviewed paths and the complete staged tree matched GitHub; comparison
  was one commit ahead/zero behind and expected-head non-forced update succeeded.
  Trusted-CA fetch and local fast-forward succeeded; HEAD/origin/tree matched
  and the worktree was clean. No tests/builds ran. This follow-up changes only
  the ledger to record that evidence; no production edits or merge.
  Starting HEAD is `6264e258`, fetched and fast-forwarded from `4aab9dc9` while
  retaining this ledger's uncommitted preview record. Preserve the user's newer
  breadcrumb/cover/page-edge and floating-sidebar/window-tab commits `bf425d9d`
  and `6264e258`. Header/task-row correction published as `4aab9dc9`, tree
  `1c6a4cbb056ce55897a2a0eaeb9f162c51b873cf`, from `be01ec7c`. Connected GitHub
  verified the exact 17-path staged tree, one commit ahead/zero behind, and
  accepted an expected-head non-forced update. Shell fetch with the environment's
  trusted CA bundle and local fast-forward succeeded; local/remote HEAD match
  and the worktree was clean. No tests/builds ran; source reviewed only.
  Due Core is published at `92f80301ac163d0282f3d7a99f480dd2e18c296e`, starting
  from clean `a44dd956a74d6612bc6f932b7aefda81c3cccd4f`. Task movement is published
  at `078aa4da093258420566fb0037739d84788d6260`, based on
  `af2a5da810792e443b313916d73ebe5040f1509b`. Selected-note creation is published
  at `67e8f2e3a25ffaa049407d00533cd96cfdaaac4f`, based on
  `9f3003aead090b06c2ea4a62153e083e96629e85` (published first-slice handoff).
  First Core slice is published at `6b17a50b89a59afc2ee3c25f7141a7f507d9f7b5`.
  Existing `page.create` now supports guarded note destination through note/task
  root planning, one transaction/receipt and existing resource settlement.
  Task movement and due Core are published. Simple repeat is published at `c4dcccec`; task queries are published at `e7e0f185`.
  Sidebar wiring is published; creation form and view-page layouts remain deferred.
- User authorised audit publication and successive Core slices
  on 27 December 2026 ("Push and proceed", then "Proceed"). No merge, main switch,
  history rewrite, notifications or unrelated Notes/Tags/sidebar redesign.

## Approved task experience

### Navigation and contextual sections

Five navigation entries, in order (Week added by the user during sidebar design):

1. **+ New task** — creation action.
2. **Inbox** — tasks outside notes.
3. **Today** — a day-based task page with navigation between days; Superlist's
   Today page is the visual/interaction reference, not an imported data owner.
4. **Week** — browse one week at a time, with seven day columns on its future page.
5. **Tasks** — all tasks in the current Space.

Below navigation:

- **Focus** comes first and shows incomplete tasks due today and overdue, using
  Core facts and overdue-first presentation.
- **Notes** follows Focus and lists only notes with open tasks in the current
  Space, independent of the active page. Each note has its own title/icon and
  starts collapsed; title opens the note, the shared leading hover/focus caret expands tasks.
- Completing the last open task removes its note from this section. Inbox tasks
  remain outside Notes. Both presentations act on the same task identity.
- No separate Upcoming, saved views, projects or manual Focus feature is implied.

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
| Today page | Exact day browsing, overdue placement and completed history. Same Core date policy as Focus; no UI-only competing classification. |
| Task page body | Existing schema/placement restrictions, especially tasks within task pages; no implicit new hierarchy. |

## Ordered plan and impact matrix

| Step / status | Existing owner to inspect/extend | Outcome and required evidence |
| --- | --- | --- |
| 0. Plan — published at 2390df20 | Root ledger on authorised branch | Compact obsolete completed transcripts, preserve scoped history links, review exact doc-only diff, commit and push before step 1. |
| 1. Architecture audit — published at 4b5d18c9 | Core catalogue/SpaceService and ports; PM/Y engine and EditorSession; SQLite profile; WindowWorkspace; live task/sidebar/new-tab paths; human CLI and named/generic MCP | Trace create/read/update/complete/placement/page conversion/lifecycle/date/repeat/discovery; map existing tests and missing operations. Reconcile approved contracts. Record owner/gap/retirement/acceptance matrix and exact first implementation slice. No task production code in this audit step. |
| 2. Task creation and placement — published at 078aa4da | Existing task operations, accepted root/receipt transaction, retained context settlement | Implement missing page-ready Inbox/note creation through one Core command path and peers. Verify same identity/body, exact retry, stale/conflicting placement, read-only/Trash refusal, atomic rollback, reopen, retained edits and no duplicate/orphan. |
| 3. Due date/time — published; shared recurrence foundation — published at 9900e2c7; task repeat — published at c4dcccec | Existing Core/task fields, canonical editor root and SQLite writer; supported library date APIs | Finalise unresolved recurrence/time/history rules first. Add guarded date/repeat/completion through same owners, preserve bodies and receipts; verify retries, history/undo, date edges and reopen. No notifications. |
| 4. Discovery and projections — published at e7e0f185 | Core read catalogue/storage projection and existing window subscriptions | Inbox/Tasks/date/current-note results from accepted state, scoped and revision-aware; active/inherited Trash exclusion, real CLI/MCP parity, peer refresh. No copied UI task database. |
| 5. UI integration — sidebar in progress | Existing creation, Calendar, sidebar sections, resource menus, Page/EditorSession/navigation | Wire the five agreed sidebar entries and live contextual note/Focus rows first. View-page layouts and creation/picker composition follow separately. Read components/styles/live callers and upstream public APIs first. Verify built app, keyboard/focus/retry/close, shared controls and native presentation at actual scope. |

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
Calendar/icon/user changes are retained. Due, repeat, discovery, movement and
sidebar wiring are published. Graphical creation/date/repeat controls and task
view-page layouts remain deferred. Live unavailable states must remain honest;
no sample data treated as real tasks. Notifications remain excluded.

**Next action:** await the user's scoped macOS observation after a native rebuild
with `npm run desktop -- --new`, or the next instruction. Source is pushed; no
further implementation, testing or merge is implied. The
reusable filled Progress and non-expandable note entries remain published without tests.
Creation form and view-page designs remain deferred. Task query source
`e7e0f1859773291a26e4c9eaa04f26e4945da5af` is published. Repeat source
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


### Published repeat verification and handoff

Repeat source `c4dcccec8ecea6bdc103111ca26deefa654f5ff4`, clean handoff
`e47b6e3ab8cdc16d3d39eff1f7f83fe9b884a5de`. 32 distinct scoped Core, codecs,
editor, packaged CLI/MCP and built app cases passed, plus strict typecheck and
469-source boundaries. No full-suite/native/picker/sidebar acceptance inferred.
All 19 blobs/tree matched the staged candidate and expected-head non-forced
publication/fetch/fast-forward completed. Existing task body/identity, exact
receipts and root writer are retained; no repeat Undo/log feature.
[Exact checks and earlier test-fixture diagnosis](https://github.com/vigram-sivakumar/Clutter/blob/e47b6e3ab8cdc16d3d39eff1f7f83fe9b884a5de/WORK_IN_PROGRESS.md).

### Task query slice — 27 December 2026

Authorised “Proceed” after the five projections were described. Baseline
`e47b6e3ab8cdc16d3d39eff1f7f83fe9b884a5de`, clean. Re-read current instructions,
product/UX and existing root listing, SpaceService read admission, CoreClient,
SqliteProfile lifecycle/metadata resolver, stdio and human CLI. No UI components
are composed in this read-foundation slice.

| Impact | Existing owner and verification |
| --- | --- |
| Typed task.list read | Existing catalogue, SpaceService and PageOperations; one filter union all/inbox/note/day/focus, optional completed filter, bounded identity cursor. Results contain accepted title/state/head/sequence/cover and derived dueToday/overdue from the shared date policy. |
| Lifecycle | Extend existing SpaceStore with note-status read, implemented using the same SqliteProfile note metadata/inherited folder lifecycle resolver. Exclude inactive tasks and tasks owned by effectively trashed notes. Missing referenced ownership refuses; no catch-all empty fallback or independent Trash flag. |
| Dates | Core captures one query now/zone (explicit overrides or existing injected/current context), returns it for consistent paging, and reuses taskDueStatus/calendarDayAt. Day means current due calendar day in requested zone, not completion-history lookup or expansion of future repeat occurrences. |
| Peers and freshness | CoreClient validates rows, filter membership, date facts and cursor. Human tasks list plus named/generic MCP share Core. Test mutations, repeat advancement, Trash/restore, move across Spaces, read-only/Space isolation and actual packaged clients; clients can refresh through the existing accepted-change hints. |
| Boundaries | No schema/index table, stored query cache, copied UI task DB, writer, scheduler, dependency or UI change. Built browser/backend and packaged owner evidence plus typecheck/boundaries. No scale/performance qualification. |

Transport order is page ID (same keyset pattern as page.list), not an approved
sidebar display sort. All/Inbox/note/day return both completion states unless an
explicit completed filter is supplied; Focus always requires incomplete. Dated
Inbox tasks stay there because Inbox is placement, not date status. Optional
read-only now/timeZone overrides change classification only; no task date is
written. New reads are not a multi-request historical snapshot: clients retain
query context and refresh on existing accepted change hints.

Implementation and scoped verification complete; source published at `e7e0f185`. Graphical row order, empty states,
Today overdue section placement and picker composition remain UI decisions; they
do not require another semantic read implementation. Notifications remain out.


### Task query verification and completion review

18 distinct scoped cases pass on pinned Node24.24.0/Linux:

- 7 query cases: all five filters/completion selection, shared date/time-zone
  facts, accepted head/title/state with no body, inactive exclusion, nested
  ancestor Trash plus independent note Trash/restore, explicit failure instead
  of broken-owner fallback, title/completion/repeat refresh, note/task moves and
  Space isolation, identity pagination across over100 filtered note roots,
  frozen date context, read-only/scoped admission, malformed requests/forged
  replies, older Inbox roots without rewriting, template/Daily Note ownership,
  and executed browser CoreClient bundle without platform modules.
- 5 existing task due model/integration cases pass after shared taskDueDay reuse.
- 2 existing actual Core human CLI/named MCP Note/Trash cases pass, including
  the updated 38-tool named catalogue.
- 2 installed help/discovery/protocol cases pass; 1 installed task query case
  passes raw/named/generic parity, human output, all filters, cursor/context,
  completion, note Trash/restore and read-only access. The first concurrent run
  reached its20s subprocess timer; the query-only rerun passed. That failed
  first run is not a passing qualification.
- 1 built app/owner case passes: task.list returns the current accepted repeat
  due/head/facts while the retained editor has dirty body content, which later
  saves through the same close guard without remount or body loss.

After strengthening the fixture to use an actually trashed ancestor folder,
all7 query cases were rerun and passed. Strict Core/runtime typecheck and
470-source package boundaries pass; whitespace/diff review passes. Logs are
private `.git/tasks-query-{model-final,model-ancestor,cli,cli-isolated,peers,app,types,boundaries}.log`.
No full-suite, native Mac, Storybook or live graphical Task view claim.

Review: one task.list command, one membership predicate and existing date policy;
one lifecycle read through existing SqliteProfile metadata/folder resolver. No
schema migration, task index/cache, new storage/query service, writer, timer,
notification, package/dependency, UI component, token or theme. Temporary per-read
note-status caching ends with the query. UI and machine clients share admitted
Core; no adapter date/membership arithmetic. Shared component rules do not apply
to a visual change here: no shared visual component was used or changed.

Core task foundations are ready for graphical wiring after publication. Existing
live sidebar/New Task unavailable states stay honest until that wiring uses the
new reads and already implemented writes; preview records are not accepted data.
Next UI work must read components and callers, confirm pending row/day details,
use existing Overlay/navigation/retained EditorSession owners and run the relevant
built-app/interaction gates. Notifications and merge remain unauthorised.


### Task query publication handoff

Source `e7e0f1859773291a26e4c9eaa04f26e4945da5af`, tree
`c10e268bcd9e180f8cc93cced85fe65c6c950bfa`. All17 blobs and complete tree matched
the reviewed staged snapshot; compare was one commit ahead with exactly those
paths. Expected-head non-forced publication succeeded. Local fetch/fast-forward
reached the identical remote commit/tree with a clean worktree. This ledger-only
handoff records that observation; tested production source is unchanged.

Task creation/placement/move, due/repeat and accepted queries are implemented.
The next slice is UI integration, not another backend task store or scheduler.
The 18-case query evidence remains scoped as above; user/native acceptance of
the actual task sidebar, creation and date/repeat picker is still future work.


### Sidebar design scope update — 27 December 2026

User requested a sidebar example before implementation, then added a weekly
view like the per-day Today view: browse by week, with seven day columns.
Proposed navigation label is Week, positioned between Today and Tasks. This
supersedes the earlier frozen four-item navigation. Navigation is now New task,
Inbox, Today, Week, Tasks. Current-note title/icon and automatic Focus remain.

All view-page layouts are explicitly deferred while sidebar design is discussed.
The in-conversation sidebar proposal is not production UI wiring and is not a
Library/file deliverable. The user subsequently accepted implementation with “Push and proceed”, including
duplicated task rows, collapsible sections and overdue-first Focus. Completing either representation demonstrates one identity.

No production UI/Core code changed for this decision. Existing task.list supports
the original all/Inbox/note/day/Focus reads; weekly range/batch read requirements
must be resolved before Week-page wiring. Do not claim the prior query milestone
already implemented a Week page. Next authorised action: wire the approved sidebar separately from the deferred
view-page designs (implementation/evidence recorded below).


### Live sidebar implementation — 27 December 2026

User accepted the sidebar proposal with “Push and proceed”, then explicitly
required the existing date library. Baseline is clean, published `5fb93a50`.
Navigation: New task, Inbox, Today, Week, Tasks. Implement the sidebar only;
all view-page layouts remain deferred. Existing unavailable page shells and the
disabled New task affordance stay honest until their separate UI slices.

| Impact | Owner and evidence to establish |
| --- | --- |
| Context and Focus reads | Existing task.list via CoreClient, transient feature read state only. Incomplete rows, all cursor pages with one query context; cancel superseded reads; refresh from accepted page/metadata changes and existing dateClock. Hide contextual section when no active note, retain owning note when its task page is open. Focus overdue first using Core facts. |
| Actions and navigation | WindowWorkspace and retained EditorWorkspace task-command queue own completion/conversion, flush affected retained edits, preserve uncertain operation identity and close protection; open the same task page using existing navigation intent. Duplicate rows act on the same identity; no local completed Set. |
| Shared UI and dates | Read production Checkbox, Entry, SidebarView/Section/Header/Navigation, ShowMoreEntry, EmptyEntry, AppIcon/media hooks, InlineMessage and live callers. Reuse shared dateDisplay/dateClock and pinned date-fns; remove old sidebar date arithmetic, formatting and grouping. No timer or dependency. |
| Verification | Scoped date formatter and real Core/retained editor interaction checks; built sidebar query/paging/stale/error/navigation tests; production story in both themes with keyboard and axe, real-pointer layout where needed; typecheck, boundaries, hook lint and emitted app checks. Existing peer task query/command evidence retained at its prior scope. |

Presentation details accepted in the example: collapsible note/Focus sections;
a task can appear in both; completing either updates both; overdue comes first.
Use “No open tasks” for an empty note and “You’re all clear for today” for empty
Focus; loading/failure must remain distinct from empty. Headings use the actual
note title (fallback New note) and existing identity media resolution. No stale
previous-note heading on collection/view/Inbox-task navigation.

Sidebar rows compose the existing Checkbox and Entry as sibling controls, avoiding
an interactive button containing another interactive button. Checkbox gains the
same optional navigationId integration Entry already uses, so the existing
roving/focus-recovery owner can follow completion/removal without a custom focus
algorithm. Its default callers retain their API/markup behaviour. Verify this
shared composition in a production sidebar story, keyboard and real browser.


### Sidebar checkpoint — implementation and scoped evidence

Implemented: five navigation entries, live incomplete current-note/Focus queries,
actual note identity heading, overdue-first Focus, collapse and 10-row cap/show
more. Opening an inline task enables the same page; task-page context retains its
owner. Sidebar completion/conversion uses the owning retained EditorWorkspace
queue, existing Core command, guard, immutable uncertain request and close retry.
Affected retained content saves first; changed task state refuses. A confirmed
completion remains confirmed even when presentation refresh fails, avoiding a
second repeat advancement. No local completion Set or copied task body.

Existing date-fns-backed dateDisplay now exports formatTaskDue; dateClock drives
labels and query refreshes. Core supplies Focus membership and overdue facts.
Retired the old sidebar task grouping, custom date/time formatting, sample-only
completion state and unwired sample task menus. Preview records stay in samples.
Navigation shells remain explicit placeholders; New task remains disabled with
a reason until its destination/date/repeat creation form is composed.

Components/hooks read with live callers before wiring: Checkbox, Entry, EmptyEntry,
ShowMoreEntry, InlineMessage, AppIcon, IdentityImageContext/useResourceIconSource,
SidebarView/Section/Header/Navigation, useRovingNavigation/rowNavigation, and
dateDisplay/dateClock; compared with NotesSidebarList, SidebarNoteEntry, ViewPane
and existing Tasks rows. No new overlay/menu composition. Optional Checkbox
navigationId delegates keyboard/focus recovery to the existing navigation owner;
no custom activation/focus algorithm. SidebarNavigation optionally supplies a
native tooltip for unavailable New task. No token/theme changes.

Passed on pinned Node24.24.0/Linux so far:

- 6 task sidebar cases: complete paginated read/context and cancellation/failure;
  same-identity concurrent completion; unknown acknowledgement/identical close
  retry without double repeat; accepted completion despite failed presentation
  read; bundled live component stale-note/error/retry/cap/hint/task-owner context;
  inline page conversion and newer navigation intent.
- 9 existing date/table cases including the new shared task formatter case:
  local date-only labels, India 09:00 from 03:30Z, travel display and unchanged
  UTC/original zone. 8 collection/navigation cases pass with five task entries.
- 1 packaged desktop/sidebar case through the actual owner/RPC: current-note and
  Focus duplicate, undated Inbox exclusion, open existing task page, failed save
  refusal, retained dirty body, successful same-task repeat advancement and close.
- Strict Core/runtime typecheck; 471-source boundaries; Storybook production build
  (existing bundle-size advisory). Final hook lint passed without warnings.

Failures and qualification limits (do not call the sidebar fully qualified):

- Browser runner could not launch: /usr/bin/chromium points at a missing binary.
  Standard pinned Playwright Chromium installation was attempted and the download
  returned HTTP403. Browser-tool discovery found no available extension tool;
  the cloud browser fallback also returned “Browser runtime unavailable”. Thus
  actual keyboard/pointer/layout/axe stories remain unrun, not passing. No finding
  is suppressed and no production change conceals the environment blocker.
- Both packaged peer rechecks (task queries and repeat) hit the fixture's
  20-second child SIGKILL timeout (exit code null), including the isolated retry.
  The first failure was during the last Inbox cursor CLI request after earlier
  named/generic/CLI comparisons, and the subsequent repeat test timed out creating
  its Space. The cause is unresolved; concurrency alone is not established. Do
  not count these as passing or weaken the timeout. Core/editor/runtime command
  sources are unchanged, and earlier published peer evidence retains its scope.
- Initial new model fixture omitted mandatory newGrant; corrected in the fixture.
  Initial navigation test read decorative SVG date text; selector now reads the
  Entry content. Both checks pass after these fixture corrections.

Final review: unchanged Core/catalogue/schema/SQLite writer and task ownership;
UI reads Core and writes through retained editor commands. One shared date owner,
clock and navigation/focus owner. No dependency, timer, history/log/Undo feature,
notification, new package or native change. No full-suite/native Mac acceptance.
Exact next action: publish this reviewed, explicitly unqualified checkpoint;
restore a supported browser and run the production sidebar/Checkbox stories and
existing component browser gate, then diagnose the packaged peer child timeouts.
The user authorised push; this is source preservation, not qualification or merge.
Page layouts and creation form remain separate UX work, not implicit permission
to design them now.


### Sidebar publication handoff

Source checkpoint `a5e91f887044cc7505822ee1e978127f35c3ac1e`, tree
`6a4bd00fed076327e807f3adddbe36e51d921e8c`, published from `5fb93a50`.
All21 staged blobs and the complete tree matched GitHub objects. Compare was
exactly one commit ahead, zero behind, with exactly the 21 reviewed paths.
Expected-head non-forced update succeeded; local fetch/fast-forward reached
the identical remote commit/tree and clean worktree. No merge or force update.

Final source checks: 24 distinct scoped Node cases passed (6 sidebar, 9 date/table,
8 collection/navigation, 1 packaged app); the placeholder wording's navigation
case was repeated and passed, without counting it twice. Final Storybook build,
strict typecheck, 471-source boundaries and warning-free hook lint passed.
Two packaged CLI/MCP peer cases still time out on child SIGKILL, including the
isolated rerun. Browser pointer/keyboard/layout/axe gates remain blocked by the
missing binary, HTTP403 download and unavailable browser fallback. These are
unresolved qualification blockers. Earlier peer evidence is not a pass for this
recheck. No native Mac or full-suite claim.

This handoff only records publication/results; tested production source is
unchanged. Resume browser/peer qualification first. The New task form and all
view-page layouts (Inbox, Today, Week, Tasks) remain deferred; do not start their
page designs without the separate UX discussion requested by the user. Continue
using existing dateDisplay/dateClock and Core date facts, not another date owner.


### Chrome layout update — 27 December 2026

User explicitly authorised implementation and push, with **no tests to run**.
Baseline `002e56bb`, clean and identical to the connected branch. This takes
precedence over the usual verification gate for this slice; do source/diff review
only and do not claim execution, browser, native or earlier task qualification.

| Change | Existing owner / intended result |
| --- | --- |
| Breadcrumb visibility | PageBreadcrumb hides any location with fewer than two entries. App supplies the system view's own location instead of a separate system-view visibility exception. Actual parent computation stays in pageLocation. |
| Back/Forward | Move existing history controls out of PageTopBar into SidebarHistory, after Search in WorkspaceSidebar controls. Same WindowWorkspace/WindowNavigation callbacks and enabled states; no parallel history. |
| Create/footer | Move SidebarCreateMenu to the footer next to Space selector; anchor its existing menu upward. Retire the standalone Help trigger and Trash footer button. |
| Space menu | Add Help and open-Trash navigation actions to the global catalogue/profile. Reuse the existing Help action definitions in the menu's existing panel/back/Escape mechanism. Preserve unavailable actions; Trash view and help destinations are not newly implemented. |
| Tab reveal | The actual page-area margin in Workspace.css is 6px. Read that computed top margin for the hover band, removing the separate 32px constant. Retain existing topbar keep-open, overlay, blur and pointer-exit ownership. |

Read the shared PageBreadcrumb/PageTopBar, Button/AppIcon, Sidebar/controls and
create/Space/Help callers; global catalogue/profiles/builders, OverflowMenu's
public panel API and live CollectionHeaderActions panel caller; tab reveal hook
and App placement, Workspace CSS, current geometry stories and durable docs.
Update relevant stories/docs to the new contract, without running any tests.
No Core, body/session/storage, dependency, token/theme or native change intended.


### Chrome completion/source review

Resumed after environment restart: the checkout and all uncommitted edits were
preserved, on `002e56bb`, still the connected branch head. User reaffirmed “finish
and push everything, no tests”. The five requested changes are implemented.

- One parent-count visibility rule in PageBreadcrumb; removed the old system-view
  suppression and the static single-item rendering branch. Parent data still
  comes from the existing location owner.
- SidebarHistory is only a presentation of the existing Back/Forward callbacks,
  after Search. Retired PageTopBar history props, markup and CSS. Button sizing,
  disabled state and active-pane navigation retain their owners. The history
  group stays above the native drag layer like the Search control.
- Create moved next to the footer Space selector with the existing menu anchored
  top/end. Standalone SidebarHelpMenu retired. Global space definitions/profiles
  now own open-help/open-trash; Help composes buildHelpMenu through the existing
  OverflowMenu panel/back/Escape API. Help destinations/Trash availability remain
  at their existing scope; no fake Trash page or duplicate local menu catalogue.
- useTabStripReveal reads the page area's computed marginTop (6px from existing
  CSS). Removed the 32px export; retained keep-open, overlay and blur behaviour.
- Updated durable docs, existing stories and affected fixture assertions/selectors
  for relocated history, hidden one-item paths, catalogue items and the gutter.

Reviewed the diff and references, including SidebarHistory's Button/AppIcon
usage, WorkspaceSidebar/App wiring, menu configuration and geometry source.
`git diff --check` is clean. Core/editor/runtime/native source is unchanged; no
new dependency, semantic history/body state, writer or timer; tokens/themes are
untouched. All testing, builds, typecheck, boundaries, hook lint and browser
checks were deliberately **not run**, following the user's explicit instruction.
Earlier task test results/qualification blockers do not qualify these new edits.
Next: publish the exact reviewed tree with an expected-head non-forced update;
retain the existing task creation/view-page deferral and earlier blockers.

The source commit uses `[skip ci]` to honour the no-tests instruction for the
existing push-triggered runtime workflow as well. Workflow configuration is
unchanged. No Actions workflow is manually dispatched.


### Chrome publication handoff

Source `c9c71d62a4f6034350038ef8a7eed30a4f472fd9`, tree
`ddee1502a9532ed1e8d014b15a0fbd1ec3b20766`, published from `002e56bb`.
All22 staged blobs, the retired Help file deletion and full tree matched the
reviewed candidate. Compare was exactly one commit ahead/zero behind across
23 intended paths. Expected-head, non-forced publication succeeded. Local
fetch/fast-forward reached the same remote commit/tree with clean worktree.
The commit includes [skip ci]; a subsequent Actions read returned zero runs
for that source SHA. No test, build, typecheck, lint, boundary or browser
execution was performed for this slice, as explicitly instructed.

All requested layout changes are implemented and source-reviewed; runtime and
native presentation have not been verified. Trash and Help destination
availability was preserved, rather than implementing their deferred features.
The separate task creation/view-page design deferral and earlier task/browser/
peer blockers remain. This handoff records publication only; production source
is unchanged. No merge or force update.


### Task Notes section — approved 27 December 2026

User replaces the current-note context with a persistent **Notes** section below
Focus and confirms **only notes with open tasks in the current Space**. Clicking
a note opens it; a separate caret expands its tasks. Task title/checkbox retain
the existing task-page/completion path. Navigation between pages must not hide
the list. Standing instruction remains push the work and do not run tests.
Baseline `0cc6d8ea`, clean and identical to connected Git.

| Impact | Existing owner / change |
| --- | --- |
| Reads | Core task.list all+completed:false supplies task membership/ownership; Focus keeps its Core filter/date facts. Existing paginated, cancellable feature read hook now reads Space notes' open tasks rather than the active-note filter. Inbox tasks stay out of Notes. No per-note request fan-out, body copy or Core/schema change. |
| Groups | Transient taskNoteGroups joins task.noteId with existing accepted page/metadata projections and shared date titles; shared sortResources names order notes. A last open task completing removes its group on accepted refresh. |
| Controls | Existing Entry opens the note, a sibling Caret expands it, avoiding nested interactive controls. Shared roving navigation/navigateTreeRow own focus and hierarchy keys; Caret gains the same optional navigationId integration already used by Checkbox. Existing task commands and retained contexts are unchanged. |
| Composition | Focus first, Notes second. Note rows start collapsed and reuse actual icons/media. Existing show-more control caps notes, Focus and each expanded note's tasks. Update samples, stories, affected fixtures and durable UX docs without executing tests or builds. |

Read shared Entry/Checkbox/Caret/Button/AppIcon/media, section/view, empty/error
and show-more owners and their live Tasks/Notes/Folder callers, existing roving
and hierarchy helpers, date owner and shared resource sorter usage before wiring.
No notifications, creation form or view-page layout work; no token/theme changes.


### Task Notes implementation/source review

Implemented the approved Notes section below Focus. It reads all open tasks
through the existing Core filter, groups by note ownership and joins existing
page metadata for actual titles/media. The shared sorter gets typed page IDs
for stable equal-title ordering. Removed the active-page/owner-note read dependency,
so notes stay listed on note, task, Inbox and collection navigation. Completion
of a last open task removes the accepted group; no local completion state.

At that checkpoint the note opener and trailing caret were siblings (superseded
by the shared leading-caret correction on 28 December), as with task checkboxes,
so there is no interactive button inside another interactive button. Expansion
is window-local UI state; arrow hierarchy policy and focus remain with existing
navigateTreeRow/useRovingNavigation. Caret's optional navigationId follows the
existing Checkbox pattern; its default callers keep their behaviour. Task commands
and WindowWorkspace navigation remain unchanged. Note, Focus and child task
lists use the existing cap/show-more entry and existing date/media owners.

Updated durable UX/architecture, samples and existing Storybook/bundled component
fixture expectations for expansion, note opening, Space-wide membership, Inbox
exclusion and persistence across navigation. These checks were **not run**. No
tests, builds, typecheck, boundaries, hook lint, browser or native execution, as
requested. Source/diff/reference review only; no new Core/schema/store/history,
dependency, timer, notification or theme/token change. Prior test results do not
qualify this slice. Publish with [skip ci], no workflow dispatch or merge.


### Task Notes publication handoff

Source `b4d3eb5064693a5e2fc65450c643e8357fbd88f7`, tree
`c9c814079acfe747b2bde993dd55aa1c2bcdb2ec`, published from `0cc6d8ea`.
All13 staged blobs and the complete tree matched the reviewed candidate. Compare
was one commit ahead, zero behind, with exactly those paths; expected-head
non-forced update and local fetch/fast-forward succeeded. Local/remote matched
and the worktree was clean. No merge or history rewrite.

No tests/builds/check suites were run, under the standing user instruction. The
[skip ci] source commit had zero Actions runs in the publication read. Existing
stories/fixtures express the new contract but have not been executed. This
ledger-only handoff leaves production unchanged. Notes now replaces current-note
context below Focus; only notes with open tasks in this Space are shown, with
independent open/expand controls. Creation form and task-view page layouts remain
deferred; earlier qualification limits stay recorded at their original scope.


### Global template-task exclusion — approved 27 December 2026

User paused the earlier note-section-only proposal, then explicitly required
**one global rule: tasks owned by template notes appear in no task view**.
Template checkboxes remain editable canonical template content, and copies in
regular/Daily Notes are live tasks. Baseline `9082c3f0`; no changes were made
during the pause. Standing push/no-tests instruction retained.

| Impact | Existing owner / implementation |
| --- | --- |
| Single rule | Core task-visibility helper consults existing SpaceStore.pageRole for the owning note. No persisted visibility flag or schema/port change. |
| Every task view | Core task.list owner admission applies the rule to all/note/day/Focus/Inbox reads, completion filters and paging. UI, CLI and named/generic MCP inherit it without per-view role checks. Daily/ordinary notes stay eligible. |
| Other discovery | Core page.list applies the same helper to task roots so Recently opened and other generic page-index consumers cannot surface template tasks. Templates themselves remain normal discoverable note resources. |
| Accepted editor projection | WindowWorkspace must not append an editor's task summary directly into its discovery index; refresh through Core page.list. Template authoring, raw page.read, retained contexts, copy/move and task identity remain intact. |
| Evidence | Update existing Core/query and retained-index regression contracts and durable product/architecture/UX docs. Source review only: no test/build/typecheck/lint/boundary/browser execution; push with [skip ci]. |

No UI-only exclusion in Notes/Focus/Today; no task.active semantics change, task
body deletion, scheduler, new service/index, writer or notification work.


### Global template exclusion/source review

Implemented one Core predicate in task-visibility.ts using the existing pageRole
port. task.list owner admission and page.list task-root discovery both call it.
Every task filter/completion state inherits the exclusion without UI/CLI/MCP
filters. Existing identity paging scans past hidden tasks. Templates themselves
remain visible note resources; canonical checkboxes/task bodies and direct reads/
commands remain available for template authoring, copying and movement. Copies
owned by ordinary/Daily Notes are eligible without stored flags.

WindowWorkspace now refreshes accepted active task summaries through canonical
page.list instead of injecting them directly into its shared index. This closes
the editor-to-Recently-opened bypass; note/cover summary admission and explicit
page editing retain their existing owners. No per-view role checks were added.

Updated the existing task-query contract for all/day/note/Focus/Inbox, completed
blueprints, generic discovery, live template copies, authoring and reopen, plus
a retained-index regression contract. These were not executed. Product, UX and
architecture authorities record the global rule. Source/diff/reference review
only; no tests, builds, typecheck, boundaries, lint, browser/native checks or
workflow dispatch under the standing user instruction. No schema/port/writer,
body/history, task.active, timer or dependency change. Core changed: the desktop
requires its normal full rebuild before using this backend change; none was run.
Publish with [skip ci]; earlier qualification limits remain recorded.


### Global template exclusion publication handoff

Source `fc589178b84cae9a627abb3ccf1c0124f042498c`, tree
`e3a1a0061e64dc03567f44b987715fc050da6704`, published from `9082c3f0`.
All10 staged blobs and the full tree matched the GitHub objects. Compare was
exactly one commit ahead, zero behind, with the ten intended paths. Expected-head
non-forced publication and local fetch/fast-forward succeeded; local and remote
matched and the worktree was clean. No merge or history rewrite.

No tests, builds, typecheck, boundaries, lint, browser or native execution were
run for this slice. The [skip ci] source commit had zero Actions runs in the
publication read. Regression contracts were updated but remain unexecuted;
earlier passing results do not qualify these changes. Core changed, so the
normal full desktop rebuild is required before observing the backend rule.
Template authoring remains available; every task discovery list shares the
Core exclusion and ordinary/Daily Note copies remain eligible. This ledger-only
handoff leaves production source unchanged. Creation form/view-page designs
and earlier qualification limitations remain deferred at their recorded scope.


## Floating sidebar integration — 27 December 2026

User explicitly authorised merging reviewed floating-sidebar changes into
work/structured-ui-shell and pushing. Target fetched at 5c11cab8; reviewed local
source commit 632d9a0f builds on efaf9825. This is not a merge into main.
Preserve the current Tasks ledger and global template-task exclusion.

Implemented/source-reviewed: stable absolute sidebar layer with existing spacer
for docking; native AppKit position/animation adapter in desktop composition;
no native globals in shared React; native-header exit hold, accessible collapsed
toggle/focus handoff, original theme values and hidden/inert drop-target owner.
Keep target history controls/footer placement, Focus/Notes, template exclusion
and dynamic page-gutter tab reveal (currently 6px), superseding the source patch's
fixed 8px constant. Sidebar hover remains 20px, float inset 5px, shared motion320ms.
Native controls remain actual NSWindow buttons with original hierarchy. Native
compile/visual/hover/tiling checks remain blocked on this Linux host; no pass is
inferred. Chromium binary/download remains unavailable. Prior broad component
run stalled in Move-picker and was interrupted; no full-suite claim.

Conflict resolution retains target task props and all target browser tests,
combines task and floating regressions, preserves the live task/footer wiring
and updated product documents, and retains one root handover ledger. Core/editor/
SQLite/task rules are unchanged by the integration. No schema/dependency-version
change: direct Foundation geometry reuses the existing locked crate.

Pre-merge source checks passed at documented scope: typecheck, boundaries,
hook lint, Storybook build, host/native-lock16, focused sidebar/tab/drag3 and
emitted-graph/bootstrap2 tests; native-header regression fails on original hook.
Integration on the merged worktree passed: locked npm ci, typecheck,
474-source boundaries, 8 floating/host/native-lock checks, 6 task-sidebar cases
and 2 emitted-graph/bootstrap checks. Storybook build and hook lint passed. No full-suite/browser/native claim.
Final diff preserves target Core/editor/SQLite/task files byte-for-byte.
Next: obtain scoped macOS compilation and presentation evidence; no native acceptance is inferred. User authorises publication with native/browser limitations retained.


### Floating sidebar publication — 28 December 2026 (IST)

Published merge: 01368b6acfd2d52156df309f8f26190a5f03b83f on work/structured-ui-shell.
Parents preserve target 5c11cab86d08f226cf5703108c2010dd8800d47b and reviewed
source 67961efaaebd1ada89cbce2af288dfe22ca1a2b8 (same tree as local 632d9a0f).
Remote tree 2faba0930799a7bfbc6dbea085a079838b8cb453 exactly matches the local
reviewed/tested merge tree (local commit 46260138). Shell push lacked credentials;
connected GitHub publication used verified blobs/trees and an expected-head,
non-forced update. Branch readback verified merge parents and complete tree.
No Core/editor/SQLite/task semantics changed; target task work remains intact.

This follow-up changes only the existing handoff ledger. Previous source checks
retain their recorded scope: typecheck, boundaries474, hook lint, Storybook build,
8 floating/host/lock + 6 task-sidebar + 2 emitted-graph/bootstrap cases passed.
No browser/native/full-suite acceptance claim. Preserve current gutter-based tab
trigger (6px); sidebar edge20px/inset5px and shared320ms motion are retained.
Native compile, alignment, green-button hover/tiling, interrupted motion, resize/
scale/fullscreen remain unverified. Next action is that scoped macOS check.


## Sidebar caret and editing flicker — 28 December 2026

User reports trailing note carets should instead replace each note icon in the
leading slot on hover/focus, matching Folder. Investigate task-edit refresh
flashes (including empty Focus and Notes) and old titles briefly returning when
editing folder/note page titles. Fix existing owners, not per-view delays or
duplicate state. Baseline 47f9788e fetched/fast-forwarded cleanly; preserve the
new floating-sidebar/native integration and the global template exclusion.
Standing push/no-tests instruction remains. The in-chat visual example is paused
for this correction; its temporary scratch files are ignored, not product edits.

Trace TreeEntryLeading/Folder and live task rows; task read invalidation and
loading presentation; accepted/editor draft title handoff; folder title controls
and refresh ordering. Update the existing regression contracts/docs without
running tests/builds/typecheck/lint/boundaries/browser checks. Next action: finish
root-cause source tracing, record findings, then change the shared owners.


### Source findings and implementation

- Task refresh changed a previously successful empty Focus to loading for every
  invalidation, briefly replacing its real empty message with Loading tasks.
  useSidebarTasks now preserves the accepted ready projection during revalidation;
  first load, changed Space, failure and cancellation keep their existing meanings.
- Task rows rendered only query titles, ignoring live retained title decoration.
  Both Focus and expanded Notes now share WindowWorkspace.presentPageSummary and
  the accepted presentation join; commands retain the query head/task/due facts.
- setAcceptedPages pruned live title decoration as soon as an index sequence
  advanced, even if the retained editor had not rebased. onAccepted published a
  saved prefix before its current replica title. Retained contexts now keep that
  presentation until rebase; EditorWorkspace passes the current title with its
  accepted summary for one window notification. Future accepted task title bases
  can wait for page.list admission without injecting task discovery membership.
  Unowned old contexts still cannot overwrite newer accepted summaries.
- Folder receipts blindly replaced displayed records, including a valid older
  exact retry after a newer peer revision; Templates did not get the immediate
  receipt projection. Folder rename input also lived only in its DOM until the
  response, so remount/navigation could expose the old record during the write.
  The existing resourceWrites entry now supplies one stable pending display name
  to page/sidebar/tab subscribers; raw names/revisions and command guards remain
  canonical. It clears on refusal, accepts the receipt together, and retains
  unknown-outcome retry identity without a second draft store.
  Folder lists/receipts now preserve newer revisions in both
  areas and update the existing active/Trash/union projection together. This is
  a source-level rollback path; native observation of the reported flash remains
  unverified, rather than claimed reproduced.
- Tasks Notes now uses TreeEntryLeading exactly as Folder: icon-to-caret hover/
  keyboard-focus replacement, stopped row activation, named navigation identity,
  disabled state and preserved miniature note/Daily Note/emoji/image. Removed
  the trailing caret and its obsolete wrapper CSS.

Read TreeEntryLeading/Caret/AppIcon/Entry/rowNavigation and Folder, NotesSidebarList,
SidebarNoteEntry, task callers/stories before changing composition. Read live
EditorWorkspace/replica/EditorSession publication, WindowWorkspace accepted reads,
FolderPane/CollectionPage/EditableText and their real callers. Reused PM/Yjs and
existing React hook/subscription/lifecycle APIs; no replacement gesture, save,
writer, timer, fade, Core rule, schema, native adapter or theme/token change.

Updated the existing task sidebar and navigation regression contracts for held
refreshes, empty-state stability, current title in both sections, leading caret
activation, index-before-rebase/atomic title publication, hidden task admission
and stale folder receipts/reads. Stories and durable architecture/UX are updated.
These contracts are NOT executed. No tests/builds/typecheck/lint/boundaries/browser/
native checks run under the standing instruction; source/diff review only.
Floating-sidebar integration and global template exclusion remain intact.
Next: finish source/diff review, publish with [skip ci] and record exact handoff.


### Final source review — caret/title correction

Source diff/reference review completed on the uncommitted candidate. Kept one
existing TreeEntryLeading hover/focus/activation owner and one WindowWorkspace
title-presentation owner. Task heads/guards, Core template exclusion, bodies,
PM/Yjs history, resource receipt/retry/close handling and the floating/native
sidebar integration are unchanged. App page/sidebar/tab selectors now share the
same pending folder-name presentation; stable snapshots are cached from existing
accepted records and resourceWrites entries, not another write/draft store.
Known refusals restore the accepted name; older receipts/reads cannot regress it.
Updated held-read/title/leading-caret and pending-name refusal contracts and
stories, without execution. git diff --check is clean; no tests, builds, typecheck,
lint, boundaries or browser/native checks run. Source review does not establish
that the user's specific macOS flash was reproduced or visually eliminated.
Next: publish this exact reviewed candidate with [skip ci], then record handoff.


### Caret and title correction publication handoff — 28 December 2026

Source `d64e3c062151b60d60fc8808fa085beef8b12477`, tree
`377c0e68376eddf4c818e6c59ff8983c7aca70a3`, published from `47f9788e`.
All14 staged blobs and the full tree matched the GitHub objects. Compare was
one commit ahead, zero behind, across exactly the reviewed paths. Expected-head
non-forced update succeeded; local fetch/fast-forward matched remote commit/tree
and left a clean worktree. No merge or history rewrite.

No tests/builds/typecheck/lint/boundaries/browser/native checks were run. The
[skip ci] source commit had zero Actions runs in the publication read. Existing
regression fixtures and stories were updated but not executed; historical passes
do not qualify this slice. Source-level causes and fixes are recorded above.
The specific reported macOS flicker has not been reproduced or visually verified
here. This ledger-only handoff does not change production source. Preserve the
floating/native sidebar integration and Core's global template-task exclusion.
The chat preview remains paused; task creation/view-page design stays deferred.


## Cover action button — 28 December 2026

Objective: implement agreed 24px white circular cover More control on
work/structured-ui-shell. Baseline6f4a2207, fast-forwarded cleanly from47f9788e;
preserve the latest caret/title/flicker work. Remote floating branch deletion
is deferred by user. User authorised commit/push for this slice with “Push”.

Approved: reuse RoundIconButton small (height-sm24px), moreVertical16px,
neutral-0 fill, neutral-875 icon, neutral-200 edge, shadow-sm and space-8 cover
inset. Remove the More control's padded30px wrapper and keep it visible on
covers. Preserve reposition Save/Cancel toolbar and existing menu/handoff,
keyboard/focus/Escape, action catalogue, Core/persistence paths.

Owners/impact: RoundIconButton owns fixed-white appearance and interactive
states; OverflowMenu owns trigger behaviour and a supplied trigger renderer;
PageCover composes them and owns placement/visibility. No feature-local menu
controller, duplicate button, new global token or native/Core/storage change.
Read shared Button/RoundIconButton, OverflowMenu/Body, Overlay, useMenuHandoff,
PageCover/callers, Confirmation and existing stories/styles before editing.
Use existing public React composition; no library replacement required.

Status: implemented, source-reviewed and published; runtime verification deferred. RoundIconButton's optional
white appearance uses existing neutral/space/shadow tokens and keeps white
through hover/focus/press/expanded states; other callers retain defaults.
OverflowMenu's optional renderTrigger receives its existing ref/events/ARIA;
PageCover supplies the real RoundIconButton, so the same controller/Overlay
continues to own menu activation, right-click state, focus and picker handoff.
The cover More wrapper is unpainted/unpadded and no longer hover-hidden. The
existing repositioning toolbar keeps its former padding/background/controls.
No token/theme definitions, catalogue actions or semantic/persistence owners
changed; latest sidebar/title corrections remain untouched.

Extended existing Button/PageCover stories, light/dark real-pointer contracts
for white covers/hover/open/handoff/outside dismissal, and the emitted-app cover
menu fixture. Stories render production components, not copied markup/styles.
They are NOT executed. Per recorded standing user instruction, no tests/builds,
typecheck/lint/boundaries/browser/axe/native checks were run. No verification
claim inferred from earlier passes. Source review and git diff --check only;
no runtime/browser/native acceptance or completion gate has passed.
Published from6f4a2207 on work/structured-ui-shell at 8f366141a0921c0f83393ae119ed7008bd31d6e4.
The exact11 reviewed blobs and complete tree f166ca6802074817e7753a7051efd2d2b4c2acd2
matched the local source candidate507a9ef9. Expected-head, non-forced publication
succeeded; remote commit/tree/parent verified. Commit uses [skip ci]; no tests,
builds/check suites or workflow dispatch were run. This handoff updates only
the existing ledger. Next: scoped runtime/browser/axe/native verification when
authorised. No merge into main or floating-branch deletion is included.


## Plain Daily Note heading and task-period controls — 28 December 2026

User authorises a normal read-only Daily Note date heading, plus Today and Week
previous/current/next icon buttons using the existing raised ButtonGroup and
ghost medium buttons, in the system-page title actions slot. Today moves by one
day and resets to today; Week moves by one week and resets to the current week.
Reuse calendarDots in Week's sidebar/view identity and current-period button.
Keep all view bodies unchanged. Push when done; standing no-tests instruction
retained. Baseline aa18041f fetched/fast-forwarded cleanly, preserving the white
cover button and all prior sidebar/native/title fixes.

Owners: PageTitleSection/NoteView render the normal date string; the shared
Core note schema still requires an immutable empty title node, which the Daily
Note editor must not display or focus. Retire its old generated placeholder
label/rollover redraw, retain canonical data and Core immutability. Use public
PM Selection/TextSelection and plugin APIs for body focus and hidden-node
selection boundaries, preserving retained bodies/history. No schema rewrite,
new Daily Note page kind or alternate writer.

ViewPane owns per-pane day/week browsing; existing date clock/formatters/calendar
week-start and date-fns-backed helpers supply dates. One task-header component
composes the existing ButtonGroup/Button/AppIcon at Preferences' size. Headings
identify the selected day/week; controls do not create notes or change task due
dates. CalendarDots already exists. No body layout, task form, picker or reminder
work. Source/diff review only; update relevant contracts/stories/docs unexecuted.
Next: implement the shared heading and editor-boundary integration, then header
controls, complete source review and publish with [skip ci].


### Daily heading / period controls implementation and source review

Daily date: NoteView supplies the shared formatDailyTitle string to a normal
PageTitleSection h1 outside the retained editor. Normal notes/tasks still edit
their own PM title. Shared title row sizing/typography/action layout is reused,
with its existing 32px document-title clearance. Description/divider hosts remain
with their existing header-slot owner; Daily Note actions use the normal title
row instead of the floated PM widget. Date rollover uses useCalendarDay, with no
new timer or content write.

Core continues requiring an immutable empty title node for all note documents.
Its Daily Note DOM is semantically hidden/non-editable, not a generated date.
The editor starts in the body; public Selection.near/TextSelection.between and
Plugin.appendTransaction prevent selections/Backspace from entering the hidden
node, without document/history changes. Description Up navigation cannot target
it. Removed lockedTitle text callbacks, generated-placeholder CSS and the old
view-level calendar redraw subscription; date NodeViews keep their own shared
clock integration. No Core schema/port/migration or alternate persistence path.

Today/Week: TaskPeriodControls composes the actual ButtonGroup and three medium
(28px) ghost icon Buttons, matching CollectionPreferences (32px group with its
existing padding). ViewPane owns independent pane-local day/week positions;
unset/reset positions follow current time. Existing formatDailyTitle and
formatDateDisplay label the selected day and Week of <calendar week start>.
Previous/Next move by one local day/week using the existing math wrapper now
backed by date-fns public addDays/addWeeks. Week uses the existing Sunday-first
DEFAULT_WEEK_START, without creating another setting. calendarDots is reused in
the Week sidebar, system-view descriptor/tab fallback and reset button.
Task view bodies, commands, task dates and note creation are unchanged.

Read PageTitleSection/ButtonGroup/Button/AppIcon and live CollectionPage,
CollectionPreferences, DailyNoteNavControls, ViewPane, NoteView callers; read the
shared date clock/format/math/week-start and installed PM public plugin/selection
APIs, replica/title/header-slot owners and their callers before wiring. No new
hover/menu/picker/keyboard algorithm, component CSS fork, clock, body copy, writer,
history owner, schema, native or token/theme change. The stored structural title
is deliberately retained for the current Core contract, not a second displayed
heading. Preserve latest white-cover and floating-sidebar integration.

Updated existing editor/header-slot/collection regressions and Page stories for
normal heading separation, body-only focus/Backspace/title protection, current
period reset, previous/next day/week and unchanged task body/no creation. Existing
Core Daily Note immutability contracts stay intact. Stories use production
components; all contracts remain UNRUN. No tests/builds/typecheck/lint/boundaries/
browser/native checks under the standing instruction. Source/diff review only;
no runtime/native behaviour or qualification inferred from earlier passes.
Next: finish diff/reference review and publish the exact candidate with [skip ci].


### Final candidate review — Daily heading and period navigation

Reviewed the complete diff, live callers and retired-reference search. No
production lockedTitle/data-title-locked producer or generated date decoration
remains. Daily heading has one normal h1 outside the editor and current-period
labels follow the shared calendar day. Retained PM bodies keep their schema,
Core title immutability, history and save path; selection-only correction uses
installed public PM APIs and no document change. Existing ordinary title editing,
white cover actions, sidebar title/caret/template rules and native integration
are preserved. Today/Week bodies are byte-for-byte unchanged at their JSX entry;
only headers, cursor state and Week glyph changed. The one date math wrapper
uses date-fns rather than introducing another calendar arithmetic owner.

git diff --check is clean. No test/build/typecheck/lint/boundary/browser/native
execution was performed; all updated regressions/stories remain unexecuted.
Source review is not runtime or macOS acceptance. Ready for the authorised push
with [skip ci], expected-head/non-forced update and exact blob/tree comparison.


### Daily heading / period controls publication handoff — 28 December 2026

Source `9c9f10bdd9472bda782743ca3675200a7f01a5c2`, tree
`786294f62b8cf81ac5da0470664c1041062b27b4`, published from `aa18041f`.
All22 staged blobs and complete tree matched the reviewed GitHub objects. Compare
was one commit ahead, zero behind, across exactly those paths. Expected-head,
non-forced publication and local fetch/fast-forward succeeded; local/remote
commit/tree matched and the worktree was clean. No merge or history rewrite.

No tests/builds/typecheck/lint/boundaries/browser/native checks ran. The [skip ci]
source commit had zero Actions runs in the publication read. Regression contracts
and stories remain unexecuted; prior checks do not qualify these changes. The
Daily Note date is ordinary UI heading text, internal empty title protection is
retained, and task period controls use existing shared buttons/icons/dates while
leaving the view bodies unchanged. Runtime/keyboard/native visuals remain
unverified. This follow-up edits only the ledger, not production source.
Preserve all prior task/template/sidebar/native/white-cover work. Task bodies,
creation form and the paused in-chat preview remain outside this completed slice.

## Header buttons and sidebar task Entry correction — 28 December 2026

User requests three separate header buttons: each chevron in its own raised
ButtonGroup, with a standalone ghost current-period button between them. Keep
existing medium sizing, icons and pane-local previous/current/next callbacks.
User also requests a task row component analogous to SidebarNoteEntry, using
Entry with Checkbox in its leading slot, rather than sibling controls. Scope is
presentation/composition only; no Core/task placement, date semantics or page bodies.

Baseline is clean `be01ec7c` in the active Clutter-tasks checkout on
`work/structured-ui-shell`; leave the earlier Clutter recovery checkout untouched.
User subsequently authorised commit/push with no tests. No merge is authorised. Standing no-tests instruction
from the current task remains: tests, builds, lint, typecheck, boundaries and
browser/native checks will remain unrun; source/diff review only.

| Surface | Existing owner and change | Preservation / evidence |
| --- | --- | --- |
| Today/Week header | TaskPeriodControls composes ButtonGroup/Button; ViewPane owns period state | Three independent surfaces, same callbacks/disabled state; inspect production caller and update existing period contracts. |
| Focus and note task rows | New SidebarTaskEntry in features/sidebar reuses Entry/Checkbox | One hover/selection/indentation surface; nested native checkbox activates only completion; Entry owns opening; shared row navigation/focus recovery. |
| CSS delivery | App.css and sidebar-styles.css | Feature CSS registered through existing entries; remove sibling row layout. |

Read root/foundation instructions, architecture mandatory rules, relevant
task/date UX/contracts and live TaskPeriodControls/ViewPane/TasksSidebarView.
Read ButtonGroup/Button/Entry/Checkbox/AppIcon, SidebarNoteEntry and existing
collection/header/sidebar callers; inspected shared activation, row controls,
roving focus and recovery rather than adding another interaction owner.
Implementation: TaskPeriodControls now renders separate previous/next raised
groups with a standalone medium ghost reset button, aligned by the existing
8px button-gap token. ViewPane's period callbacks, labels and disabled guards
are unchanged. SidebarTaskEntry replaces the inline TaskRow in both Focus and
expanded Notes. Entry owns the full surface and level padding; Checkbox is in
its leading slot and due metadata remains visible in the trailing slot. Removed
the old sibling-control wrapper/CSS and duplicate checkbox arrow identity; native
Tab/activation and focus recovery use the existing shared owners.

Registered feature styles through App.css/sidebar-styles.css, reused Entry's
caption/truncation/spacing rather than copying them, and updated existing
Page/TasksSidebar stories and collection/sidebar/real-pointer contracts. These
assertions cover independent button surfaces, nested completion without opening,
arrow/Tab navigation, whole-row hover and contained checkbox geometry; all UNRUN.
Durable UX/architecture text describes the authorised composition. No Core,
editor, storage, command, package dependency or token/theme change.

The later caret report was retracted by the user. Inspected Folder and the
Tasks NoteLeading caller: both use TreeEntryLeading. The experimental removal
of its existing crossfade was reverted; TreeEntryLeading JSX/CSS have no diff.
No claim of reproducing a separate note-caret defect.

Final source review: checked the actual modified/new files, CSS registration,
shared nested-activation guard and sequential focus inheritance. Retired
TaskRow/task-row/task__due-date/TasksSidebarView.css references are absent from
packages/tools. git diff --check passes. No tests/build/typecheck/lint/boundary/
browser/native commands ran; UI paint, accessibility and interactions remain
unverified at runtime. User now requests publication without tests. Connected
GitHub confirms branch HEAD remains `be01ec7c`; shell fetch failed certificate
validation. Publish through the connected writer, retaining certificate checks,
the exact staged tree, a single parent and an expected-head non-forced update.
Use [skip ci]; do not execute tests or builds. Published and synchronised as
`4aab9dc9` as recorded above; no caret, Core, command or date semantics changed.

## Non-expandable note entries and completion progress — 28 December 2026

User requests removing per-note disclosure/inline task children from Tasks
Notes and reusing SidebarNoteEntry, with trailing task completion progress.
Selected count layout: indicator plus completed/total text (for example 2/5). User explicitly
asks to see the icon and text using actual Clutter tokens **before implementation**.
User subsequently approved the filled preview, requested a reusable component,
12px text with an optically balanced circle, and authorised implementation/push.
The preview stays response content outside Git, with illustrative values.
Standing no-tests/builds instruction remains; publish with [skip ci].

Evidence: task.list already supports all completion states by omitting its
optional completed filter. useSidebarTasks currently requests completed:false
for both Focus and Notes, so progress must not be inferred from those open-only
rows. Reuse Core task.list, pagination/context, accepted-change refresh and
taskNoteGroups rather than scanning note bodies or adding a stored counter.
Keep Focus's incomplete-only membership and existing Notes membership (notes
with open tasks). No new authorisation to retain completed-only notes is inferred;
5/5 remains available in the reusable component, not a new sidebar membership.

Read SidebarNoteEntry and NotesSidebarList callers, Entry, SidebarEntryActions,
useMenuHandoff, useNoteIconPicker, task-query, useSidebarTasks, taskNoteGroups,
TasksSidebarView, WorkspaceSidebar state and current tokens/theme values.
SidebarNoteEntry currently requires a menu factory and has no trailing passthrough;
reuse must support a plain navigation presentation without fabricating a menu.
Retire note expansion state/keyboard branches with its live rendering when
approved; keep section collapse, capped lists, note identity and opening.

Latest preview correction: user rejects the hollow progress ring and supplies
references showing an outer circle with an inner filled pie sector. Updated
response preview to this filled sector, with an inset gap to the outer circle:
16px data mark in the existing 20px slot, shared 1.2px outer stroke, 4px count
gap, 12px/16px caption typography, tertiary count and accent progress. A 2/5
sector fills 40% of the inner disc; 5/5 is fully filled. Uses current repository
token/theme values; no token or live component changes. Preview source:
`/workspace/clutter-task-completion-filled-preview.html` (response content only).
Implementation sizing: --space-14 (14px) circle beside --text-ui-caption (12px)
with --lh-ui-caption (16px) and --space-4 gap. Preserve shared --icon-stroke,
theme-aware accent fill and tertiary caption; no token edits.

| Surface | Existing owner / authorised change | Review / outstanding check |
| --- | --- | --- |
| Reusable progress | New components/progress/Progress with generic value/max/label | Filled SVG sector is a data mark; shared token CSS and production stories for zero/partial/full/clamped values. All execution unrun. |
| Notes rows | SidebarNoteEntry, optional menu-free rendering and trailing slot | Preserve existing menu/icon-picker callers; no fabricated menu or new interaction handler. Remove note disclosure/child tasks/navigation/state. |
| Counts | Core task.list all states plus existing taskNoteGroups | Omit completed filter for Notes; count accepted rows after all pages settle. Focus keeps incomplete filter; no body scan, write, schema or stored counter. |
| Verification / publication | Existing stories/specs, docs and ledger | Source/diff review, preserve latest remote head, non-forced push with [skip ci]; no tests/builds/lint/typecheck/boundary/browser/native execution. |

Implemented Progress as a generic stateless value/max/label component in the
existing shared components package. The 14px data mark uses the approved outer
circle/inset filled sector and shared 1.2px stroke; text is the actual 12px caption
token, 16px line and 4px gap. It handles empty, partial, full, bounded and non-finite
values with appropriate names/value semantics. App.css registers its token-only
styles. No dependency, feature/native import, timer, stored counter or write.

Tasks Notes now reuses SidebarNoteEntry with Progress in its persistent trailing
slot, note identity and direct opening. SidebarNoteEntry has one presentation
and separate optional menu composition: existing Notes menu/picker callbacks,
anchor refs and handoff path remain unchanged; plain navigation mounts neither.
Removed per-note leading caret, inline task children, hierarchy handlers,
navigation identities and expansion state. Both section collapse and capped lists
remain. Notes query all completion states through the same Core task.list;
transient groups retain only completed/total counts and still omit completed-only
notes/Inbox. Focus's incomplete query, live titles, task Entry and Core commands
are unchanged. Recurring tasks remain counted by current accepted completion state,
not a new completed-occurrence history. Sample fixtures use the production grouping.

Updated durable architecture/UX text and existing sidebar contracts/stories;
added a production Progress story. Unrun contracts cover 2/5 to 3/5 updates,
membership, no disclosure/children, count pagination, read failure/revalidation,
Focus completion/opening, capped rows, 12px/14px computed sizing and hover stability
in both themes. Corrected the existing pointer spec's obsolete 28px task-row
expectation to the existing 30px Entry --height-lg token; no row-height token changed.

Final source review inspected the full touched source/CSS/stories/specs, shared
Entry/SidebarNoteEntry/AppIcon/Checkbox/ShowMore and their production callers,
menu/picker and roving-focus owners, stylesheet delivery, retired-reference
search and package directions. No Core, schema, CLI/MCP, editor, document/history,
tokens/themes or unrelated native/chrome changes. git diff --check passes.
No tests/build/lint/typecheck/boundary/browser/native execution; all new/updated
contracts are UNRUN. Source review is not runtime or accessibility qualification.
Publication completed as `37af20b7`, exact tree and remote/local evidence recorded
above. Both newer user commits are retained in its ancestry. [skip ci] was included;
no local tests/build/lint/typecheck/boundary/browser/native checks ran. Updated
contracts/stories remain UNRUN; visual/accessibility acceptance is outstanding.
Next: await the user's next instruction; no further implementation or merge implied.

## Native traffic-light/sidebar timing inquiry — 28 December 2026

User observes native lights entering before the floating panel, their small
pinning reposition finishing abruptly while the panel continues, and now adds
that the controls shake during app-window resizing. Expected UX is
the existing contract: genuine native controls should visually belong to the
same moving panel, including floating-to-pinned inset changes. Scope here is
explanation/source diagnosis; no production fix or push performed.

Inspected root rules, relevant foundation/architecture/UX motion contracts,
Workspace.css/app.jsx, useSidebarReveal/useSidebarVisibility, desktop web
traffic-lights observer/composition, bootstrap transport, native Rust callback
and position_traffic_lights, plus existing window-host contracts. Current source
uses 6px floating inset (the old durable prose still says 5px; report actual
source, do not silently change product geometry during this inquiry).

Findings:

- CSS animates sidebar transform and three inset properties over the shared
  320ms cubic-bezier. The web observer runs after DOM mutations on rAF and sends
  only a target x/y, duration and curve through the window/nonce-scoped bridge.
  There is no common transition ID/start timestamp/elapsed progress in this path.
- Rust queues onto AppKit's main thread, creates a separate NSAnimationContext,
  and animates each real standard window button to its target. Shared duration
  and curve do not establish a shared rendered start/progress. This proves an
  unsynchronised architecture, not the precise measured native lead/lag.
- Native x/y use final custom-property inset and offset geometry; pinning changes
  inset from 6px to 0 while CSS inset interpolation is still in progress. The
  native animator is not attached to that CSS transition's timeline.
- stop.refresh schedules non-animated geometry. The native host invokes it on
  window focus, resize and scale changes; browser resize/reduced-motion changes
  also use it. update sends duration:0 without guarding an active slide. Such a
  refresh can overwrite motion with its final target. No native event trace was
  captured to establish which refresh, if any, fired during the reported pin.
- No-op native targets are always resent, and interrupted/reversed movement has
  no transition identity/stale-request policy. Existing jsdom contracts check
  target coordinates and duration values, not native/WebKit frame alignment.

Resize follow-up: there are two resize entry points (WebView resize and native
WindowEvent::Resized evaluating stop.refresh). They can coalesce within a single
pending rAF, but there is no cross-bridge coordination/ordering guarantee. Both
lead to the same unconditional zero-duration write to all three button frames,
even when sidebar target x/y have not changed. The adapter also recomputes native
button spacing from their current frames on every call. This is a concrete source
of repeated corrections during resizing and can explain visible jitter if native
layout also moves those controls. No captured macOS frame/event trace proves
that conflict, or which call wins; do not report it as a reproduced root cause.
Keep resize alignment in the same correction scope as reveal/pin synchronisation:
one coordinated resize/layout authority, stable group geometry and lifecycle,
and no competing zero-duration correction while motion is active. Retain the
native standard buttons and system hover/tiling/fullscreen behaviour.

Proposed correction: make actual sidebar transition timing/progress the single
motion authority for its native presentation adapter, retain real system buttons
and existing package/bridge boundaries, handle reversal/retargeting explicitly,
and prevent focus/resize resync from snapping an active transition to its end.
Do not infer that equal 320ms durations fix native synchronisation. The existing
no-JS-per-frame-IPC contract must remain respected or require an explicit design
decision before changing it. Exact onset/cancellation needs scoped macOS evidence.

No automated tests/build/lint/typecheck/boundary/browser/native checks ran.
User subsequently authorises fixing and pushing all three motion symptoms.
Standing no-tests/builds instruction remains; no merge authorised. Starting
HEAD/origin `445b80f8` confirmed by fetch; preserve all published task/chrome work.

Implementation plan: keep one CSS transform for the panel's x/y position so
reveal, pin and interruption share one actual browser transition. Preserve the
existing 6px float geometry and 12px controls padding. Desktop composition reads
public Web Animations timing/current progress and actual rendered geometry,
including the browser's shortened reversal duration, and emits one sequenced
motion plan (from/to, epoch start, actual duration/curve) per transition/change.
No per-frame IPC or custom shared UI/native globals.

Native AppKit remains the only button-frame writer. A per-window scalar state
retains spacing captured once and the latest sequence/plan. NSView animator uses
the remaining portion of the CSS cubic timing curve, accounting for bridge delay;
curve subdivision is bridge timing math, not another animation driver. Native
focus/resize/scale handling reapplies that same plan on main, without a WebView
round trip or zero-duration override of live motion. Remove the builder's separate
custom traffic-light inset and old independent full-duration animation path.
Retain the genuine NSWindow controls in their original hierarchy; no layer edits,
framework mutation, button replacements, new dependency or clock/polling thread.

Read MDN public AnimationEffect.getComputedTiming/getTiming/Animation.ready,
CSS Transitions 2 section 2.3 (transition easing belongs to effect progress),
and Apple NSAnimationContext/NSAnimatablePropertyContainer public docs. AppKit
documentation warns against directly manipulating backing layers of ordinary
NSViews; use the existing NSView animator rather than a layer-animation workaround.
Extend existing bridge/observer contracts and add pure curve/validation native
contracts, all UNRUN. Update existing architecture/UX and source-review the exact
candidate before an expected-head non-forced publication with [skip ci].

### Implementation and source review

Workspace.css now uses one transform for x/y motion (including the float's 6px
inset and pin's return to 0); bottom inset controls only the corresponding panel
height. Pinned/floating/hidden final geometry and the 320ms motion tokens are
preserved. The desktop observer reads the actual CSSTransition using public
getAnimations/getComputedTiming/getTiming/currentTime/ready APIs. It waits for
pending motion, derives from/to from the real eased pose, uses the browser's
actual shortened duration, and gives every bounded plan a monotonic sequence
and start timestamp. No-op geometry is deduplicated; readiness/finished promises
are event driven. No per-frame IPC, new timer or shared-React native global.

macos_traffic_lights.rs replaces the independent function in main.rs. On AppKit
main it validates bounded plans, rejects older sequences, caches original spacing
once it is available and retains only scalar state per window. Public NSView
animator/NSAnimationContext still perform interpolation in the original button
hierarchy. Cubic subdivision maps bridge elapsed time to the exact remaining
curve; the adapter starts at CSS's current phase rather than the previous model
end position. Focus/resize/scale use the same cached plan directly, with no JS
round trip and no unconditional zero-duration snap of an active motion. Fullscreen
is system-owned; plans survive temporary unavailability and destruction removes
their cache. Removed the builder's separate custom traffic-light inset and retired
__clutterSyncTrafficLights/stop.refresh/full-duration target path.

The new module is included in build.mjs's existing native fingerprint, while
the existing recursive source copy includes it in the build. A native rebuild is
required (`npm run desktop -- --new`); an already-running host has the old bridge
and cannot qualify this fix. No dependency/lock, Core/storage/editor, task, token,
window-close policy, native-button replacement or framework-class change.

Extended existing bridge/observer contracts for malformed sequence/from/time
requests, pending readiness, start pose, shortened reversal, pinning, no-op resize,
reduced motion and observer disposal. Added pure native curve-subdivision and
bounded-plan contracts. Corrected the existing floating geometry assertion's
obsolete 5px value to current source's 6px, with no new product inset. Architecture
and UX authorities now describe the one motion plan and native resize owner.
All contracts remain UNRUN.

Final review: compared the full touched source, new native module, bootstrap
validation/native receiver, existing root/sidebar composition, AppKit quit adapter's
imports, build staging/fingerprint, and retired-reference searches. Native writes
remain host-only and UI still declares layout; one state/geometry owner per scope.
git diff --check passes. No tests/builds/typecheck/lint/boundary/browser/native
commands ran. macOS compilation, actual onset/velocity, live resizing, quick
reversal, tracking/tiling/fullscreen and reduced-motion paint remain unverified.
This is source-reviewed implementation, not native qualification or user acceptance.
Published as `0757ef6b` with [skip ci], preserving `445b80f8` as its single parent;
exact tree/scope and clean local/remote synchronisation recorded above. No runtime
qualification is claimed. Native rebuild is required; the existing running native
host cannot use the changed bridge/module. Next: await scoped native observations
or the user's next instruction. No source work remains uncommitted for this slice.
