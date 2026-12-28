# Floating sidebar architecture review — 27 December 2026

## Objective and Git

Audit the entire floating-sidebar change against root AGENTS.md, docs/architecture.md and docs/foundation/AGENTS.md. Correct pinning, align genuine macOS traffic lights to sidebar controls and animate them with the panel.

Branch: work/floating-sidebar. Starting, reviewed remote and published checkpoint: efaf9825c80845b55ee33ddc9e8ad8d419a9b4af. Fresh clone initially clean. User authorised merging into work/structured-ui-shell and pushing on 27 December 2026. Review changes are being committed before integration. Branch remains 20 commits behind work/structured-ui-shell at the initial comparison; unrelated work was not merged. Earlier ledger content concerns task movement, not floating-sidebar delivery; preserve it at https://github.com/vigram-sivakumar/Clutter/blob/efaf9825c80845b55ee33ddc9e8ad8d419a9b4af/WORK_IN_PROGRESS.md.

## Approved behaviour and implementation decisions

User requires visible floating panel to become pinned in place and native traffic lights to slide with it. Window-tab hover is 8px. Existing sidebar hover 20px and float inset 5px are retained; not a new product choice. Use existing shared 320ms layout motion/curve instead of branch-specific 240ms curve. Keep genuine native controls and their hierarchy; native hover/tiling remains an acceptance requirement, not an established result.

## Audit, owners and retirement

| Boundary | Finding and implemented change |
| --- | --- |
| Workspace.css | Positioning changed absolute -> static on pin, causing disappearance/reveal. One absolute panel layer now survives pinned/floating/hidden; existing flex spacer alone makes room. Shared motion tokens replace duplicate private motion values. Reduced motion includes page margin. |
| Sidebar reveal | Existing feature-local hook remains temporary; WindowWorkspace still saves only width/visibility. Mouse focus no longer holds the panel indefinitely. Native-header pointerout preserves reveal; real exit hides. Existing resize/overlay/drag/keyboard holds retained. |
| Toggle composition/focus | Original branch removed the accessible collapsed toggle. Restore external keyboard/touch entry, retain in-panel pin control, hand focus to external entry after collapse. Wire the same control into preview and live sidebars. |
| Native alignment/animation | Retire setHidden. Desktop composition observes declared panel geometry/state and sends one target per change through existing nonce/window-scoped bootstrap. Rust uses public NSWindow standard buttons, NSView conversion and NSAnimationContext. Derive vertical centre from actual controls, keep native spacing, reuse CSS motion, respect reduced motion. No reparenting, custom buttons, class mutation, global cursor polling or JS frame-by-frame IPC. Resize/focus/scale events request reassertion; fullscreen stays system-owned. |
| Platform boundary | Remove native global call from shared React. Desktop web and Rust own bridge/mechanisms. Boundary checker now refuses native bridge globals in shared UI. |
| Collection drag | Retire redundant collapsed/floating-state exclusion; existing hidden/inert ownership determines whether sidebar is an available target. Same Core move/drop path remains. |
| Resize/layout | Keep existing pointer capture and width owner; measure actual panel rather than zero-width collapsed spacer. Existing float resize affordance retained. |
| Window tabs | Keep mutual exclusion beneath float and existing topbar/focus/overlay owner. Change trigger to approved 8px. |
| Theme | Restore original theme values; branch's stronger global shadows were unrelated to floating-sidebar scope. Do not delete tokens/theme files. |
| Build and dependencies | Native adapter is included by desktop web entry and asserted in emitted-app graph. Direct objc2-foundation 0.3.2 geometry dependency reuses existing locked package; only root dependency edge/hashes amended. No new crate version or JS dependency. |
| Core/editor/storage/peers | No semantic, document, history, schema, permission or persistence change. UI/CLI/MCP remain on existing Core. No separate native/sidebar data owner. |

Read source and live callers for Sidebar, WorkspaceSidebar, SidebarToggle, SidebarResizeHandle, Button, overlay interactions, useTabStripReveal and app/workspace/desktop composition. Reviewed all 13 original changed files and resulting diff. No architecture ownership change proposed. Existing architecture/Stage3/start-here documents updated at their own authority; no second specification.

## Verification and limits

Environment: Node v24.24.0/Linux, locked npm ci --ignore-scripts, no package-lock change.

- npm run typecheck: passed.
- npm run check:boundaries: passed (466 sources); new native-global rule included in final rerun.
- npm run lint:hooks: passed; final rerun after focus handoff passed.
- npm run storybook:build: passed, including revised production sidebar/hook fixture.
- node --test packages/desktop-runtime/test/window-host.test.mjs packages/desktop-runtime/test/native-locks.test.mjs: 16/16 passed; scoped bridge validation, lifecycle, geometry, motion, reduced motion, resize and disposal.
- node --test --test-name-pattern='auto-hide tabs|floating sidebar' packages/desktop-runtime/test/ui-components.test.mjs: 2/2 passed.
- Final focused node run across those UI and host files for 'native traffic-light|desktop chrome|floating sidebar|auto-hide tabs': 4/4 passed after native refresh integration.
- Emitted-app graph and bootstrap origin checks: 2/2 passed; rerun after final host refresh change passed.
- Regression: new native-header pointerout check fails against original efaf982 hook (false instead of true on entering native buttons), passes against correction. Original file restored afterward.
- Native lock test initially failed on hardcoded old hash after deliberate root dependency-edge change. Updated exact expected checksum; integrity/corruption tests pass. Tab test initially dispatched before newly enabled effect listeners; explicitly awaited effect settlement; passes.
- Full UI-components/host/native-lock run was interrupted after stalling in the pre-existing Move-picker test; no full-suite pass claimed and cause not established.
- Browser frame-by-frame light/dark pin regressions added; execution BLOCKED: /usr/bin/chromium targets missing binary. Playwright download also refused HTTP403. No browser-frame, axe or pixel acceptance claim.
- Pinned objc2 0.6.5 source checked for Bool/MessageReceiver/selector APIs: anonymous timing-function selector uses the public MessageReceiver API rather than unsupported msg_send! syntax.
- Final collection-drag/tab/sidebar focused UI run: 3/3 passed.
- Native Rust compilation BLOCKED: rustc/cargo and macOS SDK/runtime unavailable. Native alignment, tracking/green-button tiling, interruption, resize/scale/fullscreen and final native compile remain OPEN. Source does not prove why the original creation inset was reset on the user's Mac.
- git diff --check and host JS syntax checks passed; patch application, byte equivalence of all 26 files, already-applied handling and refusal on main passed in an isolated clone.

## Remaining and next action

Final boundary/hook/build-graph results passed. Source-only patch against exact efaf982 on work/floating-sidebar is prepared; isolated application, file equivalence, already-applied handling and main refusal passed. Next obtain scoped macOS build/visual evidence before declaring native implementation verified. User explicitly authorised this branch integration with the recorded verification limitations. Native acceptance remains pending. This is implemented/source-reviewed work with explicit verification blockers, not completed native qualification.

## Authorised integration

Target freshly fetched at 5c11cab8 (global template-task exclusion handoff). Preserve all target task/navigation/menu work. Commit reviewed floating changes, merge onto this target, resolve conflicts by retaining both capabilities, run affected checks and push without force. This is an integration into work/structured-ui-shell, not main; its active task ledger remains authoritative and must survive.
