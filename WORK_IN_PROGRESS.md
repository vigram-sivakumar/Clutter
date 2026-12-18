# Work in progress — block editor

Temporary branch ledger; follow [AGENTS](AGENTS.md) and the
[handover lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Include in related authorized commits; delete by normal commit before merge.

## Objective, scope and revision

- The user approved publishing the Unsplash picker fixes on `work/structured-ui-shell`,
  based on published checkpoint `1eac2773`. The Markdown `main` update is separate.
- Search disables autocorrection and spell checking. Previews request 200 px
  thumbnails and reveal each tile when its image decodes. The list loader
  covers the photo request. The shared picker and existing cover integration own
  the behavior.

The bundled cover picker test exercises the search attributes, the preview URL,
and an independently delayed decode. All 279 tests, TypeScript, and the package
boundary check passed with the picker changes. Native visual review remains separate.

## Previous Unsplash picker parity checkpoint — 2026-12-18

The user reported that the rebuilt picker showed photos but differed from
Markdown main. Reference `c619e97009288a7339380fe7390c0163bbd8d605`
has four columns, 84px tiles, 12px side insets, 1.2 resting image scale,
muted links from base.css, and a `by` prefix on photographer credits.
The prior port had three columns, 76px tiles, 8px insets, 1.08 scale,
browser default credit links, and no prefix. The thumbnail component's own
stylesheet matched main. Its integration and the Structured cover operation
continue to use the current adapters.

This incremental correction brings over main's Unsplash stylesheet and applies
its link, tile reset and keyboard focus defaults within the shared picker.
The full Markdown base.css also owns root sizing, page scroll and editor styles,
so it is not imported. Inline Try again and reduced motion remain available.
Both apps use the Worker Editorial feed, random starting pages, and independent
local caches, so the photos differ even with matching layout. Compare visuals
using identical search inputs or a fixed photo fixture.

The prepared CSS and caption change require application to the current task
checkout, then a macOS visual comparison in the watched app. Review hover,
Tab/Shift+Enter, correct credits and the existing selection action. The user's
screenshot established successful loading in the rebuilt app before this patch.
The patch passed the apply check against the current dirty Structured tree.
Isolated application reproduced all prepared files. Reapplication and application
to Markdown main were refused. The Safari-targeted CSS and app bundles passed,
and a fixed-photo DOM check passed for thumbnail settlement, the byline, the
Shift+Enter credit shortcut, and the selection payload. Package boundaries
passed for 326 source files and `git diff --check` passed on the original tree.
These checks do not establish native rendering after application. This chat
cannot write to the task checkout, so the original files were not edited.

## Previous Unsplash integration phase

The user approved live Unsplash support using the existing Worker, with
Structured styles and the reference loader and image behavior. The shared
picker uses a three-column grid and the ported spinner and thumbnail
settlement sequence. Search, Shuffle, the Editorial cache, credit links,
and progressive cover display reuse main's behavior.

The desktop host serves the authenticated provider route. The saved cover
reference uses Core page.update and the existing accepted root. Browser
and backend projections share the cover parser. Asset files still use
the existing immutable media path. The real note cover picker saves
Unsplash photos and resolves Unsplash photo page links. The sample page
keeps local uploads. Cover layout and visibility stay in window UI state.
The direct editor file action keeps its approved UX.

Verification passed for the bundled UI loader and thumbnail settlement, a
saved selection on an open note, SQLite reopen, rejected references,
conflict handling, exact operation replay, CLI/MCP acceptance, type
checking, and package boundaries. The macOS host passed a Cargo check
with the pinned lock in a temporary project. The runtime adapter parsed
30 Editorial photos from the existing deployed Worker. Native visual
review is pending. Start a fresh local build with npm run desktop -- --new
to load the new native host and runtime. The full suite passed 278 tests.
The image-quality tier test added during that run passed separately.
The Unsplash error state now offers a single inline Try again link button.
Its primary variant matches main's regular link usage and selects the shared
accent underline color. The shared Button stylesheet and underline sizing
tokens match main. The earlier caller used the default ghost variant.

## Previous page-cover preview

Markdown main at `c619e9700` uses a right-side cover by default, a top layout
inside the page scroll area, and a separate picker and cover menu. Its picker
also connects to vault assets and Unsplash. Structured uses the existing
Overlay, shared catalog, and browser image selection. Right and Top placement,
Hide and Show, replacement, and removal use local preview state. After the
user reported the visual difference, the picker regained main's three source
tiles, header spacing, and per-source body layout. The extra Cancel
footer was removed. Unsplash shows its preview state. The Structured host's
content policy permits same-origin requests and blob images. Live Unsplash
needs a Structured network integration and a usable path to the existing proxy.
Direct remote images were simulated in bundled tests and are blocked by that
policy in the running WebView.

The user confirmed future UI work must port the component files and styles
from main, then adapt or organize them within Structured. The root agent
instructions, architecture review, and frontend continuation prompt carry
this rule. The cover picker now applies main's button reset, typography,
and link feedback. The user removed the empty Assets message from the
Images view, which shows Upload and its hint. Add remains available with an
empty field. An empty submit focuses and shakes the address without loading an
image. Syntax and load errors appear in the existing hint slot. The bundled
startup check now asserts the enabled empty Add action, field focus, shake
class and emitted animation, and absence of a load on empty submit. It and
the 315-source boundary audit passed.

Image validation, cancellation, and object URL ownership now share one hook
between the cover and icon pickers. Cover-specific layout and picker controls
stay with the page feature. Page accepts a cover slot and controls its
placement. The retained editor still has its existing branch and scroll panes.

Focused bundled UI automation verified link validation, setting a cover,
Top layout, Hide and Show, local replacement, removal, object URL cleanup,
and the existing icon flow. TypeScript, package boundaries, and diff
formatting passed. The follow-up bundled startup check covered all three
sources, the Unsplash preview state, and the existing cover flows. Package
boundaries and diff formatting passed again. Native cover geometry and paint
remain to be observed.
Next action is to visually review the cover UI in the existing dev workflow.

## Previous Structured UI checkpoint

The shell, sidebar, shared menus and pickers, watched workflow, and
architecture rules were pushed to origin at `3aa970f9`. The checkpoint
passed all 276 tests, type checks, and the 311-source boundary check.

## Previous architecture rules checkpoint

User instruction 2026-12-18 establishes the existing Structured foundation as
the architecture authority when learning from Markdown main. The mandatory
rules in docs/architecture.md document command, editor, storage, window,
UI, and platform ownership and require source review before adaptation.
Root AGENTS, the implementation rulebook, and continuation prompts link to
that authority. Retired ARCHITECTURE_RULES.md references were corrected.
The previously reverted extensibility proposal remains outside this scope.

Source review confirmed the Core catalog and CoreClient, CLI/MCP stdio adapters,
Core permission and revision handling, shared menu profiles, and the package
boundary checker. The documentation links/headings, 311-source boundary audit,
and diff formatting passed. Self-review checked the final additions against
these existing owners. File hashes confirmed only the five intended documentation
files changed. This checkpoint verifies guidance and existing enforcement.

Next action is to apply these rules to the next user-directed UI slice.
No feature wiring or editor integration step is authorized by this checkpoint.

## Previous picker corner radius

The Emoji and Image tabs and Remove button use the card radius minus
the uniform tab bar inset (12px − 6px = 6px). The active indicator remains
centered on the divider. The packaged stylesheet assertion covers the
uniform inset and derived radius. The focused bundled startup test,
boundary audit, and diff check passed on macOS. The matching Markdown
change is in the writable main checkout at base 6b79e92b8. Its focused
stylesheet tests passed, and its patch passed git apply --check against
the primary Markdown checkout. Native visual review is pending.

## Previous tab bar outer padding

The Emoji footer has 12px outer padding below and on each side of the
category buttons. The tab bar now matches that with 12px above and on each
side. The inner gap before its divider is 3.5px.
The emitted stylesheet check passed for the card and tab-bar insets.
Real CLI/MCP acceptance, package boundaries, and diff formatting passed.

## Previous picker button sizing

The icon picker uses small tabs and a small Remove button. They share the
Image footer's 24px height, 12px font, and 16px line height. Other Tabs
callers continue to use the large default.
The packaged picker check verified both small-size classes and the
emitted tab dimensions. Real CLI/MCP acceptance, package boundaries,
and diff formatting passed.

## Previous mock data emoji update

Project kickoff uses an orange in the header, breadcrumb and sidebar sample.
Reading list uses noodles and the design tag uses broccoli. The picker
check uses mango. AGENTS records the mock emoji preference for future work.
The packaged UI, real CLI/MCP acceptance, boundary audit, and diff formatting
checks passed.

## Previous two-tab picker restoration

The user finished checking the single-source layouts. The page preview
now uses the shared IconPicker default with Emoji and Image tabs.
The packaged UI test passed for both tabs, selection, removal, and adding
an icon back. Its fit-content assertion now checks the declaration within
the rule regardless of ordering. The real CLI/MCP and boundary checks passed.

## Previous standalone picker width and Image footer

Both standalone pickers use a shared width derived from the eight emoji
category columns, gaps and tray padding (278px with the current tokens,
clamped on narrow viewports). Image-only presents the Image
panel directly. The footer holds a ghost trash button on the left
and Cancel and Save together on the right. The page preview used
`tabs={['image']}` for the visual check.

The rendered Image footer confirmed the ghost class and trash glyph.
The boundary audit and diff formatting passed.

The bundled preview check confirmed the header is absent, the footer
groups are correct, Cancel closes the picker, Remove clears the icon,
and Remove is disabled when the icon is absent. Save starts disabled with
an empty URL. The watched frontend, real CLI/MCP acceptance, and boundary
audit passed.

The bundled width follow-up verified the shared emitted rule on both
standalone modes and the Image footer's icon-only outline-fill trash button.
The watched frontend build, real CLI/MCP acceptance, boundary audit and
diff formatting checks passed. Live macOS width comparison is pending.

## Previous standalone Emoji picker and parity work

Emoji-only mode renders the standalone EmojiTray layout from Markdown
main. Its outline-fill trash button sits beside Search emoji. The picker
omits its tab header in this mode. The bundled UI smoke check verified
the button's position and glyph, removal, and the two-tab presentation.
The watched frontend and real CLI/MCP acceptance checks passed.

The Emoji-only visual check used `tabs={['emoji']}` at the page preview.
The shared component's default is both sources.
The bundled page preview smoke check opened directly to the emoji grid
with no tab strip or Image field. The boundary audit and diff checks passed.

The optional tabs array accepts emoji and image in display order.
Omitting it shows both as before. A single source opens directly without
a tab selector. Changing the source list resets panel state in the same
overlay. An empty list omits the picker. The bundled component smoke
exercise passed both defaults, each single source, live source changes,
explicit ordering, and the empty list.

The side-by-side screenshot exposed the hard-coded 320px width.
Markdown main sizes its picker to the wider panel with its panels in one
grid cell. Main's search and URL fields use the same Input treatment.
Its Image panel uses centered hints and a separate divider with 12px
spacing above and below. Structured now uses those layout rules, a shared
single-line Input, and the page icon's bottom/start anchor.

The packaged test first failed on the URL field's missing Input wrapper.
The corrected run checked the shared field, fit-content width, panel grid,
centered hint, footer divider, and both picker flows. The watched frontend,
real CLI/MCP save/reopen, 311-source boundary audit, Markdown links and
diff formatting passed. The updated picker has not been measured in the
live WebView against the screenshot.

## Previous icon picker implementation

Markdown main's IconPicker supplies Emoji and Image tabs. Structured uses
the same Emojibase version, projected fields, search, category navigation
and skin tones alongside the Image tab. The Image tab accepts a browser
file selection or a validated URL. The shared Overlay, Tabs, Button, and
AppThumbnail components handle presentation. One window-local identity
drives the header and breadcrumb. Removing it exposes the catalog's
Change icon entry in the title-section menu. Pending image validation
cancels on exit, and selected local object URLs are released on replacement
or removal.

The pinned dependency and peer were installed from the local cache using
main's versions and integrity entries. The watched and packaged frontend
share the Emojibase projection. The focused suite passed picker opening,
emoji search and selection, both tabs, image URL validation, local file
selection, object URL cleanup, removal, and adding an icon back. Image load
events and the file selection were simulated in the bundled DOM test. The
watched frontend, restored and split editor, real CLI/MCP save/reopen,
typecheck, 310-source boundary audit and Markdown links passed. Live
WebView rendering and the native file dialog are pending.

## Previous title-section CSS comparison

Source comparison found the same 24 × 16px footprint and horizontal
16px icon. Main's Button defaults to large (10px radius); Structured's
OverflowMenu defaults to small (6px radius). Main's base Button style
also resets the native appearance and centers contents in an inline-flex
box. Structured now uses the large variant within the compact slot, applies
the native reset and flex alignment to that trigger, and uses main's typeface,
smoothing and control-row layer order in the title section.

The packaged regression reproduced the small variant before the change.
The corrected run checked the large outline-fill variant, 16px horizontal
glyph, and emitted 24 × 16px size and centering rules. The real CLI/MCP
save/reopen check, 306-source boundary audit and diff formatting passed.
Direct macOS visual comparison is pending.

## Previous title-section control and icon

Markdown main places a compact More actions button beside the note's emoji,
revealed by header hover or keyboard focus. With an emoji already set, a
plain note offers Cover image, Description, and Properties. Structured now
uses the shared OverflowMenu with a title-section profile in the shared
catalog. The title-section trigger explicitly uses the horizontal ellipsis
at the user's request. The three sample choices are disabled.

The icon follow-up passed the packaged menu check for the horizontal
title-section glyph and vertical topbar glyph, the real CLI/MCP check,
the 306-source boundary audit, and diff formatting.

The packaged test first failed on the missing button. The corrected run
passed placement beside the emoji, keyboard opening, item order and icons,
disabled activation, Escape dismissal and focus return. The emitted stylesheet
includes reveal rules for hover, keyboard focus, and an open menu. Existing
note profile, restored editor, split navigation and real CLI/MCP save/reopen
checks passed on pinned Node 24.22.1. Typecheck, the 306-source boundary audit,
Markdown links and diff formatting passed. Native hover and placement need
direct observation.

## Previous Page header preview

Markdown main separates the title section, title, and header controls.
Its read-only presentation uses a centered content column, the 40px top
inset, a 72px identity slot, and the shared medium title tokens.
Structured's reusable PageHeader uses those values and AppIcon. The
Project kickoff sample renders only in an empty navigation layout so
restored panes continue to own their title and scroll viewport.

The packaged test first failed on the missing header. The final focused
run passed for the heading, emoji, emitted layout styles, loader/error,
restored editor, tab/split navigation, the package graph, and real CLI/MCP
save/conflict/reopen. Typecheck, the 305-source boundary audit, Markdown
links and diff formatting passed. Native header appearance needs direct
observation.

## Previous Page topbar More actions

Markdown main uses a medium vertical-ellipsis button in the trailing slot,
active while open, with a bottom/end anchored OverflowMenu. Structured uses
that placement through the existing OverflowMenu and builds all rows from
the shared note profile using the same sample as its breadcrumb. No handlers
are supplied, so menu items are disabled. Main's choices that depend on
page-specific Lock or References capabilities are deferred. The shared
profile retains Rename and Change icon because the Structured preview has
no equivalent page header controls.

The packaged test failed before the change on the missing trigger. The
final focused run passed menu parity with the sidebar (items, order, icons
and dividers), disabled activation, placement, focus restoration, dismissal,
restored editor, tab/split behavior, the resource catalog test and real
CLI/MCP save/conflict/reopen. Types, the 304-source boundary audit, Markdown
links and diff formatting passed. Live Mac placement remains unverified.

## Previous collapsed sidebar handle correction

Markdown main docks a 20px hit area to the window edge and places the 6px
bar 11px from that edge. Structured used an 8px hit area and centred the
bar 1px from the edge. The compiled stylesheet reproduced the 8px
target before the correction. Structured now uses the 20px target and
the same bar placement, keeping the 8px Page gutter.

The packaged UI and CSS check and real CLI/MCP save/conflict/reopen
check passed with pinned Node 24.22.1. The 303-source boundary audit
and diff formatting passed. Physical placement in the macOS WebView
still needs direct observation.

## Previous sidebar resize handle implementation

Markdown main's handle uses native Pointer Events and pointer capture to
distinguish a click from a resize. Structured has no installed layout
splitter. The handle now uses the same browser APIs and visual treatment
with the existing workspace slot and toggle. It uses the measured width
as the drag baseline, keeps the 280–500px range where the viewport allows
it, and enforces the current half-window cap. A cancelled or lost capture
ends resizing without a toggle. The width lives in the window's React state.
The collapsed handle fits in the existing 8px Page gutter. The slot's
browser-reported flex-basis transition hides it during the slide. The Page,
its editor and the sidebar contents retain their DOM and lifecycle owners.

The packaged test first failed on the absent handle. The corrected
focused run passed the packaged resize, bounds, pointer ownership, slide
visibility, collapse/reopen and emitted stylesheet checks, restored editor
and split navigation, and real CLI/MCP save/conflict/reopen. Core/runtime
types, the 303-source boundary audit, Markdown links and diff formatting
passed. An isolated Chrome check timed out at startup, and a minimal
headless probe aborted before rendering. Real WebView hit testing and
paint remain pending.

## Previous breadcrumb location menu

The packaged test reproduced the reported issue: the preview was a span.
The breadcrumb is now a button that opens the shared Overlay and Menu
with sample locations. The current page carries the tick, and the sample
entries are disabled while live navigation is deferred. The native Page
is layered above the window drag strip. The topbar uses Tauri 2.12.5's
subtree drag region, which skips native buttons. There are no new gesture
handlers, command definitions or persistence changes.

The packaged startup check passed for caret clicks, menu contents, outside
dismissal, Escape with focus return, native markup and emitted CSS. The
restored editor and split navigation check and bundled CLI/MCP
save/conflict/reopen check passed with pinned Node 24.22.1. A simulated run
of the pinned Tauri script kept clicks on the caret out of native drag and
admitted drag and double-click on the topbar background. The package
boundary audit, typecheck, Markdown links and diff formatting passed.
Direct macOS WebView click and window gesture observation is pending.

## Previous static breadcrumb preview

Mounted a static PageBreadcrumb in the Page topbar’s leading slot. It follows
main’s compact title/icon treatment, caret for a nested path, and 160px maximum
width. The history buttons retain their width while the title can ellipsize.
The page feature sample is Space / Projects / Project kickoff and is independent
of actual editor and sidebar selection. It carries the path as title metadata.
The preview is noninteractive. The ancestor dropdown and live navigation are
outside this slice.

The first packaged UI assertion failed because the preview had not been mounted.
The final pinned Node 24.22.1 run passed 3/3 checks for the packaged breadcrumb
and emitted CSS, restored editor and split navigation, and actual CLI/MCP
save/conflict/reopen. The 302-source architecture audit, Markdown links and
formatting checks passed. The component depends on the shared AppIcon and
tokens. Native truncation and rendering remain visually unverified.

## Previous Back and Forward implementation

Added disabled Back and Forward buttons in `PageTopBar.jsx`. The shared Button
and AppIcon provide the medium ghost style and arrow icons. The pair sits in the
leading slot with main’s 2px spacing and accessible names. There are no history
handlers, shortcuts or persistence changes. The existing collapsed-sidebar
clearance and native drag owner are unchanged.

The packaged startup test failed on the missing controls before the change.
Three focused pinned Node v24.22.1 tests then passed for the packaged controls,
restored editor, tab/split behavior and real CLI/MCP save/conflict/reopen. The
300-source architecture audit, Markdown links and diff formatting passed.
Native visual appearance remains unverified.

## Previous sidebar toggle implementation

Enabled the stationary sidebar toggle with the existing shared Button and icon.
The workspace owns one in-memory visibility flag. The sidebar slot animates
its width with the shared motion settings, becomes inert on collapse, and
keeps its contents mounted. The Page expands while the sidebar is hidden,
with main’s left gutter and toggle clearance. Reduced-motion disables the
slide. macOS keeps the existing traffic-light and drag-strip geometry. The
user deferred saving and restoring UI state. New app sessions start expanded.

The packaged startup assertion failed with the original disabled toggle.
Four focused pinned Node v24.22.1 integration tests passed after the change,
covering collapse/reopen, focus, stable Page and editor DOM, retained calendar
view, split readiness and real CLI/MCP save/conflict/reopen. An isolated check
verified emitted CSS for the zero-width slot, stationary toggle, gutter and
reduced-motion behavior. Core/runtime types, the 300-source boundary audit,
Markdown links and diff formatting passed. Native animation and pixel
appearance remain unverified.

## Previous Page topbar implementation

Imported `components/page/PageTopBar.jsx` and adjacent CSS. The Page composition
renders the topbar before its content viewport, with empty leading, menu and
trailing slots. Its minimum height uses main’s 28px medium control and 8px padding
on each edge. It inherits the document surface. Removed the temporary 64px macOS
content inset so the mounted topbar owns that space. The window drag strip remains
the gesture owner, and the loader keeps its clearance. Breadcrumbs, navigation
controls, status and the resource menu are outside this slice.

The emitted-app test failed before the topbar was mounted. The final five
focused tests passed with pinned Node 24.22.1, covering the empty topbar in the
Page frame, restored editor panes, split readiness, shared CSS and real CLI/MCP
save/conflict/reopen. Core/runtime types, 299-source boundary audit, 164 local
links and diff format checks passed. Review found one topbar and one native
drag owner. The Page content retains its existing scroll ownership. Native
appearance remains unverified.

## Previous Page gutter correction

Main’s AppLayout uses 8px around the page along its top, right and bottom edges.
The previous Structured pass removed the oversized top gap, leaving zero top
gutter. The Page area now applies the shared 8px token on both block edges and
its inline end. The macOS editor inset remains inside the Page frame, independent
of the outer gaps.

Checked the bundled CSS in macOS and standard shell variants. The packaged
startup/restored-editor and emitted-CSS checks passed. Diff formatting and
Markdown links also passed. No native visual observation was made.

## Previous Page height correction

Removed the 64px macOS top margin from the Page area and moved the equivalent
editor clearance inside the Page frame, below the native drag strip. Initially
removed the bottom gutter when interpreting full height. The user flagged it,
and the 8px bottom gutter was restored alongside the existing right gutter.

Verified the final emitted stylesheet has zero top margin, both 8px gutters,
and the internal macOS inset. Packaged startup/restored-editor and emitted-CSS
checks passed on the final tree. The watched frontend and real peer-write check
passed during the same task. Dependent navigation, storage and window gesture
owners are unaffected by this layout-only change. Native paint was not observed.

## Previous Page composition

Mounted the shared Page frame in the live workspace. The previous import added
the component and stylesheet but did not render it. The existing page-area now
shows a blank document surface in a fresh workspace and hosts the same Panels
when notes are restored. A small right and bottom gutter exposes the frame’s
edge. The outer Page viewport clips, while existing panes keep their own
scroll areas. No new page content or editor wiring was introduced.

The packaged startup regression failed against the previous import-only app and
passed after mounting. Five focused pinned Node v24.22.1 checks passed, covering
the empty frame, restored editor inside the frame, shared CSS, split/tab layout,
retained editor identity and focus, and actual CLI/MCP save/conflict/reopen.
Core/runtime types, the 298-source boundary audit and diff formatting passed.
Reviewed editor menus and drag overlays, which continue to render through their
existing owners. Native visual appearance has not been observed.

## Previous Page import

Reviewed main at 6b79e92b8. Page.tsx mixes the visual frame with topbar, cover,
title, focus, file-drop, and legacy scroll management. The reusable part is the
outer frame, document surface, and content viewport. AppLayout.tsx assembles the
older app’s window/sidebar, page host, dialogs and native adapters. Structured’s
WindowFrame, workspace, and page-area already own that composition boundary.
Main’s PageBody is for arranging content within the frame, so it can be adopted
when this app has page content to lay out.

Imported `components/page/Page.jsx` and adjacent `Page.css`. The frame uses
main’s rounded document, ring and shadow through the existing theme tokens.
It provides one empty content viewport and accepts caller-provided children.
Registered Page.css through the existing shared stylesheet used by both build
paths. This is an import only. The live workspace does not mount it yet.

Verified an isolated esbuild/React render of empty Page with its bundled CSS in
both themes. Checked the empty viewport, token assignments and scroll ownership.
Three focused packaged/watched integration tests passed, including the restored
editor, emitted styles and shared peer writes. The 298-source boundary audit and
diff formatting passed. Source review confirms no legacy AppLayout, PageHost,
controller, editor, or platform dependency. No native visual pass is claimed.

## Previous background review

Compared main’s theme, base stylesheet and AppLayout/Page styles with the
Structured startup and restored editor. Both branches have the same palette.
Structured applied primary at the document root, so transparent shell regions
painted with the document surface. Main uses secondary for the root and shell
and primary for the document itself.

The shared stylesheet now uses secondary for the root and window shell, with
matching first-paint light/dark fallbacks. The loader and sidebar already use
secondary. The existing editor panes explicitly use primary. The empty workspace
and reserved header area take the shell color. The palette and geometry are
unchanged. No native changes, extra theme tokens, or new assets were needed.

The emitted stylesheet assertion failed on the original light fallback and
passed after correction. Three focused tests passed with pinned Node v24.22.1:
watched frontend serving and real peer writes, packaged startup/sidebar with
system theme change and restored editor, and emitted CSS surface/token checks.
The 297-source architecture audit and diff formatting passed. The review traced
the existing CSS entry through packaged and watched builds. This is stylesheet
verification; native screen paint was not observed.

## Previous Help menu implementation

The footer Help button opens a medium menu above the trigger. The shared catalog
owns Keyboard shortcuts, Markdown guide, Contact Us and Privacy Policy, along
with main’s keyboard, option, chat and lock icons and order. The Help launcher
profile feeds the existing launcher builder. SidebarHelpMenu owns the open state
and renders the shared OverflowMenu. All four items are disabled until their
flows are connected. The UI does not open dialogs or public URLs in this slice.

The new packaged UI assertion failed against the original disabled Help button.
The final filtered Node v24.22.1 run passed 7/7 checks, including the emitted
Help trigger, labels, icons, order, placement, disabled items, Escape focus return,
outside dismissal, existing sidebar menus and real CLI/MCP save/conflict/reopen.
Core/runtime types, the strict menu graph with local React declarations,
297-source boundaries, 164 Markdown links and diff formatting passed. The menu
uses existing assets and focus/geometry behavior. Core, storage and native
ownership stay with the existing paths. Native visual verification remains open.

## Previous Space menu implementation

The footer Space selector now opens a medium menu above its Entry trigger. The
current Space reuses the displayed avatar and title and has a checkmark. It is
informational and skipped by keyboard navigation. New space and Settings come
from the shared catalog and Space launcher profile, with a divider before
Settings. Both actions are disabled pending their flows. The view displays the
current placeholder Space while the workspace registry hookup is still pending.

The Space and Create profiles reuse one launcher builder for catalog projection,
availability and selection. The footer uses Overlay and OverflowMenuBody. The
menu body accepts a leading informational row through its usual children slot.
No new style or native mechanism was needed. Content persistence and resource
handler bindings keep their current owners.

Verification on the uncommitted tree: the original packaged UI failed on the
missing trigger state. The final filtered pinned Node v24.22.1 run passed 7/7
checks, covering catalog routing, above-trigger placement, avatar and current
space state, disabled actions, Escape and outside dismissal, other sidebar
menus, and real CLI/MCP save/conflict/reopen. Core/runtime types, strict menu
types using local React declarations, 296-source boundary audit, 164 local
links and diff format passed. Native menu appearance remains unverified.

## Previous Create catalog integration

Create now uses the shared action catalog. `resourceActions.ts` defines the
seven launcher actions with labels, icons and groups. `resourceMenuProfiles.ts`
sets the Create profile and heading. `buildCreateMenu` and `buildResourceMenu`
share catalog ordering, dividers and availability checks. Launcher handlers
receive no resource ID. Existing resource handlers retain their bound ID.

The sidebar now uses the shared OverflowMenu with its own Create trigger options
and open state. The duplicate sidebar item list and renderer are removed. Main’s
appearance, order, trigger and focus behavior are preserved. The seven choices
remain disabled pending real flows.

User confirmed the repo structure governs future ports even if Markdown main
uses a different implementation. Root AGENTS.md now says to use main for
appearance and behavior and follow Structured’s architecture and naming rules.
The architecture guide records the launcher profile and shared builder.

Verification on the uncommitted worktree: six focused tests passed, including
both menu profile paths, actual bundled sidebar UI, and real CLI/MCP save,
conflict and reopen checks. The packaged sidebar test also passed after the
final optional menu label adjustment. Core/runtime types, the strict shared
menu graph check with local React declarations supplied, 295-source architecture
boundaries, Markdown links and diff formatting passed. No new dependencies,
assets, content writes or ownership changes. Native visual verification remains
outside the automated checks.

## Previous Create menu implementation

Implemented the sidebar Create menu on 2026-12-17. Read-only review of main
Controls.tsx and its tests established the Create new heading, medium menu,
bottom/start anchoring, notePencil trigger without a caret, and ordered choices
Note, Today’s daily note (calendarToday), Task, Folder, Tag, then Template and
Upload after one divider. These are now rendered by SidebarCreateMenu.jsx.

WorkspaceSidebar replaces only its disabled Create placeholder with that
launcher. The sidebar-owned component composes the existing Button, Overlay,
Menu, MenuGroupTitle and MenuItem, owning only its open state and anchor ref.
Unavailable creation choices remain disabled without fake callbacks. Existing
Overlay/Menu own placement, dismissal, keyboard admission and focus return.
No resource is targeted, so the per-resource catalog remains the single owner
of its existing resource actions. Search and other menus are unchanged.

Verification on the uncommitted task tree:

- The packaged startup assertion failed against the old disabled Create button.
- Final pinned Node v24.22.1 filtered integration run passed 2/2 tests, including
  packaged sidebar/retained-editor behavior and actual CLI/MCP conflict, UI save
  and same-session window reopen.
- Packaged UI checks cover enabled trigger, active/expanded state, no caret,
  main's labels/icons/grouping, medium menu, disabled actions not dispatching,
  keyboard entry, disabled-item navigation, Escape focus return, Tab exit,
  pointer outside dismissal, toggle/reopen and stable Notes/Daily Notes tabs.
- Strict Core/runtime TypeScript, 295-source boundary audit and diff checks pass.

Completion self-review found one launcher/menu owner, shared focus/geometry
mechanisms, no new CSS/assets/dependencies, and no content or command writes.
The emitted browser bundle includes the component. No Core, editor, persistence,
CLI/MCP ownership or native code changed. Native menu appearance remains within
the existing scoped sidebar visual checks; no native acceptance is claimed.

## Previous Daily Notes presentation

Implemented the Daily Notes empty presentation on 2026-12-17.
Source review found that Markdown main uses a muted Start typing… date row for
empty Daily Notes and synthesizes a virtual Today row when no real note exists.
It does not show a separate empty-list sentence. Structured samples had given
today the nonempty label Today, and the renderer omitted both behaviors.

DailyNotesList now renders main's placeholder classes and tertiary token for
blank/whitespace labels. The sample Today title is blank so the placeholder is
visible in the populated prototype. groupDailyNotes includes a virtual Today
only when today has no real entry, without mutating input or duplicating today.
That virtual row has no resource menu. Calendar Today selection can select it
without creating a page. Real empty-note menus and saved-note calendar dots stay
available. The date label, chronology and earlier/upcoming controls are retained.

Verification on the uncommitted task tree:

- The packaged startup/sidebar regression failed on the missing placeholder
  before correction, then passed after the renderer/sample/CSS change.
- Final pinned Node v24.22.1 filtered run passed 2/2 integration tests, including
  the packaged sidebar/calendar/system themes/restored editor and real CLI/MCP
  save/conflict/window-context reopen. The emitted CSS contains the placeholder
  rule using --foreground-tertiary.
- An isolated esbuild/jsdom render of actual DailyNotesView passed empty input,
  virtual Today/no menu/no saved-note dot, calendar selection, real Today without
  duplication, and blank real-note placeholder retaining its menu.
- Strict Core/runtime TypeScript, 294-source boundaries and diff checks passed.

Completion self-review confirms one shared Entry/date renderer, existing row
navigation and menu builder, and view-only fallback state. No domain commands,
Core/storage/history/native paths, assets or dependencies were added or changed.
Native appearance remains scoped to the existing pending sidebar observations;
no native visual acceptance is inferred from jsdom/CSS assertions.

## Previous main patch diagnosis

The main counterpart is now present in the separate Markdown main working tree
at HEAD da4221494. Read-only diagnosis of the user's patch rejection confirmed
only Overlay.tsx and Overlay.test.tsx are modified. The exact git diff bytes match
the delivered 8287-byte patch, reverse apply --check succeeds and diff --check
passes. Reapplying is rejected because those changes are already present. No
assumption is made about which earlier operation applied them.

The matching candidate had passed all 74 Overlay tests in the isolated clone,
following a demonstrated immediate-dismissal failure on the original source.
No tests were rerun solely for this patch-status diagnosis. No commit or push
was performed. Native Mac interaction and final main acceptance gates remain
unrun. Main retains the pending source/test changes without another patch.

The isolated candidate remains at
`/var/folders/d6/gnzkbxz91q56n2jqjf8c477h0000gp/T/clutter-main-menu-ban2mcin/Clutter`
on `testing/immediate-overlay-dismissal`. The delivered patch remains at
`/Users/sivakuv3/Documents/Codex/2026-12-16/new-chat/main-menu-dismissal.patch`
and Library `libfile_a4e070335fc881919650a748ff3850ae` version 0. Original direct
writes were blocked by the session approval settings; the current main state
was inspected read-only after the user's Terminal output.

## Structured implementation

Implemented the shared drag-strip dismissal correction on 2026-12-17.
Investigation confirmed an imported `DOUBLE_CLICK_WINDOW_MS = 350` timer delayed
only drag-strip dismissal. Ordinary backdrop clicks called onClose immediately.
Reviewed read-only Markdown main and pinned Tauri 2.12.5 drag.js in the verified
Cargo cache. Tauri owns dragging on mousedown and Mac double-click maximization
on mouseup.

Removed the timeout, its cancellation effect/ref and the duplicate drag-strip
close branch. Every stationary backdrop click now uses the same immediate close
path. Existing screen-travel exclusion still ignores a completed window drag,
including one whose final click lands on the backdrop. The menu closes on the
first click of a double-click. Native gesture events and the persistent host drag
strip remain intact. No copied Tauri handler, native workaround or new dependency.

The actual packaged sidebar regression failed before the change with the named
immediate-dismissal assertion and passed after. It also checks moved gestures,
unprevented press/release events, the persistent host strip and second-click event
routing. These synthetic events do not establish native WebKit click counting.
The first filtered all-file invocation was interrupted after stalling during DOM
assertion reporting. The direct-file assertion uses a boolean and then reproduced
the expected failure without serializing React's DOM graph.

Verification complete on the uncommitted task tree:

- Direct pinned Node v24.22.1 focused startup/sidebar regression failed before
  correction and passed afterward.
- Pinned Node `--test` for `foundation-desktop.test.mjs` and
  `resource-menu.test.mjs` passed 33/33 without failures, skips or force-exit.
  This covers emitted React/PM/Overlay, packaged CSS, real Core/SQLite and CLI/MCP
  peers, save/conflict/reopen, close/protection, resource menus and system themes.
- `npm run typecheck` passed for strict Core/runtime TypeScript.
- `npm run check:boundaries` passed for 294 source files.
- Final documentation-link and diff-format checks passed.

Completion review: one immediate backdrop close path, existing top-layer and
non-dismissible guards, existing movement filter and focus restoration. Removed
all double-click timeout/cancellation machinery from the shared Overlay. No
semantic/Core/history/persistence/native ownership changes, new assets or runtime
dependencies. Actual emitted-app regression verifies source delivery. Relevant
real peer clients passed within the packaged tests. Native first-click paint,
WebKit click counting and drag/double-click geometry remain a scoped Mac check.
A native rebuild is unnecessary for this frontend-only change.

## Previous documentation cleanup

Documentation cleanup implemented on 2026-12-17. Removed the obsolete foundation
CHANGELOG and separator 62/63 guides. Retained their machine-readable evidence
and the current selected-object contract. Removed old patch-application sequences,
completed-check reminders, obsolete host candidates and references to deleted
research specifications. Current guides describe the sample UI, restored editor,
implemented capabilities and scoped verification accurately.

Updated the product/research handoff to defer to approved Stage 3 and table rules.
Preserved unresolved product questions and native checks without replaying prior
accepted checks. Historical implementation reports retain their source-scoped
results and failure explanations. No product source was edited for this task.

Verification completed for this documentation cleanup:

- Local Markdown path and heading check passed across 42 documents and 164 links.
- `npm run check:boundaries` passed for 294 source files.
- `git diff --check` passed after removing two trailing blank lines.
- The earlier 274/274 source suite remains recorded at its original scope.
  No product tests were rerun for documentation-only edits.

Completion review found one current architecture/contract path, removed conflicting
handoff directives and preserved UI/CLI/MCP evidence at its original scope. No
runtime dependencies, assets, ownership boundaries or accepted behavior changed.

## Previous UI implementation record

Reviewed Markdown main `da4221494`: Daily Notes use Change icon, Save as
template, Reveal in Finder, Copy path, and Move to archive. Tasks use Edit,
Show in note, Due date, Duplicate, and Delete. Task completion stays on its
checkbox. Tags use Rename, Change icon, Pin/Unpin, and Delete. Matching
tag lines use Show in note. Enter each action definition once, keep profile
membership separate, and apply catalog group order in the builder. Preview
unwired actions as disabled. Reuse the sample note favorite handler for
note rows in Tags. No live resource writes in this slice.

Implemented profile membership in `resourceMenuProfiles.ts` and group
order in the shared catalog. All active sidebar views share the same
row-trigger and right-click menu path. Tagged note rows use the same
sample favorite menu as the Notes tree and Favorites. Asset membership
covers the local-file menu for later use; the Assets shortcut remains
display-only. The permanent architecture guide and root `AGENTS.md`
state where to update membership, order, labels, and execution.

Focused checks passed for each profile, group boundaries, due-date and
Pin/Unpin state, optional asset download, and the packaged Daily Note,
Task, Tag, tagged note, and matching-line menus. The real CLI/MCP peer
test passed. Strict checks of the new menu files, repo types, and
294-source architecture checks passed.
The full suite passed 274/274. The final packaged rerun also exercised
removing and restoring a sample favorite from a tagged note's menu.
Native macOS visual behavior was not rechecked.

Shared menu plan: declare action IDs, labels, icons, groups, and order once.
Render with the existing Menu and Overlay. Build enabled actions from the
supplied handlers and dispatch to the exact bound resource ID. Keep folder
sort as a sidebar choice and wire only the existing in-session sample
favorite operation. Record the permanent rules in the architecture guide
and root `AGENTS.md`.

Implemented `resourceActions.ts` and `buildResourceMenu.ts` under
`features/resource-actions/`. Notes, Favorites, and the folder rows use
the same builder and the existing Overlay/Menu. The action ID dispatches
only when a handler is supplied, with the resource ID captured at build
time. Folder sorting stays in the sidebar; its panel choices are
namespaced in the built menu. Sample favorites run against the current
window state via the sample data adapter. Removed the old combined
sidebar menu list. The architecture guide and root `AGENTS.md` require
future note menu callers to reuse these definitions and the shared Core
path for real data operations.

Focused checks passed for labels, group dividers, enabled and disabled
items, exact target dispatch, and folder sort panel choices. The packaged
app shows identical note items through tree overflow, Favorites overflow,
and tree context-menu entry points. Execution preserves an unrelated note
selection. Strict type checks for the new menu files, repository types,
292-file architecture checks, emitted-menu integration, and the real
CLI/MCP editor test passed.
The full Structured suite passed 273/273. The packaged browser graph
includes the shared builder and action definitions. This change had no
new native visual observation.

Structural baseline: the sidebar has 24 files under shared components.
Move its view-specific files into Notes, Daily Notes, Tasks and Tags
subfolders, keep shared sidebar rows/layout at the feature root and move
fixture records into `samples/`. Keep the stylesheet entry and its
existing cascade order. Extend the checker to scan TSX and enforce the
shared UI dependency direction. The legacy native verification app was
identified as a separate cleanup during review.

Moved the 24 sidebar files into `features/sidebar/`. The four views
have their own folders, and their sample records share `samples/`.
Shared CSS is registered directly at the UI entry. Its emitted bytes
match the original import order. Updated all call sites for
`menuContext.ts` and `useOverlayInteractions.ts`. Root `AGENTS.md`
owns the required placement and naming rules. The permanent architecture
guide and agent prompts point to those rules.

Type and dependency checks pass across 290 source files. A TSX fixture
confirmed the checker rejects shared component imports of features and
accepts a feature importing a shared component. Verified the moved paths
against the browser entry and stylesheet imports.
The full Structured suite passed 271/271, including the watched frontend,
packaged sidebar and menus, and real CLI/MCP checks. No new native visual
observations were made during the file move.

Overlay and menu review: retain existing measured placement and edge flips,
stack ordering, topmost keyboard/backdrop dismissal, modal inertness, focus
restoration and successor detection, menu active descendant and nested
submenu/panel behavior. Main's desktop drag strip is supplied by the
Structured window frame through context. Leave editor-specific overlay
scope and block-menu adapters out of this port. Use the same 16px collision
padding for menu sizing and positioning. Separate the context-menu geometry
point from its real row focus target. Keep current per-open animation-frame
tracking for moving anchors and retain native focus behavior.

Notes has the first UI wiring: folder header, folder rows and note rows
share OverflowMenu and their existing Entry context path. Name sorting
and Manual order at both levels, and toggling sample note favorites,
are window-local. Keep the fixture's existing Manual order as the initial
presentation. Preview other established options disabled until the
Structured commands and metadata exist.

The bundled tests verify button and context-point opening, keyboard focus
return, disabled-item traversal, edge flipping with controlled geometry,
the folder Sort by panel's Escape behavior, click-outside dismissal, menu
styles in the served stylesheet, and sample sorting and favorite state.
A separate emitted browser check verified a centered modal with an inert
background, Tab focus containment, submenu navigation and focus return.
All 271 Structured tests passed, including the shared UI/CLI/MCP persistence
tests. Repository types, strict checks of the port against React typings,
the browser import graph, architecture boundaries and diff checks passed.
No native WebKit visuals or dragging were exercised in this slice.

Tags sidebar implemented: main has one New shortcut, a conditional Pinned
section, used tags under Others when Pinned exists, and a Tidy divider
above unused tags. Pinned tags remain pinned when unused. Tags start
collapsed and expand to note entries and individual matching lines.
The count is distinct notes. Notes folders and Tags now share
TreeEntryLeading and its hover/visible-focus CSS. Both also share the
sample note entry. Reused Entry, CountBadge, and roving navigation.
Sample note selection is window-local.
Tag collection and inline-context navigation, the New and Tidy actions,
and overflow menus remain display-only.

Bundled checks cover Tags activation, section order and retained state,
distinct counts, caret and arrow navigation, note/context rows, Tidy
placement and asset delivery, and a stable restored editor. Static
rendering checked the empty state and used tags without a Pinned group.
Focused tests passed 15/15, including the real CLI/MCP client test.
Types, 271-source architecture checks, and diff checks passed. Reviewed
the shared disclosure and note row imports and removed the old
folder-only implementation. No Core, persistence, platform or dependency
changes. Native macOS presentation remains unverified.

Tasks sidebar implemented: main has New, Inbox, and Tasks shortcuts, with the
incomplete count on Tasks. Today is always visible and has an empty
message. Overdue, Upcoming, and Unplanned are conditional and collapsible,
with a ten-item default cap. The tab dot tracks due-today and overdue
tasks. Reused the existing sidebar sections, entries, buttons, cap row,
badge and roving navigation. Ported the presentation-only Checkbox from main.
Sample completion updates the visible rows, total, and indicator during the
window session. The shortcuts are display-only and the overflow buttons are
disabled. No Core, editor, persistence, platform, or dependency changes.

The bundled startup test verifies the shortcuts, ordered sections, time
label, row focus, collapse, cap, empty Today state, count/dot updates and
state retained across tab switches. It exercises completion alongside a
restored editor and confirms the Checkbox and due-date rules are emitted.
The full Structured suite passed 271/271, including the real CLI/MCP test
for the shared editor path. Type checks, architecture checks across 269 source files,
and diff checks passed. Native macOS visual verification is pending.

Sidebar Entry action and count wiring. Main places folder counts in
Entry's trailing slot, which gives way to row actions while hovered or
keyboard-focused. Imported CountBadge and sidebar hover/visible-focus
rules. Counts are direct children of each sample folder and ignore
the visible-row cap. Use the existing Button for toolbar, footer and
toggle controls. The Folders heading and folder entries have plus and
overflow buttons. Notes and Daily Notes entries have overflow buttons.
Action glyphs, labels, and slots match main. Action buttons are disabled
until the commands are wired. The pencil-only Create button and keyboard
focus rules remain in place.

Focused tests passed for bundled startup, the folder count and its
independence from the row cap, action slots in both views, stylesheet
delivery, and real CLI/MCP updates. Type checks, architecture checks
across 267 source files, and diff checks passed. Visual confirmation of
hover and focus in the native Mac app is pending.

Sticky caret cause: the imported FolderLeading stylesheet activates the
icon/caret swap on `:has(:focus)`, so a mouse-focused disclosure button
keeps the caret visible after hover leaves. Sidebar section headings had
the equivalent `:focus-within` rule. Use hover, the row's own
`:focus-visible`, or a keyboard-visible descendant to reveal. Keep
pointer and keyboard activation on the same native controls; no blur,
pointer tracking, or hover reset workaround. The older overlay-input
fallback in the folder stylesheet has no writer in Structured.
The packaged CSS checks passed for the resting icon, keyboard-visible
caret, and hit testing. The focused emitted-sidebar and real CLI/MCP
checks passed 15/15, along with strict types, 265-source boundary checks
and diff checks. Chrome headless aborted before page load from this
execution context, so native mouse interaction remains unverified.
No row events, keyboard navigation, data or persistence paths changed.

Create's added down caret and related styles were removed after the user
clarified that main's pencil-only button is the reference. Sidebar list
review confirms Notes has collapsible Favorites and Folders, nested
folders, per-level row caps and separate row focus/activation. Daily Notes
uses an unheaded current-month list bracketed by Show earlier/Show upcoming.
Revealed months have headings, nearest first at either end, and rows ascend
within each month. Earlier is a button beside a divider; upcoming is a full
row. Use these behaviors with local sample data and one set of UI components
ready for a real data source later.

Implemented: sidebar sample data lives in one module and is passed to the
Notes tree and Daily Notes list as presentation records. Notes has the
two collapsible sections, nested folder carets, ten-row caps, selection
and the same arrow-key hierarchy as main. Daily Notes shows Today and
other current-month samples, two earlier and two upcoming month groups,
and the original disclosures. Calendar sample dots/selection can reveal
the matching row using the imported sidebar scroll helper. State survives
switching sidebar tabs within the window. There is no Core or editor
command, persisted setting, or fake page written to the Space.

Compared Space selector CSS again with main. Footer now uses main's
cross-axis alignment, title sizing and weight, primary caret color, and
the initial avatar's surface mix. The existing selector class scopes
these changes to the footer. No changes to general Entry sizing.

Packaged regression covers collapse, arrow navigation, folder caps,
sample selection, earlier/upcoming disclosures, selected calendar
indicators, and calendar reveal of a hidden sample month. It verifies
that switching tabs and selecting sample dates never replaces the real
editor. Full suite passed 271/271, including shared CLI/MCP persistence;
focused run passed 15/15. Types, strict scroll-helper check, 265-source
boundaries, stylesheet delivery and diff checks pass. Native visual
verification remains pending.

Daily Notes calendar implemented: main shows the generic calendar in
SidebarView's navigation slot above its scroll list and starts in week
mode with Sunday as the default week start. Import its date cells, header,
week/month grids, keyboard navigation and local-date helpers. Reuse the
existing shared focus navigation and registry. Keep calendar mode and visible
date local. Accept an optional controlled selection hook for the existing
calendar contract, with no selection or note operations supplied by this
sidebar. Previous, next, Today and week/month browsing remain available.

The packaged startup test verifies the seven-day starting week, six-row
month, Today and next-period controls, arrow focus, and a stable editor on
date clicks. Calendar tests across Los Angeles, New York and Kolkata agree
at DST, leap day and month boundaries. Calendar and Button styles are
served in the existing stylesheet in both packaged and watched modes.
Full regression passed 271/271 and the focused startup rerun passed on the
final source. Strict date-helper/type and 256-source boundary checks pass. No old
Vault, native menu, or preference persistence is imported. Date callbacks
are presentation only. macOS visual verification remains pending.

Daily Notes tab: main uses controlled selection, one shared panel labelled by
the selected tab, and local keyboard focus distinct from activation. The
imported Tabs already implements those interactions and excludes disabled
tabs. Use React state in WorkspaceSidebar instead of copying main's persisted
workspace owner. The Notes view renders only when selected; Daily Notes has
no body content. No page, calendar, storage, or navigation commands.
Packaged tests verify arrows move focus without selecting, native button
activation selects, Notes returns with its content, Tasks stays disabled,
and the same editor remains attached on tab change. Focused startup/shared
CLI/MCP suite passed 15/15. Typecheck, 230-source boundary check and diff
check passed. Tab and panel styling continue through the existing app CSS.

Sidebar footer correction. The Space selector inherited Entry's full
width and a growing content slot, which pushed the caret away from the
name. Main sets the selector width to auto and the content flex basis
to auto. Apply those rules via its existing class and truncate only the
title. Group Help and Archive on the right with main's 2px gap and no
shrink. Use the shared archive icon and keep the control disabled in
this static slice. No new Entry prop or default Entry styles.
The packaged startup test confirms the selector caret and the Help/Archive
pair, with both controls disabled. Emitted CSS checks confirm intrinsic
selector sizing, title truncation, fixed action width and the usual Entry
width elsewhere. Focused startup and shared-client checks passed along with
typecheck, package boundaries and diff checks. macOS appearance is pending.

Sidebar chrome corrected: the 64px native drag element was a flex row,
so the sidebar began below it. The 48px strip now overlays the window
and the sidebar starts at the top. Retained the prior 64px page clearance
and startup frame alignment. The single static toggle uses main's x84/y16
native origin and x16/y16 browser origin with the shared sidebar glyph.
Main's Create button at this revision has the pencil glyph alone. The
shared down caret is included per the user's request. Both controls remain
disabled while the sidebar is static. The Folders empty message matches
main verbatim and the empty Favorites section is omitted as on main.

The packaged startup/restore regression verifies the single toggle,
Create glyph pair, folder copy, absence of empty Favorites, loader,
both themes and stable restored editor. Emitted styles verify the overlay
sits above startup and below sidebar controls with page clearance retained.
Full chrome regression passed 271/271; the focused startup suite passed
15/15 after the copy update. Typecheck, 230-file package boundary and diff
checks pass. No new native
commands, drag handlers, page/editor implementation or data owners.
Actual macOS appearance remains pending.

Static sidebar mounted. It uses main's flex rail beside the existing page area
and the shared 280px sidebar-width token. It mounts inside the loader-covered
workspace below the native drag strip. Notes is selected, with view icons,
Notes shortcuts, empty Favorites and Folders, header actions and a Space
footer. Unavailable controls are static or disabled and out of normal Tab
order. Resize, menus, navigation and project data remain separate wiring.
The test fixture opts out of the static rail to preserve the existing functional
test controls. Production tests exercise the actual rail with an empty workspace
and a restored editor, before and after startup reveal in both system themes.
Main's `AppIcon` renders custom image identities through its private
`IdentityImage` helper and `AppThumbnail`. The public `IconImage` port uses
that resolver/fallback and the existing image presentation hook. Converted all
132 SVGs using the same installed SVGR JSX transform used by main, once at
import, so Structured ships ordinary React source with its existing esbuild.
All 131 original registry IDs render, including the date icon. The original
caret glyph now uses that same registry. Image tests verified the fallback
while loading or on error, image reveal on load, and missing-reference fallback.
The packaged startup regression passes and the real development watcher serves
the sidebar through its existing app.js/style.css routes. A stylesheet entry
assembles the sidebar CSS once, avoiding an unserved app.css output. Types,
230-file package boundary checks and diff checks pass. The full suite passed
271/271 with no failures or skips. The real CLI/MCP test confirmed shared
persistence. macOS window-size and visual checks are pending.

Sidebar skeleton implemented from main. The frame has slots for controls, tabs,
content and the footer. The original controls and footer use app-specific
providers and commands. Reuse their layout without pulling in those owners.
Import generic React primitives with their CSS and the existing local keyboard
helpers. Reuse the original disclosure glyph and token-based styles. Extract
the tab strip's overlay dependency to an optional caller-supplied recovery
predicate so this slice includes no overlay registry or global listener.

Standalone fixture verified the emitted JSX/CSS and Light/Dark theme values,
slot layout structure, tab/panel association, arrow focus without selection,
row Enter activation, nested control ownership, and section collapse.
Production app/stylesheet bundle graphs contain none of the sidebar modules.
Typecheck, 86-file boundary check and diff check pass. The full regression
suite passed 271/271, including real CLI/MCP shared persistence and close checks.
The imported sidebar has
no dependencies on the Structured model or the legacy app. Core commands,
editor history, persistence, and native window behavior stay with the existing
owners. No runtime dependency or build configuration changes.

Startup loader implemented and automated-verified. Main's Spinner geometry and
unmodified stylesheet now live under `packages/ui/src/components/startup/`.
The themed startup frame uses the existing native drag slot. Main mounts its
workspace behind a cover. Structured now follows that approach and removes the
cover after the existing workspace restore, editor surface attachment, first
layout and fonts. Startup content stays inert and editor focus waits for reveal.
The same cover survives those phases without an artificial minimum duration.
Existing errors replace the cover and the guarded close path stays available.
Embedded note media still use their own preview loading/error state.

Verification on the uncommitted tree: `npm test` 271/271 with zero failures or
skips. Emitted startup regression holds window state, editor.open and font
readiness separately, then confirms the mounted editor survives reveal. Both
themes, the error screen and guarded close are covered. Real CLI/MCP peer
tests still verify shared Core and persistence. Strict types, package boundaries
(69 files), diff checks, byte comparison against main's Spinner.css, and a
standalone packaging check of the delivered frame and animation passed.
Completion review found one loader and one startup data path. The native bridge,
editor surface registry, Core, dependencies and owner boundary did not change.
The cover adds only presentation readiness and defers editor focus until reveal.
Actual macOS first paint and transition are pending, with no native launch here.

Sidebar and page import plan, approved before this sidebar slice. Main's
`Sidebar.tsx` imports legacy Application/Vault/native menu and feature
controllers. Reuse its visual structure and CSS by composing a sidebar frame
with header, content and footer slots. Bring over the View, Section/Header and
Entry/EmptyEntry candidates with their small reusable UI dependencies. Keep
existing row activation and keyboard helpers with any imported interactive row
that needs them. No global shortcuts or workspace connections in this slice.

Main's `Page.tsx` contains legacy title, cover, file-drop and focus coordination.
Extract the page/document frame and layout styles. Reuse the standalone
`PageBody` and its styles for arbitrary children. Leave a topbar slot for later
composition. Main's `PageTopBar` currently imports its AppStatus provider.
Defer title editing, cover/properties/collection components, and app behavior.
The existing design-system tokens already supply the body's width variables.

Proposed placement: `packages/ui/src/components/sidebar/` and
`packages/ui/src/components/page/`. Keep styles local to component entries
and import only required shared primitives/assets. Verify standalone bundles and
fixture rendering using both themes, and verify existing app entry and stylesheet
still exclude the new modules before composition.

Native shell implementation (2026-12-17), automated/build verification passed. Shared
`create_window` now uses 1020x920 initial and 600x500 minimum dimensions,
system appearance, and decorated/resizable windows. On macOS, installed Tauri
2.12.5 public builder APIs set Overlay/hidden title/native traffic lights x16/y32.
No custom AppKit alignment adapter was added. Sidebar-relative alignment awaits
the actual sidebar toggle and native geometry evidence.

The native bootstrap marks macOS overlay windows explicitly. Shared React adds
a transparent 64px draggable header slot during loading, error and ready states,
with editor content below it. Other platforms/browser retain their ordinary
layout. Future topbar composition replaces this slot. No gesture handlers or
buttons were added. Tauri's injected built-in drag script owns drag/double-click.
Its two permissions are registered through public runtime CapabilityBuilder,
limited to the exact loopback frontend URL and main/window_* native labels,
with local app URL access disabled. There are no generic window/Core/FS grants.
Initial HTML advertises both color schemes, CSS has system-aware pre-React root
backgrounds, and the existing before-reveal React theme subscription remains.
Stock menus, native close/quit coordinator and one shared Core remain owners.

Verification on the uncommitted tree: `npm test` 271/271 passed, zero failed or
skipped (`/tmp/clutter-native-shell-tests.log`), including emitted startup/error/
restored-editor layout, browser variant, native child bootstrap context, actual
CLI/MCP/shared persistence/conflicts and guarded-close regressions. Strict types,
68-source boundary check and `git diff --check` pass. The first dev-host build
stopped at its existing PID liveness probe with `kill EPERM`; no process was
terminated and no liveness guard bypassed. Used the separate fixed-build path
`npm run desktop:build -- --new --no-launch` successfully, compilation and deep
signature verification passed (`/tmp/clutter-native-shell-build.log`). Candidate
build is `2026-12-17T09-31-28-529Z`. No native launch or native visual pass claimed.
The existing watched locator remains unchanged and needs an explicit --new once
the user has normally closed the prior dev session.

Completion review: window creation remains one shared native mechanism for main
and children; bootstrap carries presentation metadata only. One React shell
composes around the unchanged editor DOM/history/SurfaceRegistry and Core save
path. No duplicate drag, theme subscription, close coordinator or domain owner
added. Existing default titlebar configuration was replaced in that builder;
no parallel native/custom path, dependency, asset or capability set was imported
from Markdown. Built CSS/HTML and generated native source were checked. Standard
decorated platform behavior is retained outside macOS. Native traffic-light
geometry, drag/double-click permission execution, fullscreen/Retina, system
appearance and child-window observation remain pending. Future topbar and measured
sidebar alignment remain scoped to their subsequent UI work.

Native window preparation source review (2026-12-17): compared Markdown `main`
at `fdd3f9f91`, the current Structured builder and installed Tauri 2.12.5 sources,
and official Tauri window/config documentation. No native or UI code changes
were made for this research.

- Main declares Overlay titlebar, hidden title, native traffic-light position
  x16/y32, 1020x920 initial size and 600x500 minimum. Structured creates windows
  dynamically in `create_window`, currently uses standard titlebar/1100x780,
  and does not set a minimum size. Settings belong in that shared builder for
  main and child windows.
- Main also has a native traffic-light alignment adapter. SidebarToggle measures
  its button's vertical center and viewport height on resize/focus, using a
  ResizeObserver, animation frame and a 500ms settling callback. The Rust code
  converts WebView coordinates into AppKit points, adjusts only standard button
  Y origins and skips fullscreen. Static Tauri x/y alone does not describe this
  full behavior. Use built-in APIs first and assess actual geometry before
  proposing a custom adapter in Structured.
- Main's 48px absolute drag strip and topbar wrappers use the built-in drag
  region marker with controls left interactive. Structured currently grants no
  window capabilities to its external loopback frontend. Moving to overlay
  requires narrow drag permissions for the actual window/origin; copying the
  marker alone is insufficient. Tauri provides runtime capability registration.
- Preserve the decorated OS window, standard buttons, rounded corners, shadow,
  fullscreen/resize behavior and current all-window close guard. Main's opaque
  themed content under an overlay titlebar supplies the desired appearance.
  Whole-window transparency/private API configuration is a separate feature.
- Native preparation must account for topbar content clearance and first-paint
  background, system appearance, browser-vs-desktop geometry, fullscreen/Retina/
  zoom, standard edit/window menus, development inspection/context menu policy
  and intentional file-drag behavior. Main's menu assumptions are single-window;
  Structured has multiple windows and its own accepted termination coordinator.
  Copying main's entire menu/CSP/permission setup would import unrelated owners.
- Proposed first delivery is window chrome/geometry, native drag support, themed
  startup and content clearance. Existing frontend and close paths should be
  tested at actual native boundaries, including a child window, fullscreen exit,
  titlebar drag/double-click, text/control hit targets and both system themes.

Desktop development workflow implemented: `npm run desktop` now stays attached
to the Terminal and uses the installed esbuild watch/serve APIs. CSS updates the
existing stylesheet. JavaScript changes use the native all-window save/protection
guard before reopening with the same window ID and Space. Ctrl+C and Ctrl+X
request the same guarded close. Refusal keeps the app and watcher alive.
The dev session uses its own locator and reuses its test Space on later runs.
Native/Core/runtime changes require `--new` to compile a fresh test bundle.
The fixed-build path is `npm run desktop:build -- --new`; `--no-launch` allows
compilation/signature verification without opening a window.

Source review checked installed esbuild context/watch/serve/onEnd APIs, one
existing owner and command catalogue, immutable bundle verification, a bounded
loopback frontend proxy and development-only native quit admission. New tests
exercise actual watched builds, CSS swap and JS dispatch, supervisor refusal/
retry/reopen, and the real owner proxy with shared CLI/UI writes. Full suite
271/271 passed, strict types and package boundary checks passed. Native compilation
and deep signature verification passed with `--no-launch`. Actual Terminal
hot updates and key-driven shutdown remain pending native observation.
Prepared the first watched native host using `npm run desktop -- --no-launch`.
Repeating that exact command reused its saved locator/Space and skipped native
compilation successfully. The next normal `npm run desktop` is ready to launch
the watched session from the user's Terminal.

Old refusal-test faults were reset successfully at the user's request. The user
was instructed to save and close those old windows normally.

Imported `packages/ui/src/design-system/tokens.css` and `theme.css` as source files
from Clutter Markdown `main` at `fdd3f9f910422df59728996fba76e91e6a3dd5f6`. Both match
the committed source byte-for-byte and esbuild parses them without warnings.
Their integration into the active style entrypoint is pending the user's next
front-end instruction at that checkpoint. No app test rerun for the copy itself.

The user then approved applying the stylesheets and removing the development
chrome. The emitted frontend now loads both copied stylesheets and sets the
document theme from the system before paint, listening for live changes. The
current shell shows an empty themed workspace or the existing restored editor.
Startup feedback and close protection still use their existing paths. Existing
development commands are available to bundled integration tests through a
test-only fixture; the production bundle omits those controls.
Verified the emitted theme rules and both palettes, live system change events,
empty startup, saved-note reopen and stable editor identity through a theme
change. The final full `npm test` run passed 266/266 (0 failed or skipped),
including the real loopback suite. Typecheck, the 68-file package boundary
check, and diff checks pass.
The macOS bundle compiled, passed deep signature verification, and reported
launch. The native window inspection timed out, so actual Mac appearance is
still unverified.

At the user's request, renamed `packages/ui/src/workspace.mjs` to
`editor-workspace.mjs` and `surfaces.mjs` to `surface-registry.mjs` in the
same folder. Both modules are byte-identical to the old files. Updated the
`@clutter/ui` package entry target, internal imports, lifecycle tooling and
test paths. Historical evidence still identifies the files at its recorded
revision. Typecheck, 69-file boundary check, bundled graph and startup checks,
surface lease regression, and diff checks passed.

Added [agent-prompts.md](docs/agent-prompts.md) as a reusable entry point for new
tasks and cross-chat handoffs. It includes a frontend-only prompt scoped to
reusing the familiar UI from `main` through the Structured workspace and editor.
The UI replacement is still at the discussion checkpoint. The user asked for
the guide before beginning the next implementation slice.

User answered “proceed” to the explicit macOS adapter exception question, and
asked how much remains before familiar-UI integration. Adapter is APPROVED,
implemented/source-reviewed and automated-verified. On 2026-12-17 the user
reported all six focused Mac steps successful. The public Cocoa delegate proxy
retains and forwards the previous delegate, defers termination and replies
through the existing all-window guard.
The superseded custom Quit-menu bridge is removed; stock menus are retained.
No framework class mutation/fork, duplicate save policy or Force Quit/power-loss
promise. Direct objc2 0.6.5/AppKit 0.3.2 pins reuse existing lock versions; root
references/provenance and duplicate native manifests are aligned.

Verification: full npm264/264, strict types,68-file boundaries,diff pass. Four
native Rust state tests pass on the final generated candidate with --release
--locked --offline; final focused production quit/peer/lock checks also pass.
Fresh build2026-12-17T07-24-08-249Z compiled/ad-hoc signed/signature-verified and
reported spawn, not native qualification. Generated main/adapter sources match
checkout; emitted executable contains owned delegate class/termination selector.
The user ran the actual Mac check from their Terminal. The fresh Space was empty
at build time and used for the checklist. No new commit/staging/push/merge.

UI readiness review: Core editor capabilities through tasks/images/tables and the
scoped lifecycle passes are in place. The Stage 3 plan proposes editor host,
surrounding shell and shared chrome/styles slices on the current Core/editor.
The user requested a joint reuse plan before any UI implementation.
No UI source changed at this checkpoint. Native pending-operation timing remains
an open qualification item alongside the broader product and release work.

Repo structure review: [F010](docs/architecture.md) already defines the product
workspaces, confirmed against the root manifest and boundary checker. Both local
checkouts point to the same Clutter GitHub repository. Proposal for review: keep
the five product workspaces and bring familiar shell components, editor host and
shared styles into `packages/ui`. Exact internal folders and the first components
to reuse are open. No repo restructuring was approved or performed.

Main UI source review (2026-12-17): `/Users/sivakuv3/Documents/Personal/projects/Clutter Markdown`
is the current Markdown worktree. Clean local `main` and its local `origin/main`
match at `fdd3f9f910422df59728996fba76e91e6a3dd5f6`; live origin lookup was blocked
by DNS. The previously inspected `UI-refractor` checkout is an older snapshot.
Source and static runtime-import review, no app build or test execution:

- Strong reuse candidates: design tokens, theme, fonts and icons, shared controls,
  sidebar row/view/resize primitives, collection grid/list/table/card renderers,
  settings sections/controls, menu and row keyboard helpers. Main's icon registry
  uses Vite SVG component imports and fonts need delivery in the esbuild package.
- Adapt to Structured owners: Sidebar and topbar composition, collection view
  data/actions, settings persistence, region shortcuts and native drag/menu edges.
  Main's whole `AppLayout`, `Sidebar`, `PageHost`, full collection data/preview
  pipeline and settings composition pull in old application/domain or platform
  owners. Retain Structured window navigation, Core, ProseMirror and lifecycle.
- Keyboard/scroll differences to discuss: main tabs are sequential stops with
  separate focus movement/activation; Structured workspace tabs currently switch
  on arrows. Main records F6 region navigation and menu/overlay focus contracts.
  Main resets the viewport on navigation; Structured retains per-view scroll.
  Compare editor-specific keyboard and settings behavior against the Structured
  contracts before carrying it over. Reuse candidates are source-reviewed only.

First UI slice implemented on `work/structured-ui-shell`, created clean from
`fad22677`. It brings over main's spinner geometry/motion and presentation
tokens for the startup and Notes surfaces. The ready workspace shows an empty
state with the same create action as the sidebar. Notes use existing list,
create, open and selection paths. Existing page membership, note menus, tabs,
and editor lifetime remain under `WindowWorkspace` and `SurfaceRegistry`.
The renderer publishes startup phases after rendering via the existing bridge.
Tauri can reveal the loader while workspace preparation runs and only shows a
hidden, non-minimized window on a startup event. The existing close handshake
remains installed during loading. The spinner follows actual readiness; the main
branch's fixed hold was not ported. No Core, editor, storage or dependency changes.

Baseline verification before UI edits: `npm run typecheck`, `npm run
check:boundaries` (68 files) and `git diff --check` passed. `npm test` passed 242
of 264. All 22 failures were `listen EPERM` on `127.0.0.1` in the emitted-app
integration suite. Earlier 264/264 and native user observations are separate
recorded evidence. GitHub SSH DNS lookup failed in this execution context.

First UI slice verification: strict types, 69-file shared boundaries and diff
checks pass. Both new tests of the emitted UI pass. They cover a held startup,
loader-to-empty-state, create/open, real Core/SQLite save and readback, restored
note, and startup error with a close request already pending. These tests use
an in-process fetch transport. The full run passed 244 of 266; the 22 failures
matched the exact baseline test names and loopback-denied error. Existing
shared Core and real peer-process tests passed outside the HTTP suite. The final
macOS app compiled and passed deep signature verification; the runner stopped
before launch at the local socket probe. The prior session locator was preserved.
The user then ran the Mac Terminal smoke test and reported the saved note restored
after `npm run desktop:reopen`. The native save/reopen check is accepted at that
scope. Loader paint, startup error presentation and keyboard navigation were not
reported as manually verified.

Independent authorized work completed: added emitted React/PM + real owner/CLI/MCP tests for
close while an already-accepted page.create response or editor.open response is
held. Existing model tests cover barriers and a production test covers pending
window creation; both accepted-response boundaries now have passing joined close/
save/reopen assertions using the existing test-only fetch interceptor. New-context
gate excludes ordinary polling using shared scope identity. Focused command
`npm test -- --test-name-pattern='production close drains an accepted'` passes
both selected regressions with normal exit; other file-only entries in that run
are not full-suite evidence. Subsequent full suite264/264 includes both additions.
Deterministic native pending-operation observation remains separate; no new
native hold mechanism is introduced. User subsequently explicitly approved the
adapter in reply to the scoped exception question; this is the authorized scope.

Native recovery setup armed successfully in user Terminal; user confirms app
closed after Cmd+Q. Initial --verify-protected stopped because helper assumed the
main window, while fixture is in a child window's hidden tab. Tooling now discovers
existing private window-state IDs, validates each through the owner port, reuses
shared navigation/scope and retains the actual protected window ID. It validates
the existing child reopen record before permitting restart. Focused real emitted-
UI/owner/CLI/MCP child recovery test passes; added missing-reopen-record gate.
Actual --verify-protected now PASSED: original process absent, same owner,
unchanged accepted baseline through both peers, durable protected marker in one
hidden child context, valid scoped reopen command. Final full262/262, strict types,
68-file boundaries,syntax,diff pass. Actual --restart-owner then PASSED: changed
owner instance, same durable protected marker/context/layout, faults disabled.
User then completed child-scoped reopen, protected-tab selection, Recover protected
work and Save. Actual --verify-recovered PASSED: both CLI/MCP agree and accept the
original recovery baseline plus protected UI marker at a changed head. Private
phase verified-recovered. Existing two refusal-test notes also survive owner
restart with their markers via --verify-saved. Scoped hidden-child protection/
graceful-owner-restart/native recovery/save checkpoint is complete and accepted.
No repeat of native steps/build required. Product code unchanged.

Recovery helper phases are implemented/source-reviewed; Core keeps UI recovery
actor/context-scoped. Existing WindowNavigation, EditorWorkspace.scope and codec
own layout/identity/projection. Real emitted-UI/owner/CLI/MCP tests cover durable
hidden drafts, actor isolation, guarded stop, changed owner with same protection/
layout, child reopen and accepted recovered-marker save. Last full run262/262,
0failed/0skipped/no force-exit. No product/native/CSS/dependency changes or new
recovery API; no crash/power-loss/OS-termination claim. Lasting evidence is in the
existing lifecycle review; the temporary ledger tracks only the current handoff.

Corrected Cmd+Q refusal/resume checkpoint complete at scope on2026-12-17.
User-terminal --verify-refusal PASSED: original process alive, same owner,
unchanged accepted heads, CLI/MCP agree. Agent --reset succeeded; all flags are
disabled. User “Passed” confirms both windows stayed open/editable and both showed
Saved. After adding/saving the missing clean-peer marker, --verify-saved PASSED:
both real clients see both original baselines plus REFUSAL DRAFT / PEER RESUMED
at changed heads. Private plan phase verified-saved. Native user observation and
machine readback together establish the scoped pass; helper alone never proves
window behavior. No repeated refusal/normal quit checklist required.

Helper process diagnostic corrected: EPERM/EACCES means denied, not exited or
verified alive; only ESRCH establishes absence. Focused probe regression and real
two-UI/owner/CLI/MCP integration pass; syntax/diff pass. Agent process probes are
sandbox-denied, so the successful liveness check came from the user's Terminal.
The corrected helper changes no native bundle/product code. Prior native failure
below remains historical evidence, not the corrected test's result.

Native refusal FAILED on2026-12-17: user supplied the helper's faults-armed output
and reported both windows closed during the Cmd+Q checklist. The
user's report establishes closed windows; agent process probes were not reliable
exit evidence (see EPERM correction above). Same owner instance remained; both CLI/MCP reads
still match their baseline accepted heads. No successful refusal/saved-marker claim.
Failure evidence retained in the private plan; `--reset` completed, all flags false.
Source finding in the exact pinned graph: Tauri2.12.5 default menu uses predefined
Quit, muda0.20.0 maps that to Cocoa terminate:, and tao0.37.2 has will-terminate
notification but no should-terminate veto. Our guard only handles Tauri ExitRequested.
The native Cmd+Q entry can bypass it; production JS tests simulated the bridge and
did not exercise that OS menu entry. Menu wiring now uses Tauri's public
MenuItem/on_menu_event/exit APIs, preserving the shared close guard. The old
predefined item is removed; default menus/label retained, no JS shortcut override.
Fresh build2026-12-17T05-47-21-052Z compiled/signed/signature-verified; scoped
native Cmd+Q refusal/resume/save retest passed as recorded above.
Full261/261, strict types,68-file boundaries and diff checks pass after correction.
No dependency
fork, private Cocoa hook or duplicate save/protection policy is authorized.
Dock/OS-initiated termination is not qualified by this menu-only correction; any
missing library-level veto requires discussion before adding native customization.

Native refusal helper implemented/source-reviewed on2026-12-17. It reuses existing
bundled CLI failure controls and real CLI/MCP clients, with private identity-bound
records and reset against the original armed session even if latest locator changes.
Production two-window UI integration covers refusal/resume and both resumed saves.
Full suite261/261, types,68-file boundaries and diff checks pass. No new product
fault API, UI, save path or custom interaction. Existing normal close/quit/reopen
pass is complete and must not be repeated for bookkeeping.

Earlier native observation blocked at launch from this execution context: fresh build and
reopen reported launch, but their processes exited. The latest macOS crash report
shows SIGABRT in _RegisterApplication/NSApplication initialization before the Tauri
event loop starts. This does not identify an editor/Core defect or establish the
environment as the cause. Helper --prepare refused LIVE_TEST_WINDOW_REQUIRED before
creating its active plan, fixtures or enabling faults. User-terminal launch later
succeeded and enabled the check, whose failure supersedes that earlier blocker.
Fresh build2026-12-17T05-33-02-091Z contains the two synthetic notes. Older Spaces
were untouched. No failure flags remain armed after diagnostic reset.

Earlier lifecycle checkpoint: confirmed and corrected quit-cancellation race.
Production UI/owner regression failed before correction; focused cases now pass.
Final full suite260/260, types,68-file boundaries, diff and native build/signature/
launch pass. On2026-12-17 user replied “Passed” to the scoped native checklist:
second-window editing/close, continued editing in the original, Cmd+Q and saved
session reopen retaining latest content. This checkpoint is accepted; actual native
refusal/interruption/recovery qualification remains open. No full lifecycle claim.

Prior editor checkpoint:
Library cell selection/clearing is implemented, source-reviewed and automated
verified: **257/257** full tests pass. New Mac build compiled/signed/verified and
reported a native window. The user replied “All works” to the full new checklist:
rectangle drag, Delete/Backspace retaining grid/selection/no caret, Undo/Redo,
triple-click text and peer-edit selection retention. Scoped Mac capability accepted.
Prior task/image/table-navigation/Cmd+click passes remain accepted at their scopes.
No inferred whole-Stage-3, native Windows or release acceptance.
Latest user decision: remove the selection-dot feature entirely and revisit later.
All dot chrome, pointer gestures/guard, CSS and the dot-specific test are removed.
The library's table selection, clearing, retained triple-click exception and
approved sync adapter remain. Gutter block handles and + axis controls remain.
Prototype behavior was not accepted; the one-dot correction was stopped before
native delivery. No further effort on dot UI or reusable-component CSS now.
Removal verification passed:257/257, types,68-file boundaries, packaging and
diff checks. Dot-free Mac build compiled/signed/verified and reported a launched
window. Ordinary native cell-drag report remains unqualified; no library algorithm
was replaced. No new native paint/gesture acceptance is inferred.

## Scope review — 2026-12-16

User asked whether editor work, architecture and complete lifecycle are finished.
Reviewed current source, Stage3 plan, product/platform contracts, lifecycle56/
windows57 evidence and latest verification. Historical numbered pending notes are
not all current; later scoped passes supersede only the behaviors actually observed.

| Area | Current conclusion |
| --- | --- |
| Editor foundation | Core Stage3 editing capabilities through tasks/images/tables implemented with257 passing tests and scoped user passes. Not a claim of every retained editor/product contract being complete. |
| Architecture | F010 package/one-Core/PM-Y/SQLite/shared UI direction is implemented. Installed identity/storage/security/durability and platform qualification are still open; no new architecture-comparison phase needed. |
| View lifecycle | Retained contexts, stable/prepared surfaces, save/protection, close barriers, owner-restart recovery and exact retry exist with automated coverage. Full native all-window quit/refusal/failure/recovery/input matrix is not fully signed off. |
| Navigation product scope | Source has open/new-tab/split/select/Back/Forward. Tab/pane close/reorder/resize and automatic window restore/recents remain unfinished product UX. |
| Editor/product gaps | Final reusable UI/CSS and selection dots deliberately deferred; ordinary native cell-drag observation unresolved. Reference/date schema is present, but full authoring UX is not demonstrated; PDF/page embeds and import/export are not delivered by this slice. Native IME/accessibility qualification remains open. |
| Broader product/release | Daily notes/templates/folders, task/collection/property/search/history UI remain R3 work. Provider sync and Windows/browser are separate future qualification. Installed storage/retention/GC/security/native durability/scale/distribution remain open. |
| Branch completion | Changes uncommitted. Final candidate review/verification and ledger cleanup/explicit merge approval remain; dirty-worktree tests do not qualify a merge candidate. |

The user subsequently said “proceed”, authorizing lifecycle closeout. Begin with
existing save/protect/window-close/quit/recovery paths, not unagreed tab/pane UX.
Source finding: native quit refusal clears pending guard nonces and calls resume
on all windows. UI resume immediately thaws WindowWorkspace while an older
prepareClose can still be awaiting creation/navigation/window/preparation barriers.
That old continuation can subsequently freeze editors again and return safe=true.
Production-bundle regression confirmed the canceled attempt returned safe=true
before the correction. Window model now uses a close-attempt epoch, invalidates
on resume, drains older preparation before thawing and rejects stale results;
web composition awaits resume before restarting polling. Four selected production/
model/bridge regressions and full260/260 pass, along with static/build checks. No native
event-order verdict inferred. CSS, dots and new navigation interaction UX deferred.

## Decisions and rationale

| State | Decision/evidence |
| --- | --- |
| Accepted | On 2026-12-17, the user reported all six focused Dock/stock Cmd+Q steps passed on the final macOS adapter build. |
| Planning first | The user requested agreement on how to reuse the existing Clutter UI before implementation. |
| Accepted | On2026-12-17, “Passed” confirms the narrow multi-window close/continued-editing/Cmd+Q/session-reopen checklist after the quit-cancellation correction. Does not qualify native failure timing, refusal or owner-crash recovery. |
| Approved | UI/CLI/MCP share one Core/SQLite authority; PM owns editable DOM/context history. One complete capability per delivery. Existing Stage3 UX/table contract remain authorities. |
| Approved | Library-provided behavior required. Stop and ask for missing capability or conflicting defaults; no custom fallback or dependency fork. Recorded in root AGENTS and implementation rulebook. |
| Approved; implemented | Delete and Backspace clear selected-cell contents, keep the grid and retain selected/no-caret mode. Use installed prosemirror-tables1.8.5 CellSelection/tableEditing/deleteCellSelection. |
| Explicit exception | After comparing defaults, user retained TB-C11: triple-click selects all cell content as text. Existing handler remains before upstream whole-cell triple-click behavior. |
| Explicit exception | User answered “Allow the compatibility adapter” after peer selection failed. Extend existing public selection guard to preserve library CellSelection through Y sync; library still owns range/drag/clear algorithms. |
| Superseded/deferred | User initially approved selection-dot chrome, then explicitly requested removing the feature and revisiting later. No dots remain; future implementation requires a new request. |
| Accepted | “All works” after the new Mac checklist confirms rectangle selection, content clearing with retained selection/no caret, Undo/Redo, triple-click text and peer-update retention. |
| Accepted | Inline-task Mac checklist passed; tasks keep independent identities, one owning location and ordered view history. |
| Accepted | Image rendering, Delete/Undo/Redo, Enter below, cancellation/reorder/peer/reopen passed. Tested MIME/dimensions/size unspecified; not all-decoder qualification. |
| Approved; implemented choice | Immediate single-image picker; any image format/original bytes, no dimension restriction. 20 MiB number is assistant-chosen, adjustable, not separately user-specified. Unsupported decoder keeps original with unavailable preview. |
| Accepted | Original table presets/navigation/axis/history/peer/reopen checklist passed. Selection stylesheet correction passed separately. User confirmed marquee/handle deletion removes only table and preserves surrounding text. |
| Accepted | User said “cmd+click works” after inner paragraph NodeSelection correction. No inferred unrelated Control+click or additional gestures. |
| Deferred/rejected | Custom cell-range/clear algorithms, duplicate semantic/history/save owners, CSS masking of wrong selections, PNG-only fixture gate and inferring native paint from jsdom. |

The existing range/clear capability retains scoped acceptance. Selection-dot
implementation authorization has been superseded by explicit removal/deferral.
Future design note only: user wanted one dot (row bottom, column right, cell range
bottom-right). Do not resume implementation without a new request.

## Completed source and lasting evidence

- [Tasks](docs/foundation/rebuild/inline-task-placement.md),
  [images](docs/foundation/rebuild/image-insertion.md) and
  [tables](docs/foundation/rebuild/table-insertion.md) own lasting architecture,
  historical verification and scoped user observations.
- Resolved all16 launcher failures: raw module URL/argv alias comparison skipped
  main; import.meta.main fixes it without relaxing security/runtime checks.
  [Permanent evidence](docs/development.md#launcher-entry-regression--2026-12-16).
  Standard npm test selects pinned Node24.22.1; global Node unchanged.
- Prior selection-paint defect: framework CSS omitted from emitted stylesheet.
  Editor exports pinned upstream CSS, UI imports it, packer bundles it. Partial
  masks removed; emitted-style/editor regressions and scoped Mac pass recorded.
- Current integration: stock tableNodes supplies roles/geometry defaults;
  tableInteractions uses CellSelection and delegates clearing to deleteCellSelection;
  replica installs tableEditing after specific approved interactions. Upstream
  tables CSS is imported through the same served bundle, with packaging coverage.
- Cell geometry is canonical colspan1/rowspan1/colwidthnull; shared JSON/raw-Y
  validation rejects merged/resized cells. No merge/resize feature enabled.
  Existing dispatcher assigns IDs to new empty text containers. Cell/row/table
  identities remain stable. Current synthetic table shape needs the new build/
  disposable Space; previous sessions retain matching old bundles, no migration.
- Approved adapter: node-selection-bridge.mjs temporarily shields CellSelection
  around Y restore and reconstructs upstream anchor/head by stable cell IDs.
  Removed endpoints use existing body fallback. No new selection class, manager,
  private binding mutation, timer, OS-specific semantic branch or dependency.

## Verification

| Check | Evidence |
| --- | --- |
| Initial integration |252/257 passed. One new peer-selection regression failed; installed y-prosemirror sync restores unknown selection types as text. Four Mod-Z cases exposed host-platform caching before jsdom globals; test setup now establishes renderer globals before editor imports, keeping existing shortcut assertions. |
| Focused correction | Drag/clear/selection/history regression and actual CLI/MCP table presets/append/geometry/reopen tests pass. New wire comparison normalizes JSON prototypes; no product assertion removed. |
| Current full suite | `npm test`:264/264 passed,0failed/0skipped, normal exit without force-exit, pinned Node24.22.1. Adds accepted-response close/save/reopen coverage; final focused quit/peer/lock checks pass after stock-menu restoration. |
| Approved native adapter | Final generated-candidate Rust --release --locked --offline4/4 state tests pass; native compilation/signature verification and generated source/binary checks pass. User reported all six focused Dock/stock-Cmd+Q steps successful on 2026-12-17. |
| Semantic/DOM coverage | Actual upstream mouse handlers create a 2×2 rectangle in3×3; Delete/Backspace retain selection/no caret and cell IDs, preserve unselected contents; shared save, Undo/Redo, peer edit retention, safe table-removal fallback, triple-click text and real CLI/MCP readback pass. |
| Packaging | Emitted CSS includes upstream table stylesheet/selectedCell overlay and resolved imports, alongside hidden-selection rules. |
| Static | `npm run typecheck`, `npm run check:boundaries` (68 shared files), `git diff --check` pass. |
| Native | `npm run desktop -- --new`: compiled/ad-hoc signed, signature verified, native-window-launched-not-qualified. Range/clear checklist accepted at scope; dot feature removed, no dot retest required. Complete lifecycle qualification remains separate. |
| Withdrawn prototype | Earlier dot implementation passed258/258 and built, but was not accepted. The user stopped the single-dot correction and requested removal. The dot-only test is removed as obsolete coverage, not counted as a passing test. |
| Removal | `npm test`:257/257,0failed/0skipped/no force-exit; types,68-file boundaries,diff and native build/signature/launch pass. Packaging asserts no dot module/CSS in the emitted app; required upstream CSS remains. The obsolete dot-only test was removed along with its implementation. |
| Quit cancellation | Actual bundled UI with held window port/real owner failed before fix (abandoned safe=true). Corrected production regression plus model navigation/editor barriers, immediate retry and stale-resume checks pass. Latest native app rebuilt/signed/verified/launched; no native race acceptance inferred. |
| Refusal helper | Actual bundled two-UI/owner/CLI/MCP integration verifies clean/dirty close replies, resumed editing, unchanged accepted heads under faults, reset despite corrupted latest locator, then both UI markers saved. Missing armed plan fails closed. PID in the automated test is explicitly a stand-in, not native evidence. CLI root resolution also checked from outside the checkout. |
| Agent launch limitation | Compiled/signed/signature-verified processes aborted in AppKit registration from the agent execution context. The user completed the native checks after launching from their Terminal. |
| Hidden recovery tooling | Actual emitted UI protects a hidden draft under failed save; helper verifies the durable marker and accepted baseline via CLI/MCP, gates the controlled restart, and verifies recovered work via both peers. The user's native hidden-child restart/recovery check and final peer readback passed. |
| Earlier native refusal failure/correction | The first Terminal-launched attempt closed both windows and preserved the baseline heads. The intermediate Tauri menu correction passed the Cmd+Q refusal/save retest. The final adapter replaced that menu correction and has its own focused Mac pass above. |

Completion review: no duplicate selection/drag/clear implementation added; upstream
owns these behaviors. Only approved compatibility adapter extends the existing
guard. Core schema/admission remains shared by UI/CLI/MCP; real processes and reopen
are tested. Framework assets reach emitted app. Tests distinguish CellSelection
from former NodeSelection intentionally, retaining behavior/visibility checks.
Lifecycle review: one shared WindowWorkspace owns close-attempt validity, existing
editor workspaces own protection, native keeps nonce/OS-window mechanisms. No new
semantic Core, save pipeline, UI interaction design, dependency or runtime asset.
Production bootstrap integration is exercised in the emitted bundle and real
CLI/MCP/recovery paths remain covered by the full suite. Retired immediate-resume
entry wiring is replaced, not kept as an alternate native path.
Helper review: developer-only tooling reuses existing peer clients, private I/O
and existing owner controls. It requires a fresh marked disposable Space, persists
the reset identity before mutation and refuses unsafe reprepare. Domain fixtures
use Core commands, never direct SQL. No native/product dependency or asset added.
Native menu correction review: only OS command routing changed. One existing
all-window guard and shared UI/Core save/protection policy remain. Removed stock
termination action rather than adding a competing Quit command; no JS shortcut,
private framework mutation, dependency, semantic native branch or new asset.
Recovery-helper review: same private ledger, bundled peers/controls and existing
UI read endpoints. Shared WindowNavigation, EditorWorkspace.scope and backend codec
own validation/identity/decoding; helper writes no domain SQL or alternate recovery
store. All recovered content is saved through the actual editor/Core path. No
product/CSS/native/lock changes, new runtime assets or native build needed.

## Remaining work, risks and blockers

- No remaining blocker for this scoped cell-selection capability. User observations
  supply its native evidence; automated DOM tests alone do not establish pixels.
- No new handle retest or implementation: feature removed/deferred by user.
  Ordinary drag report remains a separate native observation; existing upstream
  automated coverage passes but does not disprove it. Final CSS/UI remains deferred.
- Historical broader marquee/Control+click evidence gaps remain outside this
  scoped acceptance; do not silently mark entire Stage3/release complete.
- Unsupported image previews, retained unplaced immutable media pending safe GC,
  installed storage/security/durability/scale/distribution remain separate gates.
- Before merge: transfer lasting facts/evidence, resolve or explicitly exclude
  outstanding scope, delete ledger in normal authorized commit, verify exact
  clean merge candidate, and obtain explicit user merge approval. No history rewrite.

## Exact next action

Compare the corrected picker with Markdown main in the macOS development
window, including the card width, Image input, centered hint and footer.
