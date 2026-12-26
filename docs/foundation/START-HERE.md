# Resume Clutter Structured

Read the root [AGENTS.md](../../AGENTS.md), [architecture](../architecture.md),
[development commands](../development.md), and the relevant
[product contracts](product-contracts.md). The root `WORK_IN_PROGRESS.md`
records the active branch, uncommitted work, checks, and next action.

Installed CLI/MCP Space commands now discover the same local profile as the
desktop app and can start its owner without a window. Direct commands, the
persistent terminal session, named MCP Space tools and local read-only/revocation
controls share the existing Core. See [usage and remaining scope](../development.md#cli-and-mcp-space-commands).
Space metadata now includes immutable Core-assigned `createdAt` timestamps,
persisted with creation receipts in schema 10 and accessible through CLI/MCP.
Older dates are unknown (null), and the date stays hidden in graphical UI.
Explicit visible-window switching commands and graphical CLI installation remain
future work; terminal Space selection stays independent of desktop windows.

## Shared media and delete diagnostics

Window-local media presentation now uses React 18 subscriptions and the public
lru-cache runtime APIs for shared scoped reads, bounded idle byte/URL retention
and mounted leases. Sidebar/favourites, page identities, avatars, forms, Move
pickers, covers and injected editor NodeViews share the lifecycle. Known icon
and cover slots exist before bytes arrive; warm navigation reuses a stable URL.
Core still authorises each new scoped reference. Browser HTTP/decode caching
and the existing Unsplash quality policy remain in place. See
[media architecture](../architecture.md#shared-media-presentation).

Private bounded runtime diagnostics correlate original Core/SQLite errors and
frontend stages with operations/window settlements. The emitted CSP admits the
exact Tauri IPC origins and approved linked images. A reproduced sort-receipt
parsing defect blocked deletion after sorting; receipt consumers now inspect
validated input/canonical results while preserving opaque retry identities.
Native WebKit paint and the user's specific profile failure still require
observation; automated coverage does not establish those. See
[diagnostics and evidence](../development.md#media-and-resource-failure-diagnostics)
and the current branch ledger for final check results.

## Current Note client work

The Note milestone's first slice adds human CLI create/edit and named MCP
create/list/read/update tools over the existing Core page catalogue. Saved
content continues to use the same editor schema, expected head, receipts and
history. Existing resource commands expose created/edited/opened dates, and
page read supports historical sequence or exact committed head. Human CLI
`pages edit --title` translates a plain title into the existing structured
patch with the original block ID and body, including deterministic retries.
Rich titles still use reviewed structured content. See [Note page commands](../development.md#note-page-commands).
Note menus now offer Rename and Edit. Sidebar Rename reuses the existing
main-derived EditableText without navigating; page-menu Rename focuses its
existing structured title. Edit reuses the folder details form for title,
description and icon, with Save/Cancel. Core page.update translates the title
shortcut into the canonical document and can commit guarded metadata atomically;
metadata-only edits keep their existing command/history path. Human pages
rename/edit and named MCP page.update use that same owner. Drafts and uncertain
writes participate in the workspace's existing metadata/close guard. Native
acceptance and installed localhost/browser checks remain outstanding at their
recorded scopes. Note/folder Duplicate now uses shared Core commands and new
identities, prefixes only the selected root with Copy of, and excludes trashed
notes and folder branches. Task values remain unchanged. Sidebar duplication
keeps the current view; the note topbar opens its accepted copy. Folder pages
remain deferred. Schema 22 allows identical folder names across operations.
Current duplication verification and native limitations are in the branch ledger.
Step 2 connects the title-section Description action to the current note metadata
commands through the profile resource owner, including schema 17 and the separate
guarded metadata revision. The field opens below the title, wraps, and saves
independently; clearing it hides it and restores the menu action. Title/body
history is unchanged. Native geometry and focus acceptance remain pending.
Step 2b extends the same note metadata command and schema 18 with emoji,
linked or uploaded images and clear, shared avatar validation, immutable bytes
and scoped reads. The title-section controls reuse the existing picker and
project the current identity in the header and breadcrumb. Notes in the folder
tree, Favorites and page More menu now use the same existing Change icon action
and picker, capturing the invoking note/revision without navigation. No separate
metadata Save or success toast; document history stays unchanged. Native icon geometry,
picker anchoring and focus acceptance remain pending.
Step 2c extends the same note metadata command (schema 19) with a persisted
favorite flag. The saved-note topbar button and menu share one guarded action;
the Notes Favorites section projects saved notes with folders in alphabetical
order, with peer refresh and unchanged document versions. No success toast.
Native acceptance and installed localhost integration remain pending.
Schema21 completes safe Note placement/lifecycle over that metadata owner:
folder-row + creates a note inside that folder, while heading + creates a root
folder. Direct Move/Trash/Restore/purge and containing-folder operations retain
note/task/history/media identity through the shared Core. Cross-Space moves
settle source windows and reconcile confirmed unavailable history references
without changing tab identity or creating a dummy note. Reversible Trash keeps
notes open in read mode with the shared banner and Restore. Native acceptance
and the full pinned-runtime suite remain pending at their recorded scopes.
Blank-title notes remain valid; automatic discard is not implemented.
The branch ledger records the exact checks and pending native acceptance.

## Current UI work

The Structured foundation uses Tauri, shared React UI, ProseMirror/Yjs, a
portable Core, and SQLite with immutable media. The active UI work uses the
familiar Clutter design around the existing block editor.

The shared [date presentation](../architecture.md#shared-date-presentation)
formats collection metadata, recents and Daily Note title surfaces consistently.
The displayed title switches context at midnight without changing the saved day;
the editor's fixed date atom follows the same display policy. Tasks and user
preference controls remain deferred to their own UX agreement.

The approved [header geometry](../architecture.md#window-top-layout) now gives
breadcrumbs and window tabs Entry's padding/radius at 28px height, with fixed
sidebar controls across hidden/revealed tabs. The revised tab strip expands
and collapses real layout space with the sidebar/cover transition, rather
than moving the page by a transform. A 32px hover region and actual topbar
boundary own pointer reveal; native cursor polling is retired. Earlier
browser geometry and leading-slot checks were for the previous layout;
requalification and native macOS paint remain pending. The branch ledger
records the separate pre-existing catalogue failures.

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
Notes folders support creation, combined metadata editing, icon picking and
movement within or between Spaces through the same Core as CLI and MCP.
Folder Favorites persist on their folder records and refresh across windows.
Add/remove them through the same folder menu in the tree or flat Favorites
shortcut. Shortcuts keep the folder icon and actions; nested folders can be
favorited without expanding their parents. Saved note Favorites now share the
flat shortcuts and existing menu catalogue.
The flag follows the folder ID across moves and is removed with its Space.
CLI favorite/unfavorite and MCP folder.update use the same guarded Core patch.
The folder tree and Favorites menu offer **Move to Trash** through the shared
Core, CLI and named MCP command. Trashed folders and their descendants leave
the active lists. The immediate action offers Undo using the same guarded
Core restore command. Restore and guarded permanent deletion are available through
CLI/MCP. The footer Trash view remains deferred. There is no separate Archive
lifecycle. Scope is folders/subfolders and unshared icons, not unfiled notes/tasks.
Each level has persistent Name/Created/Last edited/Last opened/Manual ordering;
item dates and opened activity are accessible through shared resource commands.
Disclosure, Show more and sidebar layout restore per window/Space; sort/manual
settings refresh across windows. Single-folder dragging reorders/reparents through folder.move with optional
position; positional drops under any sort make the destination Manual. Shared
main visuals, temporary More reveal, scrolling and cancellation are retained.
Multi-select and animation improvements remain deferred. Move
uses the imported tree/search picker and New folder overlay. Its move toast has
an arrow-down-right leading icon and trailing Undo, using the same guarded Core
move to restore the original Space/parent. Current folders
contain subfolders and icon metadata; note-folder placement and note transfer
remain future work. New subfolder in the folder menu reuses the existing dialog;
the folder row + still creates a subfolder until the joint safety gate passes. Unfiled notes stay in their Space, accessible through page
commands and open editors, and do not appear under Folders. The Inbox view is
deferred. See [folder usage and scope](../development.md#folder-commands).
The footer Space selector shows all Spaces in a local profile, including ones
created through the shared CLI or MCP command. Selecting another Space checks
pending work before changing this window. Reopening restores its chosen Space
and each Space retains the window’s saved note layout. CLI and MCP note
commands address the Space named by their `spaceId`. **New space** in the
footer opens the same name form used by Welcome and skips the introduction.
Creating a Space opens it in the current window through the switch guard.
Both forms use the page icon picker to choose an emoji or image avatar.
The sidebar displays the saved avatar. Open **Settings** in the Space menu
to browse the Spaces-only sidebar and replace or remove a selected Space’s
avatar. Browsing its Settings page keeps the window’s selected workspace.
Use the pencil to rename a Space. **Delete space** asks for the current Space
name before permanently deleting its notes, files, history and recovery data.
Windows showing the deleted Space close after disposing its editing contexts.
When all open windows show it, retain the initiating UI window, or the first
connected affected window for CLI/MCP deletion. That survivor opens its most
recently visited available Space, then the first listed Space, then Welcome. Core exposes rename and permanent deletion through CLI and
MCP. Previously hidden Spaces return to the list on upgrade so their permanent
deletion can be confirmed explicitly. Settings shows the selected Space ID below
its name, using the main Location-row layout. A ghost copy button copies the
full ID and shows main's bottom-center toast with “Space ID copied to clipboard”
and its clipboard leading icon. The copy button's icon stays unchanged. Settings omits folder locations.
The footer Help button previews Keyboard shortcuts, Markdown guide, Contact Us,
and Privacy Policy from the same catalog.

The workspace shows the shared Page frame. Preview and saved-note title
sections now share the main-derived controls, centered content column,
title typography and gap-based page layout. The saved note retains its
single ProseMirror title/body surface, pane scroll and description widget.
The shared PageBanner above the title/top cover now identifies Note Trash
and provides Restore (or Restore folder for inherited Trash). The topbar displays disabled Back
and Forward buttons. Its sample breadcrumb opens a location menu with disabled
navigation choices and a tick beside the current page. The sample topbar More actions
button previews the shared note profile, with all actions disabled. Saved notes
use that profile with the connected Favorites action. A workspace
in a disposable session with no open note shows the sample Project kickoff title and emoji in the
document area. Click the sample icon to open the Emoji and Image picker.
Emoji, image links and local images update the header and breadcrumb for
the current window session. After removing the icon, use Change icon from
the title-section menu to add it back. Cover image opens a picker with
Images, Link, and Unsplash sources. Images accepts local uploads. Unsplash
browses the Editorial feed, supports search and shuffle, and shows a loader
while fetching the photo list. Search disables autocorrection and spell checking.
The 200 px thumbnails appear individually as they decode. The Link source
accepts ordinary HTTP(S) image URLs and Unsplash photo page links. A saved
note can set, replace or remove any of the three cover sources through its title
actions. Uploaded images persist through Core’s existing revision-owned media
storage and are available after reopening; Unsplash photos retain credit.
Right covers slide closed and
give the editor space in narrow windows. Top covers scroll with the title
and editor. Switching Top/Right retains the loaded cover presentation and
its progressive image state; the same image moves between the two layout slots.
Saved covers also resolve from the accepted initial projection after reopening.
Cover placement, visibility, and crop position are window preferences. Show
cover image in the title-section menu reveals a hidden cover. Retry, Change, and Remove are available if an image fails to load.
The photographer credit follows the same single-line layout as Markdown main.
Saved notes support Description; Properties and the sample description remain previews.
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

The sorting/disclosure worktree (19 December 2026) passed 327 tests on pinned
Node24.22.1/macOS, including Core/SQLite dates and migration, installed CLI/named
MCP, emitted-app per-level sorting, manual-order retention, window-local
disclosure restoration and lifecycle checks. Typecheck and package boundaries
also pass. A matching signed native development build reopened the same profile
with its saved Space/folder/page identities and recorded creation dates intact.
These are build/startup and automated observations; native sort/disclosure/resize
paint and gestures still need the user's scoped review. See the
[verification record](NATIVE-TEST-PROGRESS.md) for prior native observations and
[usage/scope](../development.md#persistent-sorting-and-item-dates).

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
