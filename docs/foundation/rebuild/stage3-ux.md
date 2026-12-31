# Stage 3 — confirmed editor UX decisions

## Date presentation — 25 December 2026

- Calendar dates use full month names: 25 December, with the year added for another
  calendar year. English uses day–month order. Calendar headers retain month/year
  and calendar cells and miniature Daily Note icons retain their numeric day.
  The New tab Daily Note artwork uses the ordinal day (25th).
- Created uses an absolute date; Last edited, Last opened, and Recently opened
  show Just now, minutes, hours, Yesterday, days, weeks, months or years ago.
  There is no cutoff to absolute dates for activity. Use completed calendar
  weeks, months and years (1 week ago, 1 month ago, 1 year ago). Activity
  timestamps ahead of the live minute snapshot or local clock display Just now.
  Apply consistently to table, list and
  grid, including Templates. Keep absent timestamps empty.
- The fixed Daily Note day supplies all title surfaces: Today, 25 December;
  Yesterday, 24 December; Tomorrow, 26 December; otherwise Friday, 25 December.
  Include an out-of-year date's year. Labels refresh at local midnight without
  writing or changing the document, revision, title or calendar day.
- Date mentions follow P-31: Today, Yesterday, Tomorrow or an absolute date
  while retaining their fixed ISO date. No reminder or insertion workflow added.
- Task-specific dates, time preferences and the Settings controls are deferred
  to their own UX agreement. CLI/MCP values remain canonical dates/timestamps.

## Header geometry — 25 December 2026

- Breadcrumbs appear only when the current location has a parent (at least two path entries),
  including system views under the same rule. Breadcrumbs and window-tab panes
  are 28px high (`--height-md`), with Entry's
  6px inline padding on both sides and 10px radius (`--radius-lg`). The collapsed
  breadcrumb path trigger follows the same geometry.
- WindowTabs has 6px top/bottom padding. Combined with the shell's 6px outer
  gutter, its 28px tab panes have equal 12px space above and below; the page
  starts at 52px when tabs are revealed.
- PageTopBar has 6px padding on every side and 28px controls, making it 40px
  high. With tabs hidden, the page starts 6px below the window top.
- Sidebar controls and toggle start at 12px and stay fixed in both states.
  Tabs when revealed and topbar controls when hidden share their 26px centreline.
  Traffic lights keep one native position across both states.
- Tab icons and leading close buttons share the existing 20px slot. The close
  button has zero padding and swapping does not shift the slot. This specifies
  geometric centring; icon artwork's optical balance is a separate concern.

### Sidebar chrome placement — 27 December 2026

- Search, then Back/Forward, occupy the top sidebar controls. History retains
  the active pane's existing WindowWorkspace navigation and availability.
- Create sits in the footer next to the Space selector, opening upward.
- Help and Trash navigation live inside the Space menu. Their labels, icons,
  membership and availability come from the global resource action catalogue.
  Help reuses its existing catalogue actions via shared menu panel navigation.
  Trash remains unavailable until its page is implemented.
- PageTopBar retains breadcrumbs and page actions, with no duplicate history controls.

### Window tabs auto-hide — 26 December 2026

- The per-window Auto hide tabs setting keeps tabs permanently visible when
  off. When on, the tab strip and its gutter take no layout space until
  revealed, expanding the page and cover exactly as sidebar/cover collapse.
- The page’s top outer gutter (currently 6px) reveals tabs. Moving through the
  open tabs and page topbar keeps them shown; moving below the topbar or out
  of the page region hides them. Keyboard focus and a tab menu keep the
  strip visible. No pointer polling outside the window is needed.
- Use the shared sidebar/cover layout transition, retaining the approved
  tab geometry, fixed chrome and reduced-motion behaviour.

### Floating sidebar — 27 December 2026

The collapsed sidebar reveals temporarily at its existing 20px left edge.
Pinning keeps the visible floating panel and docks it in place; it must not
leave the screen and reappear behind an expanding page. The page makes room
using the existing spacer. Native macOS traffic lights slide with the panel
and align vertically to its controls; retain the genuine system buttons and
hover/tiling behaviour. Use shared motion tokens and respect reduced motion.
The float retains the existing 6px inset; pinned controls retain the 12px top
offset. Window tab hover follows the page gutter (currently 6px); it must not activate through the floating panel.
Native observation is still required; these are approved targets, not a pass.

Traffic-light timing correction, 28 December 2026: the actual panel transform
transition owns the whole reveal/pin movement, including interrupted/reversed
motion. Native controls follow its actual start, progress and remaining easing,
not an independently restarted 320ms animation. Pinning retains the floating
panel and animates its small inset change with its controls. App-window resizing
reapplies native geometry through the same motion state, without competing
WebView corrections or repeatedly measuring button spacing. Preserve genuine
system buttons, reduced motion, hover/tiling and system-owned fullscreen chrome.
Scoped macOS compile and visual/input acceptance remain outstanding.

### Window tab interaction — 26 December 2026

- Keep the selection and dismiss independently operable while preserving the
  existing leading-slot swap, compact split layout and shared focus rings.
  Arrow navigation travels between pane choices; Tab reaches the close
  controls without selecting a pane. Retain the remaining pane identity when
  closing one half. The visible tab menu's Auto hide tabs state is announced
  as a checked action; selecting it uses the existing menu activation path.
- A split pane in an inactive tab is selected as one window navigation
  destination, not an intermediate active tab followed by another selection.

Recorded 17 November 2026, with later approved corrections below. This file owns
UX decisions; current implementation/acceptance is in the
[resume checkpoint](../START-HERE.md) and capability records, not the historical
documentation checkpoint at the end of this file.
This document consolidates the user's decisions and corrections from the stage3
conversation. It records the final agreed behavior, not earlier proposals. Current
application behavior and editor-library defaults are not substitutes for these rules.

Discuss UX **one question at a time** and agree the stage before implementation.
The user resumed discussion after documentation58 and approved the toolbar actions
below, adding block background colour, and chose PRESET COLOURS ONLY.
The core UX baseline is sufficient; the concrete [implementation plan](stage3-implementation-plan.md) is now prepared. Do not
continue an exhaustive minor-detail questionnaire or treat unspecified behavior
as permission to contradict this record.

## Editor block components — 28 December 2026

Use one shared block-control contract across body block types, retaining the
existing external gutter/handle layer. Markers and task checkboxes remain with
their content. Standard text rendering and rich NodeViews keep their semantic
markup; identical inner DOM and a universal React editable wrapper are not required.
The title remains separate from body indentation/handles while sharing inline
capabilities. Start the component catalogue with Paragraph and Task, rendering
the real editor in isolated fixtures. Themes, width, selection, read-only and
type-specific states must be reviewable without changing their product owners.
See [block presentation and catalogue](../../architecture.md#shared-editor-block-presentation-and-catalogue).

Approved geometry trial (30 December): 28px minimum, 24px slots/body line height,
15px body text, derived 2px vertical padding and separate 6px inline padding,
4px radius, 8px leading gap and direct 72px trailing margin. Content/markers have
no inline padding. Task uses default 16px Checkbox SVG in a 20px button centred
in the 24px slot: 6px top and 10px left clearance. Paragraph/Quote start at 6px;
equal optical clearance is not claimed. The 20px compact trial is superseded.
Headings/lists now share the content band and row structure. Heading creation
offers H1–H3 at 24/32px, 20/28px and 16/24px; higher-level stored headings are
preserved without rewriting documents. Native wrapped-caret behaviour remains
unqualified. Shared Editor.css uses global gap tokens for default 4px between
refined blocks, H1/H2/H3 entry 24/20/16px and heading exit 4px. The following
block owns the sole top margin; bottom and first-body margins stay zero. Heading
entry overrides exit/default instead of stacking. Page-title clearance remains
separate, as do nested task editors. Nesting retains the common gap until a
relationship-specific rule is approved. No spacer nodes/widgets are introduced.
Storybook Comparison uses the same production spacing without manual overrides.
Empty headings show Heading 1/2/3 at their normal text origin and typography,
using the existing muted, pointer-transparent placeholder treatment. A shared PM
decoration plugin supplies hints without storing prompt text or changing history.
Storybook margins belong to the existing marquee canvas; captions and status are
excluded as editor UI. Runtime selection/placeholder acceptance remains pending.
Leading slots are fixed 24px.
Trailing slots have 24px minimum width/height and grow for multiple controls.
Controls, bullets and complete ordered labels centre in their slots; Quote
aligns left. Full-stop alignment is not required. Slots
align with the first text line. Internal slot gaps are 4px. Empty trailing slots take no room. List paint
uses explicit centred 4px circles (space-4) for bullets and centred ordered
numbers, approved on 30 December 2026. This replaces the
earlier right-aligned-number trial; fixed widths keep text aligned within each run.
The actual Paragraph text and inline Task title share the text-band
presentation. The inline mount host must not add another vertical-padding layer.
The inline Task shows its title and presentation controls/details; its body is hidden here and
appears on the full task page, retaining the same task identity/content.
Paragraph and Task share a content column: text/title followed by optional
details, with leading/trailing slots beside it. Details align with the text,
use 12px caption tokens and a 4px gap above; empty details take no space.
Paragraph keeps semantic p/span markup with no empty leading/trailing/details
containers. Task's non-editable details initially show caller-supplied completion
progress using the existing filled Progress component; only catalogue examples
supply values in this slice. No semantic subtasks or Core count wiring.
The trailing task-page action uses one shared Button at xs (20px). At rest it
renders the existing NoteCard variant="task" at its default 20px height; reveal
uses AppIcon's default 16px arrow and existing round foreground styles. The
slot retains at least 20px width AND height, with centred
contents and reserved geometry even when the button is concealed. At rest,
show the task NoteCard with its own page surface and no added circular fill only
when Boolean hasContent is true; otherwise conceal the action.
Hover anywhere on the task replaces the card
with the foreground arrow. Keyboard focus reveals the same arrow using shared
input modality; preserve one action/Tab stop and its DOM during the swap.
The arrow keeps foreground-primary fill and inverse surface-primary glyph,
opacity-high (75%) becoming fully opaque on button hover/focus. The experimental
secondary-foreground description treatment is removed. The resting description
button is replaced by the actual shared task NoteCard, not copied icon artwork.
Retry uses xs height with
intrinsic label width. Storybook supplies both hasContent states; live body
derivation remains deferred, as are due dates.
Existing conversion/open/retry semantics remain with their established owners.
Task completion uses the existing shared Checkbox, with its 20px interaction
target and 16px glyph. Keep it separate from the external gutter handle.
Selected Paragraph/Task surfaces use collection checked-selection tint without
an additional thick accent frame. Keyboard focus and native text selection stay
separate. Editor and collection marquee presentation share fill, 35% accent
border, 4px radius and the same overlay stacking; selection owners stay separate.

## 1. Scope for this stage

| Item | Confirmed scope |
| --- | --- |
| Slash-menu blocks | Paragraph, Headings, ordered Lists, unordered Lists, Tables, Images, Separators/dividing lines, Task. |
| Headings | H1 through H6. |
| Tables | Presets **2×2, 3×3, 4×4**, selectable inside the slash menu before insertion. No interactive grid or separate size dialog. |
| Direct Image insertion | Open a file picker immediately. Allow **only one file** to be selected. No preliminary upload/URL chooser block. |
| Image formats and dimensions (user correction 2026-12-16) | Accept any image format and preserve the original file; no width/height restrictions. Increase the previous fixture byte limit. The current implementation chooses 20 MiB per file; that number was not specified by the user. Preview depends on the webview decoder. |
| Embeds | **Deferred.** Generic PDF/image/URL embeds and playable YouTube embeds are future scope. Do not expose an inactive Embed command in this stage's menu. |
| Existing contracts | The agreed table interactions, one Space authority, view-local histories, and task single-location/no-subtask rules remain in force except where this document explicitly refines UX. |

The direct Image file-picker action remains in this stage. The discussion deferring
image/PDF/URL **embeds** does not remove that separately confirmed Image action.
Internal Clutter-page embed requirements have not been cancelled; defer their later
implementation/UX rather than silently dropping the existing product contract.

## 2. Note title and body boundary

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| T01 | New note | Start the cursor in the title. |
| T02 | Empty title | Display **New note** as placeholder text until a title is entered. The actual title remains empty; do not store the placeholder as title content. |
| T03 | Title capabilities | Unformatted/plain-looking text with the same semantic inline capabilities as a normal paragraph, including `@` references to other notes, dates and URLs. Share these capabilities; do not create a separately limited title pipeline. |
| T04 | Enter in title | Move to the beginning of the body. If content exists, insert an empty paragraph before it and place the cursor there. If the body is empty, use its empty paragraph. |
| T05 | Shift+Enter in title | Do nothing; leave text, selection/cursor and focus unchanged. |
| T06 | Backspace at start of first body paragraph | Move the cursor to the end of the title without merging body text into the title. |
| T07 | Title/body Undo and Redo | One ordered history in the current note view, following the order of title and body edits. Independent note views retain their separate editing histories. |

“Unformatted” does not mean reducing semantic references to literal strings or
encoding them as Markdown. The supplied screenshot illustrated inline links and
wrapping text; it did not approve exact visual styling or change these key rules.
The existing implementation's `title: string` is not a reason to weaken this UX.
A representation change must preserve one owner per fact and shared inline behavior.

## 3. Multi-line paste into the title

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| P01 | Paste containing more than one line | If the last body block is an empty paragraph, use it for the first pasted line. Otherwise append all lines after the existing blocks. Preserve the title and any blank lines in the pasted text. |
| P02 | Cursor | Show no text caret after this paste. |
| P03 | Scrolling | Scroll the note to the appended content. |
| P04 | Selection | Select exactly the appended blocks with the shared block selection and its blue outline. Keep keyboard focus so block commands work immediately. |
| P05 | Follow-up | Use normal block selection rules. Cmd/Ctrl+A expands to all body blocks. Future additive marquee and dragging use this same selection. |

Multiline title paste enters the same view-local block selection mode as body select-all.

## 4. Slash menu and block insertion

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| S01 | Trigger | Show the menu immediately when the user types `/` anywhere in body text, including inside existing text. No whitespace boundary is required. |
| S02 | URL exception | Leave URL slashes alone; do not open the block menu for them. |
| S03 | Query with no matching item | Dismiss the menu. Menu dismissal must not erase the typed `/text`. |
| S04 | Selecting a command | Consume only `/command`. Preserve all remaining inline content together in the current block; no prefix/suffix splitting. |
| S05 | Editable text-block conversion (latest user approval66) | After command removal, convert the current empty OR filled block to the selected paragraph/heading/list type. Retain all remaining inline content together, identity, indent and parentage. |
| S06 | Focus (latest user approval66) | Editable text types receive focus with the mapped current caret, ready to type. Object insertion uses its registered focus/placement policy; Separator selects the inserted object per S09. Policies must be per-type configurable properties with one shared executor, not per-command UI logic. |
| S07 | Table choices | Offer the 2×2, 3×3 and 4×4 presets in the menu before insertion. |
| S08 | Image choice | Open the single-file picker immediately. |
| S09 | Separator placement/selection (user approval67) | Remove only `/separator`. Empty source converts into the selected separator. Filled source preserves all remaining text/type; separator inserts below after its explicit descendants and is selected/highlighted, without text caret. No eager continuation paragraph. This supersedes63. |

66 supersedes65 filled-text insert-below behavior;65 superseded the earlier retain-caret rule for editable text types, and the earlier
prefix/suffix split.67 supersedes separator63 with selected-object S09. Table/object placement and editable
focus targets require their own confirmed policy/actual implementation; do not infer
all object placement from Separator. Entry points share one insertion transaction;
selection is view-local, content/hierarchy remain on the shared Core/editor path.

## Selected atomic body objects (approved67)

| Interaction | Behavior |
| --- | --- |
| Click separator | Select/highlight that object; no text caret |
| Enter while selected | Use adjacent empty normal paragraph below at the same indent/parent, or create one; caret at its beginning |
| Backspace / Delete while selected | Delete object; prefer previous body-text end, otherwise next body-text start; otherwise select previous/next adjacent object without caret |
| Body becomes empty | Keep/create one empty normal paragraph and place caret there |
| Title boundary | Never move to title as the selected-object deletion destination |
| Unselected children | Preserve them at unchanged indent; detach direct children to deleted object's former parent |

Shared object selection/continuation capability, not a separator-only save/history
path. Text clicks retain normal caret placement. Tables' cell editing remains separate;
this does not replace their selection/Enter/Tab contract.

## 5. Floating formatting toolbar

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| F01 | Selected body text | Show a floating formatting toolbar **directly above the selected text**. |
| F02 | Placement | Anchor to the selection, not to the top of the entire block or beside the selection. |
| F03 | Selection stability | Showing the toolbar must preserve the text selection. |
| F04 | Available actions | Bold, italic, underline, strikethrough, links, text colour, highlight, and block background colour. All seven previously proposed actions are now approved; block background colour is additionally required. |
| F05 | Text highlight | Highlight applies to the selected text range, separately from block background colour. |
| F06 | Block background colour | Change the background of the entire block containing the selected text, rather than only the selected characters. |
| F07 | Colour choices | PRESET COLOURS ONLY for the toolbar colour controls. Do not add custom colour entry/pickers. 69 uses Gray, Red, Orange, Yellow, Green, Blue and Purple plus Default. Text/background shades share semantic preset IDs; final component appearance remains reviewable. |

## Body-wide indentation (confirmed66)

Tab/Shift+Tab apply to every editable body paragraph, heading (including stored
H4–H6), quote and list item using one
shared transform. Carry explicit descendants; preserve text/type, selection and
parent/child relationships. Free indentation needs no parent. Root Shift+Tab does
nothing. Title, separator and object blocks do not initiate this operation; table
cell mode retains its separate contract. List Enter/Backspace rules below remain.

## Divider block presentation (30 December 2026)

Keep the existing atomic separator's object UX: clicking selects the whole block
without a caret; Enter enters/creates a normal Paragraph below; Backspace/Delete
removes the selected object through the shared history path. No new shortcut or
Divider-only keyboard handler. Its external drag handle centres vertically.

Use the shared 28px frame, 2px vertical/6px horizontal padding, 4px radius, existing top-margin rules and
surface-selected-accent for both node and block selection. Restore the straight
1px line as the default body paint, centred and inset 6px per end. The mask role
defaults to none and the stroke-height role to space-1. Keep the original open-path
pen option (2px ink, round caps/joins, small initial gesture and gentle drift) in
hr-handdrawn-mask; the PenDrawn story opts into it with an 8px band. No taper or
filled brush silhouette. Both use the shared production/drag CSS. Existing
frame/spacing, native hr semantics and object interactions remain. No leading/
trailing slot or editable text/placeholder. Body paint preserves Markdown main's
neutral-600 dark / neutral-300 light via editor-divider-color; it does not use the
subtle page-header border. Dotted/repeating-wave/label variants remain outside
this slice. Presentation changes do not change stored separator content.

## Image presentation (30 December 2026)

Use the existing image atom in the shared editor-block frame with 6px padding
on all sides, default 4px block radius, common external gaps/selection and the
existing external handle. Image pixel radius is explicitly 2px, overriding the
previous derived zero-radius proposal; its selected overlay shares that radius. Figure fills
available indented block width; image fills
the padded content box, scaling up/down while preserving natural aspect ratio.
Shared selected accent overlays opaque pixels, inset 6px to avoid double tinting
the padding. No offset outline. Use existing ButtonGroup with three
Small icon-only Buttons and 14px AppIcons: Replace/refresh, Download, Delete. Delete
uses ghost-danger foreground. Group radius is radius-sm (6px). Existing
ButtonGroup derives concentric 4px child radii after its 2px padding; no global
style change. Buttons are 24px square; group height 28px. The
group is space-12 from block top/right: space-6 frame padding plus space-6
inside the image. Reveal only
while hovered, plus keyboard focus-within so the controls remain accessible.
No layout shift, More menu, copy or resize in this slice. Read-only omits actions.
Build reusable chrome/adapter and actual Image/Comparison stories first. Preview
callbacks report the request; no new Core/media replacement/download/delete
workflow. The retained resolver, bounded retries and shared PM atomic selection/
continuation/deletion/history stay with their existing owners. Crop/caption/
rotation/open-larger-preview remain deferred.

## Quote and shared body line breaks (30 December 2026)

Quote is a single inline text block. Enter creates an immediate normal Paragraph
below, splitting suffix text there when the caret is mid-quote. Keep the original
Quote and its ID; allocate the Paragraph ID through the normal editor transaction.
Backspace at the beginning converts only the current Quote to Paragraph at the
same indent, including when another Quote precedes it. Do not merge the two
quotes. Reuse the list marker-removal/child-detachment transform; subsequent
Backspaces follow ordinary paragraph rules. No multi-paragraph quote container,
attribution field or quote-specific editor/selection model.

Shift+Enter inserts one inline hard_break in Paragraph, Heading, Quote and List
through the common body text owner. This explicitly restores body line breaks;
it does not change the existing single-line page-title/inline-task-title rules
T05/K09 or the separate table contract. Table editing Shift+Enter already inserts
a break in the same cell; Enter still navigates down and never creates rows.

Quote reuses the 15px/24px body band and 28px minimum. Its 3px rail aligns
left in a 24px slot, with 2px top/bottom and 6px left clearance. No separate
rail offsets. Selection, prompt, formatting, nesting and history stay unchanged.

## 6. Lists: indentation, Enter and Backspace

Marker presentation: fixed unpadded 24px columns, centred complete number labels
and 4px bullets; Quote rail aligns left. Column starts at the Paragraph's 6px
left boundary. Leading-content gap is 8px. Oversized numbers ellipsize inside
the slot; full derived labels remain available in data-marker, with no document
list-length cap. Same counter/group/reset semantics in the pure list-markers
plugin serve normal replicas and bounded previews. No growing reference width,
hidden sizing pseudo, saved widths or font measurement remains.

Ordered and unordered lists support nested items. Free indentation must not be
restricted by editor defaults requiring an existing parent. Distinguish three
things: visual indentation, parent-child relationships, and selection membership.

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| L01 | Tab | Indent the targeted item and its descendants together, preserving hierarchy. |
| L02 | Shift+Tab | Outdent the targeted item and its descendants together, preserving hierarchy and parent-child relationships. |
| L03 | Previous sibling exists | For same-level items A then B, Tab on B nests B and its children under A. |
| L04 | No previous sibling/parent | Tab must still indent. A parent is not required. |
| L05 | First item followed by siblings | For first item A and same-level B, indent only A and A's descendants. B stays unchanged. |
| L06 | Shift+Tab at leftmost level | Do nothing. Keep the list item; do not turn it into a paragraph. |
| L07 | Enter on an empty item | Outdent only that empty item one level per Enter. Once already at the leftmost level, the next Enter turns it into a normal paragraph. Do not carry its children with it. |
| L08 | Children when empty parent becomes paragraph | Leave them as list items below, at their existing indentation. Do not convert or outdent them. |
| L09 | Enter at end of non-empty parent | Create an **immediate sibling at the same indentation**, before the existing children. Those children become children of the **new sibling**. Do not insert after the entire child group. |
| L10 | Enter mid-item | Keep the prefix text in the original item. Move the suffix text into an immediate same-level sibling, and make the existing children children of that new sibling. |
| L11 | Shift+Enter | Add a line break inside the same list item and keep its children attached. |
| L12 | Backspace at list-item start | First turn the item into a normal paragraph at the **same indentation**. Do not outdent it on that first press. |
| L13 | Further Backspaces at paragraph start | Outdent that paragraph one level per press. These actions affect only the current block; children remain list items at their existing indentation. |
| L14 | Backspace at leftmost paragraph start | Merge only if the **immediately preceding block is a text block**. A table, separator or other non-text block stops the action: do nothing, and do not skip over it to earlier text. |
| L15 | First body paragraph | Apply the title-boundary rule T06 instead of merging its text into the title. |

The earlier “only Shift+Tab preserves hierarchy” wording was clarified: **both
Tab and Shift+Tab preserve hierarchy**. Enter and Backspace follow their own rules.
The user explicitly identified list behavior as important UX: do not substitute
stock list behavior for this matrix or assume unspecified list details are approved.

## 7. Block handles and dragging

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| D01 | Handles | Every body block has a chrome handle that appears when hovering the block or the handle position. It stays visible while moving across the gutter to it. |
| D02 | Click a parent handle | Select only that parent block. Do not auto-select its children. |
| D03 | Drag a parent | Move that parent with its entire child hierarchy. Children travel with it even though selection membership is independent. |
| D04 | Drag a child | Move that child and its descendants. Leave its parent and siblings in place. |
| D05 | Horizontal drag | Dragging **only reorders** blocks. Moving left/right must not change indentation. |
| D06 | Drag a selected group | Dragging any selected block's handle moves the whole selected group, retaining its original document order. Parent/descendant movement follows D03/D04. |
| D07 | Drag feedback | A floating preview shows which blocks will move. The insertion line shows a valid drop location. |
| D08 | Whole-body drag | Allow drag even with the entire body selected. Show the first body slot in the source note and keep existing order when dropped there. |



Do not confuse explicit selection membership with an operation's scope. A parent's
children travel with a drag or Tab/Shift+Tab, but are not thereby auto-selected and
are not automatically deleted with it. Avoid applying a group operation twice when
both an ancestor and descendant happen to be explicitly selected.

## 8. Marquee and block-selection mode

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| B01 | Shift+click on handles | Do **not** select the range between handles. |
| B02 | Ordinary drag inside starting block | Use text selection while the drag remains inside that block. |
| B03 | Drag leaves starting block | Transition to block/marquee selection. **Shift is not required.** |
| B04 | Where marquee can begin | Anywhere in the note canvas, including on top of a block or in the note margins. Toolbar, tabs and sidebar are outside the canvas. |
| B05 | Drag without Cmd on Mac or Ctrl on Windows | Crossing the starting block starts a fresh marquee selection. |
| B06 | Hit rule | Select a block the moment the rectangle touches any part of it. Full enclosure is not required. |
| B07 | Drag back off a block | Deselect it immediately when the current rectangle no longer touches it. |
| B08 | Toggle baseline | Compare live hits with the selection at gesture start. When the marquee moves off a block, restore its original selection state. |
| B09 | Hierarchy | Marquee operates strictly per block. No parent-child selection propagation in either direction. Use each block's own area, not an enclosing parent box that includes child blocks. |
| B10 | Normal click inside text | Clear block selection and place the caret at the clicked position. |
| B11 | Escape | Clear block selection and leave **no text cursor**. |
| B12 | Ordinary typing with blocks selected | Do nothing. Do not replace selected blocks with typed text or a new paragraph. |
| B13 | Delete/Backspace | Delete **only explicitly selected blocks**. Delete children only when they are selected too. |
| B14 | Parent deleted, children not selected | Keep those children at their current indentation. Do not automatically outdent or delete them. |
| B15 | Cmd+click on Mac, Ctrl+click on Windows | Toggle the clicked body block in the selection. |
| B16 | Cmd+drag on Mac, Ctrl+drag on Windows | Toggle each live hit against the initial selection. Previously selected hits become unselected and previously unselected hits become selected. |
| B17 | Plain click in blank note space | Clear selection, leave no caret and release editor focus. A drag from the same area starts marquee. |
| B18 | Shift+click in text | Place the caret at the clicked position. Shift+drag still follows the ordinary text-to-marquee boundary rule. |
| B19 | Control+click in text on macOS | Place the caret without selecting a word or opening the context menu. Ordinary right-click retains its normal menu. |



### Select-all refinement — confirmed; keyboard implementation71 and marquee implementation79

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| A01 | First Ctrl+A with caret in a body block | Select all text in that block only. |
| A02 | Second Ctrl+A | Leave text selection and select all BODY blocks as blocks, excluding the title. |
| A03 | Title isolation | Ctrl+A originating in the body must NEVER include the title. |
| A04 | Ctrl+A with caret in title | Select only title text; do not expand into body blocks. |
| A05 | Escape | Clear selection; block mode follows B11 (no text caret). |

71 implements this with the shared block-selection mode, including platform-standard
Command+A on Mac and Ctrl+A elsewhere.61 records the decision; it does not add a
competing temporary select-all implementation to block insertion. Table-cell mode
retains its own contract. Do not let PM's default whole-document selectAll become
the final product behavior.

Table-cell selection remains a separate mode with its already-confirmed Escape,
Enter and Tab behavior. B11 must not overwrite that table contract.

## 9. Task blocks and page conversion

The task has one stable identity and one owning location. Tasks do not gain semantic
subtasks from visual indentation. Conversion must not create a duplicate task.

| ID | Interaction | Confirmed behavior |
| --- | --- | --- |
| K01 | Insert Task | Insert it inline in the note, with inline title editing and no task-creation dialog. |
| K02 | Before conversion | Clicking the title edits it inline. |
| K03 | Conversion | Only clicking the adjacent icon converts the task into a full task page. |
| K04 | After conversion | The title remains editable inline, including when the task page has body content. Clicking the title edits; only the adjacent icon opens the task page. The body stays hidden inline. Updated by the user on 29 December 2026. |
| K05 | Checkbox after conversion | Toggle completion directly, without opening the page. |
| K06 | Enter in non-empty unconverted inline title | Create another task immediately below. It is a separate task, not a semantic subtask. |
| K07 | Enter in empty unconverted inline title | Turn that empty task block into a normal paragraph instead of creating another task. |
| K08 | Backspace at inline title start | Turn it into a paragraph at the same indentation **only if it has not been converted to a page**. |
| K09 | Shift+Enter in inline title | Do nothing. |

Existing single-location/copy/move/delete/recovery contracts still apply. Removing
a task placement must not leave an invisible active orphan. Preserve task identity,
completion, properties and ownership during page conversion. This refines the earlier
always-open-as-page UX assumption; it does not authorize a second task data owner.
The 29 December title-editing revision retains the existing converted-page
structural exit guard: Enter/Backspace do not turn its inline placement into a
paragraph or a new task. Title edits use the same retained PM/Yjs title-only
surface and canonical task page; no body copy or separate title property.
Unconverted-task routing in the global Tasks view belongs to that view's later UX stage.

### Task workspace and creation — approved 26 December 2026

Latest sidebar update, 27 December 2026: the Tasks sidebar has five navigation
entries: **+ New task**, **Inbox**, **Today**, **Week**, **Tasks**. Today opens a day-based task page with day navigation;
Superlist's Today page is a reference. Tasks displays all tasks in the current
Space. Week browses one week at a time, with seven day columns on its future
page. This adds Week to the earlier four-item navigation. The Today view body
was approved on 31 December 2026: show every task whose Core due-day projection
matches the selected calendar day, including completed tasks, in one flat list.
Show the due date followed by the owning note detail for tasks with a non-Inbox
note owner. Inbox tasks have no note detail. The note detail uses the owning
note's emoji, icon or image at 12px and a title capped at the breadcrumb item
maximum width; activating it opens the note directly without scrolling to the
task. The owning note is presentation context only and does not change task
membership or ownership.
Week, Inbox and global Tasks page bodies remain deferred. Separate Upcoming and a
manually curated Focus list are not included.

Header controls corrected 28 December 2026: Today and Week have three separate
medium icon buttons in the title actions slot. Previous and next each sit in
their own raised ButtonGroup; the middle current/reset button is standalone
ghost, with no enclosing raised surface. Today moves one day; Week moves one week using the calendar's
existing week-start convention. The middle icons are calendarToday and calendarDots;
Week also uses calendarDots in the sidebar. The heading identifies the selected
day or week. These are pane-local browsing controls, not task date edits or note
creation. Today reads the Core day projection for its selected day; changing
the heading date changes only that query. Its flat rows reuse SidebarTaskEntry's
Entry/Checkbox interaction, show the due date followed by the optional owning
note detail, and preserve the task's completed state. Opening a row opens the
same task page; the checkbox completes or reopens the same task through the
existing guarded workspace/Core path. Loading, failure and empty states remain
distinct. No note grouping, extra sort/group menu or Week body is part of this slice.

The Daily Note date is now normal, non-editable heading text in PageTitleSection,
outside the ProseMirror body editor. The canonical empty title node stays immutable
in the shared note schema, hidden and excluded from focus/navigation. Its former
generated PM date placeholder/rollover redraw is retired; the shared date clock
updates the normal heading without content/history changes.

Below navigation, **Focus** shows incomplete tasks due today and overdue, with
Core's overdue facts putting overdue first. The following **Notes** section lists
only notes in the current Space containing open tasks. This replaces the earlier
active-note section (confirmed 27 December 2026). Notes remain listed across page
navigation. Each row shows its own title/icon/emoji/image; clicking it opens
the note. Latest correction, 28 December 2026: render the shared SidebarNoteEntry,
with no per-note caret, expand/collapse or inline task children. The trailing slot
shows a filled pie progress indicator and completed/total text, such as 2/5.
Its outer circle surrounds the filled inner sector with a gap, matching the
approved reference. Use shared Progress with 12px caption text and a balanced
14px circle, 16px line height and 4px gap from existing tokens. Counts stay visible
on hover and include completed tasks as well as open tasks. Notes remain ordered
by the shared name sort. A last open task completing removes
its note from the section; repeating tasks stay while incomplete. Inbox tasks are
excluded from Notes and may still appear in Focus. Tasks owned by template notes
are predefined content and appear in no task view, list or generic task discovery.
This is one global Core rule, including Focus/Today/Week/Tasks/Notes and CLI/MCP,
not a Notes-only filter. Templates stay editable; copies in regular/Daily Notes
become live tasks under the normal rules.

Both sections remain collapsible and reuse the shared capped list. Focus
tasks use SidebarTaskEntry: one shared Entry with Checkbox in its leading
slot, the title in its content and due date in its trailing slot. Entry owns
row spacing, indentation, hover/selection and opening; the nested checkbox keeps
its own native activation and never opens the task. Row arrows navigate tasks;
Tab also reaches their checkboxes through the shared row-control behaviour.
Task titles open the same task page and checkboxes complete that task through Core.
A task may appear in Focus and contribute to its note's progress, both reflecting
the same accepted state. Recurring completion that advances/reopens the same task
continues to count as open; this indicator does not add occurrence-history semantics.
Empty Notes says “No notes with open tasks”; empty Focus says “You’re all clear
for today”. Loading/failure stay distinct. The Today page's empty state says
“No tasks due on this day”.

New task defaults to Inbox and offers a note destination in the current Space,
a title and optional due date. The shared calendar picker offers optional time
at the bottom; Superlist/Notion are references for composition. Notification
controls and delivery are outside this work. Creation accepts the task plus
placement together and opens **the created task page**, irrespective of its
location; it never opens Inbox or the destination note instead. Existing window
navigation intent and uncertain-operation guards remain authoritative.

Scheduling component — final user-edited design, 29 December 2026: a 256px
Calendar panel has a divider and Time/Repeat rows. Both open replacement menus
with Back/Escape. Time offers No time, quarter-hour choices in time order
with the selected time centered, and live typed selection: 9/09 selects 09:00; 09:1, 09:3 and 09:4
select 09:15, 09:30 and 09:45. The selected choice highlights/scrolls into view
without rewriting text, moving focus or closing the menu. Clear removes time;
unmatched/incomplete text keeps the previous choice, and complete custom times
stay supported. Back keeps the picker draft; Enter is optional. Repeat uses
Never/Every… labels and presets derived from the selected date; Custom expands
inline with interval, unit and weekly day controls. Ending controls are removed.
Native number inputs retain validation with steppers hidden in shared Input.css.
Time preset/repeat choices return to Calendar and stage its draft. Individual clear
buttons remove those fields; footer Clear removes the schedule. The calendar's
Done applies all fields together. The Storybook composition uses sample state
only; task/Core wiring is deferred. This replaces the earlier inline-time draft.

Task details scheduling control — approved 29 December 2026: after progress,
show a calendar blank only on task hover/keyboard focus, retaining it while the
picker is open. A selected due date/time stays visible at rest. Add the repeat
control after the date when a repeat rule exists, within one rounded filled
wrapper using the breadcrumb-parent hover role. Calendar, dated and repeat
controls all use Button's existing filled variant/xs size and standard states.
Text/calendar slots are 12px with equal 4px end padding; the empty control is
20px square. No custom button paint/state or new size API. Remove details bottom
padding; use a 20px minimum with vertical centring/left alignment. Empty details
remain hidden. Current interactive examples use sample state, not Core writes.

Tasks have one independent page identity/body. A task block is its sole note
placement, not a separate editable copy of its title/body/completion. Inbox tasks
start page-ready. Enabling/opening a block's page preserves task identity; the
existing inline insertion and keyboard rules above remain until explicitly
changed. Moving between Inbox and a note retains the same task, details and link.
There is no new semantic subtask hierarchy or task-kind-to-note conversion.

Task page Move to… offers Inbox or a note, including eligible template/Daily Note
bodies and notes inside folders, in the current or another Space (27 December
2026). Folders are navigation containers in the picker, not task owners. Remove
the old block and append the destination block together, retaining the task ID,
body, fields, history and media. A same-note move keeps its block position. Inbox
is always page-ready. The initiating task page stays open after its own accepted
move; cross-Space navigation must reuse existing guarded Space/window switching
and respect newer user intent. An external CLI/MCP move never silently switches
a window's Space. The shared command foundation does not by itself enable the
picker or constitute acceptance of that future graphical navigation.

Overdue classification — approved 27 December 2026:

- A task without a due date never becomes overdue.
- A task with a due date and no time is due throughout that calendar day in the
  current local time zone; it becomes overdue from the start of the following day.
- Timed deadlines preserve the original instant when travelling. Store UTC plus
  the original time zone, and display the equivalent local time. For example,
  9 am India is 03:30 UTC and displays as 7:30 am Dubai. Travelling does not
  reschedule the task. An incomplete task is overdue once its deadline has passed.
  No notification behaviour is implied.

Repeat schedule clarification — 27 December 2026: for a monthly task due on the
12th and completed on the 15th, the next deadline is the 12th of the following
month. Late completion does not shift its monthly day to the 15th. The
existing historical revision retains the prior deadline. Short-month policy is
also approved: use the last valid day when the
original day is missing, then return to the original day in a later month
(31 January → 28/29 February → 31 March). Missed months are skipped: due
12 January, completed 15 March → next 12 April, preserving the anchor.

Use one optional due date and optional time. Same-task/body-preserving repeat
supersedes the older empty-body recurrence model; see the current
[repeat contract](../product-behaviour.md#repeating-tasks--p-28). Recurrence
uses the shared engine. Latest simplification: completion just schedules the next
due date on the same task, preserving its body and checkbox content. No repeat
completion-history feature or repeat Undo. Existing ordinary task conversion and
non-repeating completion history remain scoped to their existing behaviour.

## 10. Existing table contract stays authoritative

User correction 2026-12-16: Delete and Backspace in selected-cell/no-caret mode
clear contents, keep the grid and retain selection without a caret. Use upstream
library behavior; stop and ask when missing. The user explicitly retained TB-C11
after reviewing upstream defaults: triple-click selects all cell content as text.
That existing handler is an approved exception to library defaults. No custom
cell-range or clearing implementation is approved by this correction.

Read [table interaction contract](../table-interaction-contract.md) rather than
re-asking its decisions. Its agreed rules include:

- Enter moves down the same column; at the bottom it does nothing and adds no row.
- Shift+Enter inserts a break inside the cell.
- Tab/Shift+Tab move through existing cells. Final Tab stays in the final cell.
- Clicking a cell shows its highlight/caret. Escape removes the caret but retains
  the selected cell. In cell-selection mode, Tab moves the highlight without a
  caret, and Enter resumes editing.
- Explicit row/column handles add an axis and preserve the active cell/caret/focus.
- Triple-click selects the cell's text, not the entire cell object.

The source contract owns finer boundaries and unresolved prototype choices. Prior
native table observations belong to the retired proof, not to this unimplemented
stage3 component.

## 11. Final clarifications and superseded proposals

| Earlier wording/proposal | Final decision |
| --- | --- |
| Untitled placeholder | **New note** placeholder; real title initially empty. |
| Pasted-block highlight has its own dismissal behavior | Use shared block selection and its normal interactions. |
| Move cursor into a slash-inserted block | **Keep the cursor where it was.** |
| Shift required for marquee over text | No Shift: text selection inside starting block becomes block selection when dragged outside. Shift is for additive selection. |
| Select parent implies select children | **No** automatic family selection. |
| Delete parent implies delete descendants | Delete only explicitly selected blocks; unselected children survive at unchanged indentation. |
| Only Shift+Tab preserves hierarchy | **Both Tab and Shift+Tab** preserve hierarchy. |
| Enter inserts a sibling after all existing children | **Immediate** sibling; children reparent to it. |
| Select multiple image files | **One file only.** |
| Include Embed in this stage | **Deferred**, including YouTube. |
| Every task opens as a page from initial insertion | Inline editing until explicit icon-driven conversion, then title clicks open the page. |

Some rows were rejected suggestions rather than previously accepted rules. This
ledger exists to prevent a future agent reviving either kind of superseded proposal.

## 12. Open question and continuation

At the original documentation checkpoint, the next step was part3A of the
[stage3 plan](stage3-implementation-plan.md). Use the resume checkpoint for the
current next step. **No further required pre-code UX questions.** The toolbar action list and preset-only colour policy
are answered (F04–F07). The user asked how many questions remain; stop the serial
minor-detail questionnaire. Do not re-ask confirmed decisions. Use consistent
editing conventions for ordinary implementation details; bring up only genuine
material blockers, one at a time. Visual details can be reviewed with the component.

Unspecified details are not silently settled by this document. Resolve material
ambiguities as needed, one question at a time, without reopening agreed behavior.
Precise insertion-caret mapping and later global Tasks routing are noted above;
this is not permission to implement a different visible interaction.

Implementation must preserve the selected architecture: one Core/Space authority;
one shared React web UI; PM owns editable DOM; no React body mirror or separate
title/task save pipeline; stable view/context identity; independent view histories;
safe close/protection across all retained work. Old Markdown/CM6 code is not a
compatibility constraint. Do not reopen the completed host-selection research.


## Shared Move destination picker — 18 December 2026

The user approved reusing Markdown main's MoveDestinationPicker and its shared
card/list/controls throughout Structured. Import the presentation and styles;
keep destination eligibility and movement in Structured Core and its existing
window/transport owners.

- Choose the destination Space at the top, then search/browse that Space's
  folders. This changes the destination context, independently of the current
  window's active Space.
- The Space chooser replaces the Move to text heading, beside the close button.
  Search follows it directly. The destination outside any parent folder is
  labeled Move to [Space name] with the shared arrow-down-right icon and no secondary
  label. Hide this row when the folder is already directly in that same Space.
  Do not add another Home or Top level row. The selector caret hugs
  the Space name using the sidebar footer selector's intrinsic-width layout.
- Browse an expandable folder tree using the same Entry, TreeEntryLeading and
  Caret controls and hierarchy-key behavior as the sidebar. Clicking the arrow
  expands/collapses; choosing the row selects the destination. A collapsed
  ancestor hides all descendants. Picker expansion stays local to the picker.
- Searching presents flat matching results with parent paths and no expansion
  controls. Clearing search returns to the browsed tree.
- Exclude the source folder, descendants and current parent as destinations in
  its source Space. Omitting the current parent must not hide other eligible
  folders inside it: connect them to their nearest displayed ancestor and keep
  the full canonical ancestor path in search results.
- Keep one continuous list without Recent/Folders sections. Sort recently opened
  or used destinations first within each parent; rank search matches across the
  selected Space. Unvisited items fall back to alphabetical order. Keep ordering
  stable for an opening. This supersedes the earlier all-flat browsing choice.
- The picker remembers successful destination IDs only for this window session.
  Persistent folder activity remains separate implementation work.

- Choosing a destination moves immediately, matching main; there is no separate
  Move confirmation button.
- Folder creation continues through the shared New folder overlay. A picker
  creation request delegates to that flow rather than creating records itself;
  its returned folder ID is immediately selected through the same Move handler,
  matching main. A move failure keeps the created folder and shows move retry.

The shared UI reuses Clutter's picker and sidebar controls, ancestor paths and
root destinations; Notion is a reference rather than the design system. The agreed flow is wired through the shared Core [folder move command](../../development.md#folder-move-picker). Implementation/verification states belong in
the active branch ledger.


## Persistent container sorting and opened activity — 19 December 2026

The user requested Name, Created, Last edited, Last opened and Manual sorting
at the top level and within each folder before importing main's sidebar drag
implementation. Reuse existing menus and its persistent preference-panel
interaction. Reselecting a nonmanual key reverses direction; Name starts A–Z,
dates newest first. Missing dates stay last. Manual keeps its saved order when
switching to another key; typed folder/page identities share one sibling order.
The choices persist per Space/area/parent and refresh across windows.

The user corrected an accidental response and confirmed Last opened only when
clicking a name and opening the item as a page. Do not record expansion, list/
search visibility, background preparation, restored editors or row highlighting
as page opening. Folder collection navigation remains a separate capability;
its future actual opening must call the same activity command.

Following the user's restart-persistence question, sidebar active view,
expanded/collapsed sections and folders, Show more, selection, width and visibility
save per window and Space through its existing window-state owner. Expansion
in one window does not expand folders in another. Sort/manual choices and item
metadata use the shared Core path instead. Drag remains the next UI slice.


## Toast feedback and contextual move Undo — 19 December 2026

The user requested a clipboard leading icon for Space ID feedback, an
arrow-down-right leading icon for folder move feedback, and Undo in the move
toast's trailing slot. Extend the imported shared Toast with optional decorative
leading content and use its existing actions slot/shared Button. Preserve the
main component's timers, pause behavior, priority, positions and ARIA rules.

Use the short generic messages Changed elsewhere. Try again.; Couldn’t confirm
the change. Try again.; Finish the previous change first. Underlying Core codes,
revision checks and exact retry identity remain with their existing owners.

Move Undo is contextual: capture original Space/parent and accepted move revision,
then submit the inverse through the same Core folder.move operation. Retain one
inverse operation identity for retries; refuse conflicting later edits rather
than adopting a newer revision. A pending Undo remains protected by the window
close guard. Clear transient workspace toasts when switching Spaces. This adds
no global editor Undo/Redo history and no separate storage writer.


## Unfiled notes and folder membership — 19 December 2026

The user deferred the Inbox view and requested logic that keeps unfiled notes
out of the wrong location. A whole-Space page index must not imply folder
membership. Until note-folder placement is implemented, the live Folders tree
contains actual folders only, and folder manual ordering rejects unfiled page
references. Notes remain saved in their Space and available through existing
page commands and editor navigation. No synthetic Inbox folder or new view is
introduced in this correction.


## Shared row focus feedback — 19 December 2026

The user approved correcting the shared Entry and input-mode owners rather than
adding a sidebar override. Pointer focus alone does not keep row actions visible
after leaving. Hover, visible keyboard focus, nested keyboard controls and open
menus retain their action affordances. Preserve the selected background and DOM
focus. Modifier-only presses leave the tracked input mode unchanged; Command
alone must not activate the app's keyboard focus styling. Genuine Tab/Shift+Tab,
arrow navigation and shortcut keys keep their existing behavior. Native browser
focus-visible heuristics remain in use; do not blur rows or globally suppress
focus rings.


## Single-folder drag and drop — 19 December 2026

Reuse main's current single-item interaction and visual components. No multi-
select or animation improvements in this slice. Dragging starts after4px from
a row or folder caret/icon; action controls remain clicks. The preview follows
the pointer freely in both axes inside/outside the sidebar, retaining its grab
point without horizontal pinning. Before/after drops
are allowed under every sort and make only the destination level Manual from
its drawn order; inside moves preserve its sort. Expanded-folder after positions
follow their whole subtree, with horizontal depth choice at shared boundaries.
Keep the ghost/source opacity, row highlight and insertion line from main.
Edge scrolling and temporary More reveal after500ms are included; collapsed
folders do not automatically open. Release applies the last shown valid target.
Cancellation writes nothing and restores temporary visuals/reveal. Current scope
is folder trees in the open Space. Reuse Move for reparenting and Core ordering
policy for placement, with one accepted move/position receipt and transaction.


## Folder Favorites — 19 December 2026

Reuse main's flat Favorites shortcut and the same Folder/Entry/icon/menu controls
as the folder tree. Add to favorites and Remove from favorites use one saved
folder flag through Core folder.update; keep the original tree location. Show
this Space's favorites alphabetically, without a shortcut disclosure or child
count. Nested folders appear independently of parent expansion; a parent does
not favorite its children. Shortcut and tree menus share actions, with separate
open-menu keys. Favorite status persists, refreshes across windows and follows
the folder when moved across Spaces. Deleting the Space removes its Favorites.
Section collapse state stays per window. Notes favorites and favorite reordering
are deferred. No new success toast/loader. Errors reuse Toast; uncertain actions
retain an exact retry and participate in the existing close guard.

## Folder Trash — 19 December 2026

User approved one lifecycle, Active → Trash → Restore or Permanently delete.
There is no Archive/Unarchive state or UI. Use Move to Trash and the Trash icon in the shared menu catalog; the footer
is Trash (view deferred).
Move to Trash is immediate, with an Undo toast using the Trash icon in the
leading slot; the menu and footer use it too. Rename the archive glyph and
registry key to trash; rename the former bin glyph/key to delete. Undo uses the
shared guarded restore command and captured revision; uncertain outcomes retain
exact retry and close protection. Tree and Favorites offer the same connected action; note, daily-note and asset
menu previews use the same label but remain disabled until their domain
operations exist. Independent child Trash survives parent restoration. Preserve
hierarchy, names and favorites until permanent deletion. CLI/MCP expose status,
dates, restore and guarded deletion via the same Core. No owned-note/task deletion
claim until note placement exists.

Folder feedback truncates only the folder name using the existing shared
Toast name style (16em, one line, ellipsis), surrounded by typographic quotes.
Keep “Moved”, “to Trash” and Undo readable. The same name treatment applies
to ordinary folder Move feedback; full names remain in the DOM.

## Note creation and nested folders — 19 December 2026

The user approved the following creation entry points. These are target
behaviors for the Note milestone, not claims that the live sidebar has been
rewired.

| Entry point | Action and destination |
| --- | --- |
| Global Create → Note | Create an unfiled note in the current Space's conceptual Inbox, regardless of the selected folder. |
| + on an individual folder row | Create a note directly inside that folder, replacing the current New folder action. |
| + beside the Folders section heading | Create a folder directly in the Space, as today. |
| Folder's three-dot menu | **New subfolder**, using the existing plus icon; create a folder directly inside the chosen folder. |

Keep T01–T07: new note opens in its intended editor view, starting with the
cursor in its empty title. **New note** remains placeholder text, not saved
content. Reuse the shared menu catalog, existing plus icon, folder creation
dialog and the same Core creation paths. Capture the explicit Space and folder
identity from the invoking control. A failed or unavailable folder destination
does not silently create a note in Inbox. Folder-specific note creation is
enabled only when safe persisted membership and its dependent folder operations
are implemented. Until then, retain the existing UI behavior. Inbox and Trash
views remain separate deferred work; no synthetic Inbox folder is created.

## Note Favorites and folder menu follow-up — 20 December 2026

Use saved Note Favorites as a flat mixed alphabetical section with folders,
shared note/folder icons, and the existing window-local collapse state. Saved
notes expose a direct Favorites topbar button and the shared note menu action;
both persist an explicit boolean via page.metadata.update, refresh across
windows, and show no success toast. Like folder Favorites, accepted edits
advance metadata revision and Last edited, never the document head or history.
Use exact retry/close protection; no membership or manual favorite order implied.

New subfolder belongs to the global resource action catalogue's creation
group before identity actions, using the plus icon. Both folder menu placements
call the existing folder creation dialog for the clicked parent. Copy path
becomes Copy link in that catalogue only; its action ID and wiring are kept.
The Note completion increment implements persisted placement and dependent
Move/Trash/Restore/purge before enabling folder-row + as Note creation.
Copy link semantics remain deferred; keep its existing label and wiring.

## Open-note fallback after a cross-Space folder move — 20 December 2026

Save affected open notes before moving the containing folder to another
Space; refuse unsafe moves rather than lose pending work. Keep existing tabs
in their original Space, without automatically switching Space or closing
the tabs. In each affected view, return to the previous eligible note in its
navigation history, skipping notes also moved or otherwise unavailable.
If there is no eligible previous note, show the Space's empty state.
Today's Daily Note remains the planned final fallback
when navigation history has no available note. This automatic fallback is
deferred; do not create a Daily Note as part of placement. Same-Space folder moves preserve
open note views. The Note completion increment connects this reconciliation to guarded
transfers and permanent purge.
This fallback does not apply to reversible Trash.


## Open notes in Trash — 20 December 2026

When a note or its containing folder is moved to Trash, retain the note in
its existing tab and pane. Keep its content viewable in read mode and show
a page banner identifying Trash; users cannot edit it. Do not close the tab,
prune its navigation or redirect to another note. A restored note becomes
editable only when its effective status is Active, respecting independently
trashed descendants. The shared PageBanner is implemented. The Note completion increment connects
Trash read mode and Restore to this component. Core enforces status for writes
through every client. Inbox and Trash collection views remain deferred.
For inherited Trash, the banner says that the folder is trashed and labels its
action Restore folder; it restores the actual ancestor, retaining independent
descendant Trash. Trashed note/folder menus contain Restore followed by Delete
permanently, separated by lifecycle/destructive groups. Permanent note deletion
uses the shared confirmation dialog and defaults to Cancel. Its title and button
match main: “Delete permanently?” / “Delete permanently”. The description is
generic and truthful for Structured's irreversible purge: “This note will be
permanently deleted. You can’t undo this action.” Main's recoverable macOS Trash
wording does not apply to SQLite notes.

## History when moving notes between Spaces — 20 December 2026

After discussing Space-scoped history limitations, the user approved the
same continuity as moving between folders: retain note identity, full
history, owned tasks and attachments; deletion of the original Space must
not affect the moved note. Current ownership controls access. Preserve
immutable historical commit identity independently from current Space,
using the existing Core and persistence owners. No duplicate live note or
second history system. The original Linux history implementation has been recovered and reconciled
with the published page/banner changes; current automated evidence is recorded
in the task ledger. The retained-version browsing/compare/restore UI remains
a separate milestone. Native observations remain separate from these checks.

## Note Rename and Edit — 21 December 2026

The user approved two Note menu actions: Rename for inline sidebar title
editing, and Edit (the existing global catalogue label, matching folders) for
a combined title/description/icon dialog. Duplicate was excluded from that slice.

Reuse main's EditableText and CSS, as already adapted in Structured, for the
sidebar field. Enter/blur commit and Escape cancels unadmitted text. Preserve
main's caret-at-end and menu focus handoff; a shortcut edits the clicked note
without opening it. Page-menu Rename focuses the existing structured title in
the active pane. Both menus use the same catalogue ordering and availability.
Edit reuses the folder details form with prefilled fields, Save/Cancel, and
the existing icon picker. Blank and duplicate note titles remain valid; New
note is a placeholder only. Pending form/inline drafts participate in the
existing workspace metadata and close/settlement guard. No success toast.

Core translates a plain-title shortcut to the canonical structured title,
preserving its block ID and unrelated content. A title containing semantic
links/dates/references is edited in the note or by structured patch; a plain
shortcut refuses to flatten it. Combined title/metadata saves are atomic and
check both captured guards. Metadata-only saves retain independent history.
Visible retained-version filtering/restore semantics remain deferred.

## Note and folder Duplicate — 21 December 2026

Prefix only the selected root with literal `Copy of `, without a count.
Repeated duplication of the original may produce identical sibling names.
Duplicating a prefixed item adds another prefix. Folder names need not be
unique, consistently across Create, Rename, Edit, Move and Duplicate.
Duplicate in the same parent with fresh identities and fresh history; preserve
child names, content, description, icon, cover, task values and saved
child-container sorts. References to other notes keep their targets.
Every copied note and folder starts unfavourited, including descendants; the
source favorite flags remain unchanged.
Copy only active folders and notes. Skip a trashed folder and its entire branch,
and directly trashed notes. Keep task completion, dates and properties unchanged.
Sidebar Duplicate keeps the current view. Topbar Duplicate opens the accepted
copy in the invoking pane unless the user has since navigated elsewhere.
The live topbar currently exists only for notes; folder pages remain deferred.
Do not expand or start renaming the copy. No success toast.
Use the existing error/retry feedback and pending-operation close guard.
The requested global menu reorder was withdrawn: keep the existing order.


### Cover More control — 28 December 2026

Use the existing RoundIconButton at small (24px), moreVertical (16px), with
fixed-white appearance in both themes: neutral-0 surface, neutral-875 icon,
neutral-200 edge and shadow-sm. Hover/expanded keep white and strengthen the
edge with neutral-300. The button is always visible at space-8 from the cover
edges; remove its padded outer surface. Keep reposition Save/Cancel toolbar,
menu catalogue, Overlay focus/Escape and picker handoff behaviour unchanged.


## Week task view — 31 December 2026

The Week page uses the same task-row presentation and Core day membership as Today, arranged as seven equal-width day columns in the existing collection page frame. The week follows the shared `DEFAULT_WEEK_START` (Sunday). Each column includes completed and incomplete tasks due on that calendar day. Reuse the due-date and owning-note detail; Inbox tasks have no owning-note detail. Opening a task, completing/reopening it and opening its note use the existing Today paths. Each column has a 160px minimum width; the seven-column grid fills the available content width and scrolls horizontally when it cannot fit. No drag/drop, task rescheduling, grouping, or changes to shared trailing-slot/editor spacing are included.
