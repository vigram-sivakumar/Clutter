# Work in progress — block editor

Temporary branch ledger; follow [AGENTS](AGENTS.md) and the
[handover lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Include in related authorized commits; delete by normal commit before merge.

## Objective, scope and revision

- Begin the approved startup, empty workspace and Notes sidebar UI integration.
  Corrected Cmd+Q refusal/resume/save, hidden-child recovery and the focused
  native Dock/stock Cmd+Q checklist are accepted.
- Branch: `work/block-editor-inline-tasks`, from renamed `research/block-editor`.
- Baseline/last reviewed HEAD: `52d2eeeae4d5d3d2cae2bf118c84a63c148743ac`
  (build91); worktree/source/evidence reconciled 2026-12-17.
- All task changes are uncommitted; no associated task commits/staging/push/merge.
  Verification applies to the worktree, not a clean merge candidate.
- Non-goals: merged/resized cells, axis deletion/menus, generic embeds, cross-note
  movement, collections redesign, installed-data/shipping qualification or merge.

## Phase and status

User answered “proceed” to the explicit macOS adapter exception question, and
asked how much remains before familiar-UI integration. Adapter is APPROVED,
implemented/source-reviewed and automated-verified. On 2026-12-17 the user
reported all six focused Mac steps successful. The public Cocoa delegate proxy
retains and forwards the previous delegate, defers termination and replies
through the existing all-window guard.
The superseded custom Quit-menu bridge is removed; stock menus are retained.
No framework class mutation/fork, duplicate save policy or Force Quit/power-loss
promise. Direct objc2 0.6.5/AppKit 0.3.2 pins reuse existing lock versions; root
references/provenance and duplicate native manifests are aligned.

Verification: full npm264/264, strict types,68-file boundaries,diff pass. Four
native Rust state tests pass on the final generated candidate with --release
--locked --offline; final focused production quit/peer/lock checks also pass.
Fresh build2026-12-17T07-24-08-249Z compiled/ad-hoc signed/signature-verified and
reported spawn, not native qualification. Generated main/adapter sources match
checkout; emitted executable contains owned delegate class/termination selector.
The user ran the actual Mac check from their Terminal. The fresh Space was empty
at build time and used for the checklist. No new commit/staging/push/merge.

UI readiness review: Core editor capabilities through tasks/images/tables and the
scoped lifecycle passes are in place. The Stage 3 plan proposes editor host,
surrounding shell and shared chrome/styles slices on the current Core/editor.
The user requested a joint reuse plan before any UI implementation.
No UI source changed at this checkpoint. Native pending-operation timing remains
an open qualification item alongside the broader product and release work.

Repo structure review: [F010](docs/architecture.md) already defines the product
workspaces, confirmed against the root manifest and boundary checker. Both local
checkouts point to the same Clutter GitHub repository. Proposal for review: keep
the five product workspaces and bring familiar shell components, editor host and
shared styles into `packages/ui`. Exact internal folders and the first components
to reuse are open. No repo restructuring was approved or performed.

Main UI source review (2026-12-17): `/Users/sivakuv3/Documents/Personal/projects/Clutter Markdown`
is the current Markdown worktree. Clean local `main` and its local `origin/main`
match at `fdd3f9f910422df59728996fba76e91e6a3dd5f6`; live origin lookup was blocked
by DNS. The previously inspected `UI-refractor` checkout is an older snapshot.
Source and static runtime-import review, no app build or test execution:

- Strong reuse candidates: design tokens, theme, fonts and icons, shared controls,
  sidebar row/view/resize primitives, collection grid/list/table/card renderers,
  settings sections/controls, menu and row keyboard helpers. Main's icon registry
  uses Vite SVG component imports and fonts need delivery in the esbuild package.
- Adapt to Structured owners: Sidebar and topbar composition, collection view
  data/actions, settings persistence, region shortcuts and native drag/menu edges.
  Main's whole `AppLayout`, `Sidebar`, `PageHost`, full collection data/preview
  pipeline and settings composition pull in old application/domain or platform
  owners. Retain Structured window navigation, Core, ProseMirror and lifecycle.
- Keyboard/scroll differences to discuss: main tabs are sequential stops with
  separate focus movement/activation; Structured workspace tabs currently switch
  on arrows. Main records F6 region navigation and menu/overlay focus contracts.
  Main resets the viewport on navigation; Structured retains per-view scroll.
  Compare editor-specific keyboard and settings behavior against the Structured
  contracts before carrying it over. Reuse candidates are source-reviewed only.

First UI delivery approved to begin: review and checkpoint the current
`work/block-editor-inline-tasks` worktree before branching. HEAD is still the
`52d2eeeae` base, staged diff is empty, and the accepted work is uncommitted.
The user authorized beginning the checkpoint and UI work. Verify the preserved
baseline, commit it, publish it when GitHub is reachable, and branch the UI work
from that same local commit.
The first slice would bring over the startup frame/spinner and the minimum
shared styling, add the ready workspace empty state, then integrate the Notes
sidebar through existing WindowWorkspace list, create and open operations. The
existing note surface remains the first live consumer of sidebar navigation.
Native window visibility currently waits for the bridge's `ready` or `error`
event, and `ready` follows layout/list/surface preparation. A visible startup
frame therefore needs an earlier safe visibility milestone through the existing
bridge. Keep workspace readiness and editor-close protection under their
current owners. Test empty and populated launches, visible startup errors, and
create/open/edit/save/reopen in the integrated UI.

Baseline verification before UI edits: `npm run typecheck`, `npm run
check:boundaries` (68 files) and `git diff --check` passed. `npm test` passed 242
of 264. All 22 failures were `listen EPERM` on `127.0.0.1` in the emitted-app
integration suite. Earlier 264/264 and native user observations are separate
recorded evidence. GitHub SSH DNS lookup failed in this execution context.

Independent authorized work completed: added emitted React/PM + real owner/CLI/MCP tests for
close while an already-accepted page.create response or editor.open response is
held. Existing model tests cover barriers and a production test covers pending
window creation; both accepted-response boundaries now have passing joined close/
save/reopen assertions using the existing test-only fetch interceptor. New-context
gate excludes ordinary polling using shared scope identity. Focused command
`npm test -- --test-name-pattern='production close drains an accepted'` passes
both selected regressions with normal exit; other file-only entries in that run
are not full-suite evidence. Subsequent full suite264/264 includes both additions.
Deterministic native pending-operation observation remains separate; no new
native hold mechanism is introduced. User subsequently explicitly approved the
adapter in reply to the scoped exception question; this is the authorized scope.

Native recovery setup armed successfully in user Terminal; user confirms app
closed after Cmd+Q. Initial --verify-protected stopped because helper assumed the
main window, while fixture is in a child window's hidden tab. Tooling now discovers
existing private window-state IDs, validates each through the owner port, reuses
shared navigation/scope and retains the actual protected window ID. It validates
the existing child reopen record before permitting restart. Focused real emitted-
UI/owner/CLI/MCP child recovery test passes; added missing-reopen-record gate.
Actual --verify-protected now PASSED: original process absent, same owner,
unchanged accepted baseline through both peers, durable protected marker in one
hidden child context, valid scoped reopen command. Final full262/262, strict types,
68-file boundaries,syntax,diff pass. Actual --restart-owner then PASSED: changed
owner instance, same durable protected marker/context/layout, faults disabled.
User then completed child-scoped reopen, protected-tab selection, Recover protected
work and Save. Actual --verify-recovered PASSED: both CLI/MCP agree and accept the
original recovery baseline plus protected UI marker at a changed head. Private
phase verified-recovered. Existing two refusal-test notes also survive owner
restart with their markers via --verify-saved. Scoped hidden-child protection/
graceful-owner-restart/native recovery/save checkpoint is complete and accepted.
No repeat of native steps/build required. Product code unchanged.

Recovery helper phases are implemented/source-reviewed; Core keeps UI recovery
actor/context-scoped. Existing WindowNavigation, EditorWorkspace.scope and codec
own layout/identity/projection. Real emitted-UI/owner/CLI/MCP tests cover durable
hidden drafts, actor isolation, guarded stop, changed owner with same protection/
layout, child reopen and accepted recovered-marker save. Last full run262/262,
0failed/0skipped/no force-exit. No product/native/CSS/dependency changes or new
recovery API; no crash/power-loss/OS-termination claim. Lasting evidence is in the
existing lifecycle review; the temporary ledger tracks only the current handoff.

Corrected Cmd+Q refusal/resume checkpoint complete at scope on2026-12-17.
User-terminal --verify-refusal PASSED: original process alive, same owner,
unchanged accepted heads, CLI/MCP agree. Agent --reset succeeded; all flags are
disabled. User “Passed” confirms both windows stayed open/editable and both showed
Saved. After adding/saving the missing clean-peer marker, --verify-saved PASSED:
both real clients see both original baselines plus REFUSAL DRAFT / PEER RESUMED
at changed heads. Private plan phase verified-saved. Native user observation and
machine readback together establish the scoped pass; helper alone never proves
window behavior. No repeated refusal/normal quit checklist required.

Helper process diagnostic corrected: EPERM/EACCES means denied, not exited or
verified alive; only ESRCH establishes absence. Focused probe regression and real
two-UI/owner/CLI/MCP integration pass; syntax/diff pass. Agent process probes are
sandbox-denied, so the successful liveness check came from the user's Terminal.
The corrected helper changes no native bundle/product code. Prior native failure
below remains historical evidence, not the corrected test's result.

Native refusal FAILED on2026-12-17: user supplied the helper's faults-armed output
and reported both windows closed during the Cmd+Q checklist. The
user's report establishes closed windows; agent process probes were not reliable
exit evidence (see EPERM correction above). Same owner instance remained; both CLI/MCP reads
still match their baseline accepted heads. No successful refusal/saved-marker claim.
Failure evidence retained in the private plan; `--reset` completed, all flags false.
Source finding in the exact pinned graph: Tauri2.12.5 default menu uses predefined
Quit, muda0.20.0 maps that to Cocoa terminate:, and tao0.37.2 has will-terminate
notification but no should-terminate veto. Our guard only handles Tauri ExitRequested.
The native Cmd+Q entry can bypass it; production JS tests simulated the bridge and
did not exercise that OS menu entry. Menu wiring now uses Tauri's public
MenuItem/on_menu_event/exit APIs, preserving the shared close guard. The old
predefined item is removed; default menus/label retained, no JS shortcut override.
Fresh build2026-12-17T05-47-21-052Z compiled/signed/signature-verified; scoped
native Cmd+Q refusal/resume/save retest passed as recorded above.
Full261/261, strict types,68-file boundaries and diff checks pass after correction.
No dependency
fork, private Cocoa hook or duplicate save/protection policy is authorized.
Dock/OS-initiated termination is not qualified by this menu-only correction; any
missing library-level veto requires discussion before adding native customization.

Native refusal helper implemented/source-reviewed on2026-12-17. It reuses existing
bundled CLI failure controls and real CLI/MCP clients, with private identity-bound
records and reset against the original armed session even if latest locator changes.
Production two-window UI integration covers refusal/resume and both resumed saves.
Full suite261/261, types,68-file boundaries and diff checks pass. No new product
fault API, UI, save path or custom interaction. Existing normal close/quit/reopen
pass is complete and must not be repeated for bookkeeping.

Earlier native observation blocked at launch from this execution context: fresh build and
reopen reported launch, but their processes exited. The latest macOS crash report
shows SIGABRT in _RegisterApplication/NSApplication initialization before the Tauri
event loop starts. This does not identify an editor/Core defect or establish the
environment as the cause. Helper --prepare refused LIVE_TEST_WINDOW_REQUIRED before
creating its active plan, fixtures or enabling faults. User-terminal launch later
succeeded and enabled the check, whose failure supersedes that earlier blocker.
Fresh build2026-12-17T05-33-02-091Z contains the two synthetic notes. Older Spaces
were untouched. No failure flags remain armed after diagnostic reset.

Earlier lifecycle checkpoint: confirmed and corrected quit-cancellation race.
Production UI/owner regression failed before correction; focused cases now pass.
Final full suite260/260, types,68-file boundaries, diff and native build/signature/
launch pass. On2026-12-17 user replied “Passed” to the scoped native checklist:
second-window editing/close, continued editing in the original, Cmd+Q and saved
session reopen retaining latest content. This checkpoint is accepted; actual native
refusal/interruption/recovery qualification remains open. No full lifecycle claim.

Prior editor checkpoint:
Library cell selection/clearing is implemented, source-reviewed and automated
verified: **257/257** full tests pass. New Mac build compiled/signed/verified and
reported a native window. The user replied “All works” to the full new checklist:
rectangle drag, Delete/Backspace retaining grid/selection/no caret, Undo/Redo,
triple-click text and peer-edit selection retention. Scoped Mac capability accepted.
Prior task/image/table-navigation/Cmd+click passes remain accepted at their scopes.
No inferred whole-Stage-3, native Windows or release acceptance.
Latest user decision: remove the selection-dot feature entirely and revisit later.
All dot chrome, pointer gestures/guard, CSS and the dot-specific test are removed.
The library's table selection, clearing, retained triple-click exception and
approved sync adapter remain. Gutter block handles and + axis controls remain.
Prototype behavior was not accepted; the one-dot correction was stopped before
native delivery. No further effort on dot UI or reusable-component CSS now.
Removal verification passed:257/257, types,68-file boundaries, packaging and
diff checks. Dot-free Mac build compiled/signed/verified and reported a launched
window. Ordinary native cell-drag report remains unqualified; no library algorithm
was replaced. No new native paint/gesture acceptance is inferred.

## Scope review — 2026-12-16

User asked whether editor work, architecture and complete lifecycle are finished.
Reviewed current source, Stage3 plan, product/platform contracts, lifecycle56/
windows57 evidence and latest verification. Historical numbered pending notes are
not all current; later scoped passes supersede only the behaviors actually observed.

| Area | Current conclusion |
| --- | --- |
| Editor foundation | Core Stage3 editing capabilities through tasks/images/tables implemented with257 passing tests and scoped user passes. Not a claim of every retained editor/product contract being complete. |
| Architecture | F010 package/one-Core/PM-Y/SQLite/shared UI direction is implemented. Installed identity/storage/security/durability and platform qualification are still open; no new architecture-comparison phase needed. |
| View lifecycle | Retained contexts, stable/prepared surfaces, save/protection, close barriers, owner-restart recovery and exact retry exist with automated coverage. Full native all-window quit/refusal/failure/recovery/input matrix is not fully signed off. |
| Navigation product scope | Source has open/new-tab/split/select/Back/Forward. Tab/pane close/reorder/resize and automatic window restore/recents remain unfinished product UX. |
| Editor/product gaps | Final reusable UI/CSS and selection dots deliberately deferred; ordinary native cell-drag observation unresolved. Reference/date schema is present, but full authoring UX is not demonstrated; PDF/page embeds and import/export are not delivered by this slice. Native IME/accessibility qualification remains open. |
| Broader product/release | Daily notes/templates/folders, task/collection/property/search/history UI remain R3 work. Provider sync and Windows/browser are separate future qualification. Installed storage/retention/GC/security/native durability/scale/distribution remain open. |
| Branch completion | Changes uncommitted. Final candidate review/verification and ledger cleanup/explicit merge approval remain; dirty-worktree tests do not qualify a merge candidate. |

The user subsequently said “proceed”, authorizing lifecycle closeout. Begin with
existing save/protect/window-close/quit/recovery paths, not unagreed tab/pane UX.
Source finding: native quit refusal clears pending guard nonces and calls resume
on all windows. UI resume immediately thaws WindowWorkspace while an older
prepareClose can still be awaiting creation/navigation/window/preparation barriers.
That old continuation can subsequently freeze editors again and return safe=true.
Production-bundle regression confirmed the canceled attempt returned safe=true
before the correction. Window model now uses a close-attempt epoch, invalidates
on resume, drains older preparation before thawing and rejects stale results;
web composition awaits resume before restarting polling. Four selected production/
model/bridge regressions and full260/260 pass, along with static/build checks. No native
event-order verdict inferred. CSS, dots and new navigation interaction UX deferred.

## Decisions and rationale

| State | Decision/evidence |
| --- | --- |
| Accepted | On 2026-12-17, the user reported all six focused Dock/stock Cmd+Q steps passed on the final macOS adapter build. |
| Planning first | The user requested agreement on how to reuse the existing Clutter UI before implementation. |
| Accepted | On2026-12-17, “Passed” confirms the narrow multi-window close/continued-editing/Cmd+Q/session-reopen checklist after the quit-cancellation correction. Does not qualify native failure timing, refusal or owner-crash recovery. |
| Approved | UI/CLI/MCP share one Core/SQLite authority; PM owns editable DOM/context history. One complete capability per delivery. Existing Stage3 UX/table contract remain authorities. |
| Approved | Library-provided behavior required. Stop and ask for missing capability or conflicting defaults; no custom fallback or dependency fork. Recorded in root AGENTS and implementation rulebook. |
| Approved; implemented | Delete and Backspace clear selected-cell contents, keep the grid and retain selected/no-caret mode. Use installed prosemirror-tables1.8.5 CellSelection/tableEditing/deleteCellSelection. |
| Explicit exception | After comparing defaults, user retained TB-C11: triple-click selects all cell content as text. Existing handler remains before upstream whole-cell triple-click behavior. |
| Explicit exception | User answered “Allow the compatibility adapter” after peer selection failed. Extend existing public selection guard to preserve library CellSelection through Y sync; library still owns range/drag/clear algorithms. |
| Superseded/deferred | User initially approved selection-dot chrome, then explicitly requested removing the feature and revisiting later. No dots remain; future implementation requires a new request. |
| Accepted | “All works” after the new Mac checklist confirms rectangle selection, content clearing with retained selection/no caret, Undo/Redo, triple-click text and peer-update retention. |
| Accepted | Inline-task Mac checklist passed; tasks keep independent identities, one owning location and ordered view history. |
| Accepted | Image rendering, Delete/Undo/Redo, Enter below, cancellation/reorder/peer/reopen passed. Tested MIME/dimensions/size unspecified; not all-decoder qualification. |
| Approved; implemented choice | Immediate single-image picker; any image format/original bytes, no dimension restriction. 20 MiB number is assistant-chosen, adjustable, not separately user-specified. Unsupported decoder keeps original with unavailable preview. |
| Accepted | Original table presets/navigation/axis/history/peer/reopen checklist passed. Selection stylesheet correction passed separately. User confirmed marquee/handle deletion removes only table and preserves surrounding text. |
| Accepted | User said “cmd+click works” after inner paragraph NodeSelection correction. No inferred unrelated Control+click or additional gestures. |
| Deferred/rejected | Custom cell-range/clear algorithms, duplicate semantic/history/save owners, CSS masking of wrong selections, PNG-only fixture gate and inferring native paint from jsdom. |

The existing range/clear capability retains scoped acceptance. Selection-dot
implementation authorization has been superseded by explicit removal/deferral.
Future design note only: user wanted one dot (row bottom, column right, cell range
bottom-right). Do not resume implementation without a new request.

## Completed source and lasting evidence

- [Tasks](docs/foundation/rebuild/inline-task-placement.md),
  [images](docs/foundation/rebuild/image-insertion.md) and
  [tables](docs/foundation/rebuild/table-insertion.md) own lasting architecture,
  historical verification and scoped user observations.
- Resolved all16 launcher failures: raw module URL/argv alias comparison skipped
  main; import.meta.main fixes it without relaxing security/runtime checks.
  [Permanent evidence](docs/development.md#launcher-entry-regression--2026-12-16).
  Standard npm test selects pinned Node24.22.1; global Node unchanged.
- Prior selection-paint defect: framework CSS omitted from emitted stylesheet.
  Editor exports pinned upstream CSS, UI imports it, packer bundles it. Partial
  masks removed; emitted-style/editor regressions and scoped Mac pass recorded.
- Current integration: stock tableNodes supplies roles/geometry defaults;
  tableInteractions uses CellSelection and delegates clearing to deleteCellSelection;
  replica installs tableEditing after specific approved interactions. Upstream
  tables CSS is imported through the same served bundle, with packaging coverage.
- Cell geometry is canonical colspan1/rowspan1/colwidthnull; shared JSON/raw-Y
  validation rejects merged/resized cells. No merge/resize feature enabled.
  Existing dispatcher assigns IDs to new empty text containers. Cell/row/table
  identities remain stable. Current synthetic table shape needs the new build/
  disposable Space; previous sessions retain matching old bundles, no migration.
- Approved adapter: node-selection-bridge.mjs temporarily shields CellSelection
  around Y restore and reconstructs upstream anchor/head by stable cell IDs.
  Removed endpoints use existing body fallback. No new selection class, manager,
  private binding mutation, timer, OS-specific semantic branch or dependency.

## Verification

| Check | Evidence |
| --- | --- |
| Initial integration |252/257 passed. One new peer-selection regression failed; installed y-prosemirror sync restores unknown selection types as text. Four Mod-Z cases exposed host-platform caching before jsdom globals; test setup now establishes renderer globals before editor imports, keeping existing shortcut assertions. |
| Focused correction | Drag/clear/selection/history regression and actual CLI/MCP table presets/append/geometry/reopen tests pass. New wire comparison normalizes JSON prototypes; no product assertion removed. |
| Current full suite | `npm test`:264/264 passed,0failed/0skipped, normal exit without force-exit, pinned Node24.22.1. Adds accepted-response close/save/reopen coverage; final focused quit/peer/lock checks pass after stock-menu restoration. |
| Approved native adapter | Final generated-candidate Rust --release --locked --offline4/4 state tests pass; native compilation/signature verification and generated source/binary checks pass. User reported all six focused Dock/stock-Cmd+Q steps successful on 2026-12-17. |
| Semantic/DOM coverage | Actual upstream mouse handlers create a 2×2 rectangle in3×3; Delete/Backspace retain selection/no caret and cell IDs, preserve unselected contents; shared save, Undo/Redo, peer edit retention, safe table-removal fallback, triple-click text and real CLI/MCP readback pass. |
| Packaging | Emitted CSS includes upstream table stylesheet/selectedCell overlay and resolved imports, alongside hidden-selection rules. |
| Static | `npm run typecheck`, `npm run check:boundaries` (68 shared files), `git diff --check` pass. |
| Native | `npm run desktop -- --new`: compiled/ad-hoc signed, signature verified, native-window-launched-not-qualified. Range/clear checklist accepted at scope; dot feature removed, no dot retest required. Complete lifecycle qualification remains separate. |
| Withdrawn prototype | Earlier dot implementation passed258/258 and built, but was not accepted. The user stopped the single-dot correction and requested removal. The dot-only test is removed as obsolete coverage, not counted as a passing test. |
| Removal | `npm test`:257/257,0failed/0skipped/no force-exit; types,68-file boundaries,diff and native build/signature/launch pass. Packaging asserts no dot module/CSS in the emitted app; required upstream CSS remains. The obsolete dot-only test was removed along with its implementation. |
| Quit cancellation | Actual bundled UI with held window port/real owner failed before fix (abandoned safe=true). Corrected production regression plus model navigation/editor barriers, immediate retry and stale-resume checks pass. Latest native app rebuilt/signed/verified/launched; no native race acceptance inferred. |
| Refusal helper | Actual bundled two-UI/owner/CLI/MCP integration verifies clean/dirty close replies, resumed editing, unchanged accepted heads under faults, reset despite corrupted latest locator, then both UI markers saved. Missing armed plan fails closed. PID in the automated test is explicitly a stand-in, not native evidence. CLI root resolution also checked from outside the checkout. |
| Agent launch limitation | Compiled/signed/signature-verified processes aborted in AppKit registration from the agent execution context. The user completed the native checks after launching from their Terminal. |
| Hidden recovery tooling | Actual emitted UI protects a hidden draft under failed save; helper verifies the durable marker and accepted baseline via CLI/MCP, gates the controlled restart, and verifies recovered work via both peers. The user's native hidden-child restart/recovery check and final peer readback passed. |
| Earlier native refusal failure/correction | The first Terminal-launched attempt closed both windows and preserved the baseline heads. The intermediate Tauri menu correction passed the Cmd+Q refusal/save retest. The final adapter replaced that menu correction and has its own focused Mac pass above. |

Completion review: no duplicate selection/drag/clear implementation added; upstream
owns these behaviors. Only approved compatibility adapter extends the existing
guard. Core schema/admission remains shared by UI/CLI/MCP; real processes and reopen
are tested. Framework assets reach emitted app. Tests distinguish CellSelection
from former NodeSelection intentionally, retaining behavior/visibility checks.
Lifecycle review: one shared WindowWorkspace owns close-attempt validity, existing
editor workspaces own protection, native keeps nonce/OS-window mechanisms. No new
semantic Core, save pipeline, UI interaction design, dependency or runtime asset.
Production bootstrap integration is exercised in the emitted bundle and real
CLI/MCP/recovery paths remain covered by the full suite. Retired immediate-resume
entry wiring is replaced, not kept as an alternate native path.
Helper review: developer-only tooling reuses existing peer clients, private I/O
and existing owner controls. It requires a fresh marked disposable Space, persists
the reset identity before mutation and refuses unsafe reprepare. Domain fixtures
use Core commands, never direct SQL. No native/product dependency or asset added.
Native menu correction review: only OS command routing changed. One existing
all-window guard and shared UI/Core save/protection policy remain. Removed stock
termination action rather than adding a competing Quit command; no JS shortcut,
private framework mutation, dependency, semantic native branch or new asset.
Recovery-helper review: same private ledger, bundled peers/controls and existing
UI read endpoints. Shared WindowNavigation, EditorWorkspace.scope and backend codec
own validation/identity/decoding; helper writes no domain SQL or alternate recovery
store. All recovered content is saved through the actual editor/Core path. No
product/CSS/native/lock changes, new runtime assets or native build needed.

## Remaining work, risks and blockers

- No remaining blocker for this scoped cell-selection capability. User observations
  supply its native evidence; automated DOM tests alone do not establish pixels.
- No new handle retest or implementation: feature removed/deferred by user.
  Ordinary drag report remains a separate native observation; existing upstream
  automated coverage passes but does not disprove it. Final CSS/UI remains deferred.
- Historical broader marquee/Control+click evidence gaps remain outside this
  scoped acceptance; do not silently mark entire Stage3/release complete.
- Unsupported image previews, retained unplaced immutable media pending safe GC,
  installed storage/security/durability/scale/distribution remain separate gates.
- Before merge: transfer lasting facts/evidence, resolve or explicitly exclude
  outstanding scope, delete ledger in normal authorized commit, verify exact
  clean merge candidate, and obtain explicit user merge approval. No history rewrite.

## Exact next action

Preserve the reviewed foundation candidate in the authorized Git checkpoint,
then branch the integrated startup, empty workspace and Notes sidebar slice
from that checkpoint. Retry publishing only when an authorized network path is
available.
Native pending-work observation remains open; do not infer it from the two new
joined regressions. Current flags off; preserve accepted lifecycle passes and
avoid repeated manual checks, custom native work without approval or UX expansion.
Do not resume dot controls, the one-dot correction or broader CSS/UI unasked.
The foundation commit and branch push are authorized. No main merge or
additional custom fallback is authorized.
