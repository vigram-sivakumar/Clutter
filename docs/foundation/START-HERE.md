# Resume Clutter Structured

For active branch work, reconcile the root `WORK_IN_PROGRESS.md`
when it exists. This file records durable capability checkpoints; the temporary
ledger owns current branch status and the exact next action.

## Current checkpoint — lifecycle closeout

User authorized lifecycle closeout. A bundled-production regression reproduced
quit refusal resuming a peer whose close preparation was still pending; the old
continuation could refreeze editors and report a canceled close safe. The shared
window model now invalidates/drains canceled attempts before resuming; desktop
polling restart awaits resume. Production/model/bridge regressions pass; full
suite260/260, types,68-file boundaries, diff and native build/signature/launch pass.
On2026-12-17 user reported “Passed” for second-window edit/close, continued editing
in the original, Cmd+Q and saved-session reopen retaining latest content. Preserve
this scoped pass. The next actual Mac refusal check FAILED: helper armed, but
Cmd+Q closed both windows. Same owner and baseline accepted roots were confirmed
through CLI/MCP; failure flags have been reset. Root cause: pinned default macOS
Quit calls Cocoa terminate: outside the Tauri ExitRequested guard. The Mac menu
now uses Tauri's public MenuItem/event/exit API to reach the existing guard.
Corrected fresh build compiles/signs/verifies; scoped Cmd+Q refusal/resume/save
retest subsequently passed. Full261 automated tests do not test the OS menu action.
Dock/OS termination remains a separate unqualified gap.
Corrected-build retest produced the expected cannot-close warning. User-terminal
--verify-refusal PASSED (original process alive, same owner, unchanged heads,
CLI/MCP agree); agent --reset succeeded. User “Passed” confirms both-window
retention/editability and Saved status. After the missing clean-peer marker was
added/saved, final --verify-saved PASSED: CLI/MCP agree and both notes contain their
original baseline plus UI marker at changed heads. Bounded Cmd+Q refusal/resume/
save checkpoint accepted; preserve this pass. Next is inactive-context protection
and owner-restart recovery; interrupted native preparation and Dock/OS termination
remain open. No repeated native refusal test needed.
Agent process probing is sandbox-denied (EPERM), not evidence of exit; helper
diagnostic is corrected and focused probe/two-UI integration tests pass.
The next staged helper now covers hidden-tab protection, gated graceful owner
restart and explicit UI recovery with actual emitted-UI/CLI/MCP integration.
No product/native code changed for that helper; use the current build/session.
Native setup now passed: user prepared the fixture and confirmed Cmd+Q closure.
Actual --verify-protected confirms the marker is protected in a hidden child-window
context and the accepted baseline is unchanged. Helper's main-window assumption
was corrected to follow saved window identities and validate the existing child
reopen record. Actual controlled owner restart then PASSED: new owner instance,
same protection/context/layout and faults disabled. Full262/262 and static checks
pass after the helper correction. User completed the child-scoped reopen,
Recover protected work and Save; final --verify-recovered PASSED through both real
CLI/MCP clients. Earlier test notes/markers also survive the restart. The bounded
hidden-child protection/graceful-owner-restart/native recovery/save checkpoint is
accepted; failures disabled. Remaining native lifecycle gates include in-flight
preparation and Dock/OS termination; no crash/power-loss qualification. See
[recovery sequence](rebuild/view-lifecycle-review.md#staged-hidden-tab-protection-and-controlled-restart--2026-12-17) and
[current lifecycle review](rebuild/view-lifecycle-review.md#current-continuation--quit-cancellation-2026-12-16).
Native close/quit/refusal/recovery qualification is not complete. New tab/pane UX,
CSS/reusable components and selection dots remain outside this correction.

The user explicitly approved the macOS adapter exception. It is implemented as
an owned public Cocoa delegate proxy forwarding framework callbacks and using
the existing all-window guard. Superseded custom Quit-menu bridge removed;
stock menu/Cmd+Q and Dock/ordinary OS termination share the delegate path.
Full npm264/264, native state4/4, types,68-file boundaries and final focused
production checks pass. On 2026-12-17 the user reported success on all six steps
of the focused Mac Dock/stock-Cmd+Q checklist. Two joined accepted-response
regressions pass; native pending-operation timing is still unqualified.
The user requested planning the reuse of the familiar UI before implementation.
See
[remaining quit gates](rebuild/view-lifecycle-review.md#remaining-quit-entry-points-and-in-flight-evidence--2026-12-17).

## Previous checkpoint — Stage 3E tables

Library cell-range selection and clearing are now implemented. Dragging uses
upstream CellSelection/tableEditing; Delete/Backspace use deleteCellSelection,
retaining the grid and no-caret selection. Triple-click still selects all cell
content as text, per explicit user decision. The user also approved the small
existing-guard adapter needed to preserve CellSelection through Yjs peer updates.
Final suite **257/257**, types, 68-file boundaries, emitted table CSS and native
build/signature/launch pass. The user then replied “All works” to the full scoped
Mac range/clear/Undo/Redo/triple-click/peer-selection checklist; capability accepted.
Latest decision: user removed/deferred the selection-dot feature. Dot UI, gestures,
CSS and dot-only tests are removed; library ranges/clearing, triple-click text,
sync adapter, gutter block handles and + axis controls remain. Removal verified:
257/257, types,68-file boundaries, packaging and native build/signature/launch pass.
Do not continue dot design or the one-dot correction without a
new request. CSS/UI remains deferred to future reusable-component work.
See [library integration and checklist](rebuild/table-insertion.md#library-cell-selection-and-clearing--2026-12-16).

Latest report: Cmd+click inside a cell selected its nested paragraph, producing
an inner framework outline and hiding the caret. The table adapter correction
and mouse-event regression are implemented; full suite **256/256**, types,
boundaries and corrected native build/signature/launch pass. The user subsequently
reported “cmd+click works”; the scoped Mac correction is accepted.
See [modifier-click correction](rebuild/table-insertion.md#modifier-click-correction--2026-12-16).
The user has confirmed whole-table deletion by handle and marquee preserves
surrounding text. Preserve that scoped pass alongside Cmd+click acceptance.

Preset tables, cell navigation/selection and explicit append-axis controls are
implemented; scoped automated checks passed. See [table insertion](rebuild/table-insertion.md)
for the architecture, evidence and Mac checklist. The initial native selection/
caret failures were traced to missing framework CSS in the bundle and corrected.
On 2026-12-16 the user reported the scoped correction retest passed. Preserve that
pass alongside the earlier image/task passes. The 16 local-owner integration
failures are now resolved: launcher entry detection skipped main through macOS
path aliases. Standard `npm test` selects pinned Node24.22.1 and passes 254/254.
See the [root cause and evidence](../development.md#launcher-entry-regression--2026-12-16).
The user subsequently confirmed the remaining table Mac checklist passed:
presets/navigation, axis/history/active-cell preservation, peer edits and quit/reopen.
Scoped table acceptance is complete. The integrated mixed-content regression also
passes: task/image/table/formatting/history and peer updates preserve mounted
surfaces and accepted content. Full suite: **255/255**; types and boundaries pass.
See the table record for review details. Earlier unrecorded marquee/Control+click
native observations are separate; no broader Stage 3/release acceptance is inferred.

## Previous checkpoint — direct image insertion

The single-file Image picker and shared image block are implemented. Read
[image insertion](rebuild/image-insertion.md) for the architecture and scoped
Mac acceptance checklist; current evidence and next action are in the branch
ledger when present. Images now accept all image MIME types, preserve originals,
and impose no width/height restriction. The current per-file allowance is 20 MiB;
formats without a webview decoder show unavailable-preview feedback. Tables were
implemented afterward; generic embeds remain deferred. The user confirmed image rendering on
2026-12-16, followed by Delete/Undo/Redo and Enter-to-paragraph continuation.
The user subsequently passed cancellation, reorder, peer-view and reopen checks.
Scoped Mac image acceptance is complete. The integration failures recorded at
that checkpoint were later resolved as described above.

## Previous checkpoint — inline tasks in the editor

On `work/block-editor-inline-tasks` (from build 91), `/task` inserts an
inline task and focuses its title. Enter after text inserts a separate task.
Enter on an empty title and Backspace at the start return to a paragraph.
Shift+Enter leaves the title unchanged. The conversion icon opens the same
task as a page. Its title becomes an open-page action and its checkbox stays
independent of navigation.

The note and its inline task titles use the same ordered view history. Undo and
Redo include placement, archived-task restoration, completion, and page
conversion when Core can safely reverse it. Task titles remain in their own
editor contexts and retain the standard save and recovery path.

The user reported the scoped macOS [inline task acceptance](rebuild/inline-task-placement.md#macos-acceptance)
complete on 2026-12-16. Images follow that check. Cross-note movement, task collection routing and
broader installed-data qualification remain separate.

## Previous checkpoint — macOS Control+click, build 91

Hovering a body block or directly over its handle position reveals the handle.
It stays visible while the pointer crosses the gutter to the handle. Click it to select only that block, or
use Cmd on Mac and Ctrl on Windows to toggle it in the current selection.
Parent and child handles select independently. Handles live in editor chrome
and use the same selection as marquee and paste. Drag a handle to reorder.

The user confirmed block reorder on macOS in build 88. Build 89 adds a
pointer-following preview of the blocks that will move, including descendants.
The insertion line marks the drop location. The preview uses snippets from the
existing move scope and does not enter the editable document.

Build 91 makes macOS Control+click in editor text place a caret and dismiss
the secondary-click action for that gesture. Ordinary right-click remains
available, and Cmd/Ctrl still toggles blocks on its respective platform.
The user confirmed reorder works on Mac. Build 91 native retest is pending.

Build 90 starts a drag even when the move scope covers the entire body. Its
source-note marker is at the first body block, immediately below the title.
Dropping in the source note keeps order, selection, save state and history
intact. The ghost stays active when the pointer leaves the source pane.
Cross-note drop handling is a separate feature.

Build 88 previews drops with an insertion line and writes one undoable reorder
on release. A parent carries its descendants and a selected group retains its
document order. Indentation and explicit selection membership are preserved.
Drops that would put a child before its parent are refused. If a concurrent
edit conflicts with an order change, the shared rebase guard preserves both
the accepted version and the unsaved work.

The user confirmed build 87 fixed the wrapped caret on Mac. Keep natural
line height and block padding.

Drag inside the starting block to select text. Drag outside it to draw a marquee.
A touched body block joins immediately and drops out when the rectangle leaves it.
Plain drag replaces block selection. The title is excluded from membership.
Escape clears the selection. Cmd on Mac and Ctrl on Windows toggle a body
block on click or all touched blocks on drag, using the original selection
for the entire gesture. Moving off a block restores its original membership.
A plain click in blank note space clears the
selection and releases editor focus. Drag can start in that same blank space,
including the note margins. The note toolbar, tabs and sidebar are outside the
gesture area.

Shift+click places the caret at the clicked text position. Shift+drag keeps
ordinary text-to-marquee behavior. The user confirmed that Cmd+click from
text mode already selects the block.

Marquee uses the same block selection as multiline title paste and Cmd/Ctrl+A.
Delete uses the existing explicit block deletion path. The gesture and rectangle
are local to the mounted editor. Chromium passed with real mouse input. Mac
acceptance is pending. Block handles and group reorder follow separately.

Build 78 fills the last body paragraph on multiline title paste when it is empty,
including on a new note. Code and real client checks passed in build 78.

## Working agreement

**Mandatory AI rule for EVERY change:** apply the completion review in [AGENTS](AGENTS.md).
Remove superseded code, check duplicate behavior/owners and package/platform boundaries,
verify the one UI/CLI/MCP Core/persistence path and record relevant real peer-client
checks. Report automated versus native/manual evidence accurately. This is a standing
completion requirement, not an optional review or a one-time cleanup.

Discuss and agree UX before implementing each stage from stage3 onward. Ask ONE
question at a time and record answers. Latest explicit corrections supersede older
proposals. Do not ask the user to repeat the decisions in the UX document.

The UX document covers titles, title paste/feedback, slash commands, H1–H6, free list
indentation and keyboard behavior, hierarchical drag versus flat block selection,
marquee/additive selection, explicit-only deletion, inline tasks/page conversion,
single-file Image picker, table presets and deferred embeds. Important distinctions:

- Tab/Shift+Tab and parent dragging carry descendants; selection does not auto-select
  them, and Delete removes children only when explicitly selected.
- Marquee needs no Shift; crossing the starting block changes text selection into
  block selection. Cmd/Ctrl+drag toggles blocks against the prior selection.
- Multiline title paste reuses a trailing empty paragraph or appends new blocks.
  It scrolls to and selects the pasted blocks with no text caret.
- Task titles edit inline until icon-driven page conversion; after conversion,
  title clicks open the task page and checkbox clicks still toggle completion.
- Images use an immediate ONE-file picker. Embed is deferred, including YouTube.
- Table presets2×2/3×3/4×4 live inside the slash menu. Existing
  [table interactions](table-interaction-contract.md) remain authoritative.

## Historical application baseline and observations

The navigation baseline through build 57 includes stable surfaces, scoped UI lifecycle,
default duplicate-split restriction with an enabling option, and shared-owner native
windows. Its114 Linux tests, strict Core/runtime TS and42-source boundary checks
passed. These do not cover unimplemented stage3 UX.

User56 observation: “the flickering has stopped”. User57 observation: “it works”
after the requested split-disabled/new-window check. Preserve these scoped manual
passes. No raw compile log, all-window quit/refusal, protected-child recovery, IME
or installed-data/shipping qualification is inferred. Do not replay old manual or
host profiling suites for bookkeeping.58/59 are DOCUMENTATION ONLY; no rebuild needed.

Use synthetic Spaces until installed format/security/durability/identity/scale and
release gates close. Windows/browser composition and finished session-restoration
UX remain pending. No existing-user/data migration project is required.

## Worktrees and ownership

- Work in the user's authorized Structured task checkout, as recorded by the
  temporary ledger. Clutter Markdown remains the separate existing application.
- No automatic commit or push. When a patch handoff is needed outside a shared
  writable checkout, deliver source-only incremental patches with literal-path
  staging manifests. Do not stage broad generated/private directories.
- One Core/SpaceService and command catalogue; UI/CLI/MCP are peers. React owns
  surrounding components; PM owns editable DOM. Rust is a window/OS mechanism,
  not another semantic owner. No separate title/task persistence pipeline.
- No courtesy retention of old CM6/full-or-compact Markdown/vault architecture.
  The architecture selection is closed; do not restart host comparison research.

Read [working rules](AGENTS.md), [architecture](../architecture.md),
[development](../development.md), [product contracts](product-contracts.md),
[task behavior](product-behaviour.md) and [native progress](NATIVE-TEST-PROGRESS.md)
for their scopes. The current checkpoint and final UX record override historical
next-step instructions; historical qualification limits remain in force.

## Roadmap and housekeeping included69

User added deferred AI active-app/current-note/selection integration to roadmap;
see rebuild/README.md. Do not implement that in formatting. Targeted .gitignore
restores exclusions for retired generated schemas/r07 output and worker local secrets/
emulator state after user reported them untracked. No Mac files deleted or read;
.dev.vars stays local. 69 delivers the formatting implementation; native check is next.
