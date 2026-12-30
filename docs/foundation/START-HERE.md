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
keeps the current view; the note topbar opens its accepted copy. Schema 22
allows identical folder names across operations.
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
folder. The ordinary note action uses its active default template in Core, if
assigned; deliberate blank or explicit content bypasses it. Direct
Move/Trash/Restore/purge and containing-folder operations retain
note/task/history/media identity through the shared Core. Cross-Space moves
settle source windows and reconcile confirmed unavailable history references
without changing tab identity or creating a dummy note. Reversible Trash keeps
notes open in read mode with the shared banner and Restore. Native acceptance
and the full pinned-runtime suite remain pending at their recorded scopes.
Blank-title notes remain valid; automatic discard is not implemented.
The branch ledger records the exact checks and pending native acceptance.

## Current Tasks Core work

The first Tasks slice gives Inbox task pages canonical completion state using
the existing Core/root/editor path. `page.create kind:task` starts page-ready;
`task.update` completes/reopens it while preserving its body and details.
Human `tasks create/complete/reopen` and named MCP `clutter_task_update` share
that owner. Older standalone roots remain readable without a stored rewrite.
See [commands and limits](../development.md#task-page-commands) and the
[first-slice record](rebuild/stage3-implementation-plan.md#first-core-slice--27-december-2026).

Selected-note creation now appends its block with the task page in one guarded
Core commit. Profile `task.move` supports Inbox/note destinations across Spaces,
retaining identity/body/history/media through existing transfer and root writers
in one profile transaction. Host settlement protects task and note edits in both
Spaces; same-Space task pages retain the mounted editor and accepted owner state.
Human tasks move and named clutter_task_move use the same command. Graphical
Move/creation and initiating cross-Space navigation are not wired by that Core
slice. Due date/time Core now supports optional calendar-only or UTC/original-zone
task state, guarded create/set/clear through page.create/task.update and human
CLI due options. Core classification takes an explicit current instant/zone;
undated tasks never become overdue and travel preserves timed deadlines. Older
undated roots remain unchanged. Repeat, discovery and graphical date/task UI
remain subsequent slices. Task blocks retain existing inline editing/history;
task pages remain their own kind rather than a note role. No notifications or
task nesting was introduced. The live Task card/sidebar remain unavailable.

## Current UI work

Components/Schedule picker now previews the reusable Calendar composition with
replacement Time/Repeat menus, quarter-hour choices and inline Custom repeat
controls. The current user-edited 256px design is final: no ending controls,
shared hidden number steppers, Clear/Done footer. Local draft state uses existing
controls/overlay/keyboard owners; time prefixes now select live (09 -> 09:00,
09:1 -> 09:15) while keeping input/menu open. The calendar's Done emits one combined value.
It is not connected to tasks or persistence. See the
[catalogue scope and unrun contracts](../development.md#scheduling-picker-catalogue).

The new controlled SchedulePill composes that picker in editor Task details after
Progress in Storybook. An undated calendar appears on hover/focus and stays while
expanded; a dated pill and optional repeat button stay visible at rest. All use
filled/xs Button props with 12px text/glyphs and equal end padding. Details use a
20px minimum, centred/left aligned, with no bottom padding. Core wiring and all
new runtime/native checks remain deferred.

The Structured foundation uses Tauri, shared React UI, ProseMirror/Yjs, a
portable Core, and SQLite with immutable media. The active UI work uses the
familiar Clutter design around the existing block editor.

The shared [date presentation](../architecture.md#shared-date-presentation)
formats collection metadata, recents and Daily Note title surfaces consistently.
The Daily Note date is a normal read-only page heading outside its body editor.
It switches context at midnight without changing the saved day; the editor's
inline date atom follows the same display policy. Today/Week task headers have
previous/current/next controls over pane-local dates; their bodies remain deferred. Tasks and user
preference controls remain deferred to their own UX agreement.

The approved [header geometry](../architecture.md#window-top-layout) now gives
breadcrumbs and window tabs Entry's padding/radius at 28px height, with fixed
sidebar controls across hidden/revealed tabs. The revised tab strip expands
and collapses real layout space with the sidebar/cover transition, rather
than moving the page by a transform. The page’s top gutter (currently 6px) and
actual topbar boundary own pointer reveal; native cursor polling is retired. Earlier
browser geometry and leading-slot checks were for the previous layout;
requalification and native macOS paint remain pending. The branch ledger
records the separate pre-existing catalogue failures.

The disposable app displays a loader until the initial workspace and restored
editor are ready. Fresh profile builds use the shared store and the name-only
welcome flow ported from Markdown main. After creation, the shell displays the
Space name and saved notes. On reopen, the profile shell appears before the
saved note's editor is prepared. Light and dark themes follow system appearance.
The live Notes sidebar projects saved Notes and Templates folders, Favorites,
Inbox (the collection for unfiled notes) and Daily Notes. Tasks and Tags show
that discovery is not available; synthetic records remain for component
previews. Sidebar width, visibility, disclosure and Show more restore per
window/Space. Drag the sidebar edge to resize; use the resize edge or sidebar
toggle to collapse it, and the toggle or left edge to reopen it.

The New tab offers note, folder and Daily Note creation and recent notes;
Task and Search are visibly unavailable. Folder-row + creates an ordinary
note using the default template policy in Core, while the heading + creates
a root folder. Notes folder menus offer Empty note, New subfolder and From
template; the collection dropdown offers Empty note, New folder and From
template before its separate Default template group. Templates collections
offer Empty template, New folder and From template (New subfolder in folder
context menus); they create template-role pages and have no default setting.
See [P-29](product-contracts.md) and the
[shared resource menus](../architecture.md#shared-resource-menus).

Notes/folders support persisted metadata, Favorites, duplication, placement,
movement, Trash and guarded restore through the shared Core, CLI and MCP.
Trash removes resources from active lists; the immediate UI action offers
guarded Undo. Permanent deletion is available through the guarded command
and applicable resource menus; the standalone Trash view remains deferred.
There is no separate Archive lifecycle.
Collections use persisted Table/Gallery/List layouts, shared properties and
Name/Created/Last edited/Last opened/Manual ordering. Folder cards and
selection use the same live membership and commands. Positional folder
drops set Manual; collection drags revalidate origin and destination before
the same move/placement path. Scope and remaining verification are in
[architecture](../architecture.md) and the branch ledger. Folder opened
activity is not yet recorded by the live folder-open path.
See [folder usage and scope](../development.md#folder-commands).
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
The shared PageBanner identifies trashed notes and folders and supplies
guarded Restore (or Restore folder for inherited Trash). Per-pane Back and
Forward follow navigation history; the topbar shows the active resource's
breadcrumb and catalogue menu. Saved note and folder identity edits use the
same Core metadata and resource actions as the sidebar and peer clients.
Sample pages and their local icon/description interactions are preview
fixtures, not live saved resources. Cover image opens a picker with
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

- The old Markdown token namespace and unused marker/selection-overhang group
  are retired. Current page typography, editor indentation and text underline
  consumers use purpose-named global roles with unchanged values. The intentional
  heading scale and medium-size primitives remain; token catalogue reads the
  source definitions directly. Runtime checks remain unrun for this rename.

- The initial Editor/Paragraph and Editor/Task Storybook catalogue uses production
  replicas, task NodeView, styles and external handles, with synthetic disposable
  documents and explicitly controlled task sample metadata. Its new
  play and real-pointer contracts are unrun under the user's no-tests/builds
  instruction; source review alone does not qualify visual/input behaviour.
  Editor/Blocks/Comparison is one fifteen-block composition including H1–H3,
  Paragraphs, nested bullets, a numbered pair, Quote, Divider and Task with sample progress.
  Only Paragraph/Task start selected; it is not a state matrix. The old Mixed
  page is consolidated into Comparison. No manual story gap remains.
  Editor/Heading and Editor/List now cover the next text-block slice through
  real schema rendering: shared row/content structure, existing level typography
  tokens and 24px marker slots (centred 4px bullets and numbers).
  Heading creation/catalogue offers three
  variants at 24/32, 20/28 and 16/24px; existing H4–H6 documents remain readable.
  Empty headings show level-specific prompts through the shared view-only PM
  placeholder plugin; page/task title behaviour stays intact. EditorStage includes
  its padded gutters in the existing marquee canvas and excludes preview UI.
  New placeholder/history/serialization and gutter-pointer contracts are UNRUN;
  this repair has source evidence only, without runtime reproduction.
  All refined blocks use shared production top margins: default 4px, heading
  entry 24/20/16px and heading exit 4px. The next block owns one gap; bottom/first-
  body margins are zero and nested task editors/title clearance stay separate.
  Five global gap tokens alias existing primitives. External handles use actual first-line
  height. New DOM mapping/HTML roundtrip/history and catalogue contracts are
  authored but UNRUN; runtime/native caret and marker visuals remain pending.

- Current accepted block geometry (user retained it without further corrections): 28px minimum, 2px top/bottom and 6px
  left/right padding, 24px slots/line height, 15px text, 8px leading gap, 4px
  radius. Default 16px Checkbox SVG centres in its 20px target and 24px slot:
  6px top/10px left clearance. Paragraph/Quote start at 6px; optical clearance
  is not equal. Numbers centre in fixed 24px columns; oversized paint ellipsizes
  without moving text. Full derived labels remain in data-marker; no list cap.
  Shared-reference/hidden sizing code is retired; replicas and bounded previews
  retain the same pure numbering owner. NumberedLong and NumberedThousands
  expose normal/oversized cases. Updated contracts are UNRUN; no runtime checks.

- Quote now uses one flat inline schema node and the shared block DOM, 15px/24px
  text and full-height muted 3px rail (space-3) inside its 24px leading slot.
  Shared outer padding supplies 2px top/bottom and 6px left clearance, without
  separate rail margins or slot padding. It has view-only
  empty prompting, normal selection/gaps, slash conversion and accepted JSON/XML
  validation. Y history protects Quote foreign text like other text containers.
  The renamed text-block-interactions owner retains list continuation
  and shares marker removal plus explicit body Shift+Enter. Quote Enter delegates
  to PM splitBlockAs with a Paragraph destination; no nested quote editor exists.
  Table navigation/line breaks and single-line title contracts are preserved.
  Editor/Quote has Playground/Empty/Wrapped/Multiline/Keyboard; Comparison includes
  one Quote, and Paragraph has Multiline. New contracts are UNRUN; only source/Git/
  whitespace review is permitted. User reported existing Storybook Shift+Enter
  works; that observation does not qualify the new changes.

- Divider now renders the existing separator atom as a native hr in the shared
  28px frame with 2px vertical/6px horizontal padding and 4px selection radius.
  The default is restored to a straight 1px line, centred and inset 6px per end.
  editor-divider-mask defaults to none; editor-divider-stroke-height uses space-1.
  The original 2px rounded pen stroke remains in hr-handdrawn-mask and the
  PenDrawn story, which opts into that mask and an 8px band using production CSS.
  The penDrawn story control also works with other fixtures; default stories and
  Comparison use the straight line. The filled/tapered brush draft stays retired.
  editor-divider-color preserves main's neutral-600 dark / neutral-300 light
  rule paint. Page-header divider styling stays separate. Existing object
  selection/continuation/deletion/history is reused, and the shared handle owner
  centres the refined atomic frame. No document schema/codec change or NodeView.
  Editor/Divider Playground/Geometry/Keyboard and Comparison use real replicas;
  new pointer/geometry/history/HTML/save contracts remain UNRUN. space-3 also
  replaces nine existing UI spacing/offset/shake literals with unchanged values.

- Image now shares the real editor-block frame/gaps/selection with 6px padding
  on every side, default 4px block radius and full available block width. Image
  pixels and their selected overlay have explicit 2px corners; the image fills
  the padded content box and preserves natural aspect ratio. Existing
  media NodeView/resolver/retry is reused. Optional UI renderer composes normal
  ButtonGroup and three small icon-only Buttons with 14px glyphs: Replace, Download, Delete
  (refresh/download/trash; Delete ghost-danger). It overlays 12px from block top/right
  (6px frame padding + 6px inside the image),
  revealed on hover/focus-within;
  group radius is 6px and concentric child radii are 4px, derived by ButtonGroup.
  No More menu or resizing. Read-only omits actions.
  Editor/Image and the fifteen-block Comparison use real nodes and offline media;
  callbacks only report preview requests, without live Core/media action wiring.
  New geometry/keyboard contracts are UNRUN; no builds/visual/pointer/axe checks.

- Paragraph/Task presentation uses the approved global 28px/24px-slot geometry
  described above, including 4px selection radius. The trailing gap stays 72px
  through a direct margin; slot controls remain centred. Headings retain their
  existing typography, so larger headings exceed the shared minimum naturally.
  The superseded Storybook optical
  padding override is removed. Task mounts the real shared
  Checkbox through UI composition. Selection tint and marquee paint align with
  collections while PM retains selection/history. The user-approved 30 December
  trial now uses fixed 24px Paragraph/Task line height with zero internal vertical
  compensation; native wrapped-caret behaviour remains unverified. Inline tasks
  mount their title slot directly and share Paragraph's
  actual text-band presentation; the body remains hidden inline. Geometry,
  DOM mapping and interaction contracts are authored but
  unrun; native caret/wrapping and runtime appearance are not yet qualified.
  Paragraph/Task now share a text-and-optional-details content column; Task's
  reusable UI details/actions use the existing Progress and filled round button.
  Catalogue examples show 12px progress with no empty gap and arrowRight /
  task NoteCard visuals via Boolean hasContent. Task titles remain editable inline
  after page conversion, even with body content; the body stays hidden and the
  trailing control opens the page. Existing title-only/read-only and converted
  structural exit guards remain. The obsolete title-link renderer is retired.
  Trailing open controls use one shared xs Button (20px) centred in
  a minimum 24px by 24px slot. At rest only hasContent shows the existing
  NoteCard task variant with its own miniature-page surface; task-row hover switches to the
  foreground arrow. The secondary-foreground experiment is retired. Keyboard
  focus reveals the same arrow. Empty resting controls retain geometry while
  transparent/non-pointer-interactive. Foreground arrow uses primary-foreground
  fill and inverse surface-primary glyph at 75% opacity until button hover/focus.
  The arrow reuses existing round foreground CSS; its opacity transition remains.
  Resting NoteCard has no extra circular fill. RoundIconButton uses
  AppIcon's default 16px glyph at every size; its old xs 12px override is removed.
  One button retains its focus/Tab stop during icon changes. Existing Checkbox
  size and shared row geometry remain unchanged. These source changes and updated
  catalogue/integration/pointer contracts are not runtime-qualified.
  Counts/content detection are not
  wired to Core; live composition supplies no sample metadata. Due dates remain
  the next separate design slice. New catalogue/integration assertions are UNRUN.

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

Task/tag discovery, standalone Trash, search, copy-link semantics, note
properties, interchange, and other deferred features need their own approved
implementation slices. The current branch ledger distinguishes published
source changes from executed checks and outstanding qualification.
Windows/browser builds and installed storage, security, durability, scale, and distribution remain open.

Use the current [implementation plan](rebuild/stage3-implementation-plan.md)
and the branch ledger for continuation.
The [CLI and MCP interface research](rebuild/cli-mcp-interface-research.md)
records the tested command surface and remaining installed-client checks.
The [Space storage research](rebuild/space-storage-research.md) compares the
proposed installed database layout and its implications for future sync.
