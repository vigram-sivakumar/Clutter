# Work in progress — backend storage and Space workflows

Temporary branch ledger. Follow [AGENTS.md](AGENTS.md) and the
[handover lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).

## Objective and checkpoint

- Original objective is to plan and implement persistent storage, rebuildable
  cache, persistent UI state, multiple Spaces and CRUD. The editor mounts after
  workspace startup. Permanent Space deletion and its agreed window lifecycle
  and installed CLI/MCP Space commands are implemented at the scopes below.
  The ID row and main toast are implemented and verified below. The user now
  authorizes immutable Space creation timestamps, accessible through Core,
  CLI and MCP but hidden in UI, then committing and pushing this branch's work.
  Folder implementation remains outside this slice. Preserve unrelated work.
- Branch is `work/structured-ui-shell`. The starting baseline is
  `8a786051f9fd59d7bfed46e68156393f0f3d4427`. The last reviewed Git HEAD and
  published checkpoint are `3d8d58a784b170162352f46ed0ea520f68bdcebb`, which
  contains shared storage, welcome, the Inspector fix and Space creation/listing.
  Space switching and explicit command routing are implemented in the local
  worktree and verified at the development scope below. The in-app dialog is
  implemented and verified at the development scope in that same worktree.
  The Spaces-only Settings dialog and Space menu correction are local worktree
  changes on the same branch.
- The Space workflow scope includes creation, listing, switching, settings
  and lifecycle operations through the shared Core. Cloud sync, standalone
  installed launch remain later work. Permanent deletion is implemented locally.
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
- Proceed with per-window Space selection for this slice, following Markdown main.
  Keep Space selection and the window’s tabs separate from the content database.
  Rename, avatar settings and permanent deletion are implemented locally.
  Permanent deletion supersedes the earlier retained-removal prototype, with
  the agreed window lifecycle recorded below. Archive and
  cross-Space transfer of links, tasks, history and media remain later work.
- Keep the cache rebuildable and UI state device-local. Installed
  profile identity and startup, one-Space export and restore, and provider
  sync still need qualification. [Product contracts](docs/foundation/product-contracts.md)
  · [Sync contract](docs/foundation/sync-and-portability.md)
  · [Client interface research](docs/foundation/rebuild/cli-mcp-interface-research.md)

- The user requested direct, in-app New Space using the actual components and
  interactions from Markdown main at `06007769a`. Main uses SpaceDetails in
  both entry points. Port its in-app heading, round Close button, strong
  scrim, focus and inline feedback through the existing Dialog and form.
  Preserve the accepted Structured name-only flow. In-app confirmation runs
  `space.create` and the guarded switch in the originating window.
- Avatar parity follows Markdown main’s SpaceDetails initial, trigger and
  SpaceAvatar renderer. Both variants previously used a static initial.
  Use Structured’s existing IconPicker and thumbnail path for a local dialog
  preview. Keep the field empty before a name is entered, as in main.
  Space creation, its request shape and persistence stay name-only.

## Space avatar persistence slice

- The user approved Space avatar persistence and requested reuse of the page
  IconPicker. Creation accepts an optional avatar in both dialogs. Existing
  Spaces can change or clear it from Settings. Space names and navigation
  keep their existing owners.
- Profile Core validates and exposes avatar commands through the existing
  catalogue. SQLite stores avatar references and replay receipts. Uploaded
  image bytes use the existing immutable media store. Supported remote
  image references use the same Unsplash image hosts as the desktop renderer.
- Verify schema upgrades, retries after an image or response failure, scoped
  reads, two windows observing edits, and shared CLI/MCP replies.

## Overlay scroll follow-up

- Main at `06007769a` locks document-level overflow on `html` and
  `body` and disables viewport overscroll. Structured only set the body
  margin. The existing overlay handles pointer routing and focus, while the
  browser still owns wheel scrolling and overscroll.
- Adopt the root rules and contain scrolling inside the existing Unsplash
  grid. Menus and the emoji grid already contain their scroll. Preserve editor
  panes, sidebar, picker scrolling and keyboard dismissal.
- A bundled WebKit check forced document overflow under the real New Space
  backdrop. A wheel gesture moved the old document 310 px. With the viewport
  fix the document and window frame stayed at zero. The emoji grid and note
  pane still scrolled, and Escape dismissed the picker independently. The
  bundled check used synthetic notes and wheel input. The running dev app
  serves the updated stylesheet. Physical trackpad elasticity was not directly
  observed.

## Spaces-only Settings

- Port the Settings frame, sidebar, page, section, group and small Current pill
  from Markdown main at `06007769a`. Reuse the shared Dialog, Entry,
  SidebarSection, SpaceAvatar, SettingsEntry and IconPicker. Only Spaces appear
  in the sidebar. This initial slice showed the read-only name and avatar.
  The subsequent lifecycle slice adds rename and removal. Location stays omitted.
- Start on the current window’s Space. Choosing a Space opens its settings without
  switching the workspace. Use the existing update and avatar-read callbacks.
  Follow main’s avatar interaction and save when the picker makes a choice.
- The shared Menu, MenuItem and MenuGroupTitle rules match main for colors. The
  Space rows in main have the `space-menu__current` class and use Entry foreground;
  Structured used the action foreground for these rows. Port the Space row class
  and footer styling while retaining catalog-owned New space and Settings.
- [SidebarSpaceMenu](packages/ui/src/features/sidebar/SidebarSpaceMenu.jsx)
  opens [SettingsDialog](packages/ui/src/features/settings/SettingsDialog.tsx).
  [Settings](packages/ui/src/features/settings/Settings.tsx) owns local page
  selection and [SpacePage](packages/ui/src/features/settings/space-page/SpacePage.tsx)
  uses the existing desktop avatar callbacks. The create dialog now owns only
  first-run and in-app creation. Both forms reuse the existing image validation
  and conversion in the shared SpaceAvatar component folder.
- The bundled Space workflow regression passed, covering the only sidebar
  section, the current badge, browsing a different Space, avatar removal and
  persistence, and CLI/MCP agreement on the shared profile. The focused
  `npm test -- --test-name-pattern='in-app Space creation|development owner serves|served editor CSS'`,
  `npm run check:boundaries`, `npm run typecheck`, and `git diff --check` passed.
  Full `npm test` on pinned Node 24.22.1 passed all 284 tests with no failures or
  skips on the local worktree.
- Bundled WebKit verified dark and light menu surfaces and the actual text and
  tick colors against the matching main theme tokens. It verified the 920 × 736px
  Settings surface at a 1020 × 920px viewport, 240px sidebar, narrower layout,
  keyboard navigation, Escape and focus return. An uploaded PNG on an inactive
  Space rendered in Settings and read back through the same scoped Core command.
  The running dev owner serves the updated JS and all Settings and menu styles.
  Visual evidence is from WebKit automation on a disposable profile. The native
  Tauri window has not been manually reviewed for this change.

## Architecture and client parity audit

- Reviewed the local worktree on `work/structured-ui-shell` at base HEAD
  `3d8d58a784b170162352f46ed0ea520f68bdcebb`. Settings, Space workflows,
  avatar persistence and stylesheet changes remain uncommitted. This audit
  verifies the worktree rather than a clean merge candidate.
- UI data mutations enter through CoreClient. The HTTP owner routes profile
  commands to Core ProfileSpaces and content commands to the target SpaceService.
  CLI JSON and MCP reuse CoreClient, the same generated catalogue and the same
  owner endpoint. First-run creation delegates to ProfileSpaces. Space switching
  uses WindowWorkspace save/protection and the window-state endpoint.
- One SQLite profile owns Space rows, scoped content and receipts. Schema 6
  upgrades earlier profile schemas. Uploaded avatars use immutable media and
  scoped reads. WindowStateStore owns selected Space and per-window/per-Space
  navigation. EditorSession retains document history and view contexts.
- UI composition reuses shared controls, the menu catalogue, tokens and App.css.
  Main supplied the Settings presentation. Its path-based identity and legacy
  persistence were adapted to the existing stable Space IDs and Core callbacks.
- Parity is incomplete. Visible-window Space switching has no CLI/MCP command.
  Commands can already address data in any explicit Space. Space update currently
  supports avatar changes. At that audit, rename and removal were pending;
  the subsequent approved lifecycle implementation is recorded below.
  Archive, cross-Space transfer, installed integration credentials and sync
  remain pending capabilities.
- Sample sidebar operations, sample page icon/description/properties, and
  unavailable menu actions remain incremental UI work. They must acquire real
  Core operations before being offered as durable data changes. Sidebar local
  disclosure/sort/active-view state is not part of persisted window navigation.
- Boundary/type/whitespace checks passed. The audit regression run passed 31
  reported tests and failed the avatar workflow because its helper clicked
  during the control's declared saving state. Corrected the helper to wait for
  enabled state as well as saved appearance. This retains the existing save
  barrier and outcome assertions. The affected bundled Space workflow passed
  on rerun with `npm test -- --test-name-pattern='in-app Space creation'`.
  The other selected client, permissions, storage, migration, context and menu
  regressions passed in the audit run. The preceding full Settings worktree
  suite passed 284 tests. Runtime source is unchanged.
  Native Settings presentation remains unobserved.
- Reconciled stale status in this ledger and the existing start-here and interface
  research records. Schema 6, the new Settings surface, and implemented multi-Space
  command routing now match the source. Earlier prototype evidence retains its
  historical scope.

## Space rename and removal implementation

- User requested main’s pencil/name editing and confirmed Remove interaction.
  Port the actual SpacePage and Confirmation presentation. Space identity stays
  stable on rename. Names follow existing Core display-name validation.
- Match main’s data-retaining removal using a removed-Space membership table.
  Keep content, media, receipts, pending journals and per-window navigation.
  The active list excludes removed Spaces. Explicit data commands still target
  the retained Space by ID so open contexts can finish saving and protecting.
  Restore and removed-list discovery provide the command equivalent of readding
  main’s retained folder. Removal is not an access-revocation mechanism.
- After removal, each open window uses its existing save/protection guard before
  opening a remaining Space, or Welcome when none remain. A refused guard keeps
  the source editor available and reports the refusal. Polling reconciles peer
  removals. Rename refreshes metadata without rebuilding the editor.
- Impact and verification
  | Boundary | Owner | Verify |
  | --- | --- | --- |
  | Commands | Core catalogue/ProfileSpaces | strict names, permissions, stable IDs, replay and wrong reuse |
  | Persistence | SqliteProfile schema upgrade | atomic membership and receipts, retained notes/assets, last-Space startup |
  | Clients | shared CLI/MCP adapters | matching outcomes, restore and removal discovery |
  | Window lifecycle | existing desktop entry/WindowWorkspace | save/protection refusal, peers and Welcome |
  | UI | main SpacePage/Confirmation and shared controls | pencil, Enter/blur/Escape, cancellation, errors and CSS |

- Implemented schema 8, strict shared `space.rename`, `space.remove` and
  `space.restore` commands, and optional `space.list.includeRemoved`.
  Restore/discovery make main’s retained-data removal usable with one database.
  Lifecycle requests keep actor-bound, immutable receipts. Older schema
  migrations retain the startup selection and original pending-journal identity.
  Schema 8 also stores the avatar-change response so replay after a rename
  returns the original result. A schema 7 migration backfills earlier receipts.
  The new regression compares canonical JSON across receipt serialization.
- Settings reuses main’s edit button, Enter/blur save, Escape cancel,
  outline-danger action, Dialog and Confirmation TSX/CSS. Name validation uses
  Structured display-name rules. The confirmation describes retained database
  content. The existing avatar controls share the per-page busy state.
- Bundled lifecycle checks passed for UI rename/cancel, peer name refresh,
  confirmed active removal, peer save/protection refusal and recovery, the
  last-Space Welcome flow, retained content and CLI/MCP remove/restore receipts.
  The first run caught a stale original-name fallback in the peer sidebar.
  The sidebar now uses the current model name, and the regression passed.
- Core/store checks passed for schema 6 migration, stable IDs, permission and
  actor checks, exact replay across later rename/restore, retained content,
  empty profile, startup fallback and reopening. Schema 4/5 checks also passed.
- Packaged WebKit passed actual keyboard rename/cancel, removal cancellation,
  active and last-Space removal, creation after the last removal, restore, and
  main’s 320px Confirmation geometry and danger button. The first full suite
  passed 286 tests. After receipt hardening the full suite passed 287 tests
  with zero failures or skips on pinned Node 24.22.1. The final startup-selection
  correction then passed the focused bundled welcome and lifecycle regressions.
- The final startup-selection review found that Welcome must persist this
  window’s selected Space after creating or adopting the available Space.
  Updated the existing workspace setup endpoint and verified that restoring a
  formerly selected Space cannot redirect the new workspace on read/reopen.
  The focused bundled welcome and lifecycle tests passed on that final source.
- Schema migration and restore remain entirely in the existing SQL/Core owners.
  The window coordinator retains save protection and view history. The shared
  menu catalogue and existing editor operations remain the UI entry points.
  Typecheck, boundary and whitespace checks passed. Native pointer interaction
  with the new controls remains unobserved.
- Rebuilt and signed the macOS development app through the existing save guard.
  It reopened the existing profile. All recorded runtime input hashes match the
  final source. The native process is alive, live CLI help exposes rename/remove/
  restore, and a live read-only Space list succeeded. The dev owner serves the
  edit controls and Confirmation CSS. Existing user Spaces were kept throughout
  verification; destructive behavior checks used disposable profiles.
- All changes remain local and uncommitted on `work/structured-ui-shell` at
  base `3d8d58a7`. Updated the existing development and start-here records.
  This is development verification, with native control interaction awaiting
  user observation.

## Permanent Space deletion

- User replaced retained removal with permanent deletion of the Space and all
  its notes/files. Use Delete space throughout and the requested permanent-delete
  copy. Confirmation requires the exact current Space name. Verify only with
  disposable synthetic Spaces.
- Replace soft removal/restore with strict Core `space.delete`, bound to Space ID,
  confirmation name and immutable operation ID. All clients share this path.
  Previously hidden Spaces return to the active list on upgrade, since their
  earlier removal did not authorize permanent deletion.
- Purge scoped notes/tasks, revisions, assets, avatar/history/operation payloads,
  protected drafts, ingress journals and window navigation. Keep shared asset
  bytes required by another Space. Retain minimal deletion and retired-operation
  identifiers so uncertain retries cannot recreate deleted content.
- Use a durable cleanup queue for SQL/filesystem crash recovery. Drain admitted
  requests for the target Space before deletion and deny later writes. A deleted
  Space's open contexts are explicitly disposed, including provisional edits,
  and windows open another Space or Welcome. Ordinary close protection retains
  its existing behavior for all other operations.
- Impact review
  | Boundary | Owner | Verification |
  | --- | --- | --- |
  | Confirmation | shared Dialog/Confirmation/Input | name mismatch, exact match, cancel, keyboard and busy |
  | Semantics | Core catalogue/ProfileSpaces | strict confirmation, permission, replay, no restore |
  | Purge | SqliteProfile and runtime file cleanup | SQL rows, shared assets, journals, restart, no resurrection |
  | Active clients | runtime request lifecycle and editing contexts | in-flight commands, peer edits, late saves, Welcome |

- The user then requested an enabled Delete button with the existing input shake
  on invalid submission and the current name as the placeholder. The shared
  input-rejection-shake animation supplies repeated feedback. An invalid
  attempt focuses the field, sets aria-invalid and sends no deletion command.
- Implemented schema 9, `space.delete`, an exact-name confirmation field,
  full scoped SQL deletion, durable asset/journal/navigation cleanup, and minimal
  tombstones preventing creation replay. Deleted-name payloads are removed
  from lifecycle/creation/avatar receipts. Files referenced by other Spaces
  stay available to their owners. The earlier remove/restore implementations
  and catalogue entries have been removed.
- The runtime holds a target-Space admission barrier and drains its accepted
  work before Core deletion. Cached routes cannot reopen a deleted Space.
  Deleted editing contexts have an explicit disposal method that waits for
  outstanding work, clears pending commands and destroys the replica.
- Targeted Core/store and bundled UI checks passed, including wrong/exact names,
  cancellation, peer drafts, late writes, CLI/MCP replay, last-Space Welcome,
  creation afterward, shared/unshared files, navigation/journal deletion,
  receipt retirement, and interrupted cleanup on reopen.
- The first store assertion compared plain and validated objects with different
  prototypes. Changed that assertion to compare canonical JSON values. The
  deletion behavior and outcome assertions are retained.
- The full suite passed 289 tests with zero failures or skips on pinned Node
  24.22.1. The later enabled-button/placeholder change passed the focused
  bundled permanent-deletion workflow. WebKit verified repeated shake on both
  invalid click and Enter, focus, current-name placeholder, successful exact-name
  deletion, cancellation, active/last-Space deletion and creation afterward.
  It measured the shared Confirmation at 320px with the existing danger style.
- Typecheck, boundaries (352 source files) and whitespace checks passed.
  The signed macOS dev app rebuilt and reopened the existing profile. Its
  runtime source hashes match the final backend, CLI exposes strict space.delete,
  old remove/restore commands are absent, and read-only Space listing succeeds.
  The watched frontend serves the updated confirmation and shared animation.
  No user Space was deleted during verification. All mutation checks used
  disposable profiles. Physical native pointer review remains unobserved.
- Updated the existing development, start-here, storage and interface records.
  Source changes remain local and uncommitted on work/structured-ui-shell,
  based on 3d8d58a7. Earlier retained-removal evidence above is historical and
  superseded by this user-approved permanent-deletion behavior.

## Existing owners and current limits

- [Core ProfileSpaces](packages/core/src/profile-spaces.ts) owns creation and
  list admission. [SqliteProfile](packages/desktop-runtime/src/sqlite-store.ts)
  owns atomic Space creation and receipts, scoped content storage, and the
  saved startup Space. Schema 9 upgrades schemas 4 through 8 while preserving
  content until explicit deletion, immutable receipts and recovery-journal identity. Media bytes live beside the database.
- [Desktop owner](packages/desktop-runtime/src/host/owner.mjs) routes explicit
  content and media commands to the Space-specific Core service. All services
  use the same profile database. It replays each Space’s media journal.
- The existing [Space menu](packages/ui/src/features/sidebar/SidebarSpaceMenu.jsx)
  now selects a Space. The [desktop entry](apps/desktop/web/main.mjs) reuses the
  [WindowWorkspace](packages/ui/src/window-workspace.mjs) close guard before
  publishing the target shell, with visible feedback on refusal. The existing
  React root stays mounted and the editor is prepared after publication.
- [CreateSpaceDialog](packages/ui/src/features/space-creation/CreateSpaceDialog.tsx)
  owns the welcome and in-app variants. Both render the existing SpaceDetails
  form. The Space menu catalog opens the in-app variant and transfers focus
  through the shared Overlay. The desktop entry submits the Core command and
  uses the existing switch path. Form retries preserve the operation ID for
  the same name and the guard holds an in-flight create during close.
- [WindowStateStore](packages/desktop-runtime/src/host/view-state.mjs) persists
  Space selection per window and navigation per window and Space. It retains
  the original Space’s layout keys. The native bridge carries the source Space
  with child-window requests. A watched rebuild for the same profile reuses the
  original root window ID.
- Profile startup displays the shell before preparing a restored editor.
  The post-load reveal waits at most 500 ms. Tauri's Web Inspector is enabled
  for watched development builds. [Development commands](docs/development.md)

## Impact review for Space switching

| Boundary | Owner and contract | Preserve or verify |
| --- | --- | --- |
| Pending writes and recovery | WindowWorkspace close workflow and Core recovery. [P-06/P-07](docs/foundation/product-contracts.md) | Switch after safe save or protection. Refusals retain the source window and pending edits. Check reopen and hidden-tab recovery. |
| Space routing | Desktop owner selects the target Core service. [P-16/P-36](docs/foundation/product-contracts.md) | Explicit CLI and MCP requests can address the intended Space. Exercise wrong-Space access, in-flight writes and Space-specific history/media. |
| Window selection and restore | WindowWorkspace, Space menu and window-state store. [P-40/P-42](docs/foundation/product-contracts.md) | Route a switch to its intended window, restore that Space's tabs and panes, and show the shell before mounting the editor. Verify that the other window keeps its selected Space. |
| Profiles and settings | Profile storage and the shared Space menu. [Storage contract](docs/foundation/rebuild/space-storage-research.md) | Spaces keep stable IDs. Preserve existing records and the startup selection on reopen, including after creating a new Space or retrying a creation. |

## Impact review for in-app New Space

| Boundary | Owner | Success and failure to verify |
| --- | --- | --- |
| Dialog and menu | Shared Dialog/Overlay, Space Details and Space menu catalog | In-app opens directly with heading, focused name and Close. Welcome retains its introduction and Go back. Escape and backdrop keep the draft as in main. Close creates nothing and keyboard dismissal returns to the selector. |
| Avatar presentation | Main SpaceAvatar and SpaceDetails styling with Structured IconPicker | Both variants reveal the 40 px initial on name entry, open the existing picker, preview emoji or image, and restore the initial on removal. Creation sends the name with its existing operation ID. |
| Creation and retry | Existing Core `space.create` and SQLite receipt | Trim names, keep empty-name feedback, block repeated submits while pending, retry the same ID after a lost result or failed switch. CLI and MCP see a single new Space. |
| Navigation and recovery | Existing per-window switch and WindowWorkspace guard | On success open the new Space in the initiating window. On refusal keep the source and explain inline that the Space was created. Other windows retain their selection. |

## Verification and acceptance

- Checkpoint development evidence based on `8a786051f9fd59d7bfed46e68156393f0f3d4427`
  predates the published commit. Pinned Node 24.22.1 and SQLite 3.53.4 on
  macOS ARM64 passed 282 tests and the type, boundary and whitespace checks.
- Switching-candidate evidence from the worktree based on `3d8d58a7` includes
  the bundled browser regression for a refused save/protection, a refused
  selection write, an acknowledged selection with a lost reply, rollback to
  the source, independent windows, reopened panes and CLI/MCP targeting with
  wrong-Space refusal. `npm test` passed all 283 tests with zero failures or
  skips. An initial run caught a synchronous close-guard regression. The
  rerun passed the quit-refusal test with the wait limited to active switches.
  `npm run typecheck`, `npm run check:boundaries` and `git diff --check` passed.
  The final development-runner metadata fallback passed `node --check`.
- The signed macOS development build compiled and launched with the original
  profile and root window ID. The live CLI listed the existing test Space.
  A separate Playwright WebKit profile switched both ways through the real
  menu, retained the other window’s selection and restored selection on reopen.
  Native pointer interaction with the Space menu and child-window creation
  have not been observed.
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
- In-app creation passed the focused bundled regression and the full
  `npm test` suite (283 passed, zero failures or skips) on pinned Node 24.22.1.
  Coverage includes explicit cancellation, empty-name feedback, duplicate
  submission, a committed creation with a lost reply, a cancelled quit while
  creation is in flight, guarded switch refusal and retry, and matching
  CLI/MCP lists. A packaged WebKit smoke check verified
  the first-run and in-app variants, keyboard focus and Enter, focus return,
  the 420px dialog and 20px Close control, and preservation of the name on Escape
  or backdrop click. The running dev window serves the new JS and CSS.
  `npm run typecheck`, `npm run check:boundaries` and `git diff --check` passed.
  Physical pointer and keyboard interaction with the macOS app remain unobserved.
- Avatar UI follow-up verified on the same local worktree. The bundled
  Space-creation regression checks both initials, emoji preview, removal,
  and name-only commands and receipts. Packaged WebKit checked the 40 px
  tile, keyboard opening, emoji, image URL and local upload previews, removal,
  and blob cleanup. Type checking, the architecture boundary check and the
  whitespace check passed. The running development app serves the new assets.
- Avatar persistence uses the shared page IconPicker in both creation variants
  and Space Settings. Profile Core owns `space.create`, `space.update`, and
  `space.avatar.read`. SQLite schema 6 migrates profile schemas 4 and 5,
  retains original creation receipts, and scopes uploaded avatar references
  through the media tables. Clearing the avatar restores the initial.
- The focused bundled suite passed on pinned Node 24.22.1. It covered both
  migration cases, Welcome and in-app creation, lost-result replay, Settings
  avatar edits, CLI/MCP upload and download, wrong-Space refusal and reopening
  the owner. Packaged WebKit verified actual upload on Welcome, emoji in
  New Space, removal in Settings, live CLI image replacement and reload.
  The full suite passed all 284 tests, with zero failures or skips.
  Type checking, architecture boundaries and whitespace checks passed.
  The signed macOS development rebuild reopened the existing profile and
  original window ID. The live CLI listed the existing Spaces and avatar
  commands. Native pointer interaction with the picker remains unobserved.
  The avatar slice is verified locally on the worktree based on `3d8d58a7`.
- Final acceptance is pending. The next parity slice is the CLI/MCP operation
  for selecting a Space in an explicitly targeted visible window. The Spaces-only
  Settings UI, avatar edits, and the following rename/removal slice are
  implemented locally. Installed distribution, archive, asset-inclusive export
  and provider sync remain open. The exact clean merge candidate requires permanent evidence
  transfer and ledger removal in an authorized commit.

- Both New Space forms now use the shared medium dialog preset (320 px)
  after the user replaced the small-size request. WebKit measured both
  forms at 320 px and Welcome at 420 px. The former Space Settings form
  was replaced by the responsive Settings surface recorded above. Creation with
  an emoji or image still passed.

- The user requested context-specific stylesheet names. The UI build
  entry is `packages/ui/src/App.css`, and the editor package exports
  `Editor.css`. The watched and packaged builds still share the app entry
  and emit the same `/style.css` resource used by the desktop host. The
  focused watcher and packaged CSS checks passed (19 tests). The native dev
  window reopened through the save guard and serves the watched stylesheet
  with both UI and editor rules.

- This stylesheet follow-up moves global rules to `design-system/base.css`
  and document presentation to the editor package’s `Editor.css`, with
  ProseMirror’s upstream imports first in that file. `App.css` remains the
  single stylesheet entry. The UI owns window, pane and sidebar layout in
  `Workspace.css`, and the slash menu and formatting toolbar in
  `editor-controls.css`. The before and after bundles each contain the same
  606 CSS rules. Packaged WebKit matched the synthetic workspace screenshot
  pixel for pixel, matched computed note and overlay styles, and verified
  scrolling in the note and picker. The 21 targeted tests, package boundary
  check and whitespace check passed. The running dev app serves the split
  bundle.

- The confirmation-copy follow-up moves “Please type the space name to confirm.”
  into the existing description above the input. The input retains its current
  Space-name placeholder and an accessible Space name label. Shared components,
  typed confirmation and deletion command ownership retain their current paths.
  The running dev app serves the updated description. The package boundary
  and whitespace checks passed.

## Deletion verification and multi-window UX audit

- User requested renewed evidence that all scoped data is deleted and all clients
  observe it, including windows currently displaying different Spaces.
- Extend the existing store regression with actual note/task pages, image/PDF
  associations, revisions and protected recovery data before deletion. Assert
  that seeded rows exist, then verify their purge and preserve another Space.
- Extend the existing bundled three-client workflow with a third window on a
  different Space. Retain its editor DOM and unsaved draft while the target
  disappears from its Space menu. Verify actual CLI and MCP list/read/delete
  paths, last-Space Welcome, and repeat safety.
- Review fallback selection, polling delay, Settings dismissal and saved-layout
  restoration in the current desktop entry. Use disposable profiles only.

- Verified the expanded store fixture contained multiple notes, a task page,
  actual PNG/PDF associations, multiple revisions and a protected draft before
  deletion. After deleting the target Space, direct SQL queries found zero
  target rows in spaces, creations, updates, avatars, roots, commits, heads,
  revisions, protections, asset references, Space assets and lifecycle payloads.
  The second Space and its shared file remained valid. Its final deletion removed
  the remaining unshared files. Minimal deletion/retired-operation identifiers
  remain to prevent recreation by retries.
- The bundled regression now uses three windows. Two show the deletion target,
  and the third shows another Space with a deliberately unsaved draft while
  save/protection failures are injected. The target windows moved to Home.
  The other window kept the same editor DOM and draft, observed the updated
  menu, and subsequently saved successfully. All three showed Welcome after
  deleting the last Space.
- Real CLI and MCP processes agreed on Space lists and page reads following
  UI deletion. Both refused reads of the deleted note and accepted reads of
  the surviving note. CLI deletion, MCP-initiated deletion and exact replay
  agreed. Late writes and retried creation could not resurrect the Space.
- The expanded targeted suite passed with pinned Node 24.22.1 using
  `npm test -- --test-name-pattern='typed permanent deletion|permanent Space deletion validates|interrupted permanent'`.
  Typecheck, boundaries and whitespace checks passed. Runtime source is unchanged
  during this audit. The prior full 289-test suite remains historical evidence.
- A separate bundled WebKit check verified three actual browser windows, the
  typed confirmation, Settings dismissal, independent editor/draft retention,
  live menu refresh and last-Space Welcome. One synthetic run observed the
  initiating window switch in 426ms and its peer in 444ms. These are observations
  of that run, rather than a timing guarantee. Peer sync is polled every second.
- An initial WebKit assertion checked the other window’s menu before its next
  poll. Updated the verification to wait for the existing sync boundary and
  confirmed that an already open menu removes the deleted Space. The bundled
  regression now waits at the same boundary.
- Current UX follows the existing workspace setup/restore path after disposing
  the deleted Space’s contexts. It chooses an available launch/default Space
  and restores this window’s layout there when present. With only A and B,
  deleting A switches A windows to B. B windows keep their own note/editor/draft.
  If no Space survives, affected windows show Welcome. Unsaved work in the
  deleted Space is discarded as part of the confirmed permanent deletion.
- Mutations used disposable synthetic profiles throughout. The native Tauri
  windows were not manually exercised in this audit. Changes are limited to
  the existing regression tests and this ledger, and remain uncommitted.

## Agreed deletion window lifecycle

- User approved closing windows showing a deleted Space. When all open windows
  show that Space, retain the initiating window and close the others. Its
  destination is its own most-recent available Space, then the first list entry,
  then Welcome. CLI/MCP deletion retains the earliest connected affected window
  when a survivor is needed, since those clients have no initiating UI window.
- Runtime owns one live connection per window and publishes the deletion outcome
  after the shared Core command succeeds. Live connections give close/disconnect
  identity. Shared UI disposes deleted contexts and follows its destination.
  Native closes use the existing scoped bridge and normal close guard.
- Store recent Space IDs in each window's existing atomic selection record.
  Upgrade records without history on read. Purge the deleted ID from history
  while retaining visits to other Spaces. No content database migration needed.
- Impact review
  | Boundary | Owner | Check |
  | --- | --- | --- |
  | Survivor decision | runtime live-window registry | mixed/all-target, initiating/CLI/MCP, concurrent deletes, disconnect |
  | Destination | existing window-state store | MRU order, deleted visits, persistence, list and Welcome fallbacks |
  | Close | shared UI and scoped native bridge | dispose target, close guard, preserve other windows |
  | Integration | same Core deletion for all clients | no policy in CLI/MCP adapters, failed/replayed deletion |
- Use disposable profiles for mutation checks. Existing permanent-data deletion
  and ordinary save/protection rules remain the accepted data owners.

- Implemented a live authenticated window channel in the existing runtime
  endpoint owner. WindowLifecycle chooses the target windows and one survivor.
  Core's deletion command and storage purge are reused. Failed Core deletion
  sends no disposition. Replay sees no affected windows after a prior decision.
- Each window's selection record now keeps unique recent Space IDs in recency
  order. Legacy records are readable. Purging a Space removes that ID while
  preserving the same window's other visits. Shared UI consumes dispositions
  and disposes deleted contexts. The existing scoped native bridge requests
  ordinary close, which still runs its close guard.
- Pure runtime and persistence checks passed for mixed/all-target windows,
  five-window UI survivor selection, deterministic headless selection, replay,
  record reopen, and MRU preservation through deletion.
- Bundled UI tests passed mixed-Space closure with an unrelated dirty editor,
  plus five-window scenarios initiated through each of UI, CLI and MCP.
  Each scenario verified MRU preference over an earlier alphabetical Space,
  first-list fallback after deleting the MRU destination, and a single Welcome
  window after deleting the final Space.
- Packaged WebKit repeated the UI/CLI/MCP five-window matrix with actual browser
  page closures. The simulated native callback first ran the production close
  guard, then closed its browser page. UI retained initiating window 2, while
  CLI/MCP retained first connected window 0. Exactly one page survived and all
  three destination stages passed. Native physical window closure is pending.
- The first profile fixture used jsdom's AbortController with Node fetch. Updated
  its browser adapter to use matching native AbortController/AbortSignal and pass
  the streamed body. The legacy history fixture now uses the private file mode.
  A newline escaping typo in the new test fixture was corrected before rerunning.
- Typecheck, boundary check (353 source files) and whitespace checks passed.
  The full regression suite passed all 294 tests with no failures or skips on
  pinned Node 24.22.1. The signed macOS native app compiled and launched.
- The final live-host check confirmed the native process, matching runtime source
  hashes, successful read-only CLI Space listing, served live-window channel,
  and the native scoped close bridge. The current profile was preserved.
  No user Space was deleted during verification.
- Updated architecture, development, start-here and storage records. All changes
  remain uncommitted on work/structured-ui-shell at base 3d8d58a7. Physical native
  multi-window closure has not been manually exercised. Actual page closure was
  verified with WebKit and the production close guard as recorded above.

## Installed CLI experience research

- Reviewed official Claude Code, GitHub CLI, uv and VS Code documentation and
  the CLI Guidelines. Evidence and links are in the existing
  [interface research](docs/foundation/rebuild/cli-mcp-interface-research.md#user-facing-cli-comparison--2026-12-18).
  This is a documentation comparison, without a measured usability ranking.
- Proposed a persistent `clutter` command session alongside direct subcommands,
  using one command definition and the existing Core. Human-readable output,
  JSON for scripts, help per command, completion and guided inputs are proposals.
  Exact syntax and terminal library choices remain unapproved and unimplemented.
- Proposed that selected Space belongs to the terminal session. Explicit
  visible-window targeting remains future command-parity work. Duplicate names
  require disambiguation. Exact-name deletion still belongs to Core.
- Source-reviewed packaging, launcher and stdio. A bundled `bin/clutter` exists,
  but still needs `--session` and raw JSON. Installed discovery, credentials,
  PATH installation, direct subcommands and a persistent session remain pending.
- Suggested delivery order is installed connection plus direct Space commands,
  followed by the persistent session over the same operations. Natural-language
  AI in Clutter is a separate product decision. MCP keeps structured calls.
- Only this ledger and the existing interface research were edited for this
  follow-up, on the already dirty worktree at HEAD `3d8d58a7`. Runtime checks
  from the preceding task remain historical evidence. `git diff --check` passed
  for the current worktree. Runtime tests were not rerun for documentation-only
  research. No commit, push or native mutation was performed.

## CLI/MCP implementation and qualification

Source review of readiness found no requirement to redesign SQLite, Space
storage, or Core operations for the proposed CLI experience. UI and stdio
clients use CoreClient and the shared runtime admission path. ProfileSpaces
validates commands and permissions; Core/storage retain exact-name deletion
and operation identity. This is a scoped source finding, rather than a fresh
full runtime qualification.

Before presenting installed CLI/MCP as ready, replace marked development-session
discovery with installed profile connection and credential lifecycle, add the
proposed human command adapter and offline help, and qualify MCP initialization
across supported clients. MCP currently requires exactly protocol 2025-11-25
and advertises a synthetic qualification description. Its single generic tool
is a working development interface; named tools are a discoverability proposal,
not a reason to rewrite Core. Keep raw JSON available for current clients.
CLI-session Space selection and explicit desktop-window switching still need
their own interface contracts. No runtime edits or new runtime tests were made
for this readiness discussion. Existing native acceptance limitations remain.

The user approved proceeding with this direction. Current phase is implementation.
Impact and acceptance boundaries

| Boundary | Existing owner | Required evidence |
| --- | --- | --- |
| Connection | runtime session/launcher and desktop composition | app-closed startup, parallel clients, shared owner, private records and wrong endpoint refusal |
| CLI | stdio adapter and Core catalogue | offline help, human/JSON output, Space CRUD/avatar, invalid/ambiguous IDs, exact-name delete, retry identity |
| MCP | stdio protocol adapter | supported version negotiation, named Space tools, raw command access, truthful descriptions and errors, same Core outcomes |
| UI/storage | existing profile Core, SQLite and window registry | external changes observed, guarded deletion disposition preserved, no second database writer |
| Packaging | desktop pack/native startup | dependencies bundled, executable usable outside the repo, no global Node requirement |

Next, inspect and use maintained parser/protocol public APIs, implement the
connection and adapters, then run targeted integration checks plus typecheck,
boundaries and the relevant full regression suite. Physical native window
interaction remains an explicitly unobserved qualification scope.

- Implementation checkpoint. Installed profile discovery now has a stable
  private connection record beside the existing profile, with the same kernel
  listener election and exclusive SQLite owner. CLI and desktop composition use
  it. `--session` remains the explicit disposable development/test interface.
- Added local access status, enable, read-only and revoke operations. The owner
  checks the current credential for each request, so revocation applies to
  existing MCP clients. Local OS file ownership is the trust boundary. This is
  one local device connection, without a per-integration restriction UI.
- Installed pinned Commander 15.1.0, shell-quote 1.12.0 and official MCP SDK
  1.32.3. Inspected their public command parsing, error override, quoting, Server
  request handlers and bounded StdioServerTransport APIs. Node readline owns
  terminal editing, history and completion. No custom shell or MCP parser.
- Implemented direct Space CRUD/avatar, page list/read, explicit raw commands,
  offline help, readable/JSON output, guarded deletion, operation-ID retries,
  terminal context and a command installation wrapper. Named MCP Space schemas
  derive from the Core catalogue and retain the advanced generic command tool.
- Added installed native startup composition using the same owner. Runtime and
  libraries are bundled with the app. The default native window ID and physical
  standalone app startup still need review/qualification before final claims.
- Typecheck and boundaries passed at the first implementation checkpoint.
  Targeted bundled regressions passed against disposable profiles. No user's
  Space has been created, renamed or deleted for this task.
- The original full suite passed all 301 tests with zero failures/skips.
  Added idle-owner handover coverage then passed all eight installed tests.
  A final full run includes that check and page routing/pagination coverage.
- Two integration regressions were found and corrected. Official SDK connect
  returns after binding, so stdio lifetime now waits for EOF and drains accepted
  calls before closing (preserving parent IPC and writes). Native startup bundles
  the launcher helper, so the direct-entry check now also verifies its filename.
  Both existing IPC tests and native-start composition pass after correction.
- The signed macOS app compiled. An isolated native launch without host config
  executed its frontend and persisted selection of a CLI-created synthetic
  Space. The normal profile and running development app were not mutated.
- A current-source PTY check passed guided creation, quoted Unicode names,
  completion, history, prompt cancellation without creation, external deletion
  clearing terminal context and clean exit. Early harness attempts used a
  noncanonical temp path or submitted Enter before async completion; corrected
  those fixture issues. An older artifact terminal probe hung during its exit
  wait and was terminated. The final packaged PTY probe then passed the same
  interactions and a bounded clean-exit check while draining terminal output.
- Final review found and corrected the adapter's pagination flag mapping to
  Core's `afterId`. Added a real multi-page Core fixture to cover it. MCP help
  is now discoverable from root help and works offline. Final full regression,
  type/boundary/whitespace checks and final signed artifact are running.
- The expanded help test initially required the word Space in every help page,
  which incorrectly rejected valid MCP-only help. Replaced that assertion with
  command usage verification and parsed catalogue discovery. The focused help
  test passed. This was an overbroad new assertion, without changed product copy.
- Added a protocol regression sending `notifications/initialized` before the
  initialize request. It failed against the first SDK integration. The adapter
  now also requires the SDK's public `getClientVersion()` result before tool
  dispatch. The regression passed with malformed/oversized/truncated checks.
- Reviewed the dependency lock against HEAD. Ninety-three SDK/parser dependency
  entries were added; no existing dependency versions changed. Final typecheck,
  boundaries (354 shared source files) and whitespace checks passed.
- The existing user development window and owner are still running the previous
  temporary-session build. Preserved both and the user's profile. That session
  must close normally before `npm run desktop -- --new` adopts this persistent
  connection. Final packaged tests use isolated profile roots, never its data.

## Current completion and next action

- Implemented and source-reviewed the installed Space command foundation on
  `work/structured-ui-shell`, dirty worktree based on `3d8d58a7`. No commit or
  push was requested or performed. Earlier unrelated work remains preserved.
- Final verification ran the standard `tools/test.mjs` under the existing bundled
  Node 24.22.1. All **303 tests passed**, with zero failures, cancellations or
  skips. The last log is local-only at the system temporary path
  `clutter-cli-final-ev2ena54.log`. Typecheck, boundaries (354 shared source files)
  and `git diff --check` also passed. The previously overbroad help assertion is
  corrected and included in this green run.
- Final signed macOS artifact was built at the private build checkpoint
  `2026-12-18T13-39-05-712Z`. Compile/signature verification passed. Earlier scoped
  native startup executed the real frontend without a supplied host config,
  restored its primary window identity and selected a CLI-created synthetic
  Space. The packaged PTY check verified the terminal interactions above.
- The final bundle's compiled input hashes matched current source. Its MCP
  smoke negotiated 2025-06-18, listed the six named Space tools and generic
  command, created a synthetic Space visible in CLI and shut down cleanly.
- Required architecture review found one Core catalogue and write path, one
  profile owner, permission checks in Core, platform mechanisms in desktop/runtime,
  and terminal context independent of window navigation. No editor, SQLite schema
  or UI styling changes were needed for this slice. Protocol framing is owned
  by the official SDK; the superseded custom parser was removed.
- Usage and enduring architecture/evidence are updated in development,
  architecture, start-here and the existing storage/interface research records.
  Release notarization, Windows installed qualification, per-client identities,
  graphical CLI installation and explicitly targeted visible-window switching
  remain open. They are not part of the completed direct Space data operations.
- Next, close the existing development session normally and run
  `npm run desktop -- --new` from this checkout to adopt the persistent connection.
  Then begin the folder workflow design and its shared Core operations before
  adding the matching UI, CLI and MCP entry points. No folder code was added here.
  Physical multi-window deletion acceptance from the prior task remains pending.

## Settings Space ID follow-up

- User requests the selected Space's ID beneath its name in Settings, using
  main's Location row layout, with a ghost icon copy button. Also explain CLI
  name/ID resolution versus MCP's explicit `spaceId` inputs.
- Baseline remains dirty `work/structured-ui-shell` at `3d8d58a7`; preserve prior
  work and do not commit/push. Main reference is `06007769a`, inspected read-only.
- Main's SpacePage uses a second SettingsEntry with a caption and a one-line
  truncated path in the footer, styled like the name. Reuse that layout and
  existing Button/AppIcon/CSS tokens for the ID. Pass `selected.spaceId` from
  Settings; no separate ID store, Core write, filesystem path or native clipboard
  implementation. Use the browser Clipboard API already used by cover actions.
- Verify selected-Space identity, exact copied text and clipboard refusal, and
  check the built row styling. Existing CLI resolver accepts IDs or unique exact
  names; MCP schemas and raw Core commands require IDs. No command behavior change.
- Implemented and source-reviewed; final scoped verification is recorded below.
- Follow-up source check confirms Space creation time is not stored. SQLite's
  `spaces` table has ID/name, and Core's Space schema adds optional avatar.
  An immutable Core-assigned `createdAt` is a recommendation, not an authorized
  schema change in this UI task. Do not invent dates for existing Spaces.
- User replaced inline Copied/checkmark feedback with the exact main Toast
  component and bottom-screen message `Space ID copied to clipboard`.
  Imported main's Toast.tsx, ToastProvider.tsx and Toast.css. Only React import
  syntax and CSS registration adapt to this build; preserve main's provider
  priority, duration, portal, hover/focus pause, reduced motion and transitions.
  The icon remains copy. Shared ToastProvider wraps each UI root.
- Expanded the existing bundled Settings regression for exact selected ID,
  ghost button, clipboard rejection, retry, unchanged icon, bottom toast and
  modal accessibility. Checking overlay integration before completion.
- A browser check found the imported body-level toast host became inert while
  Settings was modal. The existing overlay owner now excludes the window toast
  host from background inerting, preserving status announcements above dialogs.
  The browser check failed on this boundary before the fix. Main's Toast files
  and CSS remain unchanged apart from the recorded import/build adaptations.
  An assertion that compared the actual DOM ancestor to null produced excessive
  diagnostic work in the first bundled run; use a boolean containment assertion.
- The corrected bundled Settings test passed, including clipboard refusal and
  normal toast expiry before retry, exact IDs while browsing two Spaces, constant
  copy icon, bottom placement and no inert ancestor. The same regression still
  verifies rename/delete through CLI/MCP and the other windows' retained drafts.
- Chromium checks at widths 1100 and 640 passed. The ID matches main's name/path
  typography, is selectable and truncated on one line, and the ghost button
  stays beside it. The toast is centered 40px from the window bottom, remains
  above the modal, copies the correct text and leaves the copy icon unchanged.
  Reviewed the screenshot. Clipboard was controlled in these browser tests;
  no user's OS clipboard or actual Spaces were changed.
- Main's Toast.tsx, ToastProvider.tsx and Toast.css were compared to the imported
  versions. CSS is byte-identical; component changes are only the explicit React
  imports and routing CSS through App.css. All existing provider behavior stays
  in the imported components. No new dependency or parallel notification owner.
- Final verification passed all **303 tests**, zero failures/skips, with pinned
  Node 24.22.1 through `tools/test.mjs`. The local log is
  `clutter-space-id-toast-030o7amc.log` in the system temporary directory.
  Typecheck, boundaries (356 shared source files) and whitespace checks passed.
  Browser layout and controlled clipboard checks passed as recorded above.
  Native clipboard presentation remains unobserved. All task changes remain
  uncommitted on the existing dirty branch; main was only read.
- Completed the requested ID row and main toast feedback. No Core/CLI/MCP
  behavior or schema changed. Next is user review, then folder workflow design;
  adding immutable creation dates requires a separately authorized Core/storage
  slice. Existing broader release and native-acceptance limits remain recorded.

## Space creation timestamp and branch publication

- User approved storing and exposing creation dates without showing them in UI,
  and explicitly requested a push after completion. Use `createdAt` as an
  immutable UTC ISO timestamp assigned on the shared Core creation path.
  Historical Spaces receive null because their original time is unknown.
- Preserve the original timestamp in creation receipts and through rename,
  avatar updates, reopen and retries. Clients cannot supply or modify it.
- Baseline is the reviewed dirty branch at `3d8d58a7`. All earlier Space,
  settings, stylesheet and CLI/MCP changes recorded above are still uncommitted.
  Review the complete dependency chain before including it in the authorized
  branch checkpoint. Push only `work/structured-ui-shell`; do not change main.
- Impact review
  | Boundary | Owner | Evidence |
  | --- | --- | --- |
  | Timestamp policy and contract | Core ProfileSpaces and catalogue result validators | assigned once, immutable, malformed timestamps refused |
  | Persistence and receipts | existing SQLite profile | atomic schema upgrade, honest unknown legacy dates, reopen and exact replay |
  | CLI/MCP | existing adapters | same creation/list metadata, human CLI accessibility, no date in UI |
  | Branch checkpoint | existing branch and ledger | full checks, reviewed files only, normal commit and push, published SHA |
- Current phase is implemented, source-reviewed and verified. Publication is
  the remaining step; no user profile was migrated during qualification.
- Implemented schema 10 and Core's creation clock. Space result validators now
  require a canonical UTC ISO timestamp or null. UI/CLI/MCP creation requests
  cannot supply it. SQLite persists the Space value and original creation
  receipt together, and metadata replies preserve it through rename/avatar edits.
  Direct storage fixtures default to unknown; product creation always uses Core.
- Upgrades from schemas 3–9 retain old dates as null and extend historical JSON
  receipts in the migration transaction. Older-schema fixtures now explicitly
  remove new columns before downgrade, reconstructing the actual old schema.
- Focused checks passed creation/replay, edit/reopen and legacy schema paths.
  Added rollback verification with an invalid historical receipt; the failed
  migration leaves schema 9 and its original rows intact.
- The first full run passed 305/306 checks. Its sole failure was the older
  welcome fixture's exact expected Space shape omitting the newly authorized
  createdAt field. The fixture now captures the first accepted creation time
  and checks the same value in subsequent cross-client listings. A new receipt
  comparison also now uses canonical JSON, matching existing contracts rather
  than requiring V8 object prototypes to survive serialization.
- The signed macOS build compiled and passed signature verification. Timestamp
  tests use isolated profiles; the user's running app/profile remain preserved.
  CLI human output, JSON and named MCP expose the timestamp. Settings checks
  explicitly assert that it is absent from visible UI text.
- Origin was fetched. The remote task branch matches the starting local HEAD
  (zero ahead/behind); no remote conflict or force-push is needed. Publication
  still awaits final checks and the reviewed branch checkpoint.
- Final verification passed **306 tests**, with no failures, cancellations or
  skips, through pinned Node 24.22.1 and `tools/test.mjs`. The corrected welcome
  fixture captures the actual first-run `/workspace` response, independently
  checking the same timestamp in later CLI/MCP listings. Typecheck, boundaries
  (356 shared source files), staged whitespace checks and the signed macOS
  build all passed. No existing dependency versions changed.
- A smoke check of the signed bundle created a synthetic Space through CLI,
  retried it with the same operation ID and read the identical UTC timestamp
  through named MCP. All checks used temporary profiles. The graphical UI
  remains unchanged by this metadata slice and its Settings assertion passed.
- Reviewed and staged the 91-file branch checkpoint, including the previously
  implemented Space workflows, CLI/MCP, Settings, copied main components,
  stylesheet organization and this timestamp dependency chain. No generated
  builds, private sessions, credentials or raw logs are included. Main is clean
  and unchanged. Next is normal commit/push, then record the published revision.
