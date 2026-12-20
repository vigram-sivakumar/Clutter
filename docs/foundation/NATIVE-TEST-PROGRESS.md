# Verification and open checks

This record summarizes scoped results carried forward from the implementation
reports and user observations. A historical test count applies to the source
tested at that time. The branch ledger records later worktree checks.

## Automated checks

The 2026-12-20 Note menu icon follow-up (baseline1277dc4) passed 42 targeted
cases on Linux/Node24.24.0:34 menu/component/navigation/surface,2 real Core/
SQLite/CLI/named MCP and icon media/reopen,5 emitted application regressions,
and1 emitted shared dependency graph check. Typecheck, boundaries397 and
whitespace passed. The new emitted regression failed before wiring because
Change icon was disabled, then passed for tree/Favorites/page menus, inactive
clicked note identity without navigation, emoji/link/upload/remove, peer refresh,
conflict, exact lost-reply/close retry, preview cleanup and unchanged document.
Native picker geometry, focus and gestures remain pending, as do full installed
checks on pinned Node24.22.1. No Core/storage changes or new native pass implied.


The 2026-12-20 Note placement/lifecycle candidate, based on Structured a25b01cc9,
passed 271 affected tests and six emitted-product tests on Linux/Node24.24.0.
Typecheck, package boundaries (396 sources), whitespace and entry syntax checks
passed. The affected runtime/page-list/editor/editor-boundaries/surfaces/
navigation/resource-menu/ui-components/window-host suite exercises Core/SQLite,
real CLI/MCP adapters, schema20 history migration, current ownership and original
history, tasks/media/protection, ordering, purge and window-settlement mechanisms.
The emitted selection covers startup/CSS/Favorites/empty-pane/page-layout plus
actual folder-row Note creation, dirty two-window save refusal and retention,
Trash read mode/banner/Restore, inherited Restore folder, confirmation Cancel/
purge, same/cross-Space Move, navigation fallback and exact lost-reply retries.
Only transport is injected in these emitted tests; the installed owner and
native UI are not qualified by that fixture. `npm test` refuses setup because
this environment lacks the pinned Node24.22.1. Its pin was preserved. Native
focus/paint/IME/gestures and installed UI/CLI/MCP coordination remain pending.
Inbox/Trash collections, Daily Notes fallback and retained-version UI remain
deferred; these passes do not imply their implementation or a main merge.


The resource-menu profile work passed 274 tests, including the packaged
React app, shared Core/SQLite persistence, and actual CLI/MCP clients. The
dependency check covered 294 source files. Native layout, gestures, caret
paint, and IME require target-runtime observation.

Earlier machine-readable reports remain under [evidence](evidence/), including
the initial product, navigation, view lifecycle, insertion, formatting, and
selection runs. Keep each result attached to its source scope.

The 2026-12-17 drag-strip dismissal correction passed 33 packaged desktop and
resource-menu checks, including actual CLI/MCP persistence. The regression
failed before removal of the 350 ms double-click timer and passed afterward.
It verifies immediate stationary-click dismissal, drag exclusion and unchanged
press/release routing. Core/runtime types and the 294-source boundary audit pass.
Native WebKit drag and double-click behavior still need scoped observation.

The page and cover parity work passed all 279 Structured tests on its
reviewed source tree. The bundled checks cover attribution, top-cover pane
placement, failure and retry, and cancelling a crop. TypeScript, dependency
boundaries, and diff checks passed. Five locked macOS Rust tests passed,
including the cover download scope. Disposable macOS WebKit fixtures
verified credit truncation and insets, side collapse with fixed image width,
top-cover scrolling, and PNG export. The complete download flow in the
packaged desktop app remains open.

## Recorded native observations

| Capability | Recorded observation | Scope and source |
| --- | --- | --- |
| Navigation and windows | User confirmed reduced flicker and the split-policy/new-window check | Preserve the build 56/57 observations at that scope |
| Real CLI/MCP acceptance | Passed read/write, stale conflicts, UI save, and window reopen | [Client acceptance](rebuild/client-acceptance-68.md#actual-mac-result--pass17-november2026), owner restart was outside that check |
| Formatting | User confirmed controls, Undo/Redo, save and window reopen | [Toolbar focus](rebuild/toolbar-focus-70.md) |
| Empty-body caret | Build 75 retest passed | [Caret record](rebuild/inactive-caret-74.md), following failed earlier attempts |
| Inline tasks | Scoped macOS acceptance passed on 2026-12-16 | [Inline tasks](rebuild/inline-task-placement.md#macos-acceptance) |
| Images | User passed rendering, deletion/history, continuation, cancellation, reorder, peer view and reopen | [Image insertion](rebuild/image-insertion.md) |
| Tables | User passed the scoped presets/navigation/history/peer/reopen check, modifier-click correction, and library cell selection/clearing | [Tables](rebuild/table-insertion.md) |
| Close and recovery | Passed bounded refusal/resume/save and hidden-child protection/controlled-owner-restart/recovery | [Lifecycle report](rebuild/view-lifecycle-review.md) |
| macOS quit adapter | User reported all six steps successful on 2026-12-17 | [Termination adapter](rebuild/view-lifecycle-review.md#remaining-quit-entry-points-and-in-flight-evidence--2026-12-17) |
| Block reorder | User confirmed reorder works in the recorded build 88/91 continuation | [Editor decisions](rebuild/stage3-ux.md#7-block-handles-and-dragging) |

## Open or deferred

- Native shell, sidebar, calendar, menu geometry, focus and drag presentation
  still need scoped observations for the replacement UI.
- The watched Terminal shutdown/restart workflow has automated checks. Its
  native Terminal observation remains pending.
- Quit during an in-flight operation remains a separate native timing check.
- Broader marquee, modifier-click, selection and IME acceptance remains at its
  recorded scope. The build 91 text Control+click retest is pending.
- C01 paragraph indentation has a source correction; its explicit visual
  observation remains [open](component-followups.md).
- Table selection dots are deferred. Ordinary drag behavior is separate from
  the accepted library cell selection tests.
- Installed storage format, physical identity, security, crash/power-loss
  durability, scale, Windows/browser and distribution remain unqualified.

Host comparison is closed. Earlier observations of multiple hosts did not
establish a latency or performance ranking.
