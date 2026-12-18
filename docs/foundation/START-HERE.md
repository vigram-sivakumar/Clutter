# Resume Clutter Structured

Read the root [AGENTS.md](../../AGENTS.md), [architecture](../architecture.md),
[development commands](../development.md), and the relevant
[product contracts](product-contracts.md). The root `WORK_IN_PROGRESS.md`
records the active branch, uncommitted work, checks, and next action.

## Current UI work

The Structured foundation uses Tauri, shared React UI, ProseMirror/Yjs, a
portable Core, and SQLite with immutable media. The active UI work uses the
familiar Clutter design around the existing block editor.

The disposable app displays a loader until the initial workspace and restored
editor are ready. Fresh profile builds use the shared store and the name-only
welcome flow ported from Markdown main. After creation, the shell displays the
Space name and saved notes. On reopen, the profile shell appears before the
saved note's editor is prepared. Light and dark themes follow system appearance.
The disposable sidebar
includes Notes, Daily Notes with a calendar, Tasks, and Tags with sample
records. Resource menus share one action catalog and resource profiles.
Drag the sidebar's right edge to resize it. Click that edge or the sidebar
toggle to collapse it. The toggle and the left edge reopen it. The chosen
width and visibility last for the current window session.
Sample favorites, task completion, sorting, disclosure, and selection are
local UI behavior. Live note/task commands will be connected incrementally.
The top Create button opens the shared catalog’s Create menu. New note is
connected in the profile workspace.
The footer Space selector shows all Spaces in a local profile, including ones
created through the shared CLI or MCP command. It marks the current Space and
previews New space and Settings from the shared catalog. Space switching
remains future work.
The footer Help button previews Keyboard shortcuts, Markdown guide, Contact Us,
and Privacy Policy from the same catalog.

The workspace shows the shared Page frame. The topbar displays disabled Back
and Forward buttons. Its sample breadcrumb opens a location menu with disabled
navigation choices and a tick beside the current page. The topbar More actions
button previews the shared note profile, with all actions disabled. A workspace
in a disposable session with no open note shows the sample Project kickoff title and emoji in the
document area. Click the sample icon to open the Emoji and Image picker.
Emoji, image links and local images update the header and breadcrumb for
the current window session. After removing the icon, use Change icon from
the title-section menu to add it back. Cover image opens a picker with
Images, Link, and Unsplash sources. Images accepts local uploads. Unsplash
browses the Editorial feed, supports search and shuffle, and shows a loader
while fetching the photo list. Search disables autocorrection and spell checking.
The 200 px thumbnails appear individually as they decode. The Link source
accepts Unsplash photo page links. A saved note can set or remove an Unsplash
cover through its title actions. The photo and credit persist through Core.
Local uploads stay in the sample preview. Right covers slide closed and
give the editor space in narrow windows. Top covers scroll with the title
and editor. Cover placement, visibility, and crop position are window
preferences. Show cover image in the title-section menu reveals a hidden
cover. Retry, Change, and Remove are available if an image fails to load.
The photographer credit follows the same single-line layout as Markdown main.
Description and Properties remain previews.
The old visible development controls are now test fixtures. The editor still
mounts through the retained surface lifecycle. The user confirmed a saved
note restored after reopening the initial UI branch.

See the [menu rules](../architecture.md#shared-resource-menus) and
[root structure rules](../../AGENTS.md#required-repository-structure)
before adding components or menu actions.

## Implemented editor and workspace

- Title and body share one structured document and ordered context history.
  Paragraphs, headings, lists, separators, inline tasks, images, and preset
  tables are implemented.
- Text block conversion and indentation preserve identity and mapped content.
  Block selection, marquee, handles, and handle-based reordering share the
  existing selection and history paths.
- Inline tasks retain one entity and location through completion and page
  conversion. Images use immutable prepared media and the same accepted
  document path. Tables use the library's cell selection and clearing.
- Tabs own split layouts. Each pane has its own navigation history and view
  context. Core coordinates saved content across UI, CLI, and MCP.
- Close and quit wait for save or protection of retained contexts. The macOS
  termination adapter routes stock Cmd+Q and Dock termination through that guard.

## Verification and remaining checks

The latest recorded UI worktree suite passed 274 tests. That result covers the
code before this documentation cleanup. See the
[verification record](NATIVE-TEST-PROGRESS.md) for scoped native observations
and the capability reports for the underlying evidence.

Native passes include the recorded client read/write/conflict/reopen check,
formatting, inline tasks, images, tables, and the six-step quit adapter check.
They do not establish broader release qualification.

Pending observations include the replacement shell/sidebar/menu visuals,
native development Terminal behavior, and pending-operation timing during quit.
The editor marquee and build 91 Control+click observations remain at their
recorded scopes. Selection dots are deferred by the user.

Live sidebar data and commands, the page topbar and collection interface,
remaining navigation UI, search, properties, interchange, and other planned
features need their own implementation slices. Windows/browser builds and
installed storage, security, durability, scale, and distribution remain open.

Use the current [implementation plan](rebuild/stage3-implementation-plan.md)
and the branch ledger for continuation.
The [CLI and MCP interface research](rebuild/cli-mcp-interface-research.md)
records the tested command surface and remaining installed-client checks.
The [Space storage research](rebuild/space-storage-research.md) compares the
proposed installed database layout and its implications for future sync.
