# Clutter Structured continuation

## Mandatory architecture rules

Every task must follow the [Structured architecture rules](docs/architecture.md#mandatory-architecture-rules).
They apply to new implementation, imported components, fixes, and refactors.
Read the current Structured instructions and relevant product contracts, then
trace the live entry point and existing owner before proposing or changing code.
Markdown main supplies design and interaction references. Its architecture and
agent instructions govern its own checkout. Adapt reusable code to Structured's
owners, package directions, and command path. Review imported dependencies and
the final diff against these rules and run the applicable boundary and behavior
checks. Changes to accepted architecture require an explicit user decision
and a coordinated update to its implementation, tests, and documentation.
Agent-specific entry files must link to these canonical authorities, not
maintain a second copy of the architecture or working rules.

## Read every component and its usage before using it

Before you use, wire, or change any shared component, hook, or menu helper,
read its source and at least one live usage in this checkout, every time. Do
this even if you used it earlier in the same task or session; do not rely on
memory of how it works. Read how its owner positions it, hands off to child
pickers, returns focus, and handles Escape. Compare with an existing caller
(for example `useMenuHandoff` for a menu that opens a picker) and reuse that
wiring. Do not add a per-screen workaround for behavior the shared component
should own; fix the owner once. Say in your report which components you read.

## Porting UI from Markdown main

Start with the actual component files and their associated styles from main.
You can adapt them before import or reshape them in Structured after import.
Trace dependencies and replace legacy wiring with Structured's existing owners.
Preserve the layout, visual states, feedback, keyboard behavior, and focus of
the approved UI. Review the port against main's source and relevant tests, and
report any intentional differences. See the
[required architecture review](docs/architecture.md#required-review-for-each-task).

## Required repository structure

Before creating or moving a file, find the folder that already owns that work.
Use the map below for all new work. Ask before creating a new top-level package
or changing what an existing package owns.

| Folder | What belongs there |
| --- | --- |
| `apps/desktop/` | The desktop window, native integration, and desktop build and launch code |
| `packages/ui/` | The React interface shared across desktop and future browser hosts |
| `packages/editor/` | The editable document, block types, selection, and editing history |
| `packages/core/` | The rules and commands that the app, CLI, and MCP share |
| `packages/desktop-runtime/` | Desktop storage, process coordination, and the connection to the CLI and MCP |
| `docs/` | Architecture, product decisions, and development instructions |
| `tools/` | Repo-wide checks and development scripts |

### Where frontend files go

- Put reusable controls in `packages/ui/src/components/`. Button, Entry,
  Calendar, Overlay, and Menu belong here. Shared controls take content and
  callbacks from their callers. Feature-specific actions stay in the feature.
  Each shared control needs a Storybook story and the
  [behavior contracts](docs/architecture.md#shared-component-contracts) it owns,
  verified as the [working rules](docs/foundation/AGENTS.md#shared-component-verification) require.
- Put screen-specific views, actions, and UI state in
  `packages/ui/src/features/<feature>/`. Sidebar layout and rows shared by
  multiple sidebar views live in `features/sidebar/`. The individual views
  live in `notes/`, `daily-notes/`, `tasks/`, and `tags/` under that folder.
  Keep temporary example records in the owning feature's `samples/` folder.
  When adding emoji to mock data, use fruit, vegetable, or food emoji.
- Put shared keyboard, focus, and scrolling behavior in
  `packages/ui/src/interaction/`. Dependencies run from features to shared
  UI. Shared components, interactions, and design tokens must stay independent
  of features and native hosts.
- Put theme values, design tokens, and global CSS in
  `packages/ui/src/design-system/`. Global browser defaults belong in
  `base.css`. The editor package owns document styling in `Editor.css`.
  Keep component CSS beside its component. Register shared component CSS
  through `packages/ui/src/App.css`, independently of feature stylesheets.
  A feature stylesheet imports only styles owned by that feature. Keep
  `App.css` as the stylesheet entry for both watched and packaged builds.
  Treat `tokens.css` and `theme.css` as the design-system contract, including
  intentionally reserved values. Unused-variable reports are advisory: inspect
  dynamic style producers, runtime consumers, themes and computed states before
  retiring component CSS. Do not delete or consolidate design tokens or theme
  definitions merely because a static search finds no caller; obtain explicit
  approval for a design-system change.
- Keep the app entry at `packages/ui/src/app.jsx`. Platform code belongs in
  the host. The shared UI receives the host settings or callbacks it needs.
- Define shared menu actions once in `features/resource-actions/`. Choose the
  actions each launcher or resource offers in `resourceMenuProfiles.ts`.
  Create, sidebar resource menus, page topbar menus, and collection menus
  use the catalog and shared ordering rules. Screens own the trigger and
  where the menu appears. Real data changes use the Core commands shared
  by the app, CLI, and MCP.
  Use Markdown main as a reference for appearance and behavior. Follow
  Structured's architecture and naming rules when bringing that UI over.
  Follow the [required resource menu rules](docs/architecture.md#shared-resource-menus).

### Naming files and folders

Choose names that tell someone what they will find or what the file does.

| What you are naming | Rule | Examples |
| --- | --- | --- |
| Folders | Use lowercase words joined by hyphens. Use the feature or responsibility as the name. | `daily-notes`, `count-badge` |
| UI components and their CSS | Start each word with a capital letter. Use the same name for the file, the main component, and its stylesheet. | `CountBadge.jsx` and `CountBadge.css`, `TagsSidebarView.jsx` |
| Shared behavior, data, and helpers in the UI | Start with a lowercase word and capitalize later words. Start React hook names with `use`. | `menuContext.ts`, `useOverlayInteractions.ts`, `sidebarSamples.mjs` |
| Icons and stylesheets that collect several files | Use lowercase words joined by hyphens. | `caret-down.jsx`, `sidebar-styles.css` |
| Tests | Use the name of what the test covers and put `.test` before the file extension. | `development.test.mjs` |

Use `.jsx` or `.tsx` for a component file that renders markup, `.ts` for
TypeScript without markup, and `.mjs` for plain JavaScript modules in the
existing Node and workspace code. Follow the language already used by nearby
files. Prefer names tied to actual behavior, such as `folderSortMenu` for
the choices that change folder order. Keep existing filenames during unrelated work.

When a file moves, update its imports, stylesheet references, tests, and any
active setup instructions that point to it. Run `npm run check:boundaries`
and verify the affected entry point before calling the move complete.
The desktop runtime version and archive checksums have one lock in
`packages/desktop-runtime/src/host/runtime-lock.json`. Update it only from
the verified official release checksums; bootstrap, build, owner and tests
must consume that authority without separate hardcoded production pins.

## Mandatory branch handover

Use library-provided behavior wherever available. Before implementing an interaction,
inspect the installed library's public APIs/plugins and defaults. Do not build a
custom replacement or fallback. If the required behavior is unavailable, or conflicts
with an approved behavior, stop and ask the user. The implementation rulebook owns
the [library integration rule](docs/foundation/AGENTS.md#library-provided-behavior).

Before substantial work, create or reconcile the root `WORK_IN_PROGRESS.md`
on the authorized task branch. Maintain it automatically at each decision,
finding, checkpoint, blocker or verification change. Read it when resuming and
check its claims against Git, source, approved decisions and evidence. Follow
the complete [task ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover)
in the implementation rulebook, including its status distinctions, commit and
read-only rules. This temporary ledger is not a second decision authority.
Do not merge it into main; delete it by a normal commit after transferring
lasting facts, verify the exact candidate and obtain the user's merge approval.

Read docs/foundation/START-HERE.md, docs/foundation/rebuild/stage3-ux.md,
docs/architecture.md and docs/development.md.
Confirmed product behavior is in docs/foundation/product-contracts.md and
docs/foundation/table-interaction-contract.md. docs/foundation/AGENTS.md owns working rules.
The user authorized complete removal of old architecture, not a compatibility project.
Do not resurrect the retired CM6/full-or-compact Markdown/vault/persistence pipeline.

Read the [implementation plan](docs/foundation/rebuild/stage3-implementation-plan.md)
for remaining UI work. Apply the
[completion review](docs/foundation/AGENTS.md#mandatory-completion-review--every-change)
on each change. The checkpoint records implemented and accepted capabilities.
