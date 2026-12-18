# Work in progress — backend storage and Space workflows

Temporary branch ledger. Follow [AGENTS.md](AGENTS.md) and the
[handover lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).

## Objective and checkpoint

- Original objective is to plan and implement persistent storage, rebuildable
  cache, persistent UI state, multiple Spaces and CRUD. The current phase is
  defining Space switching and routing. The editor mounts after workspace
  startup.
- Branch is `work/structured-ui-shell`. The starting baseline, last reviewed
  Git HEAD, and published checkpoint are all
  `8a786051f9fd59d7bfed46e68156393f0f3d4427`. The shared storage, welcome,
  Inspector fix and Space command changes are in the local worktree,
  including new files. The published checkpoint precedes those changes.
- The Space workflow scope includes creation, listing, switching, settings
  and lifecycle operations through the shared Core. Cloud sync, standalone
  installed launch and permanent deletion policy remain later work.
- [Native verification record](docs/foundation/NATIVE-TEST-PROGRESS.md) retains
  outstanding checks for the earlier UI work. The
  [Stage 3 plan](docs/foundation/rebuild/stage3-implementation-plan.md)
  tracks the remaining editor and workspace work.

## Decisions and open questions

- The user approved one app-managed content database per local profile,
  stable Space IDs and name-only Space creation. Markdown main supplied the
  welcome components at `06007769a6b6ce950bf464fcd2807b384b9ec8a2`.
  [Storage and welcome record](docs/foundation/rebuild/space-storage-research.md)
- The user approved shared `space.create`, `space.list` and a live Space menu.
  The follow-on direction is parity for Space and note operations through
  the UI, CLI and MCP. Headless content commands target an explicit Space ID.
  A command that switches the visible workspace should target a window explicitly.
- Per-window Space selection is proposed and matches Markdown main.
  Confirm window scope before implementing switching. Rename and avatar
  settings, archive and removal behaviour, the last-Space case, and
  cross-Space transfer of links, tasks, history and media still need decisions
  or implementation as appropriate.
- Keep the cache rebuildable and UI state device-local. Installed
  profile identity and startup, one-Space export and restore, and provider
  sync still need qualification. [Product contracts](docs/foundation/product-contracts.md)
  · [Sync contract](docs/foundation/sync-and-portability.md)
  · [Client interface research](docs/foundation/rebuild/cli-mcp-interface-research.md)

## Existing owners and current limits

- [Core ProfileSpaces](packages/core/src/profile-spaces.ts) owns creation and
  list admission. [SqliteProfile](packages/desktop-runtime/src/sqlite-store.ts)
  owns atomic Space creation and receipts, scoped content storage, and the
  saved startup Space. Schema 5 upgrades schema 4 without changing the Space
  it would have reopened. Media bytes live beside the database.
- [Desktop owner](packages/desktop-runtime/src/host/owner.mjs) shares Core
  with the UI, CLI and MCP. It currently attaches one active Space and binds
  page commands and media ingress to it. The
  [Space menu](packages/ui/src/features/sidebar/SidebarSpaceMenu.jsx) refreshes
  from the profile list and marks the active Space. Other rows are disabled.
- [WindowWorkspace](packages/ui/src/window-workspace.mjs) coordinates tabs and
  pending saves. The [desktop entry](apps/desktop/web/main.mjs) uses
  [WindowStateStore](packages/desktop-runtime/src/host/view-state.mjs) with
  the current window ID. Switching needs state scoped by Space and window.
- Profile startup displays the shell before preparing a restored editor.
  The post-load reveal waits at most 500 ms. Tauri's Web Inspector is enabled
  for watched development builds. [Development commands](docs/development.md)

## Impact review for the proposed switching slice

| Boundary | Owner and contract | Preserve or verify |
| --- | --- | --- |
| Pending writes and recovery | WindowWorkspace close workflow and Core recovery. [P-06/P-07](docs/foundation/product-contracts.md) | Switch after safe save or protection. Refusals retain the source window and pending edits. Check reopen and hidden-tab recovery. |
| Space routing | Desktop owner selects the target Core service. [P-16/P-36](docs/foundation/product-contracts.md) | Explicit CLI and MCP requests can address the intended Space. Exercise wrong-Space access, in-flight writes and Space-specific history/media. |
| Window selection and restore | WindowWorkspace, Space menu and window-state store. [P-40/P-42](docs/foundation/product-contracts.md) | Route a switch to its intended window, restore that Space's tabs and panes, and show the shell before mounting the editor. Confirm other-window behaviour before implementing. |
| Profiles and settings | Profile storage and the shared Space menu. [Storage contract](docs/foundation/rebuild/space-storage-research.md) | Spaces keep stable IDs. Preserve existing records and the startup selection on reopen, including after creating a new Space or retrying a creation. |

## Verification and acceptance

- Latest development evidence is from the local worktree based on the HEAD
  above, on macOS ARM64 with pinned Node 24.22.1 and SQLite 3.53.4.
  `npm test` passed 282 tests with zero failures or skips.
  `npm run typecheck`, `npm run check:boundaries` and `git diff --check` passed.
  The suite covers bundled CLI/MCP Space creation and replay, menu refresh,
  workspace reopen, schema 4 upgrade, and pending-close refusal.
- The live dev CLI created one test Space and MCP returned the same receipt
  on exact retry. WebKit connected to the dev owner showed the new Space in
  the open menu and kept the previous Space selected. The native build
  opened the saved workspace after the spinner fix. A disposable native
  window accepted Tauri's Inspector toggle. Physical shortcut and Inspector
  presentation still need an observation.
- Five isolated WebKit runs measured Create-to-workspace at 92–99 ms
  (median 93 ms). The create request took 12–15 ms. Earlier SQLite fixtures
  verified scoped pagination over 100,000 generated pages and an indexed
  historical lookup over 10,000 revisions. Production startup and write cost
  at realistic scale remain unmeasured.
- Final acceptance is pending. Current results are development evidence.
  Native switching, full cross-Space routing, installed distribution, asset-
  inclusive restore and provider sync remain unverified. Final verification
  belongs to the exact clean merge candidate after transferring permanent
  evidence and removing this ledger in an authorized commit.

## Next action

Confirm whether choosing a Space changes only the target window, as in
Markdown main. After approval, wire a guarded switch from the current Space
to the CLI-created Space and back, with saved tabs and pending writes covered.
Follow switching with in-app New Space, Space Settings and lifecycle rules,
then cross-Space content transfer and portability.
