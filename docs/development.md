# Development

Run development commands from the user-authorized Structured task checkout.
For active work, reconcile the root `WORK_IN_PROGRESS.md` with the current Git
branch and worktree. The separate Clutter Markdown checkout runs the existing
application.

Install with `npm ci --ignore-scripts`. Root lock contains only the five new
workspaces and their exact reachable dependencies. No CM6/Lezer/Markdown parser,
legacy Tauri frontend plugins or old automation stack is required. Do not run a
blanket npm audit fix or install a new dependency graph to hide a missing lock entry.

| Command | Purpose |
| --- | --- |
| npm run desktop | Start the watched desktop session; reuse its test Space on later runs |
| npm run desktop -- --new | Build a new native host and create a fresh watched test Space |
| npm run desktop:build -- --new | Build and launch a fixed bundle for packaged checks |
| npm run desktop:build -- --new --no-launch | Compile/package/signature-verify without launching a window |
| npm run desktop:reopen | Reopen the last fixed bundle and its Space |
| npm run desktop:check | Facts-only platform/bootstrap requirements; no compilation/pass inferred |
| npm test | Core/editor/storage/transport/React integration tests; Node24.22.1 |
| npm run typecheck | Strict Core/runtime TypeScript checks |
| npm run check:boundaries | Package directions, retired source/dependency absence |
| node tools/check-lifecycle.mjs --prepare | Prepare the bounded native quit-refusal check in a fresh empty disposable Space; [checklist/reset](foundation/rebuild/view-lifecycle-review.md#staged-native-quit-refusal-check--2026-12-17) |
| node tools/check-lifecycle.mjs --prepare-recovery | After verified refusal saves, prepare the same session for [hidden-tab protection and controlled restart](foundation/rebuild/view-lifecycle-review.md#staged-hidden-tab-protection-and-controlled-restart--2026-12-17); no rebuild |

Root and runtime-workspace `npm test` use `tools/test.mjs`, which selects the
same pinned runtime as desktop. On macOS it reuses desktop's checksum-verified
archive cache when the current Node version differs; it does not change global
Node. On other platforms, install/run Node24.22.1 explicitly. Test-runner options
are forwarded, for example `npm test -- --test-name-pattern='bundled launcher'`.

For day-to-day frontend work, run `npm run desktop` from a Mac Terminal and keep
that Terminal open. CSS changes update in the existing window. React/JavaScript
changes request application quit through the existing all-window save/protection
guard, then reopen the same window identity and Space automatically. A refused
close keeps the app and watcher running. Ctrl+C or Ctrl+X in that Terminal
requests the same guarded quit. Cmd+Q ends the development session too.
In the watched dev window, press Option+Command+I or choose Inspect Element
from the context menu to open Web Inspector. Builds made before Inspector
support was enabled require one rebuild with `npm run desktop -- --new`.

The watched session has its own `development.json` locator alongside the fixed
bundle's `latest.json` under Git metadata. Its first run builds the native host.
Fresh builds use the development app identifier's profile at
`~/Library/Application Support/com.clutter.structured.desktop.dev/profile/`.
The profile contains `clutter.sqlite` and media. An empty profile shows the
ported welcome screen. Enter a Space name to continue. Reopening an existing
locator retains the profile or disposable Space it already points to.
After native host changes, use
`npm run desktop -- --new` to rebuild. Core/runtime source changes also need a
fresh build so the immutable owner bundle matches them. Development uses the
existing owner/API/SQLite path and a loopback esbuild server for frontend assets;
the fixed bundle retains its checked resources and integrity verification.

The shared native window builder uses 1020x920 initial and 600x500 minimum
dimensions. macOS uses a decorated Overlay titlebar with hidden title and
Tauri's traffic-light position x16/y32. The Page frame has an 8px gutter at the
top, right, and bottom, matching main.
The Page topbar sits above the document content and uses main’s medium
control height and 8px padding. Tauri's built-in window drag regions supply
dragging and native double-click behavior. Over the Page, the topbar uses
Tauri's subtree drag region so the breadcrumb button can receive clicks.
Only its two window gesture permissions are granted to the exact loopback
frontend and our window labels. System theme selection happens before the
existing startup reveal.
Other platforms retain standard window chrome.
No whole-window transparency, private AppKit styling or custom alignment is used.

A stationary click on an overlay's drag strip dismisses it immediately, through
the same path as an ordinary backdrop click. The first click of a double-click
also dismisses the overlay. Native dragging and double-click behavior remain
Tauri-owned; the overlay leaves press/release events alone and excludes moved
window gestures from click dismissal.

For the native shell check, close the previous development session normally and
rebuild with `npm run desktop -- --new` when native source has changed. Confirm traffic lights,
drag/double-click in the empty header, minimum resize, fullscreen enter/exit,
Light/Dark changes and editor interaction below the header. Check a child window
when the replacement UI exposes that action. Automated DOM/build checks do not
qualify native geometry or gestures.

The native runner bootstraps checksum-pinned Node24.22.1, requires the previously
verified existing Rust1.90.0/Xcode environment, copies exact checked-in native
manifests/locks, uses npm ci and locked Cargo acquisition then locked/offline compile.
Its generated projects, runtime, bundles and locator live under Git metadata
clutter-structured53; nothing under node_modules/build outputs is source evidence.
No old experiment project/report/cache is required. Native dependency root crate names
remain the exact exported locked identity; this is one host, not a second app.
The approved macOS termination adapter directly pins objc2 0.6.5 and objc2-app-kit
0.3.2, already present in that lock. Root references and checked-in provenance
hashes are updated; no registry package version changed. Its delegate proxy uses
public Cocoa APIs and the same all-window guard. Force Quit is outside that check.

For checks that require a fresh disposable Space, use
`npm run desktop -- --new --disposable`. Reopen requires an existing session.
For fixed-bundle checks, compile
source changes with `npm run desktop:build -- --new`; reopen reuses that bundle.

The profile workspace lists saved notes and shows the active Space name.
The Create menu writes a new note through Core. Disposable development
sessions retain the sample sidebar. Profile startup reveals the shell before
preparing a restored editor. Save and recovery controls used in earlier
capability checks are retained in test fixtures. See the current
checkpoint before reproducing a historical UI checklist.

The shared CLI and MCP catalogue includes profile-scoped `space.list` and
`space.create`. Use a running local-profile session. Send `{"apiVersion":1,"method":"space.list"}`
to list Spaces. To create a Space, send
`{"apiVersion":1,"method":"space.create","operationId":"cli-test-space","name":"CLI Test Space"}`.
Repeating the same operation ID and name from the same integration returns
the original Space. The sidebar's Space menu refreshes through `space.list`
and keeps the current Space selected. Switching Spaces is a separate capability.

## Capability and verification records

Use the [current checkpoint](foundation/START-HERE.md) for implemented
features and pending native checks. The [implementation records](foundation/rebuild/README.md)
link to scoped editor, client and lifecycle reports. Their historical patch
and test results apply to the recorded builds.

## Launcher entry regression — 2026-12-16

Sixteen local-owner integration failures shared one startup defect: the bundled
launcher compared `fileURLToPath(import.meta.url)` with `process.argv[1]` as raw
strings to decide whether to run main. Node resolves module URLs through path
aliases while argv retains the invoked path (`/tmp` versus `/private/tmp`, and
similarly `/var` on macOS). The false comparison skipped main and exited zero
with no output. No owner started, so later HTTP/UI requests failed with connection
refusal or remained Connecting. A representative baseline failure had established
that the defect predated this task; it did not establish that failures were harmless.

The launcher now uses the pinned runtime's `import.meta.main`. This changes only
entry detection; private session canonicalization, runtime identity, authentication
and bundle-integrity checks remain enforced. The regression in
`foundation-desktop.test.mjs` launches the actual bundled entry through a directory
alias, checks it reaches the same real owner, and verifies importing it stays inert.
It failed with empty output before the correction and passes afterward.

Verification on the task worktree: the affected integration file passed **22/22**,
including all 16 previously failing cases. The complete pinned-runtime suite and
standard `npm test` each passed **254/254**, without force-exit, exclusions or skips.
The runtime-workspace command also passed the alias regression with an explicit
name filter. Global Node was24.11.0; the standard test command selected24.22.1.
Strict TypeScript, 68-file package boundaries and diff checks passed. A native
build containing the launcher correction compiled, was ad-hoc signed, passed
signature verification and reported `native-window-launched-not-qualified`.
These results describe the launcher correction at that checkpoint. They do not
establish additional native editor acceptance or release qualification.
