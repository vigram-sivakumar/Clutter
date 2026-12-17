# Stable workspace and view lifecycle review

## Current continuation — quit cancellation, 2026-12-16

The user authorized lifecycle closeout after the Stage3 editor capabilities.
This continuation covers existing close/quit/recovery behavior; tab/pane closing
UX, reusable components/CSS and selection dots are separate/deferred work.

A production-bundle regression reproduced a quit-cancellation race. Native quit
refusal invalidates its pending nonces and tells every peer to resume. A peer's
WindowWorkspace may still be awaiting navigation, a window-opening request or
other preparation. The old resume immediately thawed it, allowing the old
prepareClose continuation to freeze its editors again and return safe=true.
The regression failed with that canceled safe reply before the correction.

WindowWorkspace now versions close attempts. Resume invalidates the attempt
synchronously and awaits its completion before thawing retained editors. Close
checks its attempt after asynchronous barriers, metadata checkpoint and editor
preparation; an abandoned attempt returns unsafe. A newer attempt/resume supersedes
an older resume, and an immediate retry during cancellation remains unsafe until
the old preparation drains. Desktop web composition awaits resume before restarting
polling. Existing native nonce/window checks remain; no timeout, second close
coordinator or Core/save/protection policy was introduced.

Evidence: the actual emitted React/PM app and real owner/SQLite reproduce a held
window-opening operation, canceled close, resumed editing/saving and a later safe
close. The held window port is a deterministic test adapter, not a native Tauri
window or OS event-order qualification. Two focused model cases cover navigation
and editor-preparation barriers plus immediate retry/overlapping resumes. All four
selected tests, including the existing bridge/nonces case, pass. Final `npm test`
passed **260/260**, without failures/skips/force-exit; strict TypeScript,68-file
boundaries and diff checks pass. The native build compiled/ad-hoc signed, passed
signature verification and reported a launched window. No new native event-order
or refusal/recovery acceptance is inferred. Core/CLI/MCP/persistence paths and
native guard ownership are unchanged; all real-client regressions remain green.

Narrow Mac check for this correction: in the new build, open a note in a second
window, edit it, close the child window and continue editing the original. Quit
with Cmd+Q, reopen the saved development session using `npm run desktop:reopen`
and confirm latest content. This covers normal native window-close/app-quit
regression only. It does not exercise deterministic failure timing or establish
all-window refusal, interrupted preparation or owner-crash recovery qualification.

On2026-12-17 the user replied “Passed” to that full narrow Mac checklist. Record
normal second-window edit/close, continued editing, Cmd+Q and saved-session reopen
with latest content as user-observed acceptance of this correction. Do not replay
these checks for bookkeeping or infer fault/refusal/owner-crash acceptance.

Lifecycle evidence still to close:

| Boundary | Existing evidence | Remaining qualification |
| --- | --- | --- |
| Ordinary edit/save/window-context reopen | Automated production UI/Core/SQLite plus user Mac close/quit/reopen PASS on2026-12-17 after correction | Scoped checkpoint complete; preserve pass, no repeat unless affected by a new change. |
| All-window quit/refusal/resume | The user reported all six focused Mac Dock/stock Cmd+Q steps passed on 2026-12-17, covering refusal, resumed edits and saved-session reopen. | Interrupted/preparing native operations and actual OS logout/shutdown timing. |
| Hidden/inactive recovery and owner restart | Automated real-owner tests plus native hidden-child protection, controlled graceful restart, scoped reopen/recovery/save completed by user; final CLI/MCP accepted readback PASS on2026-12-17 | Scoped checkpoint complete. Crash/power-loss and installed durability remain unqualified. |
| Tab/pane navigation lifecycle | Stable hosts/contexts, scoped operations and all-operation close barriers implemented | Close/reorder/resize controls and finished automatic restore/recents UX need their own agreed scope. |
| Installed-data/release guarantees | Disposable development storage and bounded tests | Installed identity/format/security/durability/retention/scale/distribution remain open. |

## Staged native quit-refusal check — 2026-12-17

The first actual Mac refusal check **FAILED**: the user supplied the successful
`faults-armed-awaiting-native-observation` output and reported both windows closed
after Cmd+Q. The user observation establishes closed windows. The same owner
instance remained, and both CLI/MCP accepted roots still matched their baselines.
The earlier agent PID check is not independent exit evidence: a later diagnostic
showed sandbox EPERM, which the old helper incorrectly treated as process absence.
The marker was not in accepted content. No successful refusal or saved-marker
verification is inferred. Failure evidence was retained in the private plan and
`--reset` completed before preparing another test.

Root cause found in the exact pinned graph: Tauri2.12.5 creates a default
PredefinedMenuItem::quit; muda0.20.0 maps that action to Cocoa `terminate:`. The
pinned tao0.37.2 delegate handles will-terminate but has no should-terminate veto.
Our all-window guard was installed only on Tauri's `ExitRequested`, so the default
macOS Quit/Cmd+Q action could terminate outside it. Previous emitted-UI tests called
the close/resume bridge directly; they established shared preparation behavior
without exercising the OS menu entry. This was a native entry-point integration
gap, not a successful save or fault-control reset.

The Mac host now uses public Tauri menu APIs to retain the default menu and Quit
label while replacing its predefined termination action with a normal MenuItem
carrying CmdOrCtrl+Q. Its menu event calls AppHandle::exit, which requests the
existing ExitRequested/all-window guard. The original predefined item is removed,
not left alongside the guarded action. No dependency change, private Cocoa hook,
JavaScript key interception or new semantic/save/protection coordinator. The
application-submenu/final-Quit layout is checked against the pinned default source;
review that integration when upgrading Tauri. Native compilation/ad-hoc signing
and signature verification pass for build2026-12-17T05-47-21-052Z. The subsequent
scoped Cmd+Q refusal/resume/save retest passed as recorded below; earlier test
data is retained.
Dock Quit and OS-initiated termination remain uncovered by this menu correction.
Do not implement a custom delegate/veto without the user's decision when the
installed library lacks that public capability.

During the corrected retest the user reported the expected cannot-close warning.
Agent-run
`--verify-refusal` was blocked by EPERM checking the Terminal-launched UI, not
ESRCH. The helper now distinguishes absent processes from denied probes and tells
the user to run the check from Terminal; it neither claims exit nor treats a denied
probe as proof of liveness. Regression covers successful/absent/denied/unexpected
probe outcomes, and the real two-UI/CLI/MCP helper integration still passes.
User-terminal `--verify-refusal` subsequently PASSED: original process alive,
same owner, unchanged accepted heads and CLI/MCP agreement. Agent `--reset`
succeeded. The user then replied “Passed” to both windows staying open/editable
and both showing Saved; scoped native retention/editability/save-status is accepted.
Initial `--verify-saved` found the clean-peer marker missing, while real CLI/MCP
already verified the pending-work draft. The user subsequently added/saved the
clean-peer marker. Final `--verify-saved` PASSED on2026-12-17: both clients agree
and see both original baselines plus their UI markers at changed accepted heads;
private phase verified-saved. The native user pass plus process/data checks and
final two-note readback qualify this bounded Cmd+Q refusal/resume/save check.
No rebuild/reprepare was needed. The helper correction changes no native app code.
Inactive-context/owner-restart recovery, interrupted native preparation and
Dock/OS termination remain separate outstanding gates.

`tools/check-lifecycle.mjs` uses the existing bundled launcher failure controls;
there is no new product fault API. It requires a live test process and a fresh,
empty, private marked disposable Space. Fixtures use real CLI Core commands;
both CLI and MCP confirm accepted heads. A private plan under Git metadata records
the exact armed session before mutation. Reset uses that saved identity, even if
the latest development locator changes. Never print session tokens or commit
private plans, generated bundles or Space data.

The actual emitted React/PM app with two windows and a real owner exercises
clean/dirty close replies, resume, editing both windows, unchanged accepted heads
while faults are armed and both resumed saves after reset. The test also verifies
missing armed plans fail closed and reset survives a corrupted latest locator.
Its live-PID stand-in and simulated native callbacks are explicitly not native
window evidence. Full suite **261/261**, strict types and68-file boundaries pass.
Helper CLI root resolution was checked from outside the checkout.

Earlier Mac build2026-12-17T05-33-02-091Z compiled/ad-hoc signed and passed signature
verification. Build and reopen reported a spawned process, but neither stayed
alive. The latest macOS crash report shows SIGABRT in _RegisterApplication and
NSApplication initialization before the Tauri event loop. The cause is unresolved;
do not attribute this to the editor or assert an execution-environment cause.
`--prepare` refused LIVE_TEST_WINDOW_REQUIRED before writing an active plan,
creating notes or enabling faults. User-terminal reopening subsequently succeeded;
the refusal failure above supersedes this earlier observation blocker. No failure
flags remain armed after reset. Continue with the corrected fresh build.

From the Structured checkout, with the fresh app remaining open:

```sh
npm run desktop:reopen
node tools/check-lifecycle.mjs --prepare
```

Proceed only when prepare reports `faults-armed-awaiting-native-observation`:

1. Refresh pages and open **Lifecycle — clean peer** in the main window.
2. Use the **Lifecycle — pending work** row menu to **Open in new window**.
3. Append `REFUSAL DRAFT` to the pending-work body, then press Cmd+Q.
4. Confirm both windows stay open and the draft remains. Append `PEER RESUMED`
   to the clean-peer body to establish resumed editability there too.
5. Record that native observation, then run `node tools/check-lifecycle.mjs --verify-refusal`.
   This checks unchanged accepted heads through both clients, same owner instance
   and original process liveness. It does not prove windows stayed open or editable.
6. Run `node tools/check-lifecycle.mjs --reset`, click Save in both windows, then
   run `node tools/check-lifecycle.mjs --verify-saved`. Both peers must see each
   original baseline plus its UI marker at a changed accepted head.

Emergency reset is always `node tools/check-lifecycle.mjs --reset`; it targets
the original armed session rather than whichever locator is latest. Failure flags
are in-memory test controls, but keep this test session open until reset and saves
complete. This refusal flow never stops an owner or closes windows itself. Native
refusal, interrupted preparation and hidden-context/owner-restart recovery remain
separate evidence scopes; this staged check does not qualify crash/power-loss safety.

## Staged hidden-tab protection and controlled restart — 2026-12-17

The user authorized this next bounded lifecycle check after the corrected Cmd+Q
refusal/resume/save pass. No new product behavior or native build is introduced.
The existing helper adds recovery phases to the same private identity-bound plan,
preserving the completed refusal evidence and existing synthetic notes. Prepare
requires that same session and completed saved-marker verification, creates one
new **Lifecycle — protected note** through bundled CLI, confirms its accepted
baseline through CLI/MCP, and enables only save failure. Protection and layout
writes remain enabled. Live-process probes must run in the user's Terminal when
agent sandbox permissions deny them.

Protected drafts are actor/context-scoped. The helper must not use automation
credentials to impersonate the UI. It reads the existing UI-only window-state
port for saved window IDs, parses layouts with WindowNavigation and reuses
EditorWorkspace.scope without opening an editor to identify the single hidden
note context across windows. A read-only
editor.recovery query with the existing UI principal verifies the protected root
using the shared backend codec. No direct SQLite reads/writes, copied body store,
second context hash, new product fault/recovery API or dependency is introduced.
Private evidence retains IDs/heads/generation/revision, not credentials/payloads.

The actual emitted React/PM integration exercises the full helper sequence: saves
blocked, draft hidden in another tab, close succeeds through durable protection,
accepted baseline unchanged through both peers, protected marker and pane/context
verified, graceful owner stop/restart, same protection/layout after new owner,
same restored pane, explicit Recover protected work, then accepted marker verified
through CLI/MCP. Premature restart while UI is live or before protection evidence
is rejected. The child-window regression leaves the main window's layout unrelated,
retains actual window/pane/context identity, returns its scoped reopen command and
rejects a missing native child reopen record before permitting restart. The
automated PID stand-in is not native window evidence. Automation
editor.recovery cannot read the UI draft even with its context ID (NOT_FOUND).
The original hidden-context recovery test and process-probe regression also pass.
Final `npm test`: **262/262**, no failures/skips/force-exit; strict TypeScript,
68-file package boundaries, syntax and diff checks pass. Product code, dependency
graph and native/assets are unchanged; no new native build is needed. Native
hidden-tab/recovery observation comes from the user sequence below, not these tests.

Native progress2026-12-17: user ran prepare-recovery successfully and reported
app closure after Cmd+Q. The first protection check stopped on a helper assumption
that the fixture belonged to the main window. Read-only investigation found the
intended draft protected in a child window's hidden tab. Helper discovery was
corrected to follow saved identities across windows, using the existing private
window-state and child-locator mechanisms. Actual --verify-protected now PASSED:
process absent, same owner, accepted baseline unchanged through CLI/MCP, protected
marker present in the UI actor/context, hidden-tab identity and existing child
reopen record verified. No editing/quit repeat is needed. This is partial native
evidence. The subsequent actual --restart-owner PASSED: changed owner instance,
identical durable protected marker/window/context/layout, all failure flags
disabled. Full suite after child-discovery correction passed262/262; strict types,
68-file boundaries and diff checks pass. User then reported completion of the
returned child-scoped reopen, protected-tab selection, Recover protected work and
Save. Actual --verify-recovered PASSED: both real CLI/MCP clients agree and see the
baseline plus protected marker at a changed accepted head. Private recovery phase
is verified-recovered; all failures remain disabled. Both earlier refusal-test
notes and their markers also pass real-client readback after restart. This closes
the bounded native hidden-child protection/controlled graceful restart/explicit
recovery/save checkpoint. No crash/power-loss or installed durability claim.

Native sequence, using the current open main window/Space:

1. In Terminal run `node tools/check-lifecycle.mjs --prepare-recovery`.
2. In the main window click Refresh pages, then open **Lifecycle — protected note**.
3. Open **Lifecycle — clean peer** using its row menu → Open in new tab.
4. Return to the protected-note tab. Change its body to
   `ACCEPTED RECOVERY PROTECTED DRAFT`. Switch back to the clean-peer tab so the
   edited note is hidden, then press Cmd+Q. This time all windows should close:
   the failed save may be protected durably. Report closure; do not reopen yet.
5. Run `node tools/check-lifecycle.mjs --verify-protected`. It requires the original
   process absent, same owner, unchanged accepted baseline, and durable marker in
   exactly one hidden context in the saved window layouts. A child context must
   have its existing native reopen record; the helper returns reopenCommand.
6. Only after that succeeds, run `node tools/check-lifecycle.mjs --restart-owner`.
   It rechecks evidence before stopping only this plan's marked disposable-session
   owner. Restart reuses the existing bundled launcher; a changed owner instance
   must expose identical protection and layout evidence. Flags are reset. A saved
   restart-requested phase permits retry after an interrupted developer command.
7. Use the returned reopenCommand (`npm run desktop:reopen` for the main window,
   or its existing `-- --window-id ID` option for a child). Select the restored protected-note tab,
   click Recover protected work, then Save. Confirm restored tabs and recovered
   text natively. `node tools/check-lifecycle.mjs --verify-recovered` must then
   confirm both peers see the baseline plus marker at a changed accepted head.

Emergency reset remains `node tools/check-lifecycle.mjs --reset`, targeting the
saved armed session even if latest locator changes. It disables failures and
preserves fixture/evidence; save open work if abandoning the check. It does not
grant permission to restart without verified protection. No real user owner is
stopped during test preparation; remaining native steps are scoped above.
This is controlled graceful restart qualification only. Crash/SIGKILL, power loss,
installed-data durability/security, Dock/OS termination and interrupted native
preparation remain outside this check.

## Remaining quit entry points and in-flight evidence — 2026-12-17

After the two accepted native lifecycle checkpoints, the user authorized continuing
the remaining review. Source inspection of the exact pinned graph distinguishes
the entry points: runtime-wry2.12.3 emits ExitRequested for RequestExit and final
window destruction; Tauri2.12.5 AppHandle.exit uses that request path. The
tao0.37.2 Cocoa delegate implements applicationWillTerminate but not
applicationShouldTerminate or an exposed cancellable termination hook. The stock
muda0.20.0 Quit action calls terminate:. Therefore the guarded application menu/
Cmd+Q integration does not establish Dock Quit or normal OS termination coverage.
That is a source-derived gap, not a recorded new native Dock test failure.

Two new actual emitted React/PM + real owner tests hold a page.create or editor.open
response after Core has accepted/replied but before the renderer receives it. Close
stays pending, retained editors freeze for shutdown, accepted work remains readable
through real CLI/MCP, release permits close, retained edits are accepted identically
through both clients, page count stays exactly two and same-window reopen retains
the work. The context gate targets an unseen new-tab context using the existing
navigation/scope implementation; background editor.open polling is excluded.
Both focused tests pass and the process exits normally. These are joined
integration tests, not native OS-event/timing observations. Last full suite before
these test-only additions was262/262. No product code, runtime asset, dependency,
fault gate or native build changed. Native pending-operation qualification remains
open; no deterministic native hold mechanism is added by this review.

The user explicitly approved the macOS lifecycle adapter in reply to the scoped
exception question. It is implemented in the native composition, with actual
native input still pending. An application-owned NSObject delegate proxy retains
the existing framework delegate, preserves its optional-selector reporting and
forwards its other callbacks. Public applicationShouldTerminate returns Later
while the existing all-window guard prepares; its allow/refuse result is sent
through replyToApplicationShouldTerminate on main. No framework class method is
mutated. Core/editor still own saved/protected semantics.

The native Windows coordinator now joins application/system quit requests,
requires every window and outstanding opening request, rejects stale nonces and
clears peer permissions after refusal. Four native Rust state tests pass for
joined requests, refusal/retry, an opening window and ordinary window-scoped
close. These test the actual native coordinator without creating OS windows;
they do not establish Cocoa input or delegate forwarding at runtime.

The superseded custom Quit-menu replacement is removed. The library's stock
Quit/Cmd+Q item, Dock Quit and ordinary OS termination use the same delegate path;
programmatic/final-window exits use the same guard via ExitRequested. There is
one native permission coordinator, no second save pipeline or renderer key hook.
Direct objc2 0.6.5 and objc2-app-kit0.3.2 pins reuse existing locked versions;
both manifests, root lock references and provenance are aligned. No registry
package version changed. Force Quit/power loss are outside this scope.

Verification: full npm suite264/264, strict types and68-file boundaries pass.
After removal of the superseded menu bridge, focused production quit/accepted-
response/peer/lock checks also pass. Final native --release --locked --offline
tests pass4/4. Build2026-12-17T07-24-08-249Z compiled/ad-hoc signed/signature-
verified and reported spawn; generated main and adapter source bytes match the
checkout, and the executable contains the owned delegate class/termination
selector. On 2026-12-17 the user reported all six steps of the focused native
Dock/stock-Cmd+Q checklist below completed successfully.

Final bounded Mac checklist: safely quit older test windows, user-terminal
`npm run desktop:reopen`, wait for the fresh app, then
`node tools/check-lifecycle.mjs --prepare`. Refresh pages; open clean peer and
pending work in separate windows. Append REFUSAL DRAFT to the pending body;
Dock Quit and Cmd+Q must each refuse and retain both editable windows. Append
PEER RESUMED to the clean body. Verify refusal from Terminal, reset, Save both,
verify-saved, then safe Dock Quit and same-session reopen must retain content.
No new faults are armed automatically by delivering this build. Ordinary logout/
shutdown requests share the source hook, but their OS timing/deadlines are not
qualified by a Dock test. Native pending-operation timing remains an open gate.

The focused check is complete. The next checkpoint is agreeing on the familiar
UI reuse plan with the user before implementation. The Stage 3 plan describes
the proposed editor host, familiar shell and shared chrome slices.

## Historical review and outcome56

2026-11-17. Review after55; correction implemented in56 after user authorization.
The findings below describe55. See the implementation outcome at the end.
User: New Page flashes surrounding elements; Open in split still flickers. Address
common architecture instead of per-button/CSS patches. Native55 ordinary navigation
is reported “much better”; no complete no-flicker or lifecycle pass is inferred.

## Confirmed source findings

- WindowWorkspace.busy/navigationBusy and canNavigate/canSelectView feed sidebar,
  toolbar, tabs, note menus and every pane's tools. create() sets busy for its whole
  command/navigation/list chain; commitNavigation() sets navigationBusy for all
  routes, including a new split. style.css button:disabled sets opacity0.45.
  Global disable/enable cycles explain broad control flashing in both operations.
- commitNavigation() calls setTransitionPaused on ALL EditorWorkspaces. Even adding
  a split toggles contenteditable in every existing view. This unnecessarily affects
  editability/caret/focus across unrelated panes. It is not required by Core writes.
- primeNavigation() primes EditorSession/context leases, not an actual PM view.
  Visible navigation is published before NoteView's async mount finishes. A ready
  context is therefore treated as a ready surface, leaving a possible empty first
  frame. The exact contribution to the reported native flicker is not measured.
- NoteView's key includes pageId, while active tab-panel key is tabId. Page changes
  replace the whole pane component; tab changes replace the panel and its views.
  Existing sibling keys survive split addition (already tested), so do not claim
  all old panes remount on every split. Their global disabled/editable state still
  changes. New split width/reflow is expected; blank/opacity flashes are not.
- One useSyncExternalStore at App subscribes to every model notification. The shell
  rerenders for page status as well as navigation. Rerender alone is not DOM loss
  or proof of flicker; broad state-derived presentation and mount lifecycle matter.
- pendingCreate means both in-flight and uncertain retry, so a healthy request
  briefly renders “Retry creation”. Global status also mixes distinct operations.
-55 tests prove old/sibling DOM identity while awaiting metadata, not that no empty
  editor is ever painted. One test even expects the existing view to become read-only
  during split preparation. That expectation must change with the architecture.

## Required ownership and lifecycle

Keep one semantic Core and existing packages. No framework/host/storage rewrite.
Window navigation owns topology and route intent; a UI surface registry owns DOM-view
resources and leases; EditorSession owns retained document/context/history; PM owns
editable DOM. React renders stable containers and never mirrors document bodies.

1. Stable shell, tab hosts and pane hosts. Pane lifetime is keyed by paneId, not
   pageId. Page navigation changes a content-slot binding inside that pane. Existing
   split siblings retain their nodes, selection, scroll and editability. Tab visibility
   changes must not rebuild the visible shell. Retain active/recent prepared surfaces
   under an explicit bounded policy; do not mount every note forever. Eviction releases
   safe surfaces, not pending document contexts or their close/protection obligations.
2. Explicit surface readiness. Resolve destination identity/context, prepare the actual
   PM view, register new recovery identity durably, then reveal. Stage prepared view
   DOM noninteractively in a registry-owned container, with correct owner document
   and destination geometry; transfer/attach without recreating it at reveal. React
   and registry must not both own those children. Native layout/composition behavior
   of staging/attachment must be verified, not assumed from jsdom. New split layout
   appears with ready content in one publication; an existing pane keeps its old
   surface until a replacement is ready. Focus/selection/viewport restoration is
   part of readiness/reveal, not a later window-wide status update.
3. Scoped operations. Track creation by operationId, navigation by pane/request and
   split/tab changes by structural intent. Separate in-flight, uncertain outcome,
   failed/retryable, ready and disposed states. Normal operations do not freeze the
   window, all note menus or sibling editors. Serialize conflicting topology writes
   inside one coordinator without exposing that serialization as a global busy UI.
   Reserve window-wide freeze for real close/shutdown, with appropriate recovery.
4. Latest intent and safe publication. Capture stable destination pane IDs and an
   intent generation. Async completion may reveal/focus only if that intent still
   owns the destination. Rebase queued structural changes on current topology instead
   of publishing an obsolete whole-window clone. Superseded work may still have a
   committed command: retain result/receipt/recovery identity; cancellation never
   deletes an accepted page or silently drops pending content. Same command retry
   reuses its operation ID. Focus moves once for the current action, never later
   from a stale callback that steals it from another pane.
5. Independent metadata pipeline. Keep durable registration of new recovery IDs
   before their views accept editing, serialized monotonic private layout writes,
   and latest-layout close checkpoint. Warm position/history bookkeeping stays off
   the reveal path. Metadata failure is an operation-local failure: existing safe
   panes stay interactive; failed new destination is not exposed editable. Close
   must settle every operation and retained context, including superseded/hidden
   work. Clear separation between pending registration and visible layout; never
   roll back accepted content to make the UI appear successful.
6. Narrow render subscriptions. Shell/tab topology, page index, per-pane route/view,
   per-context save status and operation errors expose scoped snapshots. Stable IDs
   and references prevent unrelated effects from reattaching views. No body copies,
   second page database or second Core. Publish an authoritative new-page summary
   through the page index rather than letting a broad list refresh drive reveal.
   Cosmetic memoization alone cannot substitute for these lifecycle boundaries.

## Consistent operation behavior

| Operation | While preparing | Publication |
| --- | --- | --- |
| Open/Back/Forward | Current content remains; latest pane intent tracked | Replace that pane's ready content only |
| New Page | Existing workspace remains; creation has distinct in-flight state | Accepted new page enters index and ready view opens at intended destination |
| Open in split | Existing panes remain editable and mounted | Add ready pane and resize layout together; focus once if intent still current |
| Switch tab | Retained surfaces preferred; previous visible content stays until ready | Select prepared tab without rebuilding shell |
| Error/retry | Preserve current usable views; local error | Exact command/registration retry, no duplicate page |
| Close | Real window-wide freeze and settling barrier | Close only after metadata and all contexts saved/protected |

No decorative fade, arbitrary delay, hide-disabled CSS trick or global read-only
switch is the solution. Do not promise permanent elimination of every rendering bug;
make these invariants enforceable and check actual native presentation.

## Implementation order and acceptance

This work remains stage2 architecture correction; stage3 UX discussion still precedes
stage3 code. Implement one coherent slice: scoped operation coordinator + stable pane/
surface lifecycle + narrow subscriptions + metadata/close integration. Avoid shipping
another partial New Page-only change. Core/editor semantic ownership and native host
remain intact; expose a small browser view lifecycle adapter only if necessary.

Automated checks must deliberately hold creation, registration, context and view
preparation independently. Verify sibling DOM identity, contenteditable, focus and
scroll remain stable; no empty destination is published; no surrounding disabled/
label/opacity churn; rapid repeated intents and late completions cannot overwrite
newer routes/focus; duplicate-create retry remains exact; same-note split consistency,
metadata failure and close during preparation/supersession remain safe. Test actual
production React/PM/Core/SQLite paths, not only a mocked readiness flag. Update55's
read-only-on-split expectation. Bounded surface eviction must retain protected work.

A browser/native presentation check is separately required: normal note navigation,
New Page, split addition and tab switching, including delayed preparation. Compare
frames/visible behavior; DOM assertions and requestAnimationFrame callbacks alone
are not proof of no blank paint. No revival of the old host-ranking research needed.
Current104 checks passed for55; no implementation tests were run for this design-only
review and none establish that the proposed lifecycle already exists.

## Implementation outcome56

The reviewed lifecycle is implemented: stable shell/tab/pane hosts, scoped subscriptions
and creation state, actual ready PM surface staging/attachment and bounded recent DOM
retention, destination-aware/rebased intents, same-pane supersession and focus guards,
serialized registration/metadata plus all-preparation close settling. Existing panes
remain editable. Surface eviction retains contexts and mapped selection/scroll/history.
No new dependencies, second body store or semantic/native/runtime change.

109 integration/resource tests pass, strict Core/runtime TS and42-source boundaries
pass. Additional production-bundle tests observe PM staging before reveal and stable
shell/pane/PM identity under delayed creation/registration/editor-open. The disabled
mutation assertion allows legitimate Back/Forward history availability changes; it
rejects unrelated shell/tool disable cycles. Native visual/IME/layout/caret/scroll
is still pending; no no-flicker/performance qualification is inferred from jsdom.
