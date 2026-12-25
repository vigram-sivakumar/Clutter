# Work in progress — Space foundation checkpoint

Temporary branch handover. Follow [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the architecture, contracts and scoped records.

## Objective and current phase

### Shared date presentation — 25 December 2026

- **Objective / approved:** consolidate UI date displays, long month names (25 December), optional year outside the current year; activity timestamps use Just now, minutes/hours, Yesterday, days, weeks, months and years ago (user explicitly selected fully relative rather than the initially proposed seven-day cutoff). Daily Note title is Today/Yesterday/Tomorrow or weekday followed by the fixed calendar date; the title changes at midnight, never its stored day. Keep create card ordinal, numeric icon/calendar day, month headers; task-specific labels/reminders and preference controls are deferred to their own UX decisions. Enable relative labels for the existing fixed date atom, not a new insertion/reminder workflow.
- **Git:** clean isolated checkout at published `c2fc3996cf234c4ae2f70e955f1c5da18f1b491e` on `work/structured-ui-shell`; earlier header checkpoint is published. User explicitly authorised commit and push once complete, no patch, no merge. Preserve prior ledger entries at their historical scope.
- **Phase:** implemented, source-reviewed and checked at the scoped presentation and bundled-application level. Full regression, native acceptance and merge qualification are not green. Installed stable `date-fns` 4.4.0 (MIT, no runtime dependencies) exactly in `@clutter/ui`; npm production audit returned zero vulnerabilities. No alpha release, blanket audit repair or unrelated lock changes. Public date-fns ordinal and date arithmetic and native Intl formatting, not a new calendar engine.
- **Impact matrix:**

  | Surface | Existing owner | Evidence required |
  | --- | --- | --- |
  | Calendar structure / daily badge | calendar dates helpers, CreateCards | structural layout unchanged, all ordinal suffixes, month names, local day rollover |
  | Collection properties / recents | FolderPane, NoteCardGrid, noteList, noteTable, ViewPane | absolute Created, fully relative edit/open, missing dates, all layouts and full month names |
  | Daily title / navigation | app, WorkspaceTabs, WindowWorkspace, existing locked-title editor plugin | fixed day, title/breadcrumb/tab/recents agree across midnight, no document edit/transaction |
  | Date atom | editor schema and public renderer seam | display Today/Yesterday/Tomorrow, raw ISO value, read-only body, no history/save changes |
  | Clock | shared UI date presentation | one subscription owner per window realm, lifecycle cleanup, focus/visibility refresh, midnight/DST cases |
  | Data and clients | Core/SQLite/CLI/MCP unchanged | pinned daily-note and collection peer-client tests; no persisted display strings |

- **Implementation and review:** one UI date-display owner for semantic labels and one shared minute-aligned clock per UI realm; retired the former table date formatter, Daily Note title formatter, ordinal suffix helper and redundant calendar today check. Relative activity is fully numeric over weeks/months/years, not limited to seven days. Newly-written timestamps ahead of the clock snapshot (or local clock skew) display Just now. English day–month order and full month names are intentional; other locales use Intl. Relative labels refresh at minute resolution (up to 59 seconds after the actual threshold). Created columns alone grow from 112px to 152px for the full month/year; activity tracks stay 112px. Read and traced Calendar/CalendarMonth/CalendarWeek and date helpers; CreateCards/Card, FolderPane/NoteCardGrid/List/Table and ViewPane callers; WorkspaceSidebar/WorkspaceTabs/breadcrumbs; WindowWorkspace/EditorWorkspace and PM locked-title/readonly body/date atom. Date atom and title refresh are presentation-only, with unchanged canonical data, history, selection, sorting and Core/CLI/MCP boundaries. No task-specific formats, settings preference UI or insertion workflows added.
- **Verified:** pinned Node v24.22.1/Linux. Final `TZ=America/Los_Angeles` date suite **7/7**, including ordinal days 1–31, minute/hour/day/week/month/year transitions, leap-year and month-end rules, missing/invalid values, DST/local day, clock skew and timer cleanup. Focused editor **3/3**, including title refresh and date atom in editable/readonly surfaces with no document change. Daily Notes, collection properties/page, UI components **53/53**. Bundled desktop graph and real folder notes table **2/2** after replacing the obsolete abbreviated-date assertion and correcting a freshly updated timestamp ahead of the shared minute snapshot. Full month and older year verified in the table. Final Storybook build and static production render/play/label assertions **14/14** for create cards, month calendar, folder table/list/gallery in both themes; inspected final table/gallery screenshots in both themes. Boundary check **465 sources**, typecheck, whitespace, and hook lint pass (0 errors, four existing app hook warnings); production npm audit zero vulnerabilities. No new dependencies beyond pinned date-fns.
- **Broader checks, not release qualification:** first full Node run **461 passed / 3 failed (464 reported)**: the new date atom's initial invalid seed fixture was corrected and its focused regression passes; sortable drag failed in the concurrent run and passed in the isolated 53-test run; the full foundation-desktop test file terminated without an individual assertion error after multiple bundled tests. Its two date-relevant bundled checks now pass, but the complete foundation desktop suite has not been requalified. Full Storybook catalogue/interactions run while iterating the date policy **390 passed / 69 failed**; 65 failing case identities reproduced in the prior clean baseline, including the dev catalogue missing create-card/gallery stories. The four other failures (card dark story and three icon-picker cases in light) were Chromium crashes/timeouts and all four passed the final isolated catalogue rerun (**26/26**, including affected list/table/calendar cases in both themes). Final production static build renders the affected create/gallery stories and exercises their play assertions; no exclusions or accessibility suppressions were added. Linux cannot verify native macOS rendering or actual system locale/time-zone changes while the native app is closed; no claim of release/merge readiness.
- **Next action:** publish only reviewed task changes and this ledger on the explicitly authorised branch with an expected-head fast-forward from `c2fc399`, verify the remote tree and report its commit. Do not merge to main. Before release/merge qualification, resolve existing catalogue failures, rerun full foundation suite without parallel resource contention, and complete native/manual acceptance; preference controls and task-related UX are separate decisions.


### Header geometry and Entry parity — 25 December 2026

- **Objective / approved:** user requested implementation and push on
  `work/structured-ui-shell`: 28px breadcrumb and window-tab panes using the
  existing height token; Entry's 6px inline padding and 10px radius; 6px tab-strip
  block padding and page-topbar padding; 12px sidebar-control/toggle top offset;
  fixed native traffic lights in both tab states.
- **Git:** clean isolated checkout started at published
  `ef5409f299b5cb9996473084b1558cfcdf585048`; no earlier local user changes are
  present here. Older ledger sections retain their recorded scope; their
  uncommitted labels are historical and do not describe this clean baseline.
- **Phase:** implemented, source-reviewed and verified at the scoped header
  geometry/interaction level. Overall catalogue qualification and native
  acceptance remain open; this is not release or merge qualification.
- **Geometry:** the existing 6px outer gutter plus 6px strip padding places a
  28px tab at y=12, centre y=26. The 40px strip plus 6px gap places the page at
  y=52 when revealed. Hidden page starts at y=6; its 40px topbar has centre y=26.
  Sidebar controls and toggle already inherit `--chrome-control-top: 12px`.
  Tauri already uses traffic-light position `(16, 28)` from the preceding
  alignment commit; native paint must be checked before claiming any further nudge.
- **Existing owners / impact:**

  | Surface | Owner | Preserve / verify |
  | --- | --- | --- |
  | Breadcrumb | PageBreadcrumb CSS, used by app.jsx and Page stories | Entry radius/padding, 28px height, menus and collapsed path |
  | Window tabs | WindowTabs CSS, WorkspaceTabs caller | 28px panes, 6px strip padding, split/attached/overflow/dismiss variants |
  | Shell reveal | Workspace.css and existing useTabStripReveal | fixed controls, shared centreline, hidden trigger zone, collapsed sidebar clearance |
  | Native controls | desktop main.rs | fixed platform offset; macOS observation unavailable in this Linux checkout |
  | Data / clients | existing Core, editor and runtime | presentation-only; no command, persistence, history or CLI/MCP changes |

- **Implemented:** breadcrumb/tab height uses `--height-md`; both use Entry's
  6px inline padding and 10px radius. WindowTabs owns 6px block padding; shell
  reveal derives the 40px strip height and 46px translation from existing
  tokens. PageTopBar uses 6px padding on every side. Sidebar/toggle fallback
  offsets also use the 12px token. Native position was already `(16, 28)`;
  no additional native movement was made. No dependencies or semantic paths changed.
- **Verification:** the new header browser assertions failed on the baseline
  (8px topbar inline padding instead of 6px) and now pass in light/dark.
  They verify the shared centreline, both sidebar visibility states, fixed
  controls, 28px breadcrumb/tab geometry, equal tab spacing and the 20px leading
  close-button slot without movement on real pointer hover. A story-only
  clipping correction prevents the deliberately hidden strip from intercepting
  the example's checkbox outside its simulated native window.
  Existing `ui-components.test.mjs` passes **20/20** on pinned Node v24.22.1/Linux.
  Boundaries (**463 sources**), typecheck, whitespace and Storybook build pass.
  Hook lint has zero errors and the same four existing app.jsx warnings: three
  context-lifetime useMemo keys and the pre-existing ownsFocus dependency finding;
  no hook source changed. Production-build Chromium screenshots were inspected
  in light/dark. Native macOS rendering remains unverified.
- **Final browser evidence:** `CLUTTER_TEST_CHROMIUM=/tmp/chromium npm run
  test:browser -- --workers=4 --fully-parallel` completed all **457 cases**:
  **390 passed / 67 failed**. Every one of the **65 existing failing cases**
  reproduces on clean `ef5409f` in a separate baseline worktree. The other two
  were the new geometry story's duplication of the existing nested interactive
  tab/close-button axe finding. The final geometry story now uses the real
  last-tab state (no close action); leading-close geometry is tested through
  the existing Variants story instead. No catalogue exclusions were added and
  no production accessibility finding was suppressed or claimed fixed.
  Final scoped run (`--grep 'header-geometry|header geometry|leading tab button|the
  story files'`) passed the **five** geometry/catalogue/index cases; its two
  pointer checks initially compared viewport coordinates across automatic
  scrolling. After scrolling the real tab into view before measuring, both
  pointer checks passed (`--grep 'leading tab button'`, **2/2**). Thus all seven
  final scoped cases pass across those runs. The final code also passes the
  repeated Storybook build, boundaries, hook lint (four unchanged warnings),
  typecheck and whitespace checks. The independent baseline run found three
  additional dark List/Table failures that did not occur in the modified run;
  no fix or deterministic pass is inferred for them.
- **Completion/source review:** read Entry and its live WindowTab usage,
  WindowTabs/WorkspaceTabs, PageBreadcrumb/PageTopBar and their app caller,
  Sidebar/SidebarToggle, tree/caret leading controls and native window setup.
  Existing CSS owners and tokens remain authoritative; the obsolete tab-gap
  calculation and asymmetric breadcrumb/tab padding are removed. Core,
  editor, runtime, command catalogue, storage and UI/CLI/MCP semantic paths are
  unchanged, so no new peer-client operation needs qualification.
- **Tooling limits:** the pinned Playwright browser download returns HTTP 403.
  Browser checks use an isolated Chromium 158 executable via the existing
  `CLUTTER_TEST_CHROMIUM` seam, outside project dependencies. The optional
  check:icons command has no executable override and could not launch its
  missing default browser; icon artwork was not changed or optically qualified.
- **Next action:** publish this reviewed header-only checkpoint to the
  authorised task branch. The publication receipt belongs in the handoff.
  Native macOS visual acceptance and the separately recorded pre-existing
  catalogue failures remain outstanding. No merge is authorised.

### Auto-hide tabs — 25 December 2026 (trial, uncommitted, awaiting user's visual check)

- **Requested:** tabs hide; hovering the top edge or the page's top bar slides the page down and brings them in, with the sidebar's transition tokens.
- CSS in `Workspace.css` (`.window-tabs-bar`); pointer state in `features/window-tabs/useTabStripReveal.ts` (200ms grace delay, hold after a fast exit through the top edge). An earlier floating overlay version was rejected and removed.
- Motion: the user found the margin slide sudden, so `.page-area` now moves by `transform` with `--spring-move-*` (no bounce, 0.4s response).
- Native: `install_tab_strip_proximity` in `main.rs` polls the pointer every 40ms. Not confirmed in the app.

### Tab right-click menu — 25 December 2026 (implemented, uncommitted, not seen in the app)

- **Requested:** Close, Close others, Close tabs to the right, Close tabs to the left, on a window tab.
- `WorkspaceTabs.jsx` opens the shared `useContextMenu`; `WindowNavigation.closeTabs(ids)` closes the captured tabs in one change
  through `WindowWorkspace.closeTabs` and the existing navigation path.
- **Open decision:** the user also asked for Core, CLI and MCP, without new architecture. `docs/architecture.md` says tabs are
  window state with no Core, CLI or MCP command, so none was added. Changing that needs the user's explicit decision.
- **Not checked:** the app, a story for the menu, and the test suite (the user asked for no regression runs).

### New tab page and create row — 25 December 2026 (implemented, uncommitted, awaiting user's visual check)

- **Approved:** `+` opens `view:new-tab`; `+` hides while it is open; whatever opens replaces it in place, so it is never in
  Back history or recently closed. No top bar. 480px column, H3 heading, search, up to 10 recently opened pages.
- **Create cards (restored, awaiting user's visual check):** `features/collection/CreateCards.jsx` (story `CreateCards`)
  draws four straight shared `Card`s with an 8px gap (Note, Daily note, Task, Template) with short descriptions ("Start writing",
  "Today", "Get it done", "Reuse a layout") above Search and Recently opened under "Create".
  At the user's request a pocket edge (one soft shadow that fades out past the cards) hides their lower part and the hovered or keyboard-focused card slides up.
  Cards are 4:5 with larger corners; their pretend text is a 1.5px hand-drawn scribble that trails into a line (`Scribble`).
  The cards row alone is up to 580px wide (user's choice); the rest of the page stays at 480px. Daily note has no calendar icon; its art is three scribbles.
  Card descriptions use the handwritten font Covered By Your Grace (OFL), embedded in `CreateCards.css`. The desktop content policy in
  `owner.mjs` gained `font-src data:` for it; remote fonts stay blocked. Needs a desktop restart; not yet seen in the native app.
  The hover lift is a fixed 28px (was a share of the card's height): 280ms out, 200ms back, none with reduced motion or keyboard focus.
- `WindowWorkspace.create` takes `kind: 'task'`; an unconfirmed create cannot be retried as another kind. No Core change.
- Shared additions: `Input`/`Search` `size="large"`, `Entry` `subtitle`.
- **Evidence:** `daily-notes`, `navigation` and `collection-page` tests, boundaries, typecheck; Chromium screenshots of the story.
- **Not checked:** the desktop app with the create row, the full suite, `test:browser`.
- **Open:** search does not filter yet (results are to show the path). The sidebar Tasks view uses sample data, so a new task is
  not listed there. `closePane` can still put a New-tab-only pane in recently closed.

### Recents holds the open page — 25 December 2026 (implemented, uncommitted, awaiting user's visual check)

- **Approved:** Option A. The open page keeps the edit time it had when it was opened, so its Recents row does not move while
  you edit. Leaving it (another page, folder or view) re-sorts with live times. Tab close is not a trigger.
- `WorkspaceSidebar.jsx` takes the hold when `selectedPageId` changes (`recentHold`); `recentNotes.mjs` `holdEditTime` applies it.
  Other rows keep live times. Core and storage are unchanged.
- **Evidence:** `ui-components.test.mjs` "Recents lists…" renders the sidebar, edits the open note, and checks it stays, then moves
  on leaving. A mutation without the hold fails it. Boundaries, hook lint (4 existing warnings) and whitespace pass.
- **Not checked:** the app itself, the full test suite, and a page with a brand-new note (it stays out of Recents until you leave).

### Top bar icon size — 25 December 2026 (implemented, uncommitted, awaiting user's visual check)

- **Requested:** window tabs and the breadcrumb show a smaller saved icon than the sidebar, sized in CSS.
- `--top-bar-item-image-size` (16px), `-image-radius` (4px) and `-emoji-size` (12px, was 13px) in `tokens.css` size both slots;
  the `size`/`radius` props in `WorkspaceTabs.jsx` and `PageBreadcrumb.jsx` are removed. `NoteCard.css` uses `--note-card-height`
  (default `--icon-wrapper`, 20px) with `aspect-ratio: 17 / 20`, set to `--top-bar-item-image-size` (16px) in both slots. Both slots
  stay 20px. The sidebar keeps the default `--radius-sm` (6px).
- Images in the breadcrumb's dropdown menus stay 20px, now with the default 6px corners (were 4px).
- Static checks only. No test suite, no visual check.

### Right-click Move to in collection views — 25 December 2026 (implemented, uncommitted, awaiting user's visual check)

- **Cause:** `FolderPane` built its own handoff (`returnFocusTo(card)`) instead of `useMenuHandoff`, so the picker anchored to the
  item and the mark was dropped with the menu.
- **Fix:** `useContextMenu` owns the handoff and returns `openChild`; note, folder and selection Move to use it. `MenuHandoff`
  gained `offset` and `returnFocus`. `returnFocusTo` is removed. After mouse use, focus is no longer forced onto the item.
- **Evidence:** Chromium recording of story `ContextMenu/HandsOffToPicker`; typecheck, boundaries, hook lint. Test suite and app unrun.
- **Open:** a sidebar row's right-click menu still hands off to its More button (current contract), so that picker opens there.

### Overlay entrance and exit — 25 December 2026 (implemented, uncommitted, awaiting user's visual check)

- `Overlay` now plays an exit as well as an entrance: anchored 170ms in / 120ms out, centered 220ms / 140ms, scrim with its
  dialog. Transitions replaced keyframes, so closing midway reverses. None on keyboard use or a menu handoff.
- **First version was wrong:** it passed static checks but showed no entrance or visible exit. Presence is now decided during render.
- Also: the cover picker keeps its content while leaving, the welcome dialogs use the shared motion without the entry fade, and the
  Dialog story no longer turns motion off.
- **Evidence:** Chromium recordings of menu, submenu, reopen midway, keyboard, picker close after handoff, dialog, and dialog
  with reduced motion; typecheck, boundaries, hook lint. Test suite, WebKit, welcome dialogs, cover picker and the desktop app are unchecked.
- **Conditional overlays:** `OverlayPresence` keeps the last content of an overlay its caller renders only while needed, until the
  exit ends. Used by the dialogs in `app.jsx`, `WorkspaceSidebar.jsx`, `SidebarSpaceMenu.jsx`, `FolderMoveDialog.jsx`, and by the
  right-click menus (`useContextMenu`, `PageCover.jsx`). Story `MountedWhileOpen`; recorded in Chromium with the ContextMenu
  story (close, choose, new target midway, keyboard, focus). The app's own dialogs are wired but not recorded.
- **Open, minor:** Toast still uses keyframes; the Calendar bar animates `width`.

### Window tab DOM simplified — 25 December 2026 (implemented, uncommitted, not checked in the app)

- Removed the `.window-tabs__main` wrapper (the strip, new tab and overflow are direct children of `.window-tabs`) and the
  `.window-tab__swap`/`__rest`/`__hover` spans. A leading-dismiss pane now shares Entry's own `entry__leading` cell
  (`window-tab__pane--swap`), with the close control as its last child. Attached tabs keep the 4px gap before the new tab button.
- Read first: `Entry.jsx` leading slot, `Entry.css` leading cell, `WindowTabs.css`, `WorkspaceTabs.jsx`, `Workspace.css` selectors.
- Static checks only (typecheck, boundaries, diff check). No test suite, no visual check.

### Menu to picker transition — 25 December 2026 (implemented, uncommitted, awaiting user's visual check)

- **Problem:** a menu closed at once while its picker faded in from 0%, so the page showed through.
- **Rejected by the user:** an instant swap with no entrance (reverted).
- **Approved direction:** keep one background and swap only the content, smoothly. `overlay/hooks/useOverlayMorph.ts` resizes
  an opaque backing from the old surface to the new (220ms); old and new content crossfade together over
  80 to 130ms by distance (shortened at the user's request), with a 2px blur. A first version faded them one after the other and left the box nearly empty.
  `useMenuHandoff` captures the outgoing surface. No caller, focus, Escape or modal changes. Reduced motion only fades.
- **Evidence:** ad hoc Chromium recording of story `HandsOffToPicker` (open, Escape back, Escape midway, reduced motion) and the
  cover picker; typecheck, boundaries and hook lint. Test suite, WebKit and the desktop app are unrun.
- **Known limit:** a sidebar row's right-click menu is anchored at the pointer, not the button, so its picker still fades in.

### Breadcrumb path and task parent — 25 December 2026 (implemented, uncommitted)

- **Approved:** inline path in the top bar; first entry and immediate parent stay visible, `…` lists only the hidden entries;
  Inbox is the parent of an unfiled note; a task shows its owner note (`Folder / Note / Task`).
- **Audit fixes:** `app.jsx` built folder crumbs in three places and repeated the Inbox and Templates labels; one owner now
  (`features/page/pageLocation.mjs`, labels from `viewDescriptor`). Inbox was wrongly shown for tasks, for notes in a trashed
  folder and before metadata loaded.
- **Owner note:** `WindowWorkspace.ownerNoteId`, also used by `isPageReadOnly`. No Core, CLI or MCP change: no saved data changes.
- **Tests written or updated, not run (user instruction):** `collection-page.test.mjs`, breadcrumb steps in
  `foundation-desktop.test.mjs`, story `BreadcrumbHiddenPath`. Storybook build, browser and native checks are also unrun.
- **Next action:** user checks a task page in the app, for a note in a folder and one in Inbox.

### Window tabs, then split view — 24 December 2026 (planned, not started)

**Read first (do not skip).** [AGENTS.md](AGENTS.md), then
[architecture.md](docs/architecture.md) "Mandatory architecture rules" item 3 (Windows and context:
`WindowNavigation` and `WindowWorkspace` own tabs, panes and navigation; async results respect target
identity; close and quit guard every retained context), the closed-tabs paragraph in architecture.md
(search "MAX_CLOSED_TABS"), [icon guidelines](docs/foundation/icon-guidelines.md) for any icon, and
[docs/foundation/AGENTS.md](docs/foundation/AGENTS.md) (ledger rules).

**State.** Icon system committed and pushed (56d8a851d, a13929a96): stroke 1.25 owned by `AppIcon`,
keylines, 12px `Sm` assets, calendar with two binder tabs, `npm run check:icons`. Not run since
4b3c6555b: the full suite, `test:browser`, Storybook build, any visual pass in the app.

**What already exists (verified in code 24 December 2026).**
- Model, `packages/ui/src/navigation.mjs` (`WindowNavigation`): a window has `tabs`; a tab has `panes`
  (parse limit 8 per tab) and `activePaneId`; each pane has its own Back/Forward history (`MAX_PANE_HISTORY`
  128), `index` and `visited`. Methods: `newTab(entry)`, `open(pageId, location)`, `split(pageId, location)`,
  `canSplit` (refuses a note already in the tab unless `allowDuplicateNoteInTab`), `canTravel`, `travel`,
  `closeTab`, `reopenClosedTab(index)` (last `MAX_CLOSED_TABS` = 5, saved as `closed`), `selectTab`,
  `selectPane`, `removeUnavailablePages/Folders`. Entries are a page ID or `folder:<id>` / `view:<id>`.
- Workspace, `packages/ui/src/window-workspace.mjs`: wraps these (`newTab`, `canSplit`, `split`,
  `closeTab`, `closePane`, `reopenClosedTab`, `selectTab`, `selectPane`) through `navigate(...)`, which is the one path.
- App, `packages/ui/src/app.jsx` (about line 748): already renders **every tab** as a `tab-panel`, hidden
  unless active, and every pane of the tab inside it, each with its own retained view
  (`navigation.viewKey(tab, pane)`). So switching tabs does not rebuild editors; per-tab and per-pane state
  is already retained by the shared owners.
- Strip, `packages/ui/src/components/window-tabs/` (`WindowTabs`, `WindowTab`, `WindowTabsMenu`,
  `useScrollingTabs`) with `tools/storybook/stories/WindowTabs.stories.jsx`. Built on
  `Entry` (`plain`), roving navigation shared with `Tabs`; a tab holds one `Entry` per pane and is compact
  from three panes; the strip scrolls when full; the tab list is a searchable `PickerList` in a `Popover`
  with open tabs and "Recently closed". It is **not mounted in the app**; the app is to feed it
  `navigation.tabs` and `closedTabs`.

**Decision (24 December 2026): tabs first, split after.** Corrected after reading the code: split is
not new model work. The model already has panes and `split`; what is missing is UI (mount the strip,
menu actions), a **two-pane cap** and the layout rules below. Do not add a second tab or pane model.

**Architecture guard rails (do not break).**
- One path: UI actions call `WindowWorkspace` methods that call `navigate(...)`. No new state in React,
  no tab list kept in `app.jsx`, no parallel history. Feed the strip from `navigation.tabs`.
- Pane identity: a view is keyed by `viewKey(tab, pane)`. Never reuse a pane ID across tabs. A reopened
  closed tab gets new tab and pane IDs on purpose.
- Close and quit must keep guarding every retained page and unresolved mutation in every tab and pane,
  not only the visible editor. A closed tab keeps working through `closeTab`; do not bypass it.
- Persistence is the existing saved layout (`parseNavigation`, `windowState.mjs`). A layout that is not
  changed must save exactly as before. A layout change needs the version and parse checks updated and a
  decision from the user.
- Shared components: the strip stays in `components/window-tabs/`, CSS in `App.css`/component CSS,
  a Storybook story for every change, hooks named `use…`. Read the component and a live usage before
  using it. No per-screen spot fixes. Icons only through `AppIcon`; no stroke widths in SVG files.
- Changes to accepted architecture, schema, or the saved navigation shape need an explicit user decision.

**Done 24 December 2026 (uncommitted, no tests run by the user's instruction; only `typecheck` and
`check:boundaries` passed).** `features/window-tabs/WorkspaceTabs.jsx` draws `navigation.tabs` with
`WindowTabs`, mounted in `app.jsx` as the first child of `<main class="page-area">` (`.window-tabs-bar` in
`Workspace.css`: padding 8px except the left, which is 0; extra left padding when the sidebar is collapsed).
Plus = `model.create(null, undefined, undefined, '', { newTab: true })` (new optional argument; the created
note opens through `nav.newTab`). New menu action `open-in-new-tab` ("Open in new tab", `arrowUpRight`, group
`location`, `requiresHandler`) in `resourceActions.ts`, added to the note, template, folder and daily-note
profiles and the collection item profiles; handlers in the sidebar (notes, folders, daily notes) and on
collection pages call `model.openInNewTab(id)` / `openFolderInNewTab(id)`. A close button shows only when
there is more than one tab. Not done: keyboard shortcuts, drag reorder, Cmd+T/W, tests. The tab list menu is built and wired but hidden (`showMenu = false`).

**Window top layout and tab strip, 24 December 2026 (implemented and audited, uncommitted; no tests run, by the user's instruction).**
- Layout: `data-tabs` and the `--chrome-*` tokens own it; see architecture.md "Window top layout". The strip is always shown in the
  desktop app. The macOS traffic lights are set once in `main.rs` (`traffic_light_position` x16, y22). The earlier runtime
  traffic-light move (AppKit code, `macos_traffic_lights.rs`) was removed on the user's decision, 24 December 2026, because the
  strip is no longer collapsed.
- Strip: tabs hug up to 220px; scrolls with edge fades; leading dismiss; ghost 40px `+`; the menu is at the far end but hidden for
  testing (`showMenu = false`), so Recently closed is unreachable in the app. The `attached` look is kept but not used by the app.
- Icons: `note` is a compliant system glyph; `NoteCard` draws a note with no icon, with lines chosen from its ID.
- Audit removals: `useFittingTabs`, `overflow`, `showOverflowAction`, `leadingOnHover`, `noteOutline`.
- Checked: `check:boundaries`, `check:icons`, `lint:hooks`, `typecheck`, `git diff --check`, `cargo check` (bundle resources and
  frontend path overridden).
- Not verified: the native window (lights during a slide, resize, focus and fullscreen), and every test suite. To write: tests for
  `data-tabs`, the first-row inset, `NoteCard`, and keyboard reveal of dismiss.
- User decisions, 24 December 2026: each half of a split tab closes on its own; the tab list menu stays hidden for now, so Recently
  closed stays unreachable in the app; the `attached` look stays in the code, unused.
- Split tab: `closePane(tabId, paneId)` in `WindowNavigation` and `WindowWorkspace`. Each close button names and closes its own half;
  the last half left is an ordinary tab. A closed half joins Recently closed as its own tab. Clicking a half of a background split
  tab now selects that half too. There is still no action in the app that creates a split (see "Split view" below).
- System view tabs (Inbox, Templates, Assets, Tasks) show the sidebar's icon, from `glyph` in `collectionDescriptors.mjs`.
- Tests written, not run: the `closePane` case in `navigation.test.mjs` and the `CloseOneHalf` story. The user does the manual checks.

**Tabs plan (each step needs the user's go-ahead; focused checks only).**
1. Mount `WindowTabs` in the top bar from `navigation.tabs`; selection through `workspace.selectTab`.
   Read the top bar (`PageTopBar`) and how Back/Forward are wired first.
2. New tab, close tab (guarded), reopen closed tab, tab list with "Recently closed". Cmd+T, Cmd+W,
   Cmd+Shift+T go through the existing shortcut owner. Decide tab list max height (recommend 7 rows),
   keyboard closing.
3. Drag reorder (needs a model method and saved order; ask the user first).
4. Check what is not yet persisted or restored across restart; update the startup test only if behaviour
   changes (it now expects Back enabled and Forward disabled for a restored window).
5. Focused tests (`foundation-desktop`, `navigation`, `ui-components`), `typecheck`, `check:boundaries`,
   `lint:hooks`. The full suite and `test:browser` only when the user says.

**Split view (after tabs; direction agreed, layout not designed).**
- Maximum **two panes** per tab, left and right (Chrome's model). The model allows up to 8 on parse;
  the UI and `canSplit` enforce two. Decide whether to enforce it in `WindowNavigation.split` (preferred,
  one owner) and whether a saved layout with more than two panes is trimmed or refused. Ask the user.
- Entry: "Move tab into split view" in the tab menu; Swap with left or right view; "Close split" keeps
  both pages open as ordinary tabs (the model needs a method that turns a pane into its own tab).
- Width is decided by the container width, not the window: compact page layout below about 720px (side
  cover moves above the content, then collapses); minimum pane about 480px, the split action is disabled
  with a reason when two panes cannot fit; the sidebar collapses when a split opens. Not yet checked:
  how the side cover is laid out today and its breakpoint. Check before designing.
- The strip already shows two titles in a split tab (compact from three), so the two-pane cap fits it.

**Open.** Wiring `folderOpen` into expanded sidebar folders (user said "not now"); the `WelcomeScreen`
`strokeWidth={1.6}` override; `PageTopBar` back/forward arrows (9×9).

### Daily Notes — 22 December 2026 (earlier phase)

**Objective (approved 22 December 2026).** Make Daily Notes real through the
shared Core, CLI, MCP and UI path, replacing the sample Daily Notes sidebar.
Markdown main is a read-only reference for behaviour; its path-based storage is
not adopted. Non-goals for the first delivery: templates (label reserved only),
version history, tasks created into today's note, year/month collection pages,
previous/next day, empty-pane fallback, temporary empty drafts, default template.

**Working method (approved).** One step at a time: implement a step, report,
stop; the user approves the next. No full regression until all steps are done;
each step runs only focused checks and states which were not run. No commit,
push or merge without the user's request.

**Git.** Same branch work/structured-ui-shell. Phase started at baseline b63050546 with
a dirty tree from the media phase below. During step 1 the media work was committed
by the user (ab1977058, 08857788b); HEAD is now 08857788b and the only uncommitted
changes are this phase's (step 1 files, runtime.test.mjs, daily-notes.test.mjs, this
ledger). Step 1 checks were re-run on this tree. Nothing of this phase is committed.
Schema version is now 23 (sqlite-schema.ts).

**Decisions (approved).**
- Identity is a stored label, never the title. `page_metadata.role`
  (`note`, `daily-note`, `template`; default `note`; template reserved, creation
  rejected until templates exist) and `daily_date` (`YYYY-MM-DD`), with a CHECK that
  the day is present if and only if role is `daily-note`. Core exposes `type` and
  `day` in list, metadata and read results; UI, menus and restrictions branch on
  `type`.
- One active Daily Note per Space per day (partial unique index, non-trashed).
  Role and day are set only at creation and are immutable. A day clash returns
  `DAILY_NOTE_EXISTS` with the existing page ID. The client resolves Today to an
  explicit local day before calling Core.
- A Daily Note has no folder, no rename or title edit, no favorite, duplicate or
  move. It supports editing, cover, description, properties, change icon, create
  template (copy, no day), copy path, Trash, Restore, Delete permanently. The Trash
  menu profile needs the daily note added.
- No Reveal in Finder, References or Lock toggles for now.

**Decisions (UX, approved 22 December 2026, one question at a time).**
- Any calendar date can be opened, not only Today and dates with notes (differs
  from Markdown main). An unsaved date opens as a draft held in the window only.
- Persist rule: a draft daily note is saved through Core `page.create` (accepted
  receipt) on the first deliberate change: real body content, icon, cover,
  description or property. Opening, clicking in, blank space/lines and view-only
  choices do not persist it. Icon/cover/description/property changes on a draft
  first save the note, then apply the metadata through the existing owners. Once
  persisted it stays even if emptied; nothing is auto-deleted.
- The Daily Notes sidebar lists only persisted notes (it reads the saved list),
  so a draft never appears there.
- Consequence: Structured has no note draft state today (New note calls
  `page.create` immediately, window-workspace.mjs `create()`). Daily Note drafts
  are new window-layer work in step 3: lazy create with a client-generated page
  ID, stale history entries skipped, close/quit and second-window behaviour to be
  designed. Not yet traced: whether the editor session needs an existing saved head.
  This moves "temporary empty drafts" from step 4 into step 3.

- Today always shows a row in the Daily Notes list, even when today's note is not
  saved yet (same as Markdown main). It opens today's draft and is the one
  exception to "only persisted notes are listed".
- Default Daily Note template is deferred with templates (not built). Week start
  and date format keep the shared Calendar's existing default (`weekStart` prop,
  `DEFAULT_WEEK_START`); no Structured preference exists yet, so nothing is added.

**Draft design proposal (step 3, awaiting user choice, 22 December 2026).**
Evidence: `EditorSession.open` calls Core `editor.open`, which needs a saved page; a root
cannot be made in the browser (backend codec is excluded from the UI bundle); icon, cover
and description writes need a saved page; navigation and window state store page IDs.
So a real editor cannot mount on an unsaved page.
- Option A (literal draft): inert placeholder body; first typed or pasted text calls
  `page.create` with that text, then mounts the editor and moves the caret. Needs a draft
  reference in navigation/window state, key/IME buffering and caret hand-off (a known
  fragile area, builds 72-75), a lost-race rule for a second window, and create-then-apply
  for icon/cover/description.
- Option B (save empty, list when it has content): opening a date creates the empty note
  through the normal path; Core keeps a stored `has_content` flag maintained at commit
  (body text or non-empty block, task, image, table, cover, icon, description,
  property). Lists, calendar dots and Daily Notes counts show only notes with content;
  the Today row is always shown. Empty notes stay hidden and are reused when the day
  reopens; nothing is auto-deleted. Reuses saved-page machinery (close guard, history,
  second window, crash) unchanged. Redefines "persist" as "listed", and CLI/MCP
  `pages daily` follow the same listing rule. Adds a column to schema 23 (step 1 amendment).
**Decision (approved 22 December 2026): Option B.** Opening a date saves an empty daily
note; it is listed only once it has content. "Persist" for the UI means "listed".
Planned split, each needing the user's go-ahead: 2b Core `has_content` (schema 23
amendment, commit-time computation, exposed on metadata, CLI `pages metadata`/`daily`
and MCP descriptions, focused tests); 3a live Daily Notes sidebar and calendar from
listed notes plus the always-present Today row, opening/creating a day through the
existing navigation path; 3b daily-note page frame (read-only date title, menu profile
with real handlers, Trash profile). Content rule to confirm in 2b: any non-empty body
block or text, task, image, table, separator, cover, icon, description or property.
**Still to ask.** Nothing before 2b. Draft close/quit and
second-window behaviour will be proposed when step 3 is designed.

**Evidence.** Main: DailyNotePath.ts, DailyNoteService.ts, formatDailyNoteTitle.ts,
resourceActionDefinitions.ts, PageHost.tsx; ADR-017/019/042/059. Structured: sample
UI in packages/ui/src/features/sidebar/daily-notes/ with `live ? [] : sample` in
WorkspaceSidebar.jsx; `daily-note` profile in resourceMenuProfiles.ts; page.create
accepts kind note or task only; stage3-ux.md says Daily Notes later become the final
navigation fallback.

**Steps.**
0. Ledger and UX questions: done 22 December 2026 (documentation only).
1. Core and storage: implemented and focused-checked 22 December 2026, uncommitted. Not yet accepted.
   - Schema 23: `page_metadata.role` and `daily_date` with shared column definitions
     (sqlite-schema.ts), CHECKs, and a partial unique index on active days. Upgrades
     from 4–22 add the columns and make every page `note` (sqlite-store.ts
     `ensurePageRoleColumns`). Role/day are exposed as optional `role`/`day` on
     PageMetadata (list, update/trash/restore/move results, `page.read` metadata);
     absent means note, so historical receipts replay unchanged.
   - `page.create` accepts optional `role`/`day`; Core validates (real calendar day,
     day iff daily-note, no folder, notes only, template rejected as
     TEMPLATE_UNAVAILABLE). Store guards: DAILY_NOTE_EXISTS on create and on Restore
     into a taken day; DAILY_NOTE_NOT_MOVABLE, DAILY_NOTE_NOT_DUPLICABLE,
     DAILY_NOTE_TITLE_READ_ONLY (title patch or content patch that changes the title).
     Port `SpaceStore.pageRole`. Role/day cannot be changed by `page.metadata.update`
     (strict patch). Not changed: `editor.apply` title edits are not blocked in Core;
     the UI shows the title from the day (step 3).
   - Deviations from the plan, for approval: `page.list` summaries do not carry
     type/day (UI reads `page.metadata.list`); DAILY_NOTE_EXISTS is a plain Fault
     code without the existing page ID (Fault has no payload; clients find the page
     by day in the metadata list).
2. CLI and MCP parity: implemented and focused-checked 22 December 2026, uncommitted. Not yet accepted.
   - CLI (cli.mjs): `pages create --day` (rejects title/folder/content file/invalid day),
     new `pages daily [day]` (local today by default; find by role+day in
     `page.metadata.list`, else create; handles a lost race by re-finding),
     `pages metadata` shows TYPE and DAY, messages for the new codes, completion entry.
   - MCP (stdio.ts): tools derive from the catalogue, so `role`/`day` appear in
     `clutter_page_create`; descriptions of page.create and page.metadata.list updated.
     No new tool; tool count unchanged.
   - Docs: development.md Note page commands.
2b. Core `hasContent` (Option B): implemented and focused-checked 22 December 2026, uncommitted.
   - `page_metadata.has_content` (sticky, Daily Notes only), maintained inside the commit
     transaction from `RootChange.hasContent` (Core `change()`, rule in `page-content.ts`: body
     text or task, image, table, separator, date, note reference; also cover, property) and in
     `applyPageMetadata` for icon/description. Exposed as `hasContent` on PageMetadata for
     Daily Notes only (absent for notes). Open of an existing schema 23 profile adds the
     column. CLI `pages metadata` has a CONTENT column; MCP description updated.
   - Whitespace-only text does not count; an emptied note stays listed. Not covered by a
     test: property-only and cover-only content, and a real editor.apply save (same `change()`).
3. UI live wiring (not started).
4. Navigation extras, each separately approved (not started).
5. Final gate and ledger removal before merge (not started).

**Verification (step 1, uncommitted changes on top of 08857788b).** Run with local Node v24.11.0,
not the pinned 24.22.1 runtime; not the full suite.
- `npm run typecheck`: passed. `npm run check:boundaries`: passed (405 files).
- New `packages/desktop-runtime/test/daily-notes.test.mjs`: 6 of 6 passed (role vs title,
  one active day with Trash/Restore, invalid requests, title/move/duplicate/immutability,
  database CHECK/UNIQUE, schema 22 upgrade).
- Existing tests run by name: 19 schema/migration/metadata tests, the CLI+MCP note test
  and the catalogue schema test passed after updating expectations. Intentional updates in
  runtime.test.mjs: metadata deepEqual now includes `role: 'note', day: null` (3 places),
  schema 15 test expects user_version 23, and the schema 20 fixture also drops the new
  columns/index when building an old database.
- Not run (step 1): full suite, browser/storybook, native checks.

**Verification (step 2, uncommitted on top of 08857788b).**
- Typecheck and boundaries passed. daily-notes.test.mjs: 8 of 8 passed, adding a human-CLI
  test (daily create/find/today/explicit create/clash message/invalid/trash frees day/rename
  refused) and an MCP stdio test (schema carries role/day, create, DAILY_NOTE_EXISTS).
- Installed CLI/MCP tests in cli.test.mjs ran with the pinned Node 24.22.1 via `node tools/test.mjs
  --test-name-pattern`: 37 passed, 0 failed (includes real installed owner processes). One
  expectation updated (cli.test.mjs metadata deepEqual now includes `role: 'note', day: null`).
  On local Node 24.11.0 those installed tests fail with OWNER_UNAVAILABLE_NO_FALLBACK; use the
  pinned runner. Step 1 checks used 24.11.0 and were not repeated on 24.22.1 except as part
  of the runs above.
- Not run: the full suite, browser/storybook, a hand-run installed `clutter pages daily`
  against a real profile, native checks.
3a. Live Daily Notes sidebar and calendar: implemented and focused-checked 22 December 2026, uncommitted.
   - `WindowWorkspace.dailyNoteFor(day)` and `openDailyNote(day)` (open the day's note, else
     `page.create` with role and day through the existing create path; a `DAILY_NOTE_EXISTS`
     race refreshes metadata and opens the winner). Day comes from the caller, never Core.
   - Sidebar: Daily Notes are excluded from the Notes tree and Inbox count; the list and
     calendar read `page.metadata.list` entries with role `daily-note`, `hasContent` and not
     trashed; Today always has a row; any calendar date or row opens through the workspace;
     Create menu gains "Today's daily note"; selected day follows the open page. Row text is
     the description, else the weekday (`page.list` has no body preview). New `weekday` date format.
   - Interim gap until 3b: the opened Daily Note still shows the editor's editable empty title.
   - Not covered by tests: Inbox count exclusion, Create menu item click, calendar noted-date
     dots, native appearance.
3b. Daily Note menu and Trash (partial): implemented and focused-checked 22 December 2026, uncommitted.
   - Page header menu uses the `daily-note` profile (change icon, create template, copy link,
     Trash; no rename, duplicate, move, favorite); create template and copy link have no
     handler yet, same as notes. Trash profile now includes daily-note (Restore, Delete
     permanently) via the existing noteAction path. Sidebar rows get Trash. Breadcrumb shows
     the day ("Tuesday, 22 December") instead of the empty stored title.
   - Read-only title (3b2, same day): editor option `lockedTitle()` (title-interactions.mjs): title
     node is non-editable, shows the fixed day text as its placeholder, and a filterTransaction
     refuses local title edits (remote Y updates still apply). `WindowWorkspace` supplies it from
     role/day metadata via `dailyTitle()`. Core `editor.apply` refuses a title change on a Daily
     Note with `DAILY_NOTE_TITLE_READ_ONLY`. Known limit: the lock is read when the editor draws
     the title, so a view opened before metadata loads is guarded by the filter but may show the
     old placeholder until its next redraw.
   - Follow-ups (22 December): locked title uses the normal title color. Daily Note rows draw the
     note's icon in the trailing slot (as Markdown main does; the leading slot is the day number).
     Shown by default; `showDailyNoteIcons` prop on `WorkspaceSidebar` (default true) is the single
     switch for the future Show emoji setting. Settings not built yet; nothing wired to it.
   - Change icon on Daily Note rows (22 December): each row is now `DailyNoteRow` using the same
     `useNoteIconPicker`, menu handoff, captured revision and `onNoteIconChange` write as a Note
     row; the page header menu already used it. Test opens a row menu and checks the item set and
     that the picker captures revision 1. Not exercised: choosing an emoji, native look.
   - Daily Notes list layout (22 December): the list is now sibling sections in `SidebarView`, as in
     Notes: earlier month sections, a header-less section holding the Hide earlier divider, the
     current month, and a collapsible Upcoming section. Spacing comes from the existing section
     rules (16px between groups, equal above and below the divider); no new CSS. Row navigation
     moved to `DailyNotesView` so arrow keys still cross groups. Not verified on screen.
   - Breadcrumb and top bar (22 December): the breadcrumb lists parent folders as a dropdown
     (choice reveals the folder in the Notes sidebar; emoji and image icons; no item is disabled).
     Page top bar menu has its own `pageMenuProfiles` / `buildPageMenu` (note: Duplicate, Move to,
     Save as template, Copy link, Trash; daily note: template, link, Trash). Rename, Edit, Change icon
     and Favorite are left to the page and the star button; the sidebar lists are unchanged.
     Hover area for the title section controls now runs from the top bar through the description.
     Not verified on screen.
   - Daily Note title row calendar (22 December, user-approved): a calendar button sits in the title
     section row between the page icon and the "…" actions, for saved Daily Notes only (not Trash,
     not while frozen). Previous/next arrows were tried and removed at the user's request; main
     hides them too. New features/page/DailyNoteNavControls.jsx reuses the shared Calendar in an
     Overlay (month mode, toggle hidden, noted days marked) and opens the picked day through
     model.openDailyNote, the same path as the sidebar. Fixes taken from main: the slot has main's
     negative block margin so it takes the "…" button's 16px footprint and aligns with it, and
     .daily-notes-calendar has main's surface (secondary background, xxl radius, 12px padding,
     ring and md shadow). Fades in with the "…" button. Main places this slot after "…"; here it is
     before, as requested.
     Checks: jsdom test (only the calendar button, pick opens the day), typecheck, boundaries,
     foundation/menu/daily tests 29 of 29. Not run: full suite, browser, native. Not verified on
     screen: alignment, overlay position, hover fade.
   - Not covered: row-menu Trash click, row change-icon, native appearance.

**Verification (2b, uncommitted on top of 08857788b).** Typecheck and boundaries passed (406
files). daily-notes.test.mjs 10 of 10. Pinned Node 24.22.1 via `node tools/test.mjs
--test-name-pattern`: 50 of 50 passed (schema upgrades, metadata, note CLI/MCP, installed page
CLI/MCP, daily). Not run: full suite, browser, native.

**Verification (3a, uncommitted).** Typecheck, boundaries (406 files) passed; lint:hooks 0 errors,
2 existing warnings in app.jsx. Pinned Node via `node tools/test.mjs --test-name-pattern`: new
workspace test (create, reopen without a second write, trashed day, race) and new jsdom sidebar
test (listing rules, Today row, open any date, Notes tree) pass. Not run: full suite, native.

**Verification (3b).** Typecheck, boundaries, lint:hooks (0 errors) pass. Pinned Node: daily tests
27 of 27 (new menu test), existing Trash/sidebar/menu tests 39 of 39.

**Verification (3b2).** Typecheck, boundaries (407 files), lint:hooks (0 errors) pass. Pinned Node: new
editor tests (locked title view, Core refusal) pass. By mistake the whole node suite also ran
once (`node tools/test.mjs --test-name-pattern .`): 410 of 410 passed. Not the final gate: browser,
native and installed CLI/MCP checks were not run.

**Next action.** Report 3b2; wait for approval of step 4 items.

### Owner-served media delivery and persistent WebView cache — 22 December 2026 (separate scope, committed and pushed)

**Objective (approved 22 December 2026).** The user reported that saved covers
appear about a second after a note opens, while Markdown main paints them
immediately. The user rejected a spot fix and asked for one app-wide media
architecture: covers, page icons (header, breadcrumb, sidebar, favourites,
dialogs), folder icons, Space avatars, editor body images and future media
consumers. The user also approved dropping `.incognito(true)`. Scope is limited
to this Structured checkout; Markdown main is a read-only reference. Not in
scope: Unsplash/linked image proxying (Unsplash requires hotlinking), and image
dimension metadata.

**Git.** Branch work/structured-ui-shell. Baseline b63050546 (published on
origin/work/structured-ui-shell). Clean tree at start. The user authorised commit
and push of this phase on 22 December 2026 (two commits). No merge.

**Decisions.**
- Approved: owner-served media URLs replace Core base64 → Blob URL display.
  Core keeps the authorization rules: the four existing reads (`page.icon.read`,
  `folder.icon.read`, `space.avatar.read`, `media.read`) accept optional
  `payload: false` and then return metadata only. CLI/MCP keep payload reads.
- Approved: drop WebView incognito (app-private persistent store). SQLite stays
  the only durable product store; WebView storage is a cache that can be wiped.
- Approved (recommended default): authorization keeps the existing serialized
  Core path; measure before relaxing it.
- Implementation choices: a single Core media-reference codec (kind, IDs, hash ↔
  path and ↔ authorizing read) shared by host and runtime. Runtime `GET
  /media/v1/...` checks an HttpOnly SameSite=Strict `clutter_media` cookie
  (random per owner process) that the owner sets on every UI-token-authenticated
  reply (no secret in image URLs, so cache keys stay stable). The first design,
  an awaited `POST /media-session` before startup, was dropped: it blocked the
  startup loading event when the owner was slow, which the existing startup-error
  test caught. Responses: `private, no-cache`, `ETag` = content hash, so every
  display revalidates through Core (revocation holds), while unchanged bytes come
  from the WebView cache (304). The UI receives one host-supplied resolver
  through context; the editor receives a URL resolver instead of a Blob
  subscription. mediaResources/useMediaSource and their invalidation calls are
  removed; upload previews/export keep explicit temporary Blob URLs.
- Rejected: per-launch keys in URLs (defeat persistent cache); owner-side cache
  of remote images (Unsplash terms); separate new read commands per kind
  (duplicate authorization rules).

**Evidence (current owners and consumers).**
- Core reads: core.ts media.read (loads root, validates links, base64 payload);
  profile-spaces.ts page/folder icon and avatar reads; client.ts decodes and
  re-hashes payloads; SpaceService serializes every command on `tail`.
- Runtime: owner.mjs serves the app and `/api` at 127.0.0.1; objects are
  content-addressed under profile `media/objects/<sha256>` (media-files.mjs).
- Native: main.rs `.incognito(true)` since a74ea8c81, no recorded reason.
- UI consumers: PageWithCover (cover), useResourceIconSource (app header,
  sidebar note/folder rows, NewFolderContent, NoteEditDialog), SpaceAvatar
  (sidebar Space menu, Settings, Move Space selector), FolderMoveDialog
  destinations, editor-workspace imageSource → image-block-view NodeView.
  Readers in window-workspace.mjs and apps/desktop/web/main.mjs.

**Impact matrix.**

| Contract | Owner/change | Preserve | Verify |
| --- | --- | --- | --- |
| Scoped authorization | Core reads + `payload:false` | Same rules/errors per kind; CLI/MCP payload unchanged | Core tests both modes; denial cases |
| Delivery | Runtime `/media/v1` + cookie on UI-token replies | Host/origin checks; no bearer token in URLs | Runtime tests: no cookie, wrong hash/owner, trashed/purged page, 304 |
| Display identity | Core codec + host resolver + UI context | Fixed slots, fallback on failure, progressive Unsplash | UI/component tests, Storybook |
| Editor images | image-block-view URL contract | Waiting/unavailable status, retry on association hint | Editor media tests |
| Cache/persistence | main.rs drops incognito; CSP `img-src 'self'` | No durable product state in WebView | Emitted CSP test; native observation |

**Implemented (uncommitted).** Core codec (`media-reference.ts`) and
`payload: false` on the four reads, with store metadata methods and CoreClient
reply checks. Owner route, cookie and CSP `img-src 'self'`. Host `mediaUrl`.
UI `MediaUrlProvider`/`useMediaUrl`/`useMediaUrlResolver`, adopted by the
header, breadcrumb, sidebar rows, favourites, details forms, move destinations,
Space avatars, covers and editor image NodeViews. Removed: mediaResources,
useMediaSource, every reader prop and invalidation call. main.rs no longer uses
incognito. Covers use a content identity (asset hash) so duplicates keep the
decoded image while the copy's URL loads, and a failed copy URL does not keep
the old bytes. useProgressiveImage rollback is limited to quality candidates
(previously it reverted any non-progressive replacement to the retained src).
Editor image blocks retry a failed URL at most three times on refresh.
Docs updated: architecture.md Page covers and Shared media presentation;
development.md media diagnostics.

**Changed or removed tests (with reason).**
- media-resources.test.mjs deleted: it tested the removed Blob owner. Its
  invariants (scoped denial, no cross-reference grant by hash, no stale display
  after removal) are now asserted by the runtime codec/`payload:false` tests and
  the foundation owner-route test.
- Editor formats test: "Preview unavailable" now follows three bounded retries
  ("Waiting for image" first), replacing the immediate unavailable state.
- Foundation saved-icon, shared-picker, CSP and repeated-cover-copy tests now
  expect owner media URLs instead of `blob:display-*`. The copy test asserts the
  same-content continuity, the no-retain-on-failure rule and Retry.
- Storybook: SpaceAvatar shared-media story uses MediaUrlProvider. PageCover
  delayed story uses a resolver, and a new SameContentCopyKeepsImage story
  was added.

**Verification (22 December 2026, pinned Node 24.22.1).**
- PASS: `npm run typecheck`, `npm run check:boundaries` (405 sources),
  `npm run lint:hooks` (0 errors; the 2 app.jsx warnings are identical on the
  baseline), `npm run storybook:build`, `npm run test:browser` (327 passed).
- Full `npm test` run 1: 394 tests, 392 passed, 2 failed ("bundled Notes
  sidebar creates and edits folders atomically…" at 49.8 s and "bundled folder
  Move transfers across Spaces…" at 138.9 s; both folder flows, no media URL
  involvement). Both pass rerun in isolation (13.0 s, 19.9 s). Full run 2:
  PASS, 394/394.
- Not verified: native macOS observation. Requires `npm run desktop -- --new`
  to rebuild main.rs and the owner, then check that a cover paints on reopen,
  that a relaunch is a 304 revalidation, and that removing a cover stops display.

**Native observation (22 December 2026).** The user confirmed covers now load
much faster. A slight delay remains on one or two notes. Temporary media timing
logs (owner `media.serve`, WebView `client.media`) showed owner media requests
under 1 ms (`304`, `inflight` 0), and the delayed notes' covers were external
images served from cache. Those logs have been removed again, so the cover delay
is still undiagnosed.

**Defect found while testing: window could not open any note.** After about
128 note opens in one pane, every navigation failed silently. Cause:
`WindowNavigation.open` appended to the pane history without bound, and
`parseNavigation` rejects histories over 128 entries (`INVALID_WINDOW_LAYOUT`).
This predates the media work. It was reproduced headlessly against a copy of the
user's profile. User decision: drop the oldest Back entries, as a browser does.
Implemented in `navigation.mjs` (`MAX_PANE_HISTORY`), with a new
navigation test. architecture.md's limits paragraph records the exception. The
same profile copy now opens the clicked note. Visited references (1024
per pane) still refuse at their bound; that is not yet decided.

**Cover delay diagnosed (22 December 2026).** A temporary image timing trace
(`imageTrace.mjs`, `client.media` in diagnostics.jsonl) showed the cover renders
together with the page (`sinceCommitMs` 1–4 ms). Slow cases were revisits of a
3200×2136 Unsplash cover: revisits started at the remembered sharpest tier, and
WebKit re-decoded it before painting (67–185 ms blank). First visits start at the
1080 tier (6–18 ms) and upgrade in the background, so they looked instant. Fix:
`useProgressiveImage` always starts from the initial tier. The quality hint
now only lets the first upgrade skip intermediate tiers. architecture.md was
updated. User decision: all temporary diagnostics (owner media timing, WebView
resource timing, image trace) were removed before commit.

**Verification.** PASS: typecheck, boundaries, storybook build, test:browser
(327). Full `npm test`: two runs each had one different intermittent failure
("bundled folder Favorites share actions…" at line 5371, then "bundled folder
Move transfers across Spaces…" at line 1021). Both assert `prepareClose().safe`
right after an injected lost reply. Both pass in isolation (Favorites 2/2,
Move 1/1). Move also failed in this morning's first run, before these changes. Pre-existing close-guard timing flake, not
fixed here; there was no fully green full run after this change.

**Untitled duplicate title (22 December 2026).** Duplicating an untitled note
stored the title "Copy of " (an empty title with the prefix). User decision: the copy
stays untitled and shows the UI placeholder. Core (`resource-duplication.ts`)
now adds the prefix only when the title has content. architecture.md,
development.md, MCP and CLI descriptions were updated. The runtime duplication test
covers empty and whitespace-only titles.

**Next action.** The user rebuilds and confirms instant covers on revisit.
Native observation of the final build is still pending. User authorised commit
and push (two commits: media work, then the untitled duplicate). No merge.

### Shared media resources, diagnostics and deletion — 21 December 2026

**Authority/state.** User authorised validating installed libraries, proceeding
with app-wide media architecture, instrumenting the native delete failure, and
pushing when done (no merge). Recovered published c50577de2 into isolated
/workspace/scratch/152d58f637f9/Clutter, branch work/structured-ui-shell. Previous
Mac uncommitted diagnostics were unavailable/unpublished and have been rebuilt
here. Other scratch checkouts remain untouched. Git uses the supplied proxy CA
with TLS verification enabled. Implementation and source review are complete. Local implementation commit 311e210 is clean and its final 12 resource/diagnostic tests pass. No merge.

**Library validation.** React/react-dom 18.3.1: useSyncExternalStore supplies
shared subscriptions; useMemo is per-component and cache() is for Server
Components. No TanStack Query/SWR installed. Promoted already locked lru-cache
11.5.1 from a dev transitive copy to exact UI runtime dependency. Its public
fetch/deduplication, size bounds and disposeAfter APIs own cache mechanics.
Browser HTTP cache, native load/error/decode and existing progressive quality
policy remain owners of external image delivery/readiness.

**Implemented impact matrix (source-reviewed).**

| Contract | Owner/change | Verification |
| --- | --- | --- |
| Scoped media and lifetime | mediaResources / useMediaSource; authorisation keys separate from immutable byte retention, mounted pins, bounded idle cache, late-read retirement | Ten lifecycle tests pass, including scope denial, pressure, retry and cleanup |
| Known identity geometry | Header, breadcrumb, sidebar/favourites, SpaceAvatar, details, Move picker; configured slot precedes bytes, fallback only after failure | New light/dark browser geometry/warm navigation stories pass |
| Covers | Shared source lease replaces PageWithCover URL effect; same-content transition retains old authorised display until new read settles | Final packed copy/purge, saved icon and picker checks pass |
| Body images | UI injects same subscription into PM NodeView; retires old per-view URL owner; handles association hint arriving during a pending read | Three editor media cases pass; actual format/history/peer test coverage retained |
| Invalidation | Metadata replacement, confirmed unavailable page, Space switch and avatar changes retire relevant scoped reads without clearing another workspace | Source review plus emitted/native limits below |
| Failure diagnosis | Core optional best-effort observer; runtime bounded private JSONL; request/operation/window/settlement IDs; allowlisted UI stages | Unit privacy/rotation/file-safety tests and packed SQLite-trigger failure test pass |
| Native policy | Exact IPC connect origins; approved HTTP(S) covers admitted in img-src, no-referrer images | Packed emitted CSP test passes; macOS observation pending |
| Delete/receipt correctness | SQLite replay/cleanup reads validated input or canonical receipt, never an opaque fingerprint as JSON | Regression fails before fix; 86 storage/media tests and CLI/emitted sorting reruns pass |

**Concrete defect found.** New diagnostics exposed a SyntaxError in an existing
sort receipt: stable(input) includes manualOrder:undefined when optional order
is absent. That string is an opaque exact-retry fingerprint. Replay, note purge
and folder purge incorrectly decoded it as JSON. Sorting then deleting a copy
reproduces INTERNAL_ERROR. Fixed those consumers using already validated input
and canonical saved results, preserving existing fingerprints/receipts without
migration or a JSON-repair parser. Duplicate replay identities remain retained.
The user's native failure is consistent with this case, not yet confirmed by
its own logs. The synthetic SQLite-trigger error remains a separate logging test.

**Verification/current limits.**
- Initial full pinned Node run: 397 tests, 391 passed, 6 failed. Every failure
  was investigated and subsequently passed its focused rerun. The original
  full run predates the final fixes; do not describe it as a green full suite.
- PASS final storage/media suite: 86 tests. The additional note/folder sort
  receipt purge/replay/reopen pair also passes. The note regression demonstrably
  failed before the storage correction. PASS all 182 tests in the editor,
  shared-components, window-host, diagnostics and media-resource files before
  final allocation/recency edge additions; final resources/diagnostics run:
  12 tests pass (10 lifecycle + 2 diagnostic cases).
- PASS installed CLI folder rename after correcting its stale final name
  assertion; PASS installed CLI sort replay + emitted per-level sorting (2).
  PASS final emitted saved-icon, shared pickers/linked cover, sorted copy/purge
  with peer refusal/retry, and original SQLite failure/CSP diagnostics (4).
  PASS complete emitted folder Move/retry/Undo/creation case after correcting
  its old close-wait assertion, quoted toast copy and waiting for the peer's
  actual non-empty destination before clicking its enabled caret.
- Separate c505 baseline source copy reproduces both sorting failures and
  the old Move close assertion. No production close/expansion rule changed.
- Browser catalogue + pointer run: 325 cases, 317 initially passed. Eight
  failures were fixture defects and all pass targeted corrected reruns:
  confirmation waits for animation, asserts the existing neutral dialog focus
  and Cancel-on-Enter; Note-action stories enter hover-hidden controls through
  keyboard focus rather than pretending synthetic clicks establish :hover;
  rounded document fixture uses a real section like the production pane so its
  title header is not a banner nested inside an artificial region. No axe
  exclusion, relaxed pointer check or production interaction rule was added.
  Final corrected confirmation: 2 pass; Note actions: 6 pass; rounded document
  axe + real hit-testing/scrolling: 4 pass. New shared-media/cover/geometry
  stories and all other catalogue cases pass in both themes. This is partitioned
  verification, not a claim that one final full catalogue run was green.
- PASS Storybook build, Core/runtime typecheck, boundaries (404 sources),
  whitespace and hooks lint (0 errors, the same two previously explained
  description/focus warnings). Public lru-cache implementation is delivered by
  esbuild in the actual browser graph. Final source search leaves durable URL
  creation only in the shared owner; upload previews/export retain explicit
  temporary lifetimes. No feature imports from shared controls or UI imports
  from the editor. No storage/schema/serialisation format change.
- Tests use pinned Node24.22.1 on Linux. Browser uses temporary npm-supplied
  Chromium158.0.1 because the system wrapper lacks its binary and Playwright's
  CDN is blocked; no project browser dependency was added. No user data touched.
- Native WebKit/macOS paint/devtools and deletion in the reported profile remain
  unobserved. The reproduced sort-fingerprint defect is fixed, but the user's
  exact native error still needs its own matching diagnostic record. Cold
  external transfers and body images without persisted dimensions retain the
  architectural limits documented in architecture.md.

**Publication.** Local commit 311e210 contains the reviewed implementation;
its source tree is 4a43f4f152bd54be93ac167bdca3b63ae53bcf5f. Ordinary Git push
failed because the cloud shell has no HTTPS write credentials. Connected GitHub
App access can publish the exact reviewed blobs/tree, with a guarded normal
branch ref update expected at c50577de2. This handover-only update records that
route. API-created commit metadata may differ from the local implementation
commit; verify tree equality before moving the branch and preserve the local
commit in a recovery ref while reconciling. No force push or merge.

**Next.** Complete/verify publication, then native macOS acceptance of media,
IPC and deletion in the reported profile. Later ledger updates should record
the resulting remote commit, not treat the private local SHA as published.

### Duplicate cover continuity and permanent-delete failure — 21 December 2026

User reports a disappearing/reappearing cover when opening a duplicate and a
failed permanent deletion of a duplicated, trashed note. Requests main's delete
wording. Baseline is published 199ef99c4, clean original checkout and identical
local recovery tree. Local task branch work/structured-ui-shell recreated from
that original local commit; prior recovery branches retained. Standing push
authority applies; no merge.

Approved confirmation: main's title/button, with generic truthful description:
“This note will be permanently deleted. You can’t undo this action.” Main's
recoverable macOS Trash promise does not apply to Structured's SQLite purge.
No lifecycle/storage/task policy change; no bypass of a refused save guard.

| Boundary | Owner / evidence needed |
| --- | --- |
| Duplicate reveal/cover | Existing navigation prime, EditorWorkspace projection, PageWithCover portal and useDisplayImage; preserve same-source presentation |
| Purge | ProfileSpaces, existing SQLite page/history/media transaction and window settlement; duplicate then Trash/delete, retry and unaffected original |
| Confirmation | Existing NoteDeleteDialog/Confirmation; main wording reference with accurate Structured lifecycle |

Implemented/source-reviewed:
- PageWithCover keyed the cover by note ID, and PageCover scoped loading by
  note ID too. Opening the same photo in a copy recreated the decoded element.
  The mounted image now follows its source; page actions/layout remain scoped
  to the resource and transient cover controls reset on resource changes.
- Uploaded covers keep one existing display URL for identical immutable bytes
  in the same model while every new attachment still receives its scoped read.
  Failure/removal/replacement/unmount releases that URL; explicit Retry starts
  a fresh display attempt. This is the existing single presentation owner,
  not another image cache or content projection.
- Confirmed an independent error-classification defect: a window refusing the
  existing pre-delete save check produced Error(SAVE_REQUIRED), which the real
  owner collapsed into INTERNAL_ERROR. Runtime coordination now uses the
  existing Core Fault envelope for SAVE_REQUIRED, SAVE_SETTLEMENT_TIMEOUT and
  WINDOW_DISCONNECTED. Shared resource feedback explains these failures.
  Unsafe deletion still refuses; retry succeeds only after all windows agree.
- Simplified the production confirmation and removed unused title data from
  that dialog. Updated its existing story and added cover continuity play.

Evidence on pinned Node24.22.1/macOS local candidate:
- Cover regression failed before the source-lifetime correction (the same
  image/cover DOM was replaced), and passes after. Three successive copies
  retain the actual mounted image. The emitted app talks to the actual packed
  owner/HTTP/Core/SQLite, not a reimplementation of its mutation route.
- Save refusal regression failed before typed faults (INTERNAL_ERROR instead
  of SAVE_REQUIRED), then passes with clear InlineMessage and successful retry.
  Deletion of a third-generation copy preserves its source and prior copies.
- PASS all 106 runtime/component/navigation/window-host tests; reran all 11
  window-host tests after the typed-fault correction. PASS six final emitted
  cases: saved-page shell, joint note lifecycle, resource pickers, existing
  Duplicate/retry, cover-copy/purge with peer refusal, Note Rename/Edit.
  Final cover/purge case rerun also passes failed scoped media read, URL
  retirement, existing Retry and restored cover. Tests preserve fresh copy
  identities, scoped reads, source icons/history and receipt/reopen semantics.
- PASS final Core/runtime typechecks, boundaries (400 sources), whitespace,
  hooks lint (0 errors; the same 2 previously explained description/focus
  warnings), and Storybook build including production confirmation/cover plays.
- BLOCKED four light/dark browser/axe cases at Chromium launch: macOS
  MachPortRendezvous bootstrap_check_in permission denied/SIGTRAP. Storybook
  server now starts; browser execution/paint/axe remain unverified.

The reported session's exact delete trigger is still unconfirmed: fresh-profile
ordinary deletion passed before the feedback correction, while the injected
peer refusal demonstrably reproduced the generic error. Read-only native owner
metadata/diagnostic inspection made no content changes and did not recover the
failed response. No user note was deleted. User could not find the long Network
response; do not ask them to keep searching or claim this establishes the exact
cause of their screenshot. New feedback makes any save refusal actionable.
Logs: /tmp/clutter-{copy-cover-before-concise,delete-settlement-before,
delete-settlement-after,copy-cover-tests,copy-cover-window-host,
cover-delete-final-emitted,cover-delete-final-recovery,cover-delete-final-hooks,
cover-delete-final-storybook,copy-cover-browser}.log.
Published source at 2c7bb24c13bf21cbeed9630768ce966f3945ad39 on work/structured-ui-shell,
parent 199ef99c4. All 14 blobs and tree
0f77ca53e86810a3d7316a14fd4096ef8f3e1558 exactly match reviewed local
candidate 0bd50ecdb. Expected-head fast-forward and independent remote read
confirmed publication. Local history is preserved under
recovery/cover-delete-presentation-local because API commit metadata differs.
This final follow-up is ledger-only; no merge.
Next: pull --ff-only in the original checkout and check native duplicate-cover
continuity and deletion feedback. Exact original failure trigger and browser
paint/axe remain unconfirmed; implemented regressions pass at their recorded
boundaries. Do not bypass save protection or call native acceptance complete.

### Active-only copies and topbar reveal — 21 December 2026

Approved: folder duplication includes only active folders/notes and skips a
trashed folder's entire subtree. Preserve all current task semantics, including
completion and dates. Topbar Duplicate opens the resulting note in its invoking
pane; sidebar duplication stays in place. Retain root-only Copy of naming,
unfavoured copies, fresh identities/history and exact operation retries.
Folder pages/topbars do not exist in the live app, so do not create a fake
folder document/navigation route for this request.

Recovered local copy from original task checkout at published 5b238d400,
with matching trees, on work/structured-ui-shell. Prior branches preserved.
Push completed work under the user's standing instruction; no merge.

| Boundary | Existing owner | Verification |
| --- | --- | --- |
| Eligible copies | Core duplication selection and lifecycle projections | Direct/inherited Trash excluded, entire trashed branch skipped, source retained |
| Atomic guard/order | Existing SQLite profile transaction + Core selection policy | Exact active membership, source guards, filtered copied manual orders, retry/reopen |
| Settlement | ProfileSpaces affectedPageIds + existing installed coordinator | Active note/task groups only; accepted receipt replays without source reinspection |
| Topbar reveal | WindowWorkspace navigation + screen handler | Captured pane/focus epoch, exact retry, no second copy after reveal failure, sidebar stays |

Implemented/source-reviewed: one activeFolderCopySources Core selector now owns
copy planning, affected-note settlement and the existing transaction's active
membership guard. Excluded Trash IDs are filtered from copied manual orders.
No task transformation, schema, editor codec, menu order or new UI component.
The note topbar uses existing WindowWorkspace navigation, captured pane and focus
epoch; sidebar actions remain silent/in place. Exact retries retain operation
identity even after another action settles it. submitResourceChange now refuses
joining a different explicit operation, preventing an old Retry from adopting a
newer copy with identical source guards. Accepted receipts skip source settlement.
Folder topbar remains unavailable because folder pages are not implemented.

Verification on the local candidate with pinned Node24.22.1/macOS:
- PASS all 93 Core/runtime/navigation/menu/surface tests on the final source,
  including the newly added old/new retry operation regression.
- PASS four emitted app cases after the last guard: Duplicate topbar reveal,
  sidebar retention, exact retries, superseded reveal/close guard; saved-page
  shell; shared resource pickers; Note Rename/Edit. Includes real Core/SQLite.
- PASS focused actual human CLI and named MCP copy tests after adding a trashed
  child: both skip it. Active-copy fixture also verifies direct/inherited Trash,
  completed task and due property preservation, filtered sorts and receipt
  stability after source restore and profile reopen.
- PASS both package typechecks, package boundaries (400 sources), whitespace,
  and hooks lint on the final source (0 errors, same 2 pre-existing
  description/focus warnings).
- Native/browser acceptance remains unobserved under the previously recorded
  localhost/Chromium restrictions. Shared components/styles are unchanged in
  this phase. Earlier page corner correction remains published, not rewritten.
Logs: /tmp/clutter-active-copy-{final-tests,navigation,emitted,cli-mcp,
final-hooks}.log. Final typecheck/boundary command also exited 0.
Published source at c6adf661edc2e0c1609aaf28fa3fc26e93f843d0 on work/structured-ui-shell,
parent 5b238d400. All 14 uploaded blobs and complete tree
20d1e67784a293e8078eb8a172fecc73452cc501 exactly match reviewed local
candidate 7881fb9e5. Expected-head fast-forward and independent branch read
confirmed publication. This follow-up changes only the ledger; no merge.
Local source history is retained under recovery/active-copy-topbar-local after
publication because API commits have different metadata from local Git commits.
Next: pull --ff-only in the original checkout and observe topbar/sidebar copies
and the previously fixed page corner in the native app. Folder pages/topbar
remain deferred. No further implementation is pending in this approved scope.

### Page document corner clipping — 21 December 2026

User additionally authorised fixing the diagnosed bottom-right document corner.
Source: Page.css gives page__document the radius/background but no child clip;
Workspace.css editor-pane has an opaque square surface-primary background.
The transparent topbar leaves the top curve visible while panes paint over
the bottom curve. Main's Page.css is the visual reference but has no Structured
retained-pane topology. Keep existing pane backgrounds/split separation and
scroll owners; use CSS overflow:clip at the existing rounded document boundary.
The installed target already uses overflow:clip in page__content/Workspace.

Impact: shared Page.css clipping; built-CSS component regression; production
Page/PageCover story and hit-test/scroll contract. No new component, wrapper,
scroll owner, dependency, native logic or content operation. Favourite exclusion
is separately committed at local 4a60ccaf8, still pending the authorised push.
Implemented: page__document uses overflow:clip with its existing inherited
radius. Kept pane backgrounds, topbar, cover overlap and scrolling untouched.
Overlays keep their existing document-body/outlet portal outside this clipped
surface. No extra layout wrapper or document/editor remount.

Verification (pinned Node24.22.1/macOS):
- Built-CSS regression failed before the correction (empty overflow vs clip),
  then PASS all 8 existing component cases after the correction. The check
  confirms document clipping while existing content retains overflow-y:auto.
- PASS four emitted app cases: retained cover startup/placement, saved-page
  shell/title surface, shared resource pickers and Duplicate/no navigation.
- PASS Storybook build, boundaries (400 sources), whitespace and hooks lint
  (0 errors, the same 2 pre-existing deliberate description/focus warnings).
  Added a production Page/PageCover story and light/dark hit-test/scroll contract.
- BLOCKED browser/axe suite at server startup in the restricted environment.
  A direct installed Chromium launch also aborts with EPERM/SIGABRT. Native
  corner paint and real hit-testing remain unobserved, not claimed as passes.
Logs: /tmp/clutter-page-clipping-{before,components,emitted,storybook,hooks,
browser,renderer}.log. Source/architecture review complete at this scope.
Published both corrections at b77a9c1c0e24c36d8101ab7d806dbb442d59ef40
on work/structured-ui-shell, parent aa90dbf9. All 13 uploaded blobs and source
tree 2ddd2ba8c9d6f48945671f37e28391d4dbc352d1 exactly match the verified
local candidate 348b66af0 (including preceding favourite correction 4a60ccaf8).
Used the connected GitHub service because this session's SSH DNS is unavailable.
The update used expected parent and force=false; independently reread the branch.
This subsequent ledger commit changes no product source. Preserve the equivalent
local history on recovery/duplicate-favorites-page-clipping-local. The original
checkout remains untouched at aa90dbf9 and can git pull --ff-only.
Next: native corner-paint/browser checks when available; discuss whether to
exclude independently trashed children from future folder copies. No main merge.

### Duplicate correction — exclude Favorites, 21 December 2026

User correction: new copies must not inherit favorite status. Apply to the
selected note/folder and every copied descendant through the shared Core
planner; retain source favorite flags. No other copy policy is authorised to
change. User also requests a report on other fields that should be excluded.
Already excluded: source IDs, revisions/history/receipts, original created/
edited timestamps, opened activity, live contexts/navigation/selection and
window display state. Current child-container sorts, task completion/properties
and independently trashed children remain copied; discuss before changing them.

Local working branch work/structured-ui-shell starts at published aa90dbf9.
Recovered from the original local checkout after verifying identical source
trees. Existing rules/instructions and preceding duplication evidence apply.
Impact: Core planner decides favorite=false, typed copy plan carries that
value, existing SQLite writer applies it. UI/CLI/MCP keep the same commands.
Verify favoured source notes/folders/children stay favoured, every new copy is
unfavoured, exact retries/reopen and the emitted Favorites projection.
Implemented/source-reviewed: Core sets favorite=false on every new folder and
page in the copy plan. SQLite applies that explicit value while validating the
original metadata unchanged. Existing copies, subsequent user changes and
accepted exact-retry receipts are not rewritten. No new command/schema/UI
owner or dependency. Updated the existing UX/architecture/development contract.

Verification on the local candidate, pinned Node24.22.1/macOS:
- The new expected-unfavoured regression failed against the prior code
  (true !== false), then passed with this policy change.
- PASS all 65 runtime/Core cases, including actual human CLI and named MCP,
  favoured source folder/child/note preservation, all copied descendants
  unfavoured, atomic rollback, exact replay, reopen and media retention.
- PASS two emitted-app cases: existing Favorites operations and Duplicate;
  a duplicated favourite does not add a new Favorites shortcut, and the
  existing navigation/retry/close assertions remain passing.
- PASS both TypeScript checks, boundaries (400 sources) and whitespace.
  No shared-control/style changes; prior native/browser limits still apply.
Logs: /tmp/clutter-duplicate-favorites-before.log,
/tmp/clutter-copy-favorite-{core,ui}.log.
The remote task branch was reread at aa90dbf9 before publication.
Published with the Page CSS correction above. Discuss excluding trashed children
separately; task completion/dates remain unchanged.

### Note and folder Duplicate — 21 December 2026

Authorised implementation: one Core operation path for UI, CLI and MCP.
Prefix only the selected root with `Copy of `; no count. Descendant names
remain unchanged. Copying an already prefixed item adds another literal prefix.
Create in the same parent; keep current navigation, selection and focus.
Copy content/user metadata to new identities and fresh history. Do not copy
opening activity or editor contexts. The requested menu reorder was withdrawn;
the global menu order is unchanged.

Working checkout: new-chat-8/work/Clutter-publish, work/structured-ui-shell,
starting commit 858b01d20f4d0df31381d98ce2d2314a56ca3384. The previous local
recovery branch is preserved. Fetched that baseline from the original local
checkout and verified identical trees before switching the dirty working copy.
Original checkout outside the write boundary is clean at 858b01d2 and untouched.
User explicitly authorised commit/push after verification; no main merge.

Investigation: folder uniqueness is enforced by SQLite and Core Move policy,
unlike notes. Asked the user whether to allow identical folder names throughout
Create/Rename/Move or retain uniqueness and let repeated Duplicate fail.
User explicitly approved removing sibling-name uniqueness from the architecture
and all folder operations. Schema 22 drops the unique index; UI and Core name
rejection are retired. The later menu-order correction has been applied.

| Boundary | Existing owner | Acceptance evidence required |
| --- | --- | --- |
| Semantic copy | Core ProfileSpaces/PageEngine | Fresh note/task/block/attachment identities, root-only prefix, child titles/references, exact retry and stale source guards |
| Atomic persistence | Existing SQLite profile transaction/receipts | Whole subtree rollback, copied metadata/media reachability, reopen and no source history changes |
| UI | Global menu + WindowWorkspace pending operations | Clicked target once, no navigation/selection/disclosure, close/uncertain retry |
| Clients | CLI folders/pages + named MCP catalogue | Real shared Core parity, permissions, guarded conflict and repeated copies |

Implemented shared Core copy planning, existing-codec creation and atomic
SQLite composition through the existing root/head/reference writer. Real CLI
and named MCP duplication passed with fresh task/block/attachment identities,
rich titles, current metadata, cover bytes, subtree sorting, exact replay,
rollback and lost-commit recovery after reopen. UI wiring is implemented.
Source/completion review: one Core planner, existing PageEngine fresh codec,
one SQLite connection/transaction and existing root/head/asset writer. No
new dependency, navigation owner, history system, metadata name mirror, native
semantic writer or legacy controller. Source image/covers keep immutable bytes
with fresh attachment IDs. Outgoing note references preserve their targets.
Copied child views remap manual order to copied identities. Current metadata,
favorite flags, own child Trash and task values are retained; dates/history and
opening activity start independently. Existing size limits refuse without writes.
ID-only duplicate receipts survive source purge, so replay cannot create a new
copy. The guarded transaction helper refuses use outside a transaction.

Verification on the local candidate with pinned Node 24.22.1/macOS:
- PASS 264 affected Core/editor/media/navigation/surface/menu checks, including
  real human CLI and named MCP processes, migration, receipts and reopen.
  Initial stale catalogue/schema expectations were updated for the approved
  commands/schema; no behavior assertion was weakened.
- PASS 6 final Core/lifecycle cases after adding inline-image, source-purge
  asset retention and retained duplicate-receipt coverage. A stronger purge
  assertion exposed deletion of the source's copy receipt; retain its ID-only
  result in the existing receipt owner. Source content remains purged.
- PASS emitted app Duplicate: sidebar inactive note, page More and folder
  menus, retained editor/navigation and folder expansion, collapsed copy,
  exact transport retry and close-guard replay. Existing emitted Rename/Edit
  and Favorites also passed in the preceding scoped run.
- PASS TypeScript, boundaries (400 sources), whitespace and Storybook build.
  Production note/folder menu stories added. Hooks lint has zero errors and
  the same two intentional pre-existing description/focus warnings recorded
  in the preceding Rename/Edit evidence; their owners are unchanged.
- BLOCKED installed owner mutations at listen EPERM on 127.0.0.1 before
  feature execution. Offline installed CLI help/MCP discovery passed.
  Playwright server startup failed; browser plays/axe/native input and visual
  acceptance remain unobserved. No merge/readiness qualification implied.

Logs: /tmp/clutter-duplicate-{affected,final-core,final-peer,ui-final,
storybook-final,hooks,installed,help-final,browser,browser-startup}.log.
Final peer/permission/replay checks and offline installed discovery passed.
The browser startup failure is confirmed NoFreePortError (ports blocked).

Published source checkpoint 9fb358b9dc6fda767c8cf8213c07e441482768a7 on
work/structured-ui-shell, parent 858b01d2. All 31 uploaded blobs and tree
01a288a4d2eecdd6e05de00841bde30d0dff507a match the reviewed local source
commit 01aef7b704de07079fc75925d0e654745c4ff0ef exactly. The connected
GitHub service published after the SSH push failed DNS resolution, with
expected parent and force=false. The branch was independently reread.
This subsequent commit records publication only; product code is unchanged.
The writable clone preserves its source-equivalent local history under
recovery/note-folder-duplicate-local because GitHub commit metadata differs.
The original clean checkout remains at 858b01d2; git pull --ff-only receives
the published work. No main merge. Next: scoped native Duplicate and blocked
installed/browser checks when localhost listening is available.

### Note Rename and Edit publication — 21 December 2026

User explicitly authorised commit/push after receiving the verified source patch.
Published source checkpoint abfd8e76a76a7ed3cbd7bd87ab8a13721bfb9fbe on
work/structured-ui-shell, parent a92c4bc67659ac7b5f8f23000340cc974d0744ae.
Its tree 23a09716b289b9b346a0ed23f2234093321f78b4 exactly matches the reviewed
local commit ca204551dc481a5251806125729d60d0b17de84c, including every blob.
The remote branch was independently reread after its guarded fast-forward.

The ordinary SSH push failed because this sandbox cannot resolve github.com.
Used the connected GitHub service to publish verified immutable blobs/tree,
create a source-equivalent commit and move the branch with the exact expected
parent, force=false. No TLS bypass, force push, main merge or lost local work.
The publication clone retains its original local history on
recovery/note-rename-edit-local; remote commit metadata has a different identity.
This following checkpoint changes only this publication record.

Original local checkout is still clean at a92c4bc67 on work/structured-ui-shell;
it is outside this session's write boundary. Run git pull --ff-only there to
receive the published changes, then rebuild with npm run desktop -- --new.
The 280 affected checks, six emitted-app checks, final focused Rename/Edit pass,
TypeScript, boundaries and Storybook build retain their recorded scopes.
Installed/browser/native blockers remain. Duplicate is excluded.

### Note Rename and Edit — 21 December 2026

Authorised: Rename edits the clicked sidebar note title inline using the
existing main-derived EditableText; Edit uses the global catalog's existing
Edit label and a combined title/description/icon dialog matching folders.
Wire Core, human CLI, named MCP and UI. Duplicate is explicitly excluded.
Source checkout: /Users/sivakuv3/Documents/Codex/2026-12-21/new-chat-4/Clutter.
This chat cannot write that checkout; attachment failed. Work is a source-only
copy in new-chat-8/work/Clutter; delivery will be a guarded incremental patch.
No Git operations, commit, push or merge are authorised by this task.

| Boundary | Existing owner / implementation | Verification |
| --- | --- | --- |
| Title | Structured title node, page.update, PageOperations; move CLI plain-title translation into Core and reuse for Rename | Preserve block identity/body/cover/properties, reject destructive rich-title shortcut, blank/duplicate titles, stale head/replay |
| Combined Edit | Extend page.update with guarded optional metadata; reuse profile metadata write inside existing root/receipt transaction | Both guards, rollback/uncertain replay/reopen, scoped icon bytes and permissions; metadata-only uses existing metadata.update |
| UI | Existing EditableText (compare main), shared folder dialog content/Input/IconPicker, catalog Edit | Invoking note preserved, inline Enter/blur/Escape, Edit Save/Cancel, errors, focus and close/pending guards; no placeholder persisted |
| Clients | Existing CLI pages edit plus rename convenience; named page.update schema | Real CLI/MCP/Core parity; no new semantic writer |

Phase: implemented in the local source copy; final source review completed.
Original checkout remains untouched. EditableText TSX/types/CSS are byte-identical
to the supplied Structured source; comparison with Markdown main confirms the
existing adaptation (modality/CSS entry, no legacy clipboard/startup owner).

Implementation: catalogue note profile reuses Edit; sidebar Rename reuses
EditableText, page Rename focuses the canonical PM title through the editor's
existing public PM APIs. Edit composes the folder details form and icon picker.
Core page.update translates patch.title, preserving title ID/body/properties/
cover and refusing destructive rich-title flattening; the old CLI translation
is retired. Optional guarded metadata uses the existing metadata write inside
the root/receipt SQLite transaction. Metadata-only forms use metadata.update.
Workspace pageMetadataTasks/resourceWrites own drafts, admission, image reading,
close/settlement, errors and exact replay. No new package/schema/dependency,
stored title, editor history, semantic native handler or alternate writer.

Verification (checksum-pinned Node v24.22.1/macOS; source-copy candidate, no Git
or native-acceptance claim):
- PASS 280/280 affected runtime/page-list/editor/editor-boundaries/navigation/
  surfaces/resource-menu/ui-components/media checks. Actual Core/SQLite/CLI/
  named MCP: rename, combined edit, both guards, rollback, byte-scoped icon,
  original history, permissions, exact replay and reopen.
- PASS 6/6 emitted-app affected cases; final focused Rename/Edit rerun PASS1/1
  includes the note Edit icon picker, inactive target retention, peer refresh,
  Enter/Escape, form Save/Cancel/conflict, lost-reply exact retry, page-title
  focus, close refusal on conflicting form draft and unblurred Rename close save.
- PASS package boundaries (399 shared sources), both TypeScript checks and
  Storybook production build with the new production-feature stories.
- Hooks lint: zero errors; two pre-existing warnings at app.jsx descriptionHost
  and ownsFocus. Source comparison confirms unchanged owners. The memo keys
  intentionally recreate the host per page/pane; focus runs on the existing
  visibility/context/readiness/focusRevision inputs, not every render.
- BLOCKED installed page CLI/named MCP owner test and the served Description
  emitted case at localhost listen EPERM, before feature execution.
- BLOCKED Playwright/axe/story play checks: Storybook reports NoFreePortError
  because sandbox loopback listening is forbidden. No escalated permission
  request or weakened gate. Browser/native paint/IME/caret and dialogs remain
  unqualified. Full unrelated suite unrun.
- Updated the old scalar-title rejection expectation to RICH_TITLE because the
  authorised Core shortcut now translates plain titles; rich structure and old
  schema refusals remain covered. Note menu expectation adds the approved Edit.

Logs: /tmp/clutter-note-rename-{affected-final,emitted-final,installed,browser,
storybook-final}.log. Handoff PASS: 31-file checksum manifest, clean apply and byte equality, no-op
reapply, Markdown refusal, and conflict refusal without writes. Read-only --check
also confirms the original local checkout currently matches the patch baseline.
Original checkout was not changed. Guarded apply script and inspection diff included.
Next: apply the reviewed source patch to the original local Structured repo,
rebuild with npm run desktop -- --new, then complete the blocked installed/
browser checks and scoped native Rename/Edit review. No Duplicate, commit,
push or merge. This record does not mark native acceptance or merge readiness.

### Retained cover presentation across placement — 21 December 2026

Approved: user accepted the research recommendation to preserve one mounted
cover and its decoded image when switching Top ↔ Right, not to add caching or
spot-fix loading. Baseline work/structured-ui-shell at 56cb242246bbffff80265f2affbd1a20f2ecfcf6;
existing cover upload, Inbox and Storybook changes are separate dirty work.
Source-confirmed: Structured PageWithCover/Page and Markdown main conditionally
render the same JSX in different React parent trees; the key cannot preserve
PageCover across these parents. The shared useDisplayImage/useProgressiveImage
already retains the visible decoded tier during upgrades, but remount discards
that owner. imageQualityRegistry remembers URL/width evidence, not bytes or DOM.

| Impact | Owner/decision | Evidence to verify |
| --- | --- | --- |
| Placement | PageWithCover owns one stable React portal target, moved between explicit layout slots in Page and active note scrollport; use public React portal and DOM insertion, like existing retained host integration | Same cover/image/ready state in both directions and through Hide/Show; one occupied slot; top scrolls, right stays outside all panes |
| Image lifecycle | Existing PageCover/useDisplayImage and scoped asset URL read; key by existing page/source/retry identity, never placement | Source replacement/retry resets only that occurrence; quality upgrades retain visible tier; no extra asset read/object URL or write on placement |
| Navigation/controls | Existing window navigation, focus, menu, CSS tokens and pane layout; top-cover input must retain active-pane focus-intent handling even through portal | Editor/scrollport identity, independent pane scroll, crop, controls, keyboard focus, banner, responsive hiding, no stale cover on navigation |
| Core/CLI/MCP | Existing page.update and media.read unchanged; no new semantic owner, dependency or persisted preference | Existing emitted app link/upload/Unsplash coverage; no Core mutations on placement; boundary checks |

Research references: React state preservation and createPortal docs, MDN decode,
HTML img insertion steps. CSS-only relocation across existing independent
scrollports cannot retain the approved topology without broader layout changes.
Native paint needs actual WebKit verification; installed Playwright version lacks
its matching WebKit executable. No change to minimum OS or new DOM API required.
Phase: implementation and verification. Before correction the emitted startup
regression failed because the prior visible cover was disconnected by Top.
The retained portal and both layout slots are implemented; explicit top-pane
focus/user-intent forwarding reads the current active pane, including duplicate
views of one page. First round-trip regressions passed. A stronger readiness
assertion initially used a native button property instead of the existing
Entry menu's aria-disabled state; corrected to use the rendered contract.
The split/reopen fixture then exposed a pre-existing initial projection gap:
EditorWorkspace published only inline initial projections; ordinary editor
replicas notified cover/title metadata only on subsequent document updates.
Use that same publish path for the accepted initial projection; no new reader,
Core change, or stored state. Updated the Page component fixture to supply the
new topCover slot while retaining its original layout-order assertion.
Implemented, source-reviewed and automated verification passed on the dirty
candidate at the stated SHA; unrelated changes were preserved. Architecture and
START-HERE updated. The previous conditional Page cover rendering/ancestor CSS
selectors were retired, and the sole PageCover/useDisplayImage owner, existing
asset reader, menu catalog, editor surface/history, Core and peer commands
remain. Host is created in the supplied window document; retained slots use
existing scrollports and box-less CSS wrappers. No new dependency/cache/command.

Verification (pinned Node v24.22.1/macOS; named checks, not a clean-commit or
native acceptance claim):
- PASS 3 emitted application cases via `npm test -- --test-name-pattern='bundled startup reveals|bundled shared resource pickers|bundled saved page shares'` (`/tmp/clutter-cover-placement-final.log`).
  Same actual image/cover/trigger on both placements, keyboard focus, hide/show,
  crop cancellation, pending Unsplash 1600px candidate survives relocation until
  ready, retry/replacement, no new file URL or Core write for placement; accepted
  head unchanged. Reopen persisted asset in a split, move the same note's top
  cover between duplicate views, leave other scrollports/editors retained,
  switch to uncovered note and return with a fresh occurrence.
- PASS 59/59 media, unsplash, ui-components, resource-menu, navigation, surfaces,
  editor-boundaries tests (`/tmp/clutter-cover-placement-shared-final.log`).
- PASS 154/154 editor.test.mjs (`/tmp/clutter-cover-placement-editor-final.log`).
- PASS 3/3 runtime.test.mjs filtered Note page CLI, schema 17 note icon,
  populated folder transfer (`/tmp/clutter-cover-placement-peer-final.log`).
- PASS npm run check:boundaries (398 sources), npm run typecheck, whitespace.
  lint:hooks zero errors and nine existing warnings. Full suite unrun.
- Native visual/scroll/resize paint is not established by jsdom. Matching
  Playwright WebKit executable is missing; attempts to launch available older
  WebKit and Chromium executables were blocked/aborted. No visual timing claim.

Next action: rebuild the local cloned Structured checkout with
`npm run desktop -- --new` and manually switch Top ↔ Right with loaded Link,
Unsplash and uploaded covers, confirm no blank frame/crop shift, top scrolls,
right remains fixed and responsive collapse works, reopen, verify split-pane
focus. Native acceptance pending. No commit/push/merge; do not change the
independent original checkout or stage the unrelated dirty work.

### Saved note cover uploads — 21 December 2026

Authorised: restore the Images source for saved notes, sharing one existing
Core/CLI/MCP/UI path; preserve Link/Unsplash, icon behavior, note content and
existing architecture. Baseline work/structured-ui-shell
56cb242246bbffff80265f2affbd1a20f2ecfcf6. Other sessions' Inbox, Storybook and
tooling changes coexist in this checkout and were preserved. Implemented
uncommitted; no commit/push/merge or native acceptance.

Source finding: PageCoverPicker filtered Images for saved notes; the preview
used a temporary object URL. The existing Core media association already had
one revision-owned cover role, historical refs and the immutable asset store.
An upload is not icon metadata. Keep that role as sole local cover ownership;
extend page.update with the validated upload input and project asset reference
from the same links in both codecs. Core uses the existing asset publisher,
revision/permission/idempotency guards and transaction, including removal of a
previous external or local cover in the same commit. Existing media
import/replace for cover updates that same source and clears the external
reference. Keep previously valid historical roots readable. The former PNG-only
role restriction now uses the same image MIME policy and original-byte limit
(20 MiB) as existing image storage. No new schema, table, storage owner, media
reader, history mechanism, package or dependency.

UI uses the existing picker/image probe and WindowWorkspace pending-cover and
close/move guards. File preparation is tracked before async reading; exact
uncertain retries retain the original input and operation ID. Persisted
references load via media.read (page/attachment/hash checked); temporary URLs
are revoked, and Retry/Change/Remove still use existing cover controls. The
default saved picker source (Unsplash) remains unchanged. Human CLI adds
pages edit --cover-file, sharing the existing file reader, and named
clutter_page_update uses the same Core schema. Updated architecture, current
checkpoint and development usage. Source reviewed for package directions,
retired/duplicate owners, peer command parity and revision/cleanup scope.

Verification on this dirty candidate, checksum-verified Node v24.22.1/macOS:
- PASS 23/23 media.test.mjs and unsplash.test.mjs, including original media
  publication/crash/history/guard tests and new source-switch/history/replay.
  Later targeted cover test passes for PNG/GIF original bytes, rejecting
  forged references/read-only writes and retaining historical bytes.
- PASS 3/3 runtime.test.mjs filtered Note page CLI, schema 17 note icon,
  populated folder transfer (CLI upload then exact named MCP replay, scoped
  media read, reopen, transfer, original Space deletion and unshared purge).
- PASS 3/3 foundation-desktop.test.mjs filtered bundled shared resource
  pickers, bundled startup reveals, bundled saved page shares. Emitted UI
  selects Images, injects a transport failure, retries exact operation,
  displays persisted asset and revokes probe URLs while retaining editor;
  existing Link/Unsplash flows still pass. Targeted picker rerun passed
  after final effect cleanup changes.
- PASS 190/190 editor, editor-boundaries, ui-components, resource-menu,
  navigation, surfaces tests. npm run typecheck, npm run check:boundaries
  (398 shared sources) and git diff --check pass. lint:hooks: zero errors,
  same nine pre-existing warnings. Full repository suite and real native
  WKWebView upload/presentation are unrun.

Next: rebuild the local Structured desktop with npm run desktop -- --new
and manually verify saved Images → Upload, reopen, replacement, and removal
on macOS. Keep separate existing Inbox/Storybook work and do not commit or
merge without authorization.


### Inbox badge hover consistency — 21 December 2026

Authorised: fix Inbox count visibility to match the other sidebar counts.
Baseline: work/structured-ui-shell at 56cb242246bbffff80265f2affbd1a20f2ecfcf6;
worktree was clean. Implemented uncommitted: WorkspaceSidebar's Inbox CountBadge
now uses the existing count-badge--on-sidebar-hover class, matching Folder,
Tasks and Tags. Sidebar.css remains the sole visibility owner: hidden normally,
visible on sidebar hover or contained keyboard focus-visible. No new CSS,
interaction handler, dependency, count projection, Core/CLI/MCP or persistence change.

Verification: source/diff review and git diff --check passed. The class and its
existing selectors were checked directly. npm run check:boundaries was initially blocked by missing dependencies; after
installation it passed (398 sources) on the current dirty tree. Browser/native
hover presentation remains unrun. No commit/push/merge. Next action: verify hidden count
outside sidebar and visible count on sidebar hover in the running desktop app;
rerun boundary check after installing the repository dependencies.


### Shared component system and Storybook contracts — audit, 21 December 2026

Authorised: audit the shared component architecture, then establish Storybook
documentation and verified component contracts. Phases 1 (token catalogue) and 2
(story coverage of every shared component) are complete. Phase 3 was authorised in
the order: (1) behaviour contracts and regression tests, (2) shared InlineMessage if
responsibilities match, (3) token-based consolidation preserving intentional
differences, (4) investigate the nine hook warnings, (5) present visual baselines for
review. Steps 1-4 are implemented and verified (below). Step 5 was presented, and the
user then chose to delete the baselines and drop visual regression (see "Visual testing
removed"). Phase 4 (rulebook) is complete; see its section below.
Git: work/structured-ui-shell; this task landed in 585120a17 (pushed to origin) and the
visual-testing removal below in a follow-up commit (local, not pushed). Other sessions' uncommitted work in this
checkout (Inbox badge hover section, WorkspaceSidebar.jsx, PageCover*, Page.jsx,
packages/core|editor, window-workspace.mjs, docs/architecture.md, docs/development.md,
docs/foundation/START-HERE.md) is not part of this task and was only read. Markdown
main (`apps/app/src/components`) is a reference only.

Evidence (source-confirmed): packages/ui/src/components has 36 shared component
folders (plus 133 icon SVGs). Importing files: icon 45, button 31, overlay 16,
entry 16, menu 15, space-avatar 13, image-picker 9, input 8; 10 components have a
single consumer. Stories exist for 2 (Button, OverflowMenu) and none for tokens.
tools/playwright has 3 interaction tests and 2 @visual tests; no baseline images are
tracked and axe scans only the Button story. Behaviour tests are node:test + jsdom +
esbuild in packages/desktop-runtime/test (ui-components.test.mjs has 8 tests); 20
components are not imported by path by any test (button, menu, overlay, dialog,
confirmation, tabs, checkbox, calendar, settings-entry, spinner, popover, caret,
count-badge, date-label, cover-attribution, space-avatar, startup, picker-card,
gradient-grainy, unsplash-picker); indirect coverage through other tests is possible.
@testing-library/react+dom are installed but unused by the product suite.

Findings (owner and recommendation in the report to the user):
- F1 Inline messages: 12 role=alert/status elements and 9 separate classes redeclare
  the same danger colour and caption size; SettingsEntry already owns an `error` prop.
- F2 Editor floating chrome (slash-menu.mjs, formatting-toolbar.mjs, editor-controls.css)
  hardcodes radii 4/5/8/10px, 11px font, z-index 100/1000 instead of tokens/--z-overlay.
  Its behaviour is an accepted architecture (Toolbar focus ownership); only presentation differs.
- F3 Focus ring: 11 repeated `outline: 2px solid var(--border-accent)` declarations with
  offsets +2/0/-2 beside the global base.css rule; no contract test asserts one ring.
- F4 Hover recipe: 13 `color-mix(... rgb(var(--state-base)) ...)` recipes beside the
  existing --surface-hover token (9 consumers).
- F5 No enforced contract that an icon-only Button is named (RoundIconButton types it; Button does not).
- F6 Nine react-hooks/exhaustive-deps warnings, three in shared owners (OverflowMenu,
  useOverlayFocus, PickerList). Not yet judged bugs; need per-site review.
- F7 Tooling: playwright.config.mjs hardcodes port 6006 with reuseExistingServer:false, so
  test:browser fails when another checkout's Storybook is running (it did).
- F8 Rulebook has no component-contract, story or verification requirement beyond one
  soft sentence in docs/development.md.
- Not defects: Overlay owns Escape, outside click, focus and stacking; Tabs and
  SettingsSidebar both reuse useRovingNavigation; every Dialog consumer names its dialog.

Baseline (executed 21 Dec 2026, macOS, Node 24.11.0, after `npm ci --ignore-scripts`):
check:boundaries PASS (398 files); lint:hooks 0 errors/9 warnings; storybook:build PASS;
test:browser 3/3 PASS via a scratch config on port 6016 (port 6006 was held by the
user's Storybook from /Codex/2026-12-16/new-chat/work/Clutter, left running). Not run:
npm test (pinned Node 24.22.1), test:visual, native WKWebView.

#### Phase 1 and 2 execution — 21 December 2026

Delivered (tooling and stories only; ordinary Storybook stories, no new dependency —
`storybook/test` ships inside storybook core):
- tools/storybook/stories: DesignTokens (Primitives from tokens.css?raw, Theme from
  theme.css?raw, values read live with getComputedStyle), Button, Input, Checkbox, Pill,
  Icons, Overlay, Dialog, OverflowMenu, MenuParts, Tabs, Toast, Entry, SettingsEntry,
  Pickers, DragFeedback, Calendar, IconPicker, Media, Page: 132 stories, all 36 shared
  component folders rendered. Helpers: storyHelpers.jsx, sampleMedia.mjs,
  tokenDeclarations.mjs. Button and OverflowMenu original stories preserved.
- tools/storybook/preview.css (new, Storybook-only): the app sets html/body to
  height 100% + overflow hidden, which clipped and made unscrollable any story taller
  than the viewport (found in review: both token pages, Button variants, Icons registry,
  Input variants rendered blank past 600px). Documents now scroll and full-page capture
  is complete. Production CSS untouched.
- tools/playwright: storyHarness.mjs (error capture, fixed clock, local image routes,
  theme global), catalogue.spec.mjs (per story x light/dark: renders without
  render/play/console errors + axe; coverage guard that every component folder has a
  story; story-file/index parity), interactions.spec.mjs
  (real-pointer hover-reveal checks that userEvent cannot do), config: port via
  CLUTTER_STORYBOOK_PORT, locale/timezone fixed. The two
  legacy @visual Button tests in components.spec.mjs were removed as subsumed by the
  catalogue (Button States and Dark are stories); their two root PNGs were deleted.
- Behaviour assertions live in story `play` functions (Testing Library through
  storybook/test): Escape/focus return, outside click, focus containment, roving
  keyboard navigation, disabled inertness, activation vs caret, etc.

Known production accessibility findings recorded as an explicit allow-list in
catalogue.spec.mjs (KNOWN_A11Y; stale entries fail the suite so they cannot rot):
OverflowMenu replacement-panel back/title button inside role=menu; Entry
nested-interactive (role=button row with nested caret/actions); PickerList
role=menuitem rows with no menu parent (+ one label-content-name mismatch in
MoveSpaceSelector); Calendar year label and today date contrast; Unsplash picker
credit/Shuffle contrast. Other contract gaps seen: duplicate Spinner implementations
(components/spinner vs components/startup, identical markup and CSS); Pill
interactive/removable/accent variants have no Structured consumer and the dismiss
control is display:none until :hover (not keyboard reachable); uncontrolled multiline
Input never auto-grows; Button isActive on primary/danger fails contrast (unused).
Intentional focus-ring offsets and hover recipes were NOT consolidated.

Verification (macOS, Node 24.11.0, Storybook on port 6016 because the user's
Storybook holds 6006 and was left running): check:boundaries PASS (398 files);
lint:hooks 0 errors/9 existing warnings; storybook:build PASS; full Playwright
534 passed (contract + interactions + visual compare), the single failure being one
test that stalled during a machine pause and passed on isolated rerun. Visual baselines
are deterministic across two consecutive runs. Not run: npm test (pinned Node
24.22.1), native WKWebView, Linux baselines.

Visual baselines were generated here (264 PNGs) and later deleted at the user's request;
see "Visual testing removed".

#### Phase 3 execution — 21 December 2026

Impact matrix (owner → behaviour → evidence):
- Entry (components/entry/Entry.css): an actions slot stays open while a control inside it
  is aria-expanded=true, pointer anywhere. Was missing: every caller had to pass
  forceHover={menu.open}. Real-pointer test failed before the fix, passes after.
  entry-force-hover is kept for menu hand-off and keyboard-active rows; the redundant
  `menu.open` terms were removed from SidebarNoteEntry, Folder, Tasks, DailyNotes, Tags (2),
  NotesSidebarList. foundation-desktop test asserting force-hover during hand-off still passes.
- OverflowMenu/Overlay/Menu: contracts added as story play functions in
  OverflowMenu.stories (expanded state, keyboard open/close, focus return only when
  opened and closed by keyboard, pointer-opened menu returns nothing, opensInlineEdit
  focus hand-off and its one-shot reset, submenu ArrowRight/ArrowLeft/Escape ownership,
  panel replace/step-back/close, outside click) and Entry.stories (hosted trigger,
  context menu focus return, context menu ignored outside the sidebar provider).
  Catalogue rule: every aria-haspopup control must expose boolean aria-expanded.
  interactions.spec: expanded ghost trigger and breadcrumb keep their hover treatment
  while open. Assertions wait for the 150ms fade to settle; a first draft passed by
  accident before that.
- InlineMessage (components/inline-message): error-only primitive, danger caption +
  role="alert" fixed (consumer cannot downgrade it). Evidence of shared responsibility:
  ~12 role=alert errors with the same danger/caption declarations in 9 classes.
  Status text (loading/empty/recovery) is NOT included: its presentation is owned by its
  container. Migrated: SettingsEntry (existing owner of `error`), SpacePage (3),
  SpaceDetails, NewFolderContent (2), IconPicker, IconPickerImage, FolderMoveDialog (2),
  NoteLifecycle. Redundant per-class danger/caption/letter-spacing CSS removed
  (--ls-ui is 0 and already inherited from body). Placement (weight, centring, icon
  layout) stays with consumers. VISIBLE CHANGE: the FolderMoveDialog move error and the
  NoteDeleteDialog error were unstyled grey `role=alert` text; they now use the danger
  colour like every other error. tools/check-boundaries.mjs now fails on a hand-rolled
  role="alert" in packages/ui (allowed: inline-message, toast, StartupFrame).
  DEFERRED because the other session has uncommitted edits there: app.jsx
  (page-description-error), WorkspaceSidebar.jsx (sidebar__space-error),
  PageCoverPicker.jsx (3 errors, 1 hint). They are on PENDING_INLINE_MESSAGE in
  check-boundaries.mjs; migrate and delete each entry after that session lands.
- Styling consolidation: editor-controls.css literals that equal an existing token
  exactly now use it (radius 4/8/10 → --radius-xs/md/lg, spacing 2/4/6/8/12 → --space-*,
  toolbar z-index 1000 → --z-overlay). Computed styles of all affected elements were
  compared before/after in Chromium: identical. NOT changed (no equal token):
  slash-menu-host z-index 100, 5px radius/padding, 11px label size. Duplicate Spinner
  retired: startup/Spinner.jsx and .css were byte-identical to spinner/Spinner.tsx and
  .css; AppThumbnail and StartupFrame now import components/spinner. Hover recipes
  (color-mix with --state-base/--state-hover-strength) were reviewed and are NOT
  duplicates: they already use shared tokens over different component bases, i.e. the
  intentional differences. Focus ring offsets +2/0/-2 left as is (a shared constant
  would be a new token and needs a decision).
- Hook warnings (9 → 2). None was a user-visible defect. Fixed with no suppression:
  OverflowMenu x2 (register read without `this`; onOpenChange dep is safe because each
  request is handled once), useOverlayFocus x2 (read the latest options ref; capture the
  restore holder in the effect), PickerList x2 (scroll helpers moved out of the
  component, they only read the DOM), SpacePage (read length from the controlled input;
  adding `draft` would refocus on every keystroke). LEFT, with reasons: app.jsx:89 the
  description host is deliberately a new node per page within a pane (pageId changes
  while NoteView stays mounted); app.jsx:115 the editor-focus effect is deliberately
  triggered by focusRevision/active/ready, and adding ownsFocus would steal focus on
  every render. Both are in a file the other session is editing; no change made.
  A mistake of mine caught by the browser suite: PickerList's onScroll still used the
  removed helper; fixed and re-verified.

Verification (macOS, pinned Node 24.22.1 for npm test, Storybook on port 6016):
check:boundaries PASS (398 files); lint:hooks 0 errors, 2 warnings (both left on
purpose); storybook:build PASS; full Playwright 595 passed, 0 failed (contract, axe,
interactions, visual compare); npm test 374 passed, 5 failed. The 5 failures
(cli.test.mjs x3: MCP tool count 31 vs 27 and INTERNAL_ERROR on sort; foundation-desktop
x2: folder Move close-wait and per-level sorting save) are PRE-EXISTING: they fail
identically on a pristine `git archive HEAD` and on HEAD plus the other session's
changes, with none of this task's changes. Not investigated further; not caused here.
Not run: native WKWebView, Linux baselines.

Visual baselines (since deleted): against the previous 132 stories, 262 of 264 compared
unchanged pixel-for-pixel before regeneration, which was the evidence that the
consolidation changed no presentation; 2 changed intentionally (Spinner story lost its
duplicate case) and 28 were new.

Remaining known gaps (not in the authorised Phase 3 order): Entry nested-interactive,
PickerList menuitem parent, OverflowMenu panel back button inside role=menu, Calendar and
Unsplash contrast, Pill dismiss not keyboard reachable, uncontrolled multiline Input does
not grow, Button isActive contrast on primary/danger, icon-only Button name not enforced
by type, editor chrome off-token values above, Phase 4 rulebook.

#### Phase 4 execution — rulebook — 21 December 2026

Authorised by the user ("Proceed with Phase 4"). Additive edits only; the other
session's uncommitted edits to docs/architecture.md (Page covers), docs/development.md
(CLI cover file) and START-HERE.md were not touched.
- docs/architecture.md: new "Shared component contracts" (story required; contracts for
  popup triggers, overlays, keyboard, errors; tokens not copies; one implementation;
  contract failures are fixed at the owner, allow-list is existing findings only).
- docs/foundation/AGENTS.md: new "Shared component verification" (claim → evidence table
  in the existing format, required commands, hook warnings are findings, AI generates but
  exclusions documented beside the check; the baseline bullets were removed with visual
  testing).
- docs/development.md: "Local component quality tools" corrected (it still described only
  the initial Button/OverflowMenu stories; test:browser no longer needs the catalogue
  closed, CLUTTER_STORYBOOK_PORT) plus "Adding or changing a shared component story".
- AGENTS.md: one pointer from "Where frontend files go".
- tools/check-boundaries.mjs: the "every component folder has a story" guard moved here
  from the Playwright catalogue (one owner, runs in the standard gate without a browser);
  verified to fail on a probe folder. The role="alert" guard from step 2 is unchanged.
Verification: check:boundaries PASS; lint:hooks 0 errors/2 deliberate warnings;
development.test.mjs 4/4; git diff --check clean; link anchors resolve; no tests assert
the changed doc text; browser spec still loads and runs.

#### Visual testing removed — 21 December 2026

The user reviewed the baseline question and chose to delete the 292 baseline PNGs and not
keep visual regression. Removed: tools/playwright/visual-baselines/ and
test-results/visual-review/ (both untracked, never committed); the `test:visual` script;
`--grep-invert @visual` from `test:browser`; the NOT_VISUAL map and the per-story
`@visual` loop in catalogue.spec.mjs; `snapshotPathTemplate` in playwright.config.mjs; the
baseline steps and rows in docs/development.md and docs/foundation/AGENTS.md. Contract,
axe and interaction tests are unchanged. Presentation that must not change is now proven
by computed-style or layout assertions rather than pixels (stated in the rulebook).
Verification: check:boundaries, lint:hooks, storybook:build and the Playwright suite rerun
after the removal (results in the commit message).

Next action: pushed commit 585120a17 stands; the follow-up commit is local until the user
asks for a push. The user decides the remaining gaps listed above and when the other
session lands so the deferred InlineMessage migrations can finish.

#### Picker focus and handed-off trigger visibility — 21 December 2026

Reported: Tab leaves the emoji picker (a dialog contains it), and the cover's More
action disappears after Change cover. Investigated against the live code before changing it.

Findings (assumptions challenged):
- Tab: containment exists only for an Overlay with `modal`. Dialog, PageCoverPicker and
  MoveDestinationPicker pass it; IconPicker (6 consumers) did not, while its card declared
  `role="dialog"`. Reproduced in the browser: focus stayed in the Dialog and wandered out
  of the picker. Not an accepted decision: START-HERE lists picker focus acceptance as pending.
  Markdown main has the same gap, so it is not approved behaviour to port.
- Cover: reproduced with the real PageWithCover (stubbed host model): after Change cover the
  trigger reported aria-expanded=false and the controls faded to opacity 0 under the backdrop.
  The same applies to Title section actions then Cover image. My first idea, Overlay writing
  aria-expanded on its anchor, was rejected: the rulebook gives each trigger owner its
  state, and useMenuHandoff is the existing channel for a picker replacing a menu.
- NewFolderContent's icon trigger had no aria-haspopup/aria-expanded.

Fix at the owners: IconPicker is modal and names the dialog on the Overlay (inner
role=dialog removed). OverflowMenu gains `handoffOpen` (aria-expanded = open || handoffOpen);
wired from PageCover (pickerOpen), PageHeaderActions/PageHeaderControls, PageMoreActions and
SidebarEntryActions. NewFolderContent trigger now declares its popup. The Entry
forceHover on handoff stays: a jsdom product test asserts that class, and removing it was
tried and reverted.
Contracts (tools/playwright/interactions.spec.mjs, new stories/PageCover.stories.jsx):
cover actions and title section actions stay expanded and visible while the cover picker is
open; the icon picker contains Tab and Shift+Tab. Each failed without its fix.
Verification: check:boundaries PASS; lint:hooks 0 errors/2 deliberate warnings; Playwright
309 passed; npm test 373 passed, 6 failed on the first run: the 5 pre-existing failures plus
the forceHover assertion, which passed after the revert.
Not done, needs a decision: the emoji grid has one tab stop per emoji (no roving focus); a
`menu` vs `picker` surface-kind type was not added (existing `modal` already expresses it).
Follow-up (user confirmed the gap, not intentional): Escape in a picker handed off from a
menu returns to that menu on the sidebar/page menus but not on the cover. PageCover and
PageHeaderActions now use useMenuHandoff; PageWithCover/PageHeaderControls store the handoff
with the picker, close it on selection/outside click and step back on Escape
(PageCoverPicker gained onEscape). This replaced the earlier pickerOpen/coverPickerOpen props
with handoff.active. The title section's Change icon uses the same path. Contracts: both
Playwright flows now press Escape (picker, then menu, then closed with focus on the trigger);
each failed without the fix. foundation-desktop 'bundled startup reveals…' pinned the old
Escape result (picker closed, focus on More); updated to the new behaviour at the user's
direction.
Uncommitted.

### Local development quality tools — 21 December 2026

Authorised: install account-free development tooling to improve reusable component
consistency, browser interaction tests, accessibility and code maintenance.
No production UX/architecture change, no cloud upload, no native/profile changes,
no automatic commit/push/merge. Worktree is a fresh isolated Structured clone at
published HEAD 781b85fd8e7ffe8c73e1f3a3595d02c50b29b61a; the menu/covers patch
record below is historical (now published by that commit); native acceptance
remains pending and is not superseded by tooling work.

Audit: existing npm test uses Node24.22.1 and Node's test runner with jsdom and
esbuild emitted-app tests; preserve those checks. Existing check:boundaries owns
package, platform and retired-source/dependency directions; do not add a second
dependency checker. Root lock uses exact versions and npm ci --ignore-scripts.
No Storybook, Playwright, Testing Library, axe, ESLint or Knip dependencies were
found in the root manifest. Hosted Chromatic/Sentry deferred since they require
account/project configuration and external uploads; local screenshot comparison
is the alternative. Tooling only: dev dependency graph and opt-in scripts/config,
preview real components using the shared stylesheet; no runtime imports or
alternative Core/editor/transport paths.

Implemented in this isolated worktree (no commit/push): exact root dev
dependencies for Storybook/React-Vite, Playwright, axe, React/DOM Testing Library,
ESLint React Hooks and Knip. Reuse the real shared Button, OverflowMenu and
App.css in tools/storybook with both Clutter themes. Browser tests check active
trigger after pointer leave and a replacement panel, Escape back/close,
pointer-open no focus restoration versus keyboard-open focus restoration
(existing overlay contract), disabled controls, Tab and axe. Visual comparisons
are separate, opt-in; baselines must be reviewed on the intended platform
before committing. No production source or workspace runtime manifests changed.
The exact lock still has all 123 original non-dev node_modules entries at
unchanged version/integrity and no new non-dev entries.

Verification:
- PASS clean npm ci --ignore-scripts --no-audit --no-fund and npm ls --depth=0
  in a separate manifest/lock mirror. No postinstall scripts executed.
- PASS npm run storybook:build (real component and CSS graph).
- PASS npm run test:browser -- --repeat-each=2 (6/6) and visual snapshot create
  then compare (2/2) using an isolated Chromium158.0.8127.0 in Linux. The normal
  Playwright Chromium CDN returned HTTP403 here and system chromium lacks its
  binary, so the supported executablePath override was tested; the package's
  pinned browser and Mac native behavior remain unverified. Linux snapshots
  were reviewed and retired from this source patch, not promoted as Mac baselines.
  The initial pointer-open focus assertion contradicted the existing anchored
  overlay modality policy; the new test explicitly checks both pointer and
  keyboard policy and awaits actual active-descendant reconciliation.
- PASS npm run typecheck; npm run check:boundaries (398 shared source files);
  focused pinned Node24.22.1 Linux UI/menu/editor-boundary checks (16/16).
- ESLint UI hook check: 0 errors, 9 existing exhaustive-deps warnings. Knip
  generated an advisory report (dynamic bundle paths/unused exports require
  review). Testing Library is installed, not a rewrite of the existing suite.
- npm audit --package-lock-only --audit-level=high found one high-severity
  existing undici 7.29.0 entry (unchanged in both locks); not a clean audit and
  not corrected in this tooling-only task.
- Started the broader pinned-runtime suite; five observed failures were
  independently reproduced in the clean original 781b85f checkout: offline
  CLI/MCP discovery and negotiation (31 vs 27 named tools), sorting/manual
  resource dates, bundled folder Move close guard and bundled per-level sorting.
  Stopped full run after baseline reproduction; remaining tests unrun, no
  complete-suite pass claimed. No product assertions or runtime logic altered.
- Git diff reviewed: no new semantic owners, feature/native imports or production
  UI changes. Tooling scripts remain opt-in, no cloud/project token or upload.

Next action: apply the reviewed source-only patch on clean exact baseline
781b85fd8e7ffe8c73e1f3a3595d02c50b29b61a, run npm ci --ignore-scripts,
npx playwright install chromium, npm run test:browser and npm run storybook on
the user's Mac. Review platform baselines before using test:visual as a gate.
Existing failures and dependency advisory remain separate work; no merge
candidate or native acceptance is claimed.

### Reported presentation and menu regressions — 20 December 2026

Authorised: preserve read-mode icon appearance while disabling interaction;
outline Restore with foreground-on-danger; restore ordinary cover image URLs in
the shared picker/Core; consistent Note/Folder More-to-picker anchors, active
state and Escape back; Inbox count badge. The user withdrew the folder expansion
task after confirming Move already leaves folders collapsed. Creation, disclosure,
sidebar width and visibility are unchanged. Copy link remains excluded.

Git: work/structured-ui-shell, baseline14c8d4328c5ae83d0aac7002c5bf9803e8c9bd52.
Implemented uncommitted source in the writable isolated clone at
new-chat-10/work/Clutter. Original checkout is outside this chat's writable roots
and remains unchanged. No commit/push/main merge was performed. Prior42/277-check
results concern earlier increments only. Main reference read at6b79e92b; its
existing user changes were preserved. Native acceptance is pending.

| Boundary | Cause and owning correction | Evidence |
| --- | --- | --- |
| Read mode/banner | PageHeaderControls used disabled Button and inherited global opacity. Keep identity appearance using aria-disabled, no pointer/tab/click action. NoteLifecycle now uses outline; existing PageBanner supplies foreground-on-danger. | Emitted direct Trash/Restore, inert identity and button class; existing inherited Trash/Restore and retained panes regression. |
| Menu handoff | Note Move captured activeElement inside the disappearing menu. Folder Move lost forceHover, collapsing its real trigger's action slot. Picker alignment also differed. Shared useMenuHandoff captures the connected More button, retains active row/button state and maps Escape back through Overlay's existing public API. | Emitted actual Note tree/Favorites, Folder and page Move/Change icon compare geometry against root menu, Escape back then Escape close/focus return, accepted moves, and icon success/cancel/stale/exact retry. |
| Cover link | Saved-note picker rejected non-Unsplash; Core and browser/backend codecs admitted only UnsplashCover. Shared PageCover adds validated HTTP(S) linked references through existing page.update. Async selection failure now stays inline and retries the retained command; only Unsplash selections report to that provider. | Baseline parser rejects the same linked command now accepted. Core/SQLite historical reads, reopen, exact retry, stale/read-only and invalid URL refusal; actual CLI and named MCP requests, emitted link probe/failure/retry and saved display. |
| Inbox count | Shortcut supplied no CountBadge. Derive active unfiled note count from the existing page/metadata projection and use the shared small badge. | Emitted count updates on Move to Inbox, Trash and Restore. No synthetic folder, Inbox view or persisted count. |

Source review complete: one resource catalogue/order; existing Core, PM/Yjs,
WindowWorkspace metadata/cover/close guards, SQLite writer, navigation and retained
surfaces remain owners. No new schema, native semantics, dependency, custom
geometry/keyboard dispatcher or retired imports. Superseded activeElement anchor,
read-only disabled Button and Unsplash-only cover validation are removed at their
owners. Shared picker APIs remain independent of resource features and available
for future resource hosts; folder cover editing itself is not introduced.

Verification on this uncommitted candidate, pinned Node24.22.1/macOS:
- PASS194/194 (zero failures/skips):
  node --test packages/desktop-runtime/test/{unsplash,ui-components,resource-menu,navigation,surfaces,editor,editor-boundaries}.test.mjs
- PASS2/2: node --test --test-name-pattern='Note page CLI|schema 17 note icon' packages/desktop-runtime/test/runtime.test.mjs
  Includes real SQLite and CLI/named-MCP requests through the shared harness,
  linked-cover writes/read/historical/reopen and unchanged body content.
- PASS8/8: node --test --test-name-pattern='bundled shared resource pickers|bundled Note Change icon|bundled folder [+]|bundled saved-note Favorites|bundled saved page shares|bundled startup reveals|selected app bundles|served editor CSS' packages/desktop-runtime/test/foundation-desktop.test.mjs
  Includes actual emitted app graph/CSS, shared controls and real Core/SQLite.
- PASS npm run typecheck; npm run check:boundaries (398 sources); git diff --check.
- Regression first: actual emitted More-button active-state assertion failed on
  baseline. Linked-command baseline parser refusal independently confirmed.
  Early test-fixture errors (missing newGrant, realm prototypes, async image probe)
  were corrected; no product assertions weakened. Escape expectation changed
  intentionally from immediate trigger return to parent menu, then trigger.
- BLOCKED installed page CLI/MCP owner test at its initial Space creation:
  sandbox refuses listen127.0.0.1 (EPERM). The meaningful linked-cover case is
  retained in cli.test.mjs for execution on an unrestricted target. This is not
  an installed-owner/native pass. Full suite and native paint/input remain unrun.
- Logs outside Git: ../../affected-checks.log, ../../peer-checks.log,
  ../../emitted-final.log; blocked check in ../../picker-regressions.log.

Next action: deliver the source-only incremental patch against14c8d432. Apply
with the included branch/baseline/clean-worktree guard; it makes no commits.
Rebuild using npm run desktop -- --new because Core/codecs changed. Remaining
native review: picker geometry/collision and focus on real rows/page, Escape back,
full-strength icon/image in Trash, outlined Restore and Inbox count. Run the
blocked installed test with npm test -- --test-name-pattern='installed page CLI'.
No main merge or broader release qualification is claimed.
Patch handoff verified in disposable checkouts: clean apply, no-change reapply,
main refusal and byte equality of every delivered file with this candidate.

### Note sidebar Change icon — published increment, 20 December 2026

User authorises implementing Note sidebar Change icon like the existing folder
interaction, then pushing. Baseline work/structured-ui-shell at
1277dc4e0a7a7b3824bd783b1875985f3e5d9628, clean checkout. Earlier Note
placement/lifecycle and its scoped 277 automated checks remain published;
older uncommitted/baseline descriptions below are historical recovery records.
No Copy link, Rename, Duplicate, template, versions or deferred collection work.

| Boundary | Existing owner / change | Required checks |
| --- | --- | --- |
| Menu and anchor | resource catalogue / SidebarNoteEntry and PageMoreActions | Enable existing Change icon in the same order for tree, Favorites and page; bind clicked note, preserve current page and return focus to invoking trigger. |
| Picker | existing IconPicker/Overlay/emoji/image components | Reuse folder interaction, one Note presentation hook for row/topbar; emoji, linked/uploaded image, remove, cancel, inline failure. |
| Saved metadata | WindowWorkspace.preparePageIcon/setPageIcon → page.metadata.update | Existing revision capture, description settlement, async image preparation/close tracking, conflict and exact retry; no new Core/storage/history owner. |
| Projection | existing metadata and scoped image read | Peer/sidebar/page identity refresh; uploaded bytes scoped to note; preserve document head/body and unrelated metadata. |

Source review: folder row uses row-anchored IconPicker, avatarInput and captured
revision. Note page title already uses preparePageIcon/setPageIcon with existing
pending mutation/close ownership. SidebarNoteEntry has no icon action handler;
row menus currently receive prebuilt configs. Adapt them to receive handlers,
matching Folder, and reuse a small Note picker hook in row and page topbar.
No new dependency/CSS/native action; shared IconPicker publicly supplies every
required interaction. Shared menu rules require topbar parity for this same
Note capability, so wire that existing menu action through the same hook.

Phase: implemented, source-reviewed and verified at the following scope.
Row-local and topbar pickers share useNoteIconPicker and the existing catalogue
Change icon action/order. They capture invoking note/revision/anchor, preserve
current page/retained editor, and route choices into existing WindowWorkspace
preparePageIcon/setPageIcon → page.metadata.update. Emoji, linked/uploaded
image and remove reuse the shared IconPicker/avatarInput/scoped reads. Failure
stays inline; uncertain changes retain exact pending commands and close retry.
No Core/storage/schema/CSS/dependency change, native semantics, second writer
or document history path. Tags sample callers adopt the same row menu callback
shape without enabling new sample features. Trash profile remains lifecycle only.
Corrected START-HERE's stale pre-placement/banner statements to match already
published 56b9c6a7; existing capabilities were not reimplemented in this slice.

Verification on the dirty candidate, Node24.24.0/Linux:
- Regression first FAILED as intended on baseline1277dc4: Change icon was
  disabled. After wiring, the same emitted actual-product/Core/SQLite test
  passes, including clicked inactive note identity, tree/Favorites/page menu,
  current editor retention, emoji/remove/link/upload, invalid-link refusal,
  scoped byte read, preview URL cleanup, peer projection, stale revision
  refusal, Escape/return-focus DOM behaviour, no success toast, preserved
  content/description/Favorites and exact lost-reply replay through close.
- PASS34/34 (zero failed/skipped):
  node --test packages/desktop-runtime/test/{resource-menu,ui-components,navigation,surfaces}.test.mjs
- PASS2/2 actual Core/SQLite/CLI/named MCP and icon media/reopen checks:
  node --test --test-name-pattern='Note page CLI and named MCP|schema 17 note icon' packages/desktop-runtime/test/runtime.test.mjs
- PASS5/5 emitted cases (new icon regression plus affected startup/sidebar,
  saved-note Favorites, retained-page layout and folder +/lifecycle flow):
  node --test --test-name-pattern='bundled Note Change icon|bundled saved-note Favorites|bundled folder \+|bundled startup reveals|bundled saved page shares' packages/desktop-runtime/test/foundation-desktop.test.mjs
- PASS1/1 emitted graph qualification:
  node --test --test-name-pattern='selected app bundles' packages/desktop-runtime/test/foundation-desktop.test.mjs
- PASS typecheck, package boundaries (397 sources), whitespace; final diff
  review found no new menu definitions, duplicated semantic owners or backend
  imports. Total42 targeted cases; prior277 remain scoped to prior Note work.
- Logs: ../sidebar-note-icons-{affected,core,emitted}.log and
  ../sidebar-note-icon-{before,bundle}.log. The before log is expected failure.
- Full pinned-runtime/installed owner/macOS native checks remain unrun here:
  availableNode24.24.0 differs from pinned24.22.1. Existing pin is untouched.
  DOM keyboard/focus assertions do not qualify native focus, paint or gestures.

Published source checkpoint cb4706d13d4675d9e4732a3956498bc12214efe7,
parent1277dc4, on work/structured-ui-shell through the existing connected
GitHub account. Verified every blob and exact staged/full remote tree
171968123dded919e8c7899708fb2b9525e26ebb before a normal fast-forward ref
update with expected-head lease. Ordinary fetch independently retrieved that
commit/tree; the same task checkout fast-forwarded to it and is clean.
The tested candidate is retained in Git stash, alongside the original history
recovery stash. No local history was reset or rewritten; no force push/main
merge. Shell credential absence remains unchanged and no credential was exposed.
This following publication-record commit changes only the ledger; the exact
source qualified by the42 targeted tests remains cb4706d1.

Next action: fetch/fast-forward this ledger-only publication record and verify
matching local/remote HEAD and clean checkout. User can then check the Note
Change icon picker on macOS (tree and Favorites including an unopened note,
page More menu, native anchor/focus, emoji/link/upload/remove and peer refresh).
Native/full pinned-runtime observations remain pending. Rename, Duplicate,
template workflow and all earlier deferred work, including Copy link, remain
outside this completed increment. No automatic next feature or main merge.

### Recovered original Linux work and active Note completion — 20 December 2026

Linux environment returned with the exact original uncommitted history
transfer work, previously reported unavailable. Current source is now
recoverable; Mac-only later lifecycle/menu/banner changes remain inaccessible.
Their individual passing checks are conversation evidence, not current-tree
qualification. Do not redo the recovered history implementation blindly.

Saved original Linux diff/ledger as a source-only durable Library checkpoint
libfile_32fc434363cc81919643ba91d5729422, backing file_000000000e4c8211b28b2f22ca169df3,
122607 bytes, SHA-256 df3cbdd7028c5c98ce8314afd9a242af26f1a35f9817d0915ec586e8a25c1062.
Source base b856b0e7. Git stash retains the original changes too. Archive is
an unfinished recovery checkpoint, not an enabled placement capability.

Verified GitHub remote at a25b01cc92668f1f7c1ef9d4da4284d34d98469d.
Normal fetch succeeded using the environment-provided CA bundle, retaining
TLS certificate/hostname validation. No TLS guard disabled. Preserved original
Linux changes in Git stash before fast-forwarding to the remote checkpoint.
Reconciled overlaps explicitly: remote page/banner layout and its emitted
checks retained; original Linux schema21/history/transfer/runtime regressions
retained. Current branch work/structured-ui-shell, HEAD a25b01cc9.

Current instruction: finish remaining Note work and push once complete.
Copy link is excluded from implementation; its existing label/handler stay
unchanged. Trashed notes/folders use Restore then Delete permanently, with
no Copy link/edit/create/favorite/move actions in their trashed profile.
PageBanner now exists on the branch; complete the Note Trash banner/read-mode
using this shared component. Inbox and Trash collection views remain deferred.
Maintain note identity/history/tasks/media across Space moves, save/refuse
unsafe moves in retained windows, preserve cross-Space navigation fallback
and keep reversible Trash views open/read-only. No new approval question.

Recovered schema21 implements original commit provenance versus current
revision/protection ownership, a profile-wide monotonic future sequence,
prepared-media ownership, shared-commit retirement references and retry/page
tombstones. Core projects complete note/owned-task groups; folder transfer
and purge use the current single SQLite profile transaction. Original
history, prepared/protected media, dates, tasks, source/destination deletion
and collisions are covered by original regressions. Original final Linux
suite PASS266/266 plus emitted3/3; that result is historical until rerun on
the reconciled tree. Installed owner needs Node24.22.1; current Node24.24.0.
No native claims implied.

Current implementation (uncommitted, based on a25b01cc9):
- Shared Core page.create accepts a captured Notes folder atomically; invalid
  destinations refuse without fallback. Direct page.move/trash/restore/delete
  join the existing catalogue, CoreClient, SQLite transaction, human CLI and
  named MCP. Metadata revision and content head guard movement/purge; Trash
  changes metadata only. Folder operations include actual notes/owned tasks.
- Folders now project placed active notes with shared date/manual sorting.
  Folder-row + creates a note; heading + still creates a root folder. Global
  Create remains conceptual Inbox. Empty title stays the New note placeholder.
  Existing folder positional ordering retains mixed note siblings; movement
  removes old sibling-order references. Note pointer dragging is not introduced
  by this increment; explicit Move uses the existing shared picker.
- Global catalogue selects Restore then Delete permanently for trashed notes
  and folders. The active note menu and sidebar use captured note identity.
  Trash retains view/tab/pane and shows shared PageBanner with Restore in read
  mode; inherited Trash explicitly offers Restore folder for the actual ancestor.
  Shared permanent-note confirmation defaults to Cancel and discloses owned
  tasks/media/history removal. Confirmed purge uses existing navigation fallback.
  These are routine composition choices under the current finish-Notes directive;
  they are implemented, not a separate claim of explicit UX/native acceptance.
- Installed owner reserves both Spaces and settles every live source window
  before transfer/Trash/purge, including CLI/MCP requests. Core projects affected
  IDs. Existing sessions save dirty retained content, descriptions, icons, cover
  and task operations; unsafe/disconnected/timed-out views refuse. Saving can
  materialise a task, so expanded groups settle before mutation. UI keeps
  overlapping freeze holds and serialises their completion. Reconnect reconciles
  confirmed Core reads; permanent/cross-Space removal retires saved contexts via
  existing navigation/surfaces. Trash keeps contexts and effective read mode.
- Core and commit-time inherited lifecycle guards reject edits via any peer.
  Current metadata owns status, folder ancestry derives inheritance; no extra
  UI database, editor history, native semantics or legacy controller is added.

Final verification on Node24.24.0/Linux, reviewed uncommitted source candidate
based on a25b01cc92668f1f7c1ef9d4da4284d34d98469d:
- PASS npm run typecheck; npm run check:boundaries (396 shared source files);
  git diff --check and host/web entry syntax checks. Final diff/source review
  retains one Core catalogue, one profile transaction/storage writer and existing
  PM/Yjs/session/surface/navigation owners. No new dependency or legacy import.
- PASS271/271, zero failures/skips:
  node --test packages/desktop-runtime/test/{runtime,page-list,editor,editor-boundaries,surfaces,navigation,resource-menu,ui-components,window-host}.test.mjs
  Exact Core/SQLite scope includes real schema20 upgrade with colliding legacy
  sequences, old receipts, source/destination deletion, historical/protected/
  prepared media, complete note/task transfer/purge, atomic folder creation
  placement, direct lifecycle, read-only access, typed mixed sibling ordering,
  reopen and stale retries. Host tests cover all-window ACK, refusal/disconnect/
  timeout, admission/drain, expanded groups created while saving and release.
  Unknown/pending creation now refuses resource settlement until confirmed.
  MCP count assertions changed intentionally from27 to31 for four added tools.
- PASS6/6, zero failures/skips, actual emitted product + real SQLite/Core,
  with host transport injected:
  node --test --test-name-pattern='bundled folder \+|bundled startup reveals|bundled saved-note Favorites|bundled Space restores an empty pane|bundled saved page shares|served editor CSS' packages/desktop-runtime/test/foundation-desktop.test.mjs
  Verifies folder-row + vs heading +, blank title/place, dirty peer save refusal
  retaining work, save before Trash, same surfaces/panes, read mode/banner and
  Restore, inherited Restore folder, confirmation Cancel/purge, same/cross-Space
  Move, prior-note fallback and unrelated pane retention. Lost accepted Trash
  replies retry exact commands; a different action's replacement toast exposes
  the original retained command's Retry rather than trapping the pending hold.
  Notes/folders share Restore then Delete permanently; Copy link is unchanged.
- Logs outside Git: ../notes-affected-final.log and ../note-emitted-final.log.
  These are current checks, separate from historical Mac/Linux evidence below.
- npm test is BLOCKED at setup: requires Node24.22.1, available24.24.0. Pin
  remains enforced. Installed-owner/native macOS checks unrun here. Emitted DOM
  integration does not establish native paint, IME, keyboard focus or gestures.

Deferred: Copy link semantics/wiring, Inbox/Trash collection views, Daily Notes
fallback, retained-version browsing/compare/restore UI and separate note pointer
placement interaction. Existing folder dragging preserves real note siblings;
explicit Note Move uses the shared picker. No main merge or release qualification.
Native next checks: folder-row/heading + focus, active and split Trash banners
with covers and read mode, Restore, Move/purge fallback, keyboard/focus and actual
installed UI/CLI/MCP window coordination on pinned Node24.22.1/macOS.

Publication completed through the connected GitHub API: source checkpoint
56b9c6a74fe2b10bdbd8b56e1e002dba5cbab67b, parent a25b01cc9, on
work/structured-ui-shell. Verified remote ref independently with GitHub and
ordinary Git fetch. Its complete tree c4a22d30c01cf3577ccfe8d25b02479e893805df
matches local reviewed checkpoint b30f18f456c893f4265b17637970d02ff1482588
byte-for-byte, including every changed blob. Source code remains exactly the
277-check candidate above; this following publication record changes only
WORK_IN_PROGRESS.md, so no broader or repeated native qualification is implied.

Shell push had no GitHub credentials. Used the existing connected account,
immutable blob/tree verification, an explicit expected-head lease and normal
fast-forward ref update; no TLS bypass or force push. Original local source
commit701f61fead410bcff5453bd7aae7a47731eee2f8 and ledger checkpoint b30f18f
remain on recovery/structured-notes-local-b30f18f. Renamed the original local
branch to preserve that history, then selected the published task branch in
the same checkout after exact tree equality was established. No reset, clean,
main switch or history deletion. The original recovery stash remains too.

This ledger-only publication commit is the final branch checkpoint after
56b9c6a7. Fetch/fast-forward it and verify matching local/remote HEAD and clean
worktree before reporting publication. No source change follows verification.
Next action: user pulls work/structured-ui-shell and runs the scoped pinned
Node24.22.1/macOS installed/native checks listed above. Retain all deferred
work and the Copy link discussion pause. No main merge is authorised.

### Page layout parity and reusable banner — 20 December 2026

User approves matching Markdown main's Page, TopBar, TitleSection, Banner,
Top/Right Cover and content column around the retained Structured editor.
This is a presentation-only increment; no Trash/Restore UI wiring, placement,
new editor behavior, body model, persistence, menu catalogue or navigation
change. The active remote and clean read-only source checkout both resolve
to e15e4d055789fb167e2737c54c1f8e4b115483e0; working in a writable isolated
clone on work/structured-ui-shell. Main is read from its separate checkout
at 358788ac37e0e33aa417b24271603f012d4b44de. The earlier page-layout commit
52941cec2 was reverted by 1ad14dc76; do not blindly restore it. Its reason
is not documented in Git. Current user explicitly authorizes this slice.

Impact/reuse: Page/PageTopBar remain shared; align common scroll gap/tail,
centre the existing full-width marquee canvas's actual editor surface on
the same column as main, unify preview and live title controls, retain
the canonical PM title and description widget, and use main's generic
banner/action layout with a cover-aware slot. Main's PageTitleSection
40px top inset, 12px and 4px header gaps, 32px section gap, 720px width,
title tokens and top-cover negative overlap guide the presentation.
The per-pane view, stable host/attach/detach, close guards and scoped
metadata commands remain unchanged. Verify emitted UI/styles plus
surface, description/icon, cover, startup and navigation regressions;
native keyboard, gestures and paint evidence separately. User subsequently
authorized publishing this checkpoint on the Structured branch; no merge.
Preserve the earlier placement/lifecycle
recovery handover below; that work remains deferred for this slice.

Implemented/source-reviewed and tested on the isolated worktree:
- Replaced the preview-only PageHeader and PageHeaderPreview, and saved
  page-cover-title-actions wrapper/rules, with a single PageTitleSection.
  Actual title remains the canonical editor title; the section's editor
  slot is necessarily one title/description/body surface, not the three
  independent editable regions on main. No JS editor changes.
- Page and note scrollports now use the same 32px section gap/96px threshold/
  trailing extent; common column uses calc(100% - 80px), max 720px. The
  actual editor surface is centered by the existing full-width canvas;
  removed the development 10px/36px and root 12px padding, broad
  Workspace h1 rule and staging-only min-height discrepancy. The existing
  live 320px editor minimum and body typography/heading computed styles
  are retained to avoid changing body editing/hit targets. Title uses
  32px/40px/700, 12px controls gap, 4px description and 32px body separation.
  Inactive panes reserve the title controls' minimal row; real actions/
  cover remain scoped to the active pane as before.
- Main's existing PageTopBar layout is already present; disabled Back/
  Forward and current scoped menu wiring remain unchanged. Top and right
  cover retain current callbacks, image load/recovery, sidebar responsive
  suppression and window-local placement. Top overlap derives from the
  rendered visible identity, including failed/loading icon states, not
  configured-but-invisible data. Hide/failure removes the top cover from
  gap layout. Main-derived PageBanner is generic above the title/top
  cover with neutral/danger variants and feature-owned action slots;
  no lifecycle banner trigger, Restore, or read-mode writer is introduced.
- Existing SurfaceRegistry stage/attach/detach, pane/view keys, focus/
  viewport restoration, editor slot, metadata admission, Core/CLI/MCP and
  storage are unchanged apart from the visual column class on the host.
  No legacy controllers, extra semantic ownership, new dependency or
  font/image asset. Typography follows existing shared system-font tokens.

Verification (macOS Node24.11.0, offline exact dependencies):
- PASS typecheck, boundary checker (395 shared sources), git diff --check.
- PASS 189/189 focused editor/editor-boundaries/navigation/surfaces/
  resource-menu/ui-components tests, including actual editor/CLI/MCP,
  retained contexts and banner danger/action fixture (generic,
  unrelated to lifecycle wiring). Final emitted app run PASS5/5:
  node --test --test-name-pattern='bundled startup reveals|bundled saved-note Favorites|bundled Space restores an empty pane|bundled saved page shares|served editor CSS' packages/desktop-runtime/test/foundation-desktop.test.mjs
  Includes top/right cover, restore/startup, true SQLite/Core + injected
  transport metadata/icon/description changes, stable PM identity and
  CSS bundle assertions. Diagnostic assertions in the existing installed-
  owner description/icon tests retain their real host requirement;
  both could not reach the UI (OWNER_UNAVAILABLE_NO_FALLBACK at launch).
  No claim these two passed. No new full suite or native acceptance.
- Browser launcher blocked by macOS Mach port permissions; the supported
  browser could not navigate to the local file (URL policy). Produced
  self-contained comparison HTML with source-derived main reference
  and actual emitted Structured DOM/CSS, synthetic same-note cover/banner
  fixtures, state toggles and geometry readouts; parsed HTML/script but
  could not inspect rendered native/browser paint in this session.
  Manual checks: both themes, no cover/Top/Right, icon/no icon and failed
  load, banner no-cover/top, long titles/descriptions, small/split panes,
  hover/menu focus, keyboard title→body and description arrows/Enter/Escape,
  marquee/handle gutters, scroll restoration and clearance. Comparison
  is not native acceptance.

Publication: user explicitly requested push after review delivery. The
remote ref was independently verified at e15e4d055789fb167e2737c54c1f8e4b115483e0.
Publish this exact reviewed source tree and ledger with a normal commit on
that parent, fast-forward only. The previously delivered guarded ZIP is
a pre-publication snapshot, not something to apply after pulling the commit.
Next action: pull the published checkpoint, open the comparison and perform
the scoped native visual/keyboard checks. No main merge; do not start
Trash/Restore or missing placement implementation until directed.

### Current publication recovery — 20 December 2026

User explicitly requests push and ledger update now. This authorizes a
partial checkpoint, superseding the earlier instruction to wait for the full
placement capability. Publish only the source actually recovered/reviewed
here. No main merge or completed folder-row + claim.

Git: work/structured-ui-shell, starting published checkpoint b856b0e7.
Remote advanced through 52941cec2 and its revert 1ad14dc768fe10096ecdcacf42d1b7c841e9e20e;
1ad14dc76 has exactly the same tree as b856b0e7. Fetched and fast-forwarded
this Mac branch to 1ad14dc76 while preserving every original local change.
Publish a new normal commit on that parent, fast-forward only.

Available original Mac work: empty pane navigation, confirmed-history
pruning, WindowWorkspace checkpoint/lifecycle, retained surface preparation,
and shared app empty view. Saved incremental foundation patch recovered
from Library libfile_14197f36d9748191b55962d76fbc7926, 20794 bytes,
SHA-256 13b5e9a77a34d152d8f6b0ad58154cc3ee1491b388786162fc05ba76307a5fee.
Verified exact archive bytes; applied in isolated clean clone. Its app,
navigation, workspace, surface and emitted test code matches original Mac
source; navigation test differs only in blank lines. Preserved the Mac
originals. Copied only the previously unchanged additional files.

Recovered schema20 foundations: nullable parentFolderId in page_metadata,
old receipt projection/migrations and reopen validation; no public placement
writer. Host SpaceAdmission tracks cross-Space folder moves against both
source and destination so deletion waits for admitted operations. Core still
owns validation and mutations. This host mechanism is not a window save
barrier. No folder-row + or Trash UI wiring.

MISSING SOURCE: later Linux-only schema21 immutable history/current-owner
refactor, inherited Trash write guard, complete contained-note/task
transfer/purge, and the later regression additions are unavailable. They
were not committed or durably saved after that earlier foundation ZIP.
The conversation reports 266 affected tests and 3 emitted tests on Linux;
those results remain historical, not verification of this Mac tree or this
publication. Do not reconstruct and publish them as if the exact original
source had been recovered. Earlier saved ZIP is schema20 only.

Approved decisions carried forward: cross-Space moves save affected notes
and refuse unsafe saves, preserve tabs in their original Space and use
eligible earlier history, then empty state; future Daily Notes supply today
as final fallback. Same-Space moves retain views. Reversible Trash keeps
the note open, viewable and read-only with a page banner. Banner/read-mode
presentation, Inbox and Trash views remain deferred. Move note identity,
complete history, owned tasks and attachments with current ownership;
deleting the former Space must not remove moved history. History design
was approved after discussion; there is no outstanding approval question.

Current verification on recovered Mac source at parent1ad14dc76,
Node24.11.0/macOS, existing unchanged dependencies:
- PASS npm run typecheck; npm run check:boundaries (395 sources);
  git diff --check.
- PASS262/262 node --test packages/desktop-runtime/test/{runtime,page-list,editor,editor-boundaries,surfaces,navigation,resource-menu,ui-components,window-host}.test.mjs.
- PASS3/3 node --test --test-name-pattern='bundled Space restores an empty pane|bundled saved-note Favorites|selected app bundles one shared UI/Core' packages/desktop-runtime/test/foundation-desktop.test.mjs.
  Emitted application checks use injected real Core/SQLite test transport.
  No new native visual/input acceptance or installed-owner qualification.
- Reviewed actual recovered diff against architecture and its original
  owners. Navigation, SurfaceRegistry, WindowWorkspace and shared app retain
  their lifetimes. Only host in-flight tracking is extracted; Core remains
  the command owner. Schema20 adds no placement mutation, duplicate writer,
  new history owner or legacy Markdown dependency. Deferred UI is untouched.
- Publication includes this ledger and approved UX records. Only source,
  tests and documentation are staged; recovery helpers, downloaded ZIP,
  verification clones, logs and dependencies remain outside the repo.
  This is an unfinished task checkpoint, not merge/release qualification.

Published recovered code checkpoint c016114e449a160e8c4bd3a3d486031833c3ab7d,
parent1ad14dc768fe10096ecdcacf42d1b7c841e9e20e, via ordinary fast-forward
push. Independent git ls-remote confirmed the same full SHA; worktree was
clean. This follow-up changes only the publication record in this ledger.
No merge, force push, missing Linux source or new native claim.

Next action: recover the missing Linux source if the original environment returns, or
reimplement/review it against the approved contracts. Complete window save
settlement, atomic creation plus placement, direct note lifecycle and mixed
sidebar ordering before enabling folder-row +. Keep deferred UI deferred.

### Step 3a navigation prerequisite — 20 December 2026

User requests proceed with safe folder-row note creation. Begin the approved
cross-Space navigation fallback as an incremental prerequisite (no live
membership or new command exposure). Source review: parseNavigation
requires nonempty pane history/visited; WindowWorkspace primes every active
pane, checks registered references, and checkpoints layout; SurfaceRegistry
prepares actual editors; App's Panels render NoteView for every pane and
PageWithCover assumes active note identity. Extend those existing owners
together for a real empty pane, no dummy page and no duplicate navigation
store. Only explicitly confirmed unavailable page IDs can trigger pruning;
do not infer removal from a failed or paged list. Preserve unaffected pane
IDs, selection, prior valid history and retained context protection; do not
dispose dirty work from navigation. Verify history fallback, empty-state
serialization, restore and reopening, registered layout, and real surface
priming. No folder + wiring or Daily Notes until joint data-plane gate.
Trash disposition is now approved above; its UI wiring remains deferred.

### Step 3 placement/lifecycle safety review — 20 December 2026

Step 2c and shared menu increment published by explicit user request:
**b856b0e7e6243f63e5134bf96ddd82a6214d9066**, tree
c09ff71bdd4154c67b141e5d17d19db7476b70eb, parent 0b301e340.
Verified independently that remote work/structured-ui-shell is identical to
that SHA; all 27 changed file blobs and the complete remote tree matched
the reviewed local index, with a non-force ref update. Reconstructed the
exact commit locally from matching Git object hash; clean local branch at
that checkpoint before this documentation-only update. All code/test
changes equal the earlier verified patch; documentation includes the user's
approved cross-Space navigation fallback. No main merge. Existing 250/250
focused test result and emitted UI passes remain scoped as below; native
and blocked owner checks not newly accepted. User requests next step.

Source review, not implementation:
- Membership should extend the existing page metadata/creation transaction.
  Null means Inbox, not the Folders root. Validate an active Notes destination
  at commit, not only in the sidebar; owned task placement derives from the
  owning note. Page creation and direct folder + must agree on the same target.
- Cross-Space move cannot simply copy the current heads: roots, revisions,
  protections and asset_refs reference Space-qualified keys. A commit's
  receipt and sequence can describe several pages (note and owned tasks);
  PageOperations.pageChanges retains inactive tasks and their noteId/blockId.
  Previous source-space sequence can collide with destination sequence.
  Page IDs are currently checked within the Space only. Need a stable
  resource/history identity design, exact scoped receipt replay and
  destination collision refusal; no false new document revision.
- Source deletion currently purges all Space-scoped histories and asset
  grants. A moved resource must survive subsequent deletion of its old
  Space with its complete history and media. Purge must cover the resource's
  former locations without deleting unrelated pages in shared commits.
  Old ingress or stale create/update must not resurrect moved/purged notes.
- Host inSpace tracks the source Space for profile commands only; a cross-
  Space transfer needs coordination with destination admissions as well.
  MediaIngress currently dispatches directly to SpaceService, including
  journal replay. Coordinate its work as well, revalidate at the storage
  commit boundary and revoke old context grants. No second write path.
- WindowLifecycle knows live windows but currently sends only Space
  deletion notifications; deletion is explicitly destructive, not a
  reusable move/save guard. WindowWorkspace.prepareClose settles retained
  contexts (including hidden navigation history), while EditorWorkspace's
  successful close may protect drafts rather than save. Move/Trash must
  require actual confirmed save of affected note/task contexts, including
  metadata/media, not merely safe close. Reuse the same settlement owners;
  freeze affected contexts across windows before a transaction, refuse on
  failure/unknown dirty outcome; peer CLI/MCP need identical protection.
- Navigation is an existing per-tab/per-pane history owner. Preserve its
  stable IDs and checkpoint path, prune inaccessible entries, support
  empty view without dummy note, skip affected history. Today's Daily Note
  is deferred until Daily Notes exist, per approved UX.

Historical Trash fallback proposal was superseded by the approved retained
read-only page and banner decision recorded above. No outstanding question;
Trash UI stays deferred.
Finish the joint transaction/admission design before enabling real
folder-row note creation. No new code or test result in this review.


### Step 2c and folder menu continuation — 20 December 2026

Implementation/source review complete for Step 2c, New subfolder and the label
change; uncommitted on exact recovered 0b301e340. Schema 19 extends the same
page.metadata update/list and resource_operations owner with explicit favorite
boolean, checked default false, and original false historical receipt
projection. CLI pages favorite/unfavorite and generated named MCP use the same
catalogue, permission, revision and actor-bound replay. Current note flag
advances metadata revision/Last edited like folders; document versions, dates
other than Last edited, body and editing history remain unchanged.
WindowWorkspace generalized the existing non-description metadata action
admission from icon-only to icon/favorite, with exact retry and serialized
description drafts/close. Shared error/retry toast helper serves both note and
folder actions; no success toast. Existing PageMoreActions and shared note
profile supply direct topbar button/overflow; notes and folders share
alphabetical typed favorites projection and the existing note/icon/navigation
controls. New subfolder added to catalogue create group before identity,
folder profile, same folder dialog/create command; Copy path -> Copy link
only label, existing action ID/wiring unchanged. No second writer, UI store,
document/history or native change. Original folder-row + remains New folder
until placement and dependent lifecycle pass together.

Verification: isolated exact macOS worktree with Node v24.11.0, npm ci
--offline (lockfile intact). 250/250 PASS final affected suite:
node --test packages/desktop-runtime/test/{runtime,page-list,editor,editor-boundaries,surfaces,navigation,resource-menu,ui-components}.test.mjs.
Includes schema 18 migration, original receipt, stale/permissions/task
refusal, exact replay and reopen, CLI/named MCP through real Core test
transport, unchanged document and opened/created date scope, icon/description
admission/close regressions. PASS 2/2 emitted app tests with injected transport
(real SQLite and Core), then reran 1/1 expanded Favorites case including
topbar overflow, shared mixed sidebar/navigation, lost response/close retry,
New subfolder exact parent and Copy link label. Initial extra topbar test
used menu aria-label instead of trigger label; corrected selector to actual
More actions and reran. PASS typecheck, boundaries 394 sources, whitespace.
Installed CLI help/MCP discovery PASS 1/1; two installed owner CLI cases and
five actual localhost bundled UI cases BLOCKED by listen EPERM 127.0.0.1,
not accepted or passed. Native WebView visuals/keyboard and signed build
not run; prior accepted native results retain scope. No full unrelated suite.

Publication authorized 20 December: user originally chose to wait for safe
note placement, then explicitly requested **push** of the recent verified
increment. Remote work/structured-ui-shell independently confirmed identical
to 0b301e3407c52ca982d35ff0489f7bfb8876ce8d. Source and test diff is byte-for-
byte identical to the verified patch handoff; subsequent edits are UX/ledger
documentation only. Publish this increment and its ledger against that
exact parent, fast-forward only; no merge. Folder-row + remains pending.
User now requests next step; continue joint placement/lifecycle design,
not enabling + prematurely. Record confirmed published SHA upon next update.

Placement source review: current folder.move transaction transfers folder
rows, icons, folder activity and views, not pages. page roots, revisions,
commits, heads, outcomes, recoveries and asset grants are Space-scoped;
sequence is Space-wide, and current page/session and profile admission
queues are distinct. Folder trash is only folder status and purge deletes
only folder records/assets; no safe containment yet. Extend existing owners
as one coordinated transaction/admission design, including contained notes,
owned tasks, retained/dirty editor contexts and exact receipts. Do not use
a fake placement projection or block all legitimate folder operations.
Open-note disposition approved 20 December: save before cross-Space move;
refuse if saving is unsafe. After success keep the existing tab in its
original Space and show the previous eligible note from its navigation
history, skipping notes also moved/unavailable. If no eligible history
remains, show the Space empty state. When Daily Notes are implemented,
today's note becomes the final fallback instead; do not add Daily Notes
now. Same-Space reparenting leaves displayed notes alone. Recorded in
stage3-ux.md. Source check: WindowNavigation owns per-pane history, visited
references and tab/pane IDs; parseNavigation currently requires a nonempty
history for each pane. Extend its existing state/navigation and checkpoint
path for empty panes and prune unavailable references safely; do not create
a dummy page or add a parallel history owner.
Next decision (proposed): apply the same save/refusal and history fallback
when a folder is moved to Trash, with Undo restoring membership but not
automatically re-opening the previous note? Resolve lifecycle decisions
one at a time before coding. No new Step 3 code started.
A source-only ZIP preserves the incremental diff from the exact baseline;
its apply guard was tested on a disposable clean checkout, wrong branch and
reapply were refused, and the resulting full-index binary diff matched the
reviewed source. This handoff is not a published checkpoint.


Published icon checkpoint confirmed at 0b301e3407c52ca982d35ff0489f7bfb8876ce8d
(tree ed1bff41bb49cf4740df204130ba594187d423af). Local original checkout is
read-only on research/block-editor; direct fetch blocked. Recovered all 78
changed paths from GitHub with blob hash verification, exact full tree and
commit SHA in an isolated clean shallow work/structured-ui-shell checkout.
Prior icon verification remains scoped; no native acceptance inferred.

User approves Note Favorites and the two planned folder creation affordances,
and explicitly requests New subfolder in global catalogue with consistent group/
order plus Copy path -> Copy link label only. Proposed Favorites design approved
by proceeding: mixed alphabetical flat shortcuts, topbar and menu, immediate
guarded save, same folder last-edited semantics, no version/history change, no
success toast. Keep current folder-row + until joint placement/lifecycle safety
gate: no synthetic membership or disabling existing Move/Trash/purge. New
subfolder menu may use existing folder dialog before that gate. Publication
authority is updated above; no merge.

Plan/impact: Core catalogue/port/ProfileSpaces/SQLite existing metadata owner,
schema 19 default false and historical exact receipts; client validation and
human CLI convenience/named MCP. WindowWorkspace's existing icon/description
admission and close guard shared with Favorites; preserve captured revision,
exact retry and peer projection. Shared menu catalogue/create group, folder
profile and existing dialog; Copy link only label. Mixed sidebar uses real
page index + metadata projection, existing icon loader and navigation; do not
claim actual folder membership. Verify migrations/receipt/peer/close, emitted
UI, catalogue grouping/order, typecheck/boundaries/whitespace. Native pending.

### Step 2b publication checkpoint — saved-note icons (20 December 2026)

User explicitly authorized “Push and move to next step and show icon cli and
mcp”. The scratch mirror HEAD and independently queried remote branch are both
865a1cbfbd6a068b3cda1f28d0898d09eeb50b97 (tree
1b1cc9af2f55acc1c78f70537b718010d6568a06) on work/structured-ui-shell. The
25-path source diff, including untracked new source files, matched the saved
reviewed icon patch byte for byte before this ledger-only update. Publish only
that code and this ledger, fast-forward from the exact parent; no merge to main.
Carry forward the recorded checks at their scope; no new native acceptance.
Record the resulting verified remote commit at the next ledger update.

Next capability is Step 2c, persisted Note Favorites (the last remaining
Step 2 metadata field). Begin source review, not placement or Trash.
The recorded plan requires capability-level UX agreement before implementation.
The folder reference already uses one guarded flag, alphabetical flat
shortcuts, window-local collapse, peer refresh, no success toast and exact
retry/close protection. Review page menus, live sidebar projection, shared
metadata mutation and existing folder CLI/MCP before proposing note-specific
behavior; agree presentation/date semantics before coding. No authority to
publish further changes or merge.

### Step 2b current checkpoint — saved-note icon (20 December 2026)

User requested moving to the next capability after reviewing the folder/note
description commands. Published Step 2a commit and recovered mirror HEAD
are both 865a1cbfbd6a068b3cda1f28d0898d09eeb50b97 on
work/structured-ui-shell (tree 1b1cc9af2f55acc1c78f70537b718010d6568a06).
Remote ref rechecked at this resumption; starting worktree clean. Carry
forward the recorded description automated checks at their exact scope;
native Mac visual/keyboard acceptance remains pending. No permission to
publish Step 2b or merge. User confirmed immediate icon saving with no Save button or success toast.
Implementation authorized within this icon-only slice. Prior native checks
remain at their recorded scope; no publication authorized.

Scope: saved-note emoji, linked image, uploaded image and clear. Reuse the
same metadata revision and independent current metadata owner as description
and the folder icon semantics, not a document-root change. Leave Favorites,
placement, lifecycle, history UI and task icons deferred.

Source findings:
- Existing saved-note PageWithCover title section renders its shared
  PageHeaderActions above the retained editor. PageHeaderPreview has a
  working 72px icon control, IconPicker and breadcrumb projection but uses
  window sample state. It is not a real persisted note.
- Read actual Markdown main reference 358788ac37e0e33aa417b24271603f012d4b44de
  PageHeaderControls.tsx (blob 26c6b945), PageHeaderControls.css (b4808ea7)
  and PageHeaderMoreActionsMenu.tsx (3921bbb4) through Git. Existing main
  behavior: click displayed identity directly; menu Change icon when no
  visible identity, including unavailable image recovery; same picker,
  72px footprint. Existing Structured shared controls/styles already port
  the sample. Preserve approved controls, do not copy legacy writers.
- Folder.jsx uses IconPicker, avatarInput, captured revision, busy guard,
  errors within picker and scoped uploaded-image read with disposal. Folder
  and Space image validation/immutable object preparation are already owned
  by ProfileSpaces/SqliteProfile. Reuse the shared icon union and file
  validation, not another media store, and avoid duplicating rendering or
  ObjectURL lifecycle.
- Current page.metadata.update schema/port/storage accepts description only.
  Propose a nonempty combined patch with optional description/icon, same
  expectedRevision and exact receipts; preserve omitted fields and null clear.
  Add icon fields with null migration default, same last-edited semantics,
  scoped page.icon.read and CLI pages icon convenience matching folders
  (--emoji, --image-url, --file, --clear, --revision). Named MCP retains
  clutter_page_metadata_update; list returns stored icon and revision.
  Review response parsing, read-only grants and task rejection. Derive the
  display URL from current metadata, never store iconImage independently.
- Critical media dependency: SqliteProfile's existing folder purge
  reference check currently considers folders, avatar rows, body asset
  references and their historical receipts but no note metadata icons.
  Extend shared reachability to current note icon and its exact mutation
  receipts before enabling upload. Preserve shared objects and scoped
  authorization on replay, replace/remove, folder purge and Space deletion.
  Test schema migration, stale/combined/no-op behavior as agreed, exact
  retries after lost acknowledge, persistence/reopen, shared bytes across
  folder/avatar/note, real CLI/MCP and bundled same-window/peer UI, existing
  description draft and close boundaries. Native focus/layout still separate.

Approved saved-note icon behavior uses
the existing title-section Change icon menu when no visible icon or broken
image, click the visible icon to open the same picker, choose emoji or image
or Remove for immediate guarded persistence; close after success, retain
picker and appropriate error on failure, no success toast. Keep header and
breadcrumb updated and document version unchanged. Implementation and review (uncommitted, source-reviewed):
- Core catalogue/client/port, ProfileSpaces and SqliteProfile now admit the
  optional icon field in the same metadata mutation as description, and the
  scoped page.icon.read. Schema 18 upgrades metadata and existing receipts
  without inventing dates or versions. Existing immutable asset preparation
  and folder/Space avatar validation are reused. Folder purge retains current
  and historical note-owned bytes, and Space deletion retires its receipts
  and removes otherwise unowned bytes. No editor schema or content writer
  changed.
- Human CLI pages icon and metadata, named MCP metadata update/list and icon
  read use the same catalogue and owner. No redundant icon-specific writer.
  Read-only grants, revision conflicts and operation ownership remain Core
  rules; a retry cannot adopt a newer revision.
- PageHeaderControls shares the existing Markdown-main-derived title control,
  picker, thumbnail and menu with the preview. A saved identity appears in
  the header and breadcrumb; missing/broken images offer Change icon in the
  title menu. Folder and note share useResourceIconSource for scoped reads
  and ObjectURL disposal. The existing image URL validation confirmation is
  retained; no separate metadata Save action or success toast added.
  WindowWorkspace owns pending icon preparation, exact retries, serialization
  with description drafts, and close. No UI persistence fork, new package,
  new media store, platform override or alternative menu catalogue.
- Architecture completion review: contracts -> profile owner -> Core client
  -> window-local pending state and shared rendering; CLI and MCP both use
  the existing command router. Retired duplicate preview control and folder
  image URL lifecycle. Existing public React component and editor slot APIs
  are unchanged. Docs/architecture, development and START-HERE updated.

Verification on Linux scratch worktree based on 865a1cbf, Node v24.22.1:
- PASS npm run typecheck; npm run check:boundaries (393 shared source files);
  git diff --check.
- PASS node --test packages/desktop-runtime/test/{runtime,page-list,editor,editor-boundaries,surfaces,navigation,resource-menu,ui-components}.test.mjs
  (249/249). Includes real SQLite schema 17 upgrade and exact legacy receipt,
  note/description independent revisions, stale/task/read-only/actor/scope
  rejection, immutable bytes, historical receipt reachability through folder
  purge, unchanged page read, and close ordering with pending file preparation
  and lost reply. After adding the Space deletion assertion, reran
  node --test --test-name-pattern='schema 17 note icon' packages/desktop-runtime/test/runtime.test.mjs
  (1/1 PASS, includes the final deletion check).
- PASS node --test --test-name-pattern='installed CLI help|installed page commands preserve|installed page CLI|installed folder CLI|combined and independent folder edits' packages/desktop-runtime/test/cli.test.mjs
  (5/5, installed owner/CLI and named MCP). Note emoji/upload/clear, hash-scoped
  read, combined patch, no document version change, existing folder parity.
- PASS node --test --test-name-pattern='bundled saved-note icon picker|bundled title-section Description|bundled startup reveals|bundled Notes sidebar creates' packages/desktop-runtime/test/foundation-desktop.test.mjs
  (4/4, emitted UI in jsdom against actual owner, including preview picker,
  same-note peer projection, uploaded bytes, stale picker, unavailable image
  recovery, lost reply and close, no surface remount or success toast).
  Initial bundling failed on a leftover extraction fragment; removed it and
  reran successfully. Initial new model assertion compared null-prototype
  parsed value to a plain object; corrected comparison without weakening
  the field assertions. Initial legacy migration/purge query hit malformed
  historical collection requests; guard JSON extraction and reran relevant
  schema checks. No unresolved failures in the named checks.
- Native macOS visual/keyboard acceptance, real external image/network loading,
  and signed native build not run here; no claim of those passing. Existing
  accepted native observations remain at their recorded scope. No full suite
  or unrelated historical release qualification claimed.

Handoff application: exact base checked in a disposable clone, patch applied
cleanly, resulting source diff matches the delivery, and guards reject
reapplication and a different branch.
Next action: await review and explicit authorization to publish the incremental
source patch to work/structured-ui-shell.
Native acceptance remains pending (light/dark title geometry with and without
cover, picker anchoring/keyboard/focus, file and URL selection on real WebView,
close/reopen). No commit or push for Step 2b is implied by implementation
approval. Do not merge or advance to the next capability in this slice.

### Step 2 publication checkpoint — saved-note Description UI (20 December 2026)

The user explicitly authorized publishing Step 2 (“Push and tell me what
next”). Publish the exact reviewed description implementation and this ledger
to work/structured-ui-shell, fast-forward only from
87eba64b055719abbc01d7ae5dd30bff21cf3f8d (the published Step 1 title
follow-up). Remote branch head matched this parent at publication preparation.
The recovered mirror's 31-path source diff matched the saved verified
aggregate patch byte for byte before this ledger-only update. This commit
carries the complete description foundation and UI, not any new capability
or merge into main. Record the resulting verified ref/commit at the next
ledger update; this entry does not claim native acceptance.

Objective: only current descriptions for saved notes, using Markdown-main
appearance and the existing title-section More actions control. No unrelated
changes are included. The original macOS worktree and its local changes/native
UI are not accessible here.

Implemented/source-reviewed:
- Existing ProfileSpaces, CoreClient, SQLite page_metadata/resource_operations
  and human CLI/named MCP supply one independent guarded description path.
  No title/body head or content-history mutation, no task metadata, note
  placement, Favorites, icons, lifecycle, version UI or Trash view change.
- Actual Markdown main Page.Description and EditableText files/styles were
  ported as PageDescription/shared EditableText, adapting import paths,
  removing legacy diagnostics and startup-defer wiring; shared modality,
  owner-captured focus, plain-text paste, wrapping, Enter/blur and Escape
  are retained. The original description style declarations match main;
  the 4px title gap and existing body offset are integrated into the
  Structured editor's title boundary. Existing title Enter behavior is
  unchanged. New error feedback is inline plus existing workspace status;
  there is no success toast.
- NoteView mounts a React portal into a public PM Decoration.widget at the
  live title end, without creating a document node, second title or document
  writer. The editor owns document selection; its public endOfTextblock and
  position APIs bridge visual-line arrow navigation. The marquee excludes
  this UI host, and retained document hidden-selection styling does not hide
  the separate field caret/selection. No legacy controller or dependency.
- Existing title section menu hides Description once the field is visible.
  It reveals and focuses an empty field only in the originating active
  note/pane; empty blur or clearing hides it again. The field remains
  directly editable when saved. No new title or topbar action, and sample
  preview remains disabled.
- WindowWorkspace captures the **displayed** revision, owns pending input
  per note, and serializes it via existing submitResourceChange/operation
  receipts. Debounce uses 180ms, blur/Enter/detach and explicit save flush;
  close settles all descriptions, not only the current page. Conflicting
  text is retained with feedback and unsafe close is refused. Escape clears
  unadmitted input; an admitted but uncertain operation is retried exactly
  and is not undone. Independent document/metadata save paths remain valid
  even if a description is conflicted; explicit Save still flushes content.
  Space deletion clears unadmitted description timers.
- Reviewed actual source diff against Mandatory architecture rules, package
  directions and shared menu profiles; no new package or dependency, no
  native implementation or DOM ownership of document content.

Verification on the uncommitted worktree, Linux x64, pinned Node v24.22.1:
- Final affected automated suite: 247 passed, 0 failed:
  node --test packages/desktop-runtime/test/{runtime,page-list,editor,editor-boundaries,surfaces,navigation,resource-menu,ui-components}.test.mjs.
  Includes genuine schema 16 migration, durable reopen, scope/conflicts,
  named MCP / CLI peers, old folder regressions, title and body editing,
  retained contexts, menus and shared controls. New direct window test
  proves stale displayed revision cannot overwrite peer, close refusal,
  cancellation, in-flight subsequent keystrokes, separate note draft,
  and flush before close without blur or debounce.
- Selected bundled desktop-browser tests: 9 passed, 0 failed:
  node --test --test-name-pattern='selected app bundles|bundled startup reveals|React navigation stays|creation and split preparation|default menu blocks|3A real UI title|71 production select-all|served editor CSS|bundled title-section Description' packages/desktop-runtime/test/foundation-desktop.test.mjs.
  Actual packaged frontend/stylesheet graph, real owner, two UI windows and
  peer commands. Description test verifies menu/focus, location between
  title/body, empty blur, Escape before debounce, Enter, debounce, direct
  edit, peer refresh, conflict and retained text, close refusal, clearing,
  exact lost-ack close retry, retained document surface/root and no toast.
  After the final explicit-save ordering adjustment, reran the 247-test
  suite, the selected description/folder window tests (2/2), and the
  bundled description test (1/1); all passed.
- Installed CLI help/metadata/page command test selection: 3 passed, 0 failed:
  node --test --test-name-pattern='installed CLI help|installed page commands preserve|installed page CLI' packages/desktop-runtime/test/cli.test.mjs.
  Real packaged CLI and named MCP peers use the shared owner and receipts.
- npm run typecheck, npm run check:boundaries (391 shared source files),
  git diff --check passed. Initial bundled test caught classic-JSX React
  import mismatch, then jsdom missing reflection of PM contentEditable
  property; corrected actual port to import React and declare non-document
  host contenteditable=false explicitly. Direct window test initially used
  ProfileSpaces for page.create rather than SpaceService; corrected fixture.
  Final pass above is not a claim for native geometry or a clean commit.
- Aggregate patch applied against exact base in a disposable clean clone;
  regenerated binary diff including six added files matched source byte for
  byte. Reapplication and wrong-branch guards refused as designed.
- No native macOS/Tauri build, manual keyboard/caret geometry, visual
  light/dark spacing/wrapping, IME, paste, or native close/quit acceptance.
  JSDOM cannot establish visual-line movement or native selection behavior.
  Broader unrelated full suite and merge gate not run.

Next action after publication: native review of Description remains pending,
then review the next remaining Step 2 metadata capability, proposed saved-note
icon (emoji/image/removal) using the existing folder icon contract, shared picker,
media ownership and page.metadata revision. Current note metadata is described
by page.metadata.list/update; the icon must not become a body version or another
storage owner. Confirm exact icon edit/clear UX and feedback before coding.
Persistent note Favorites follows as its own capability. Slice 3 placement and
Move, slice 4 Trash/Restore/Permanently delete and slice 5 retained versions
remain queued per the Stage 3 implementation plan; placement and lifecycle have
a joint safety gate. No icon/favorite implementation or merge authorized by
this publication request. Preserve the pending native checks, and await next
user direction.

### Historical Step 2 execution checkpoint — description (19 December 2026)

Step 1 title follow-up published and exact remote ref/tree verified:
87eba64b055719abbc01d7ae5dd30bff21cf3f8d on work/structured-ui-shell,
parent 7496d54, tree 3a5c52b46499f43d63fcf337b40ede0fba515656.
Recovered isolated checkout is clean at publication. Mac worktree and native
acceptance remain unavailable. User approved description from Markdown main
and starting Step 2; no new publication authority for this slice.

Implementation review: existing ProfileSpaces/SqliteProfile are the
resource metadata/activity owner, already serialized and receipt-protected;
the page root remains owned by SpaceService/EditorSession. Use
page.metadata.list and page.metadata.update (note-only, independent numeric
revision, combined patch shape designed for subsequent metadata fields).
Use the existing page_metadata row and resource_operations transaction, not
a second metadata database or a structured body mutation. Schema 17 extends
the current schema 16, with null description and revision 1 as defaults.
Accepted edits increment metadata revision and update lastEditedAt as folder
metadata does; no-op field UI must avoid writes. Body writes preserve
metadata; historical page.read remains the exact historical root. Opening
activity remains independent. Read-only, wrong Space/page/kind, stale revision,
replay and reopened persistence must be tested before claiming completion.

| Boundary | Required review/check |
| --- | --- |
| Core/SQLite | Catalogue/port, current-only note metadata projection, resource receipt, schema upgrade, atomic guard, no page head or sequence mutation; preserve dates/body and older projections. |
| CLI/MCP | pages metadata, pages description with --clear and --revision; generated named tools with matching request/reply validation; actual peer clients. |
| Retained UI | Markdown main actual PageDescription and CSS (358788ac); inspect EditableText and PM public widget/NodeView support before any mounting. Below-title placement must not split structured editor or bypass close guard. WindowWorkspace owns pending edits; no success toast. |
| Verification | Typecheck/boundaries, runtime/migration/peer tests; built UI CSS and interaction tests when wired; native visual/focus pending. |

Implemented shared command/storage/CLI/MCP boundary in this uncommitted
14-path worktree (including docs/ledger). Current-only note projection is
separate from the historical page read/list content result. Description is
trimmed, nullable, limited to 4096 characters as for folders. The profile
route reuses permission checks, existing inSpace deletion guard, serialized
resource_operations, CoreClient reply identity and exact receipts.
No new dependency, persistence owner or content writer.

Verification, isolated Linux x64 Node 24.22.1:
- Full affected runtime/page-list suite final: 60 passed, 0 failed
  (node --test packages/desktop-runtime/test/runtime.test.mjs
  packages/desktop-runtime/test/page-list.test.mjs). Includes schema 16
  upgrade, old migration regressions, note-only restriction, no document
  mutation, body write preserving description, dates, exact replay, stale
  conflict, actor/request mismatch, read-only and wrong-Space denial, durable
  reopen, and named MCP / human CLI peer coverage.
- First full run: 57/59 passed; failed catalogue and named-tool count
  assertions because the two intentional commands were not yet expected.
  Corrected those assertions, not behavior. Focused first peer run exposed
  stale assertion comparing opened date to the subsequently advanced test
  clock; fixed to the recorded opening time. Migration fixture initially
  lacked test grant generator and compared null-prototype validated objects
  with plain objects; corrected fixtures. Final full affected suite passed.
- Installed CLI help, installed page commands preserve, installed page CLI
  named MCP: 3 passed, 0 failed in the bundled owner against an isolated
  profile; description list/set/clear and unchanged page read exercised.
- npm run typecheck and npm run check:boundaries passed (387 files).
  No native test, UI build or visual/focus claim for description; no UI
  code shipped or activated; no new toast.
- Source-only incremental description foundation patch against 87eba64
  verified in disposable clone (exact binary diff, reapply and main refusal).
  This is a handoff checkpoint, not the completed description UI.

UI source recovered: exact Markdown main 358788ac source blobs for
Page.Description.tsx (abdd565d), .css (2f0753fc), EditableText.tsx
(ced5eb12), its CSS/types, and PageHost.descriptionUX.test.tsx
(bdda1001) verified by Git blob hash. Reference copies in isolated scratch,
not imported into Structured yet. Main uses no-border muted wrapping plain
text, existing EditableText with per-keystroke/blur/Escape, autofocus and
visual-line navigation; dependencies include clipboard diagnostics, deferred
focus, input modality and DOM caret handling. Structured already has Input
and inputModality but no exact wrap-capable EditableText. The saved title and
body are one PM EditorView mounted by EditorSession via retained
SurfaceRegistry; PageWithCover's heading is above both, not between them.
Inspected pinned prosemirror-view public Decoration.widget (side, stopEvent,
ignoreSelection, destroy), endOfTextblock and position APIs. Widget is a
promising non-document host; no automatic caret-transition parity should be
claimed. Do not introduce a second title editor, document description node,
legacy autosave owner, DOM injection or a new fallback selection algorithm.

User confirmed the existing title-section More actions control is the add
description entry point; approved proceeding (no new push authorization).
Continuing on exact 87eba64 plus verified foundation patch (binary diff
matches saved checkpoint). Source review: use public Decoration.widget at
the canonical title end, stopEvent/ignoreSelection, React portal from NoteView
owned by the existing active pane; do not remount the EditorSession or insert
a title/body node. Existing block marquee listens on the canvas outside PM
event dispatch, so explicitly exclude the non-document UI host from its
gesture start. Main supplies PageDescription, EditableText and CSS; reuse
existing inputModality, drop clipboard diagnostics and startup-defer owner,
use current focusReady/pane identity, native plain-text paste policy. Use
public PM endOfTextblock, coords/selection APIs for vertical cross-field
navigation; no additional selection owner. Preserve existing Structured
title Enter/body semantics. Main's 4px title-description gap is retained
without changing no-description geometry. User-visible metadata draft belongs
in WindowWorkspace, guarded with captured revision at focus and existing
resourceWrites receipt; pending debounce/blur, conflict draft retention,
exact retry and explicit Escape cancellation must survive pane detach,
save and prepareClose. No success toast; errors use existing workspace status.
Before declaring complete, verify the actual bundled UI and menu,
source/automated tests, peer read/write and native gaps.

Historical next action from the foundation checkpoint: port the actual
description rendering primitive and reconcile its dependencies, prove the non-document slot via retained-surface integration
tests; wire pending text, debounce/blur/Enter/Escape, peer revision conflict,
navigation/close/save protection through WindowWorkspace's existing resource
mutation owner; verify keyboard and visual behavior. Keep icon/Favorites,
version UI and placement deferred. Do not commit/push Step 2 without user
authorization.

### Step 1 follow-up — human edit consistency (19 December 2026)

User reviewed the folder/note client surface and authorised the proposed
simple CLI title edit. Published Step 1 is
7496d5489fdb52632170c9c77e42d4b7abbb68d1, exact remote ref and clean recovered
checkout verified on work/structured-ui-shell (tree
55b937b285e9c83d70b23861e46124c64c9fb635). Prior verification remains at its
recorded scope. Actual Mac checkout still inaccessible. User explicitly chose
a review patch initially; on 19 December user authorised publication of this
exact follow-up with its ledger, then starting Step 2 description only. No
namespace or placement change. The nine non-ledger paths match the verified
review patch byte-for-byte. This commit is the publication checkpoint; record
its resulting SHA at the next update. Keep native acceptance separate.

Proposed command `pages edit PAGE_ID --head HEAD --title "Planning"` is
authorised as a human CLI convenience. Current `page.update` strictly rejects
scalar title patches (runtime 3A regression, architecture structured root);
do not add a scalar title fact, second writer or editor bypass. A current-only
read before translation breaks exact retry when the first update succeeded or
another edit intervened. Existing SpaceStore.findRoot already queries only
committed revisions scoped by Space/page/head, not protected drafts. Extend
the existing passive page.read with optional exact atHead (mutually exclusive
with atSequence) for deterministic translation of original saved content and
named MCP historical reads. CoreClient must reject a mismatched reply head.
Use editor's public title node helper with original block ID; preserve body
and properties, task and cover. For rich inline titles, decline the plain
shortcut with guidance to use the reviewed structured patch instead of silently
discarding references/dates/link marks. Keep blank and duplicate plain titles.

Naming review: pages is the accurate shared namespace today because actual
page.list/read/update support both note and task page kinds; CLI creation is
note-specific. Notes is the user-visible noun, but do not rename the generic
CLI/Core/MCP namespace or add aliases without an explicit decision and
note-specific semantics. Keep head/revision tokens distinct by design.

| Boundary | Intended change and verification |
| --- | --- |
| Core/ports/store | Existing committed-head lookup, existing page.read permission and page.update concurrency/receipt; no schema or persistence change. Exclusive selectors, matching reply, wrong Space/head, stale edit, exact replay. |
| CLI/editor | Translate one explicit plain title via public structured-title helper against exact historical head. Check body/ID/property preservation, clear title, rich refusal, mutually exclusive edit modes, uncertain outcome and read-only behavior. No UI change/ toast. |
| MCP | Same generated page.read schema advertises atHead; existing page.update structured patch stays unchanged. Compare actual installed clients and existing Core-backed peer test. |
| Docs | Update usage, current checkpoint and ledger. No dependency or main change. |

Implemented and source-reviewed: atHead selector in catalogue, PageOperations
uses existing findRoot, client checks matching head; selector conflict is
rejected by Core; CLI exposes --at-head and --title, no second writer or
scalar patch field. Plain title translation mirrors existing page.create use of
public editor schema helper. Rich titles rejected before write; prior raw and
structured patch paths retained. MCP page.read advertising atHead and named
page.update continue through the same Core. No UI, toast, storage schema,
engine, dependencies or namespace change.

Verification in the isolated Linux x64 worktree, Node v24.22.1 (matching
version; not the Mac runtime archive):
- `node --test packages/desktop-runtime/test/runtime.test.mjs packages/desktop-runtime/test/page-list.test.mjs`: 59 passed, 0 failed.
  Original scalar-title rejection, shared catalogue, folder, task, history,
  storage, CoreClient and WindowWorkspace regressions retained.
- First focused new regression exposed a test-only wrong expected code:
  mismatched read head yields TRANSPORT_UNAVAILABLE (existing client contract),
  not UNAVAILABLE. Corrected the assertion; no production workaround.
- Strengthened the actual peer case with rich body content (link and reference)
  and cross-client replay of the title receipt. Reran
  `node --test --test-name-pattern='Note page CLI' packages/desktop-runtime/test/runtime.test.mjs`:
  1 passed, 0 failed against final source. It verifies lost response retry,
  immutable base read, retained title ID/rich body/properties, later body
  edits, stale conflict, read-only denial, blank title, rich title refusal,
  wrong Space/head, mutually exclusive selectors, mismatched reply rejection,
  MCP replay and durable reopen. Passive reads leave opened date unchanged.
- `node --test --test-name-pattern='installed CLI help|installed page CLI, named MCP|installed page commands preserve' packages/desktop-runtime/test/cli.test.mjs`:
  3 passed, 0 failed. Bundled CLI and named MCP share an isolated profile,
  including title change, exact replay, and by-head read. Subsequent changes
  only strengthened the peer regression and clarified rich-title error copy.
- Final typecheck, check:boundaries (387 shared source files) and whitespace
  check passed. No native Mac run, full suite, new UI or app restart.
- Exact-base source-only patch verified in disposable clone, including
  diff equality, reapplication refusal and refusal on main. No commit/push.

Next action: publish the exact verified title follow-up with this ledger on
work/structured-ui-shell (fast-forward from 7496d54); confirm the new ref,
then begin the description slice of Step 2.
Recommend retaining pages for generic clients; no separate naming change
has been made. No new toast.

### Historical Step 2 plan — persistent Note metadata (description first)

User initially asked for the Step 2 plan, then explicitly authorised porting
the description component from Markdown main, following docs/agent-prompts.md
and AGENTS.md after publication of the title follow-up. Start description
first; review before beginning other metadata or unrelated UI slices.
User's questions about explicit versions were for understanding; making
CLI guard flags optional was a recommendation only, not authorised code.
Keep Step 1 review/publication and this plan separate.

Current checked source: page_metadata in sqlite-schema.ts currently holds
created_at/updated_at by Space/page; resourceMetadata() projects those plus
independent resource_activity. Page commits update page dates; PageWithCover
and PageHeaderPreview still distinguish saved note vs local preview identity;
the resource menu catalogue already has change-icon/add-description/
toggle-favorite actions. Folder metadata already has a validated icon union,
upload/hash/scoped read mechanism, description/favorite and numeric revision.
Use these patterns without taking folder hierarchy or unique-name rules.

Proposed Step 2:
- Persist icon (emoji/allowed image URL/immutable uploaded image reference),
  description and favorite for saved notes, with safe defaults for existing
  notes. iconImage remains a derived display URL. Extend existing metadata
  storage/owner and safe reachability/cleanup; no second content/title fact.
- Recommend a separate guarded metadata revision, since document head
  belongs to the title/body/cover/properties root. Metadata edits should not
  fabricate document versions, affect editor Undo, or conflict with
  independent typing. Recommend metadata remain current when content versions
  are restored; this needs agreement before coding. Follow folder dates for
  actual metadata changes (preserve createdAt, lastOpenedAt; update lastEditedAt),
  discuss no-op/favorite/date semantics explicitly. Unknown legacy dates
  remain unknown, not fabricated. Ensure transaction ordering with page saves.
- Design one shared guarded Core metadata mutation/read path and reuse
  existing storage/receipt/media ownership; exact command name/result shape
  proposed, not approved. Existing page read/list should expose a consistent
  current metadata projection without changing historical document semantics;
  decide scope of historical read projections. CLI convenience commands
  analogous to folders (icon, description, favorite/unfavorite), named MCP
  with catalogue-derived schemas, same Core. No namespace rename or optional
  head/revision change in this slice without separate decision.
- Wire the existing note header and menu components, reuse shared IconPicker/
  thumbnail and existing description control where appropriate; real
  Favorites projection from persisted note IDs, peer refresh/guarded writes
  and existing close protection. Preserve title/body/cover/properties and
  current focus. Agree exact edit/feedback behaviour before UI coding.
- Validate stale metadata revision, permissions, receipt replay, rollback/
  reopen and media reference sharing; simultaneous body saves and metadata
  edits, multiple open windows, real UI/CLI/MCP and scoped native checks.
  Do not implement placement/move, folder-row +, Trash, version UI, empty
  note discard or task metadata in this slice.

Description UI source check (user asked what it looks like): Structured
resourceActions/resourceMenuProfiles declare the title-section Description
action but PageWithCover and PageHeaderPreview do not wire a saved description
editor. Markdown main ref 358788ac37e0e33aa417b24271603f012d4b44de
Page.Description.tsx/.css, PageHeaderMoreActionsMenu.tsx and
PageHost.descriptionUX.test.tsx confirm the reference: optional below-title
muted plain-text field, Description item only in title-section menu while
empty, autofocus on add, directly editable when nonempty, hide on blur when
empty, clearing text removes it and re-enables menu item; saved input
debounced autosave with blur flush and Escape cancels pending input. Reuse
visuals and accepted interactions, not Markdown EditableText persistence
or Vault controller. No normal-success toast proposed. Existing Structured
controls and pending metadata mutation owner need review before porting.
User approved this source-reviewed description UI; implementation and checks are recorded in the publication checkpoint above.

Further UX discussion: user suggests title changes should not create a visible
version-history entry, analogous to a rename. This is a reasonable proposal
but not permission to separate title from the canonical structured document.
Distinguish internal saved head/revision (must still advance on a real title
change to protect concurrent writes and exact replay) from user-visible
retained versions (can exclude title-only changes when version UX is built).
Recommend body changes alone qualify for visible versions; restoring a body
version should preserve the current title, icon, description and Favorites
unless a separate explicit restore policy is agreed. Rich title remains one
structured title node with links/dates/references; no scalar title or second
writer. Existing historical page.read semantics must remain accurate.
Do not implement filtering or restore behaviour before the version design.

Version-history design remains deferred: confirm restore semantics when that
slice is planned. Description is current resource metadata, distinct from the
structured root. The completed description slice is covered by the publication
checkpoint above; no further metadata capability is approved yet.

### Step 1 publication and prior scope

Current task: user authorised slice 1 of the Note milestone on
work/structured-ui-shell, following publication of the documented plan,
and explicitly authorised committing and pushing Step 1 with this ledger
on 19 December 2026. No other slice or main merge authorised.
Complete existing page create/list/read/edit and dates through human CLI and
named MCP without changing the editor/UI, storage schema or placement.
User requested visibility of any new toast wording; no UI component or toast
is added. Automatic discard of a never-edited blank note was discussed but
not agreed or implemented.

Git/recovery: starting baseline and last verified pre-publication remote
head a75f1a7a712dbc4d37319fa30e0540f264a26485 (plan; tree
5b4e3a9aa5b439cf995d418693f7a6460ccac7ea). Prior Mac checkout was clean at
that revision and read-only. The preceding isolated Mac worktree and
unfinished check logs became unavailable when the execution environment
changed. Recovered all 681 blobs and the exact tree/commit from GitHub;
verified SHA, a clean isolated shallow checkout and branch name before
reconstructing the interrupted changes. No edits to the original Mac
checkout or other tasks, no main merge. Its present local branch, dirty
state and installed/native results cannot be independently observed.
Step 1 publication checkpoint: this commit, a direct child of the baseline.
Before publication, the isolated checkout contained only the eight reviewed
Step 1 paths; verified its diff byte-for-byte against the delivered patch
before updating this ledger. Product/test/development source remains exactly
as reviewed and tested; only this publication record changed. Publish via
conditional non-forced ref update and verify the remote commit/tree. Record
the resulting SHA at the next ledger update (a commit cannot contain its
own SHA).

Standing decisions: one shared Core catalogue and store path for UI/CLI/MCP;
PM/Yjs/editor sessions own body/title/history; WindowWorkspace and navigation
own views/pending mutations/close protection. One folder lifecycle Active →
Trash → Restore or permanent purge. Trash view remains deferred. User places
note-folder work in Note milestone; do not call graphically restoring/purging
or installed/native verification complete. Preserve earlier accepted scope.

Phase: slice 1 implemented, source-reviewed and scoped automated checks
completed in the isolated worktree; publication authorised. User local
checkout review and explicit acceptance remain pending.
The earlier Mac investigation and eight-test result retain their scope.
The previous Mac isolated adapter test passed once; its source and logs
were not available on recovery. Reconstructed and strengthened it against
the exact published source and freshly installed locked dependencies
(`npm ci --ignore-scripts --no-audit --no-fund`, 166 packages).
No native Mac observation, app restart or user-profile mutation.

Verification of the uncommitted Step 1 implementation before the
publication-only ledger change (Linux x64; matching Node v24.22.1
obtained separately from the npm node-linux-x64 package, not the pinned
macOS runtime archive; initial focused checks also on v24.24.0):
- `node --test packages/desktop-runtime/test/runtime.test.mjs packages/desktop-runtime/test/page-list.test.mjs`: 59 passed, 0 failed.
  Covers existing Core/SQLite, WindowWorkspace, CLI/MCP IPC and folder
  regressions, plus the new page-peer test. After strengthening that test
  to cover structured-file creation, explicit ID and read-only CLI edit,
  reran `node --test --test-name-pattern='Note page CLI' packages/desktop-runtime/test/runtime.test.mjs`:
  1 passed, 0 failed. Only the test changed between these runs.
- `node --test packages/desktop-runtime/test/cli.test.mjs`:
  17 passed, 1 failed, including successful new Note bundled-client test.
  Failure was an existing assertion that omitted the previously implemented
  favorite field of folder.update. Verified that both the unchanged
  catalogue and stale test exist at a75f1a7; corrected only the assertion
  to include favorite. `node --test --test-name-pattern='combined and independent folder edits|installed page CLI, named MCP|installed CLI help' packages/desktop-runtime/test/cli.test.mjs`:
  3 passed, 0 failed on corrected worktree. No other installed test or
  product production code changed between checks. Do not call this a
  single all-green full-suite execution.
- `node --test --test-name-pattern='selected app bundles|development owner serves|parallel app-closed launchers|68 bundled CLI/MCP acceptance' packages/desktop-runtime/test/foundation-desktop.test.mjs`:
  4 passed, 0 failed. Real bundled JavaScript/CSS/runtime, dev loopback,
  Core/UI/CLI/MCP peer read/save/conflict and context reopen in automated
  Linux tests; not a native window, signed Mac build or shipping qualification.
- `npm run typecheck`, `npm run check:boundaries` (387 shared source files),
  `git diff --check`: pass. Final whole-diff review: existing public Commander,
  editor schema and MCP SDK paths; no duplicate validation, writer, history,
  schema, native configuration, component, dependency or legacy import.
  CLI translates plain input only and does not decompose or overwrite rich
  documents implicitly. Named MCP input schemas retain all catalogue fields
  other than fixed apiVersion/method. Existing raw paths retained.
- Patch handoff: verified exact-base application in a disposable clone,
  byte-for-byte comparison of resulting diff, refusal of reapplication and
  refusal on a disposable main branch at that base. Original worktree not
  switched. Final ZIP includes only patch, apply script and usage notes.
  Full npm test suite, Mac build/manual observations and release gates not run.
- Publication review (19 December 2026): verified unchanged product/test/docs
  diff against the applied handoff; repeated typecheck and boundary check
  (387 shared sources), staged whitespace check passed. No feature changes
  or broader qualification implied by publication.

Impact and implementation:
| Boundary | Change and check |
| --- | --- |
| Core/SQLite/editor | Existing page.create/list/read/update, expectedHead and receipts, page history and resource dates unchanged. Actual Core-backed peer test covers read/write permissions, pagination, content/typed properties, stable ID retry/uncertain result, duplicates/blank title, stale head, historical read, dates and reopen. |
| Human CLI | Commander public command/options; editor schema's public pageContent/paragraph helpers for plain input; stable derived page ID on exact retry, explicit ID override, guarded structured patch only; lists head/sequence and New note display fallback. Existing REPL/raw transport retained. |
| Named MCP | Four new catalogue-derived input schemas and read-only/destructive annotations, same runMcpFrames/CoreClient path. Generic tool preserved. SDK discovery and actual bundled client check. |
| UI/host/architecture | No new screen, toast, schema, permission model or document owner. Existing WindowWorkspace create/editor.apply and the owner dispatch remain authoritative; no Markdown main import or legacy implementation. |
| Durable docs | Note CLI/MCP commands and retry/patch cautions in docs/development.md; START-HERE checkpoint. |

Prior investigation — folder evidence and exact reusable owners:
- packages/core/src/contracts.ts:310-457 defines one icon union (emoji,
  allowed HTTPS image source, uploaded immutable hash/mime/bytes), folders,
  metadata, collection sorts and lifecycle commands. iconImage is only a UI
  projection, not a second persisted field. Uploaded payloads bounded20MiB;
  linked icon sources use the actual existing Unsplash host allowlist.
- ProfileSpaces in packages/core/src/profile-spaces.ts serializes admission,
  checks permissions/strict catalogue, assigns UTC time and delegates to
  ProfileSpaceStore/SqliteProfile. All clients use it; native is transport.
- sqlite-store.ts createFolder:503 commits stable UUID, Space/area/parent,
  initial revision1 and equal createdAt/updatedAt, metadata/icon and exact retry
  receipt. Parent must be active in same Space/area; normalized sibling names
  are unique (including hidden ones until purge). Creation time is immutable.
- updateFolder:538 accepts combined name/description/icon/favorite; omitted
  fields preserved, null removes description/icon; revision+1 and updatedAt
  change once per accepted metadata operation. Even submitting identical
  values directly creates a new metadata revision; the combined UI form
  avoids an unchanged patch. Do not equate this to page no-op semantics.
- moveFolder:585 preserves IDs/subtree/creation dates, validates source
  revision, same area, active destination, names and cycles. Same-Space
  reparent updates only root; cross-Space transfer updates all descendants,
  activity, collection views and uploaded-icon grants. Same location is a
  no-op; same-parent positional reorder changes view, not folder revision or
  edit time. Position uses view revision and destination Manual ordering.
- changeFolderLifecycle:671 and folder-lifecycle.ts derive inherited Trash
  without rewriting descendants. Own trashedAt persists UTC; restore clears
  only own flag, leaving independent children trashed and inherited hiding
  effective until ancestors restored. Lifecycle edits update root metadata
  revision/time; active-only writes refused. Name/favorite/order/hierarchy
  retained during Trash. No Archive command remains.
- deleteFolder:698 requires effective Trash, current revision, exact name;
  one transaction removes subtree/activity/container refs/old receipts,
  preserves replay tombstones and queues unreferenced media. Candidate hashes
  checked across all grants plus current/historical folder/Space avatars,
  saved page links and prepared media. Existing filesystem owner drains queue.
  No note/task removal because placement does not exist yet.
- Folder/NewFolderContent/WorkspaceSidebar own main-derived row and combined
  edit/create dialog; existing IconPicker/avatarInput owns upload projection,
  scoped folder.icon.read and Blob URL cleanup. Tree/Favorites share catalog
  actions. Move picker/drag submit folder.move; inline Undo submits guarded
  inverse. Trash menu and its Undo use existing WindowWorkspace resourceWrites
  retry identity and all-pending close guard. General restore/purge UI absent.
- resourceMetadata:376 projects authoritative folder/page dates;
  recordResourceOpened:409 updates independent profile activity, idempotently
  and nondecreasing, not lastEdited/content revisions. Expanding/selecting a
  sidebar folder does not call resource.opened: there is no actual folder page.
  API support does not mean a UI opening is wired.
- cli.mjs and stdio.ts expose folder operations through the same Core;
  human CLI conveniences and named MCP folder tools exist; no subprocess writer.
- Folder numeric revision is concurrency control; operation receipts preserve
  retry results, not a browsable folder-version/history/compare/pin product.

Note foundation and gaps (source-reviewed, not a proposed second architecture):
| Capability | Existing Note owner | Work/decision still needed |
| --- | --- | --- |
| Create/edit/title/body | page.create/page.update, PM/Yjs and retained EditorWorkspace | creation destination, explicit persisted placement, real sidebar rows; preserve empty title and New note placeholder, not folder name modal/unique-name rules |
| Membership/Move | no page parent/location/move contract today | extend existing Core/ports/store atomically; do not infer folder membership from page.list or copy folder row operations onto content |
| Dates | page_metadata + resource.metadata.list already store created/edited; navigation records actual page opens | reuse projections and distinguish true opens from prefetch/restore/listing; metadata-only change dates require agreed semantics |
| Icon/image/description/favorite | page canonical codec accepts content/properties/task/cover, no dedicated persistent note icon/description/favorite fields; sample PageHeaderPreview is local presentation | agree ownership and extend shared contract/codec coherently; reuse image mechanism, do not make preview state durable truth |
| Trash/restore/purge | no page lifecycle command or persisted page Trash state | note lifecycle, inherited folder status, owned tasks/reminders, open/hidden views, pending dirty work and media/history retention |
| Revision/history | notes use content head + commit sequence/retained roots and page.read(atSequence), context-owned Undo | do not replace with folder numeric revisions; full version list/compare/pin/export/restore UI/catalogue is still target, not completed folder functionality |
| Client parity | human pages list/read; generic CLI command and MCP clutter_command cover accepted page writes | add thin named conveniences/tools for new accepted operations after Core support |
| Sort/manual order | shared sort metadata covers typed resources, but collection.view.update currently only accepts true folder siblings | extend membership validation before allowing note refs, avoid unfiled-page leakage |

Note cross-Space movement cannot reuse folder.move unchanged: page roots,
heads, commits, recovery, asset_refs, editor grants and task placement are
Space-scoped. Identity/access/history/dirty retained editors/owned task/media
must stay coordinated. Extend the existing single transaction/command owners;
no second save writer, React body mirror, native policy or task copies.

Verification now (no widening prior claims):
Pinned Node24.22.1 --test --test-name-pattern='combined folder metadata|folder
moves preserve|resource dates, personal opened|folder Trash lifecycle|trashed
folder purge|folder Trash UTC|folder purge removes historical|folder Trash uses
the same actual Core' packages/desktop-runtime/test/runtime.test.mjs.
Result8 passed,0 failures/skips. Covers combined edits/rollback/reopen, cross-
Space identity/icons, folder/page dates/activity/order, independent Trash/
restore, purge/retention, UTC date restart and human CLI/named MCP over test
IPC. Installed loopback clients and native UI were not rerun; prior EPERM/
pending observations remain. User terminal evidence only proves dev Space/
folder listing; failed name-based restore is not a successful restore test.

Planning matrix before any implementation:
| Boundary | Preservation and required evidence |
| --- | --- |
| Core/SQLite | atomic create+placement, guarded reparent/transfer, exact replay/conflicts/permissions, dates/reopen |
| Editor/history | one title/body source, dirty/retained contexts, head/recovery/undo continuity through lifecycle changes |
| Tasks/media | ownership/ID, version/recovery references, independent child Trash and shared-file retention |
| UI/navigation | real sidebar/Favorites/Inbox placement, shared menu/icons, current resource targeting and peer refresh |
| CLI/MCP | same Core operations, actual named peer clients, no hidden UI-only semantic path |

Approved Note creation UX (19 December 2026), recorded in
[Stage3 UX](docs/foundation/rebuild/stage3-ux.md#note-creation-and-nested-folders--19-december-2026):
global Create → Note always Inbox regardless of selected folder; folder row +
creates a note inside that folder; Folders heading + still creates a root
folder; the folder More actions menu gains **New subfolder** using the
existing plus icon, preserving direct nested-folder creation. User clarified
the latter explicitly. Reuse same Core creation/receipt/focus paths, empty
title and shared menu/controls, explicit destination; no silent Inbox
fallback for invalid folder target. Do not enable row + Note before safe
placement and dependent folder operations exist.
Source: NotesSidebarList.jsx renderFolder.addLabel/onAddClick currently invokes
onNewFolder(row.id, trigger); heading calls onNewFolder(null, trigger).
WorkspaceSidebar.jsx supplies the dialog. Folder menu profile has no
New subfolder action now; iconRegistry.ts already contains plus. Routes and
menu changes are planned, not implemented. The existing plan and approved UX
are durable documents; this ledger carries current source/check findings.

Independent challenge / revised plan (PROPOSED, except explicit UX decisions above):
The folder is a useful peer-client and resource UX pattern, not a replacement
for PageOperations. Existing page.create/read/update and editor.apply already
have a canonical writer; the human CLI only lists/reads and named MCP methods
omit pages, although raw CLI/MCP use the same catalogue. Complete the missing
conveniences by extending existing page commands, not creating a competing
note API. Keep UI-specific selection/navigation local. The title is derived
from PM/Y content (page-fields.ts); do not add a name column or folder naming
restrictions/creation modal. Use the current page kind, head and sequence.
Version records are not folder revisions: revisions/roots already retain
content and page.read(atSequence) exists; the sequence is Space-wide and the
commit stream includes protection/preparation. Versions need actual changed
page revisions, not every receipt; P-17 inspection/comparison/pinning/export/
guarded restore remain target. Restore creates a new accepted revision and
must honor task/media/recovery/context rules, not rewind an editor.

Actual executable connection: shared CoreClient from UI (/api), human/raw CLI
(cli.mjs/stdio.ts), named/generic MCP (stdio.ts; named input schemas derived
from catalogue). host/owner.mjs parses and dispatches ProfileCommands to
ProfileSpaces, SpaceCommands to SpaceService/PageOperations. Both use existing
ports and one SQLite profile/writer. UI content editing uses editor.apply through
the same PageOperations facade as page.update; media ingress also calls
SpaceService after durable journaling. ProfileSpaces
and each SpaceService have distinct promise tails; host inSpace tracks requests
but is not an exclusive admission lock. Existing space.delete drains requests,
not a general folder/page transfer protocol. One DB transaction alone does not
prove safe coordination of async Core preparation or retained dirty editors.
This is a concrete source-level design dependency, not a reproduced race in
today's unfiled implementation. Before enabling note placement, design/reuse
an admission/transaction boundary for operations affecting both owners (source
and destination, media ingress/replay, live editor grants/protection); recheck
effective lifecycle/placement and expected tokens at commit. No new writer or
runtime semantic fork.

Another correction: merely adding parentFolderId would immediately make
existing folder.move/trash/restore/delete incomplete when folders own notes.
Treat safe contained-note effects as required before shipping membership,
not optional later cleanup. Cross-Space move is not an UPDATE of page FK:
roots, revisions, heads, commits (possibly multiple affected page IDs), media
grants, protections and context IDs are Space-scoped; sequence numbers can
collide. Preserve stable page/task/version identity, references, recovery and
exact receipts across transfer, with no duplicate active page. Plan durable
retirement of purged IDs and stale receipts/journaled writes. Do not copy
folder's name confirmation blindly to empty/duplicate note titles: stable
ID, fresh guard, explicit irreversible confirmation with UX decided. Page
metadata/lifecycle revision is proposed for location/favorite/Trash state,
separate from existing expectedHead; no duplicate content version counter.
Guard operations on both relevant tokens when content can be affected. Decide
what metadata is versioned before schema design. Reuse existing avatar/media
validation and reachability; iconImage remains a derived URL, not stored state.
No-op/reorder/open do not create fictitious content edits; define last edited
for metadata/location changes consistently with approved folder semantics.
Older P-27/P-32 wording 'archive' needs alignment with later approved single
Trash policy when Note lifecycle is agreed; no second Archive API.

Delivery sequence is captured in the existing
[Stage3 implementation plan](docs/foundation/rebuild/stage3-implementation-plan.md#note-milestone--proposed-delivery-plan-19-december-2026).
In order: existing page client parity/dates; persistent Note metadata;
placement/movement including safe dependent folder operations; lifecycle;
retained versions. Placement and lifecycle have a shared release boundary.
Approved creation menu behavior is recorded in Stage3 UX. The technical plan
remains proposed; no assumption of implementation approval for all slices.

Per-slice evidence: actual Core validation, storage atomicity/rollback/replay/
reopen, read-only access, stale head/metadata/view guards; UI/CLI/MCP peer
interleaving from same owner, including raw/named/human commands; dirty
multiwindow/retained editor, failed protection and in-flight media transfer
tests, folder mixed subtree and independent Trash, version/media retention/
purge. Emitted assets/styles, typecheck, check:boundaries, final diff/legacy
owner review, actual installed peer clients plus scoped native acceptance.
During the preceding planning follow-up no new tests were executed; the
eight-test result and earlier installed loopback limitations retained their
recorded scope. Documentation-only plan publication review: new plan source links and anchors resolved, exact-base
index diff restricted to ledger, Stage3 implementation plan and Stage3 UX,
whitespace check passed. No product code or dependency delta requiring a
repeat of previous test/build/native work.

Next action: after remote Step 1 publication, user checks the original local
worktree is clean and on work/structured-ui-shell, fast-forwards from its
tracking branch (`git pull --ff-only`), reviews the same dev CLI/MCP commands
and confirms slice 1 acceptance. If the previous incremental patch was
already applied locally, reconcile that work first; do not blindly reapply
or discard it. Actual Mac/native GUI results remain pending and separate.
Do not advance to slice 2 until slice 1 is reviewed and accepted.
The four creation entry points remain approved; folder row action stays
unchanged until safe placement. No new toast text. Proposed automatic
blank-note discard behaviour is still an open UX decision, not part of
Step 1.

Previous completed toast follow-up (retain results at their recorded scope).

Current follow-up: fix long folder names in Move/Trash success toasts and push
on work/structured-ui-shell. Published lifecycle checkpoint is
beefa83beb5ed9e34d3cc324865c8ce13393bdc3; remote head confirmed matching.
Source: folderChangeToast passed plain strings even though Toast.tsx prescribes
curly quotes and the existing toast__name span. Toast.css caps the surface at
480px and the name at 16em with native nowrap/ellipsis. Use that existing
presentation contract for both folder success messages; no shared CSS override,
new width, JavaScript shortening or domain operation change.

Regression: the emitted sidebar test with a long folder name and App.css
failed on the old plain title before the fix. Extend that existing test to
assert full DOM name retained, quotes and to Trash suffix retained, shared
16em/nowrap/hidden/ellipsis styles delivered, both menu targets and Undo.
Scope is presentation only: Core/CLI/MCP/persistence and undo revision guards
are unchanged. Native pixel/geometry review is not established by DOM tests.
Phase: implemented and source-reviewed; user authorised push. On pinned
Node24.22.1, the existing long-name regression failed before the fix and passed
after. All 13 ui-components/resource-menu tests pass, 387-source boundary check
and whitespace check pass. App.css was bundled in the regression and computed
name styles were checked alongside both tree/Favorites targets and Undo.
No Core/CLI/MCP or storage changes; prior 71-test lifecycle result retains its
scope and installed/native outstanding checks remain pending.
Publication completed at 6ebfd4e0, direct child of beefa83b; pulled to the
original checkout. Native toast review remains pending. Main unchanged.

Previous lifecycle checkpoint follows (results retain their recorded scope).

Current task (user decision 19 December 2026): one folder lifecycle,
Active → Trash → Restore or Permanently delete. Retire Archive/Unarchive
from the catalogue, CLI, MCP, UI, and current schema. Keep the Trash view
deferred. Wire Move to Trash on both tree and favorite folder menus, immediate with
Undo via the same guarded folder.restore. User chose archive glyph for menu
and toast, then renamed the icon keys/assets: archive → trash, former trash bin
→ delete. The footer uses Trash too; delete/removal controls keep bin glyph. Other
resource types keep disabled menu previews until their Core placement exists.
Use persisted UTC trashedAt; restore clears the own flag and independent
child flags survive. Permanently delete remains restricted to effective Trash
and exact confirmation name. Existing unfiled notes/tasks are not folder-owned.

Git: original authorized checkout work/structured-ui-shell at
823cb31908394da6494b36ba80b3dbe02e52e4a2, clean and tracking its matching
origin ref. Original checkout is read-only in this session. User first
authorized a source-only incremental patch, then explicitly authorized
publication to the same GitHub task branch. Remote head was checked as the
same baseline before publication. Publish one commit with this ledger through
the connected GitHub API, using the expected branch head and a direct parent
of 823cb319. Git owns the resulting exact commit reference at task-branch HEAD.
The original local checkout and main are unchanged.

Evidence: historical scoped logs 2 Core lifecycle, 13 preceding migration/
folder cases and 1 real CLI/MCP lifecycle case passed; archive-date restart
passed separately on original HEAD. Independent disposable probes reproduced
a retired create publishing its purged icon before rejecting and a historical
icon retained after moving to another Space and clearing it. No live user
profile used. Original exact-HEAD typecheck/boundaries (387 sources) passed;
built peer-window check blocked by sandbox loopback listen EPERM.
Historical archive behavior is superseded by the new explicit user decision.

Implementation plan / owners:
- Core ProfileSpaces sequences admitted profile operations and checks retired
  IDs before image publication, with the existing transactional guard retained.
  No duplicate semantic or persistence path.
- SQLite schema16 converts temporary schema15 archived rows to Trash (actual
  Trash timestamp wins); remove archived_at and old reply fields; preserve
  retired operation identity. Reuse the existing derived hierarchy resolver.
- Existing SqliteProfile purge checks all grants for each candidate icon hash,
  preserves current/historical folder/Space avatar and page/prepared-media
  references, and uses the existing durable queue/filesystem owner.
- Reuse shared resource menu catalog, WindowWorkspace mutation/close guard,
  errors, peer refresh and the existing folder Undo feedback owner (renamed
  folderChangeToast). Capture accepted Trash revision and operation identity
  for restore; stale Undo cannot adopt later revisions. Trash view remains
  disabled; no new native or editor owner. Notes remain unfiled.

| Impact | Owner/check |
| --- | --- |
| Core and migration | guards/own vs inherited Trash, date/reopen, old commands rejected, schema15 migration/replay |
| Storage/media | stale replay no file recreation, cross-Space history, shared pages/avatar/prepared media, atomic purge |
| CLI/named MCP | revised discovery, guards, exact replay and actual installed peer client |
| UI | shared menu labels/disabled other actions, tree/Favorites target, retry/close/peer refresh |
| Verification | scoped tests + typecheck, boundaries, whitespace, patch exact-base/reapply/main refusal |

Phase: implemented and source-reviewed in an isolated exact source snapshot
of the authorized branch. Source-only patch delivered; the user subsequently
authorized GitHub publication. Product/test source is identical to the
verified patch; this ledger records the new delivery instruction. Final pinned Node 24.22.1 checks: 71 tests pass, zero
failures/skips, across runtime.test.mjs, page-list.test.mjs,
resource-menu.test.mjs and ui-components.test.mjs. Tests include the actual
Core/SQLite lifecycle, schema15 conversion, retired image publication and
cross-Space history fixes, shared/prepared media, Core-backed human CLI and
named MCP adapters (test IPC transport), window exact retry/close/Undo conflict,
rendered tree/Favorites menu, both renamed glyph paths and Undo feedback.
Core/runtime typechecks, 387-source architecture boundaries and whitespace
checks pass. Installed CLI/MCP discovery passed in a built package; installed
write and bundled two-window Trash tests are blocked before feature execution
by sandbox listen EPERM on 127.0.0.1, not reported as passes. No native
observations/build/restart or main regression execution claimed. The previous
scoped native drag results remain valid only at their recorded scope.

Self-review: one shared profile command catalogue/SQLite transaction, one
existing durable media queue/filesystem owner, one shared menu catalog and
window resource mutation/close path. Core command Archive, archive UI
labels, old glyph ID and archived_at runtime state retired; the old DB column
and command names appear only in one schema15 conversion and corresponding
regressions. No new dependency, page writer, context history or platform path.
Existing Move feedback shares the same extracted Undo mechanism; no duplicated
Undo executor. Exact user request includes Trash view deferred; notes/tasks
remain unfiled and are not deleted with folders.

Publication and original checkout fast-forward completed. Remaining scoped
verification: run local installed CLI/MCP and bundled
two-window Trash tests using pinned npm test, then normal matching-runtime
reopen and scoped native menu/Undo acceptance. Do not apply the older ZIP on
top of the published commit. No main merge or runtime restart is authorized
by this publication request.

Previous main drag port checkpoint follows.

Latest authorized task: apply all final drag fixes to Markdown main and push it,
with no regression execution. Clean main f035c6679 matches origin/main after
fetch. Reusing the main instructions/source review from this same baseline;
source capture and hybrid pinning are still present there. Port document-root
capture and lifecycle, ghost/source50% via existing tokens, remove FolderTree's
hybrid attribute and retire unused hybrid branch/export. Keep main CSS imports,
aliases, multi-selection, destination/ordering/domain handlers and save paths.
No Favorites, SQLite or menu-removal work is included. Extend existing drag/
capture tests for the authorized changed expectations without running tests.
No test workflow dispatch; hosted verification is still manual-only.

Main port complete and pushed normally to origin/main:
358788ac37e0e33aa417b24271603f012d4b44de
"Fix drag capture ownership and free sidebar ghost movement".
Main HEAD/origin/main match and checkout is clean. Ten scoped files include
shared hook/visuals, both50% opacity rules, FolderTree hybrid attribute removal,
existing test expectation migrations, and the existing keyboard-interaction
record. Both main CSS imports and aliases are preserved. No source-control CSS
masks were added. Self-review verified folder/collection/task/property consumers,
existing destination/domain handlers and multi-selection ownership. Source parity
with the verified Structured hook/visuals, eight-file TS/TSX syntax transformation,
token50% definition, retired-mode reference search, and staged whitespace checks
passed. No main regression tests, native runtime checks or verification workflow
were run, per explicit user instruction. Updated tests remain unexecuted there;
Structured native/browser evidence is not relabeled as main evidence. Structured
branch/HEAD and pending changes are preserved and unpushed. No remaining main
publication work for this request.

Previous Structured root-cause checkpoint follows.

Current task: correct original-row hover background during drag and controls
reappearing after release outside a valid destination. Previous fix only hid
caret/actions under the source marker; Entry hover tint remained, and capturing
on the original row can retain source hover beyond marker removal. Investigate
capturing on the stable document root using existing public pointer-capture APIs,
not new hover tracking/timers. Preserve valid-drop hover recovery, free ghost,
50% opacity, focus, cancellation and Core writes. Main read-only. Check invalid
drop source appearance before/after alongside valid drop and cancel.

Chrome reproduced the source hover background during capture; its invalid-drop
cleanup already passed there, so the reported post-release flash was not claimed
as reproduced in Chrome. Changing the existing capture owner to documentElement
clears source hover during drag while preserving native release/boundary events.
Removed the superseded source-action hide rule and TreeEntryLeading source-marker
exceptions: normal Entry/leading CSS now owns background/caret/actions again.
No hover-block flags, synthetic events, timers, blur calls or CSS background
patches. Shared unit asserts document owns capture and visual source does not.
User reiterated root-cause correction; this owner change replaces symptom masks.
Implemented and scoped verification complete without the CSS exceptions.
The capture target/listener/release owner is now documentElement; source stays
only the snapshot/opacity/inert resource. Entry/TreeEntryLeading returned to
normal hover/focus rules. No background override, source-control hide override,
hover latch, synthetic pointer event, timeout or forced blur was introduced.

Evidence against final source:
- Trusted Chrome + emitted app/Core passes transparent source background and
  hidden controls during drag/invalid release, ordinary hover after Escape,
  valid drop controls, free X/Y follow,50% opacity, reorder/reparent, More reveal,
  auto-scroll and cleanup. /tmp/clutter-neutral-capture-browser.log.
- Actual WKWebView + temporary Core profile + trusted macOS events passes invalid
  release, including every sampled animation frame across release (no hover tint,
  caret or actions), resting icon during drag, valid inside drop, same-row leading/
  trailing hover and immediate native menu/caret activation. No source CSS masks.
  /tmp/clutter-neutral-capture-native.log. To make the isolated probe acquire
  input reliably, its own window is explicitly brought forward after ready; no
  product/native settings or user data changes were needed.
-7 shared component/capture lifecycle cases pass, including document ownership,
  source not owning capture, threshold, clicks, Escape/cancel/blur/loss/unmount.
  /tmp/clutter-neutral-capture-components.log.
- Existing built-app drag/peer-window/exact retry case passes1.
  /tmp/clutter-neutral-capture-integration.log.386-source boundaries and tracked/
  new-source whitespace pass. No backend/Core/CLI/MCP changes; no full suite.
- Live development serves the matching watched JS with document-root capture;
  its native process is alive. Docs updated. Main untouched; no commit/push.

Previous native-probe failures and CSS-only fixes below are historical evidence,
not the final implementation. User can test the corrected interaction in dev.

Previous free-follow checkpoint follows.

Current task: remove sidebar-only horizontal pinning of the floating folder
preview. Existing folder drag already requests allowDragOutsideContainer=true,
but its data-drag-ghost-follow=outside-container overrides that while inside the
sidebar width. Remove that feature setting and retire the now-unused hybrid
follow attribute/branch/export; use the existing free-follow path everywhere.
Keep the original grab point, dimensions,50% opacities, source-control suppression,
pointer capture, targets/indent geometry, More/scroll, cancellation and Core writes.
Main is read-only; no backend/schema/native change or new gesture owner.
Trusted Chrome regression against the emitted app failed before the change:
the ghost remained horizontally pinned inside (/tmp/clutter-free-ghost-before.log).
Removed the folder's hybrid-mode attribute and unused export/branch/import in
the shared visuals. Existing allowDragOutsideContainer=true now controls the
free-follow path throughout the gesture. Dimensions/grab math and generic
non-free-follow sessions are preserved. No new API or state. Docs updated.
Phase: implemented and scoped verification complete. Trusted Chrome emitted-app
checks report zero horizontal error for inside/outside/return movement, retain
both50% opacities, source caret/action suppression, cancellation/ordinary hover,
post-drop destination controls, reorder/reparent, More reveal and auto-scroll.
Log: /tmp/clutter-free-ghost-after.log. Existing bundled single-folder drag/peer
window/exact-retry integration passes1 (/tmp/clutter-free-ghost-integration.log).
386-file boundaries and tracked/new-source whitespace checks pass. The running
owner serves the matching watched JS bundle without the retired hybrid mode,
and its native UI process is alive. Shared CSS/source-control/capture/Core paths
are preserved; main is untouched. Native Mac manual acceptance is not claimed.
No commit/push requested or performed. User can try free-follow in the dev app.

Previous source-controls checkpoint follows.

Current task: suppress original dragged-row caret/actions while pointer capture
retains hover after the pointer moves away. Trace: usePointerDrag captures at
threshold (required for the verified WebKit post-drop fix), dragVisuals marks the
source inert/data-drag-source, Entry and TreeEntryLeading still match its hover.
Current DragGhost CSS hides actions only in the floating clone. Fix the existing
shared drag/leading presentation owners; retain pointer capture and restore the
ordinary folder icon during drag. No new hover state or listeners, Core/storage
changes, opacity changes, or main edits. Original/ghost opacity remains50%.
Acceptance: source actions/caret hidden, icon visible while captured; ordinary
hover and destination controls work after release/cancel. Reuse emitted-browser
pointer checks; add a scoped style assertion at the failing boundary before edit.

Source regression reproduced with trusted Chrome pointer events in the actual
emitted app + disposable Core profile: while pointer is on another row, captured
source retains actions opacity1, caret1 and icon0 after transitions settle.
Before-fix log: /tmp/clutter-source-controls-chrome-before-settled.log. Shared
DragGhost CSS now hides original actions as well as clone actions; existing
TreeEntryLeading hover/focus reveal is ineligible for data-drag-source so the
resting icon remains visible. No pointer-capture or focus-owner change. A native
probe did not establish its drop target in this run (timeout before source-style
measurement); do not count it as a native pass.

Scoped verification complete: trusted emitted-app Chrome case now records source
actions hidden/caret0/icon1 during drag, ordinary actions/caret restored after
Escape and hover, and destination caret/actions1 after drop without leaving.
Ghost/source remain50%; cancellation, reorder, reparent, More reveal and edge
scroll cases still pass. Log: /tmp/clutter-source-controls-after.log. Shared
component/interaction suite7 passes (/tmp/clutter-source-controls-components.log),
386-file boundaries and whitespace pass. Served CSS200 contains both source
suppression rules, so the running dev app has the change. Main and Core/native
pointer lifecycle remain unchanged; no commit/push. Native Mac acceptance is
pending because the isolated native probe did not establish its drag target;
Chrome evidence is not reported as native evidence. Development docs updated.

Previous opacity/Favorites checkpoints follow.

Latest UI adjustment: user now requests floating ghost50% as well as the
original sidebar source row50%. Shared DragGhost.css uses --opacity-medium for
both .drag-snapshot and [data-drag-source='true']. Other sidebar rows and drop
highlight fill remain unchanged. This supersedes the floating30%/source50% trial.
Main is read-only. CSS-only adjustment; source/served-style and whitespace checks,
no regression tests. Served CSS200 confirms both50%; whitespace check passes.

Previous folder Favorites checkpoint follows.

Current task: implement persisted folder Favorites using main's existing flat
shortcut pattern; notes remain future work. Inspected main FavoriteList/Folder,
Structured Folder/NotesSidebarList/WorkspaceSidebar, Core folder.update, guarded
SQL folder edits/receipts, client refresh and resourceWrites/close protection.
Main is read-only. Preserve all pending drag and menu-removal changes.

Decision: extend existing folder metadata with favorite (default false), the
existing folder.update patch/expectedRevision/operationId, and SQLite folders
with a checked boolean column (schema14 additive migration). Reuse updateFolder;
no second favorites list/state/write path, command, table or service. CLI adds
folders favorite/unfavorite conveniences over folder.update; named MCP uses
clutter_folder_update patch.favorite. Existing folder edit revision/last-edited
semantics apply. Identity-based flag follows same/cross-Space moves and is deleted
with its folder/Space. A parent does not favorite its children.

UI: existing catalog Add/Remove from favorites; derive shortcuts from saved
folders in this Space, including nested folders. Reuse Folder, Entry, tree-leading
hasCaret=false, icon loader, existing menu profiles and roving navigation; shortcut
and tree have distinct menu keys but identical resource handlers. Keep the folder
in its original tree. Favorites alphabetical by existing Core sort; no drag,
manual favorite ordering or note favorites in this slice. Existing section
collapse persistence stays window-local. Async menu action uses retained exact
retry/close protection and existing error Toast, no success toast or loader.

| Impact | Existing owner extension | Required evidence |
| --- | --- | --- |
| Contract/persistence | folder.update, FolderPatch, folders row/schema14 | default/migration, set/clear, revision/scope/idempotency, reopen, moves/deletion |
| UI/navigation | Folder/NotesSidebarList/WorkspaceSidebar + WindowWorkspace | same menu/icons, one flat shortcut, correct remove target, peer-window refresh, conflict/retry/close |
| CLI/MCP | existing parser and clutter_folder_update | named commands/tool schema, shared result, exact replay and denied writes |
| Delivery | existing matching-runtime guard and profile | preserve DB identity/content; current UI/owner use matching schema |

Phase: implemented and scoped verification complete; running dev app is ready.
Final self-review confirms one shared folder.update/FolderPatch/write transaction
and receipt owner for UI/CLI/MCP, one stored favorite flag, and one Folder row/
menu/icon implementation reused for both placements. No new state store,
service, command catalogue method, named MCP tool, native endpoint, dependency,
CSS override or content write path. Existing drag/pending-write protections and
all previous authorized changes are retained. Notes favorites are deferred.

Final checks:13 runtime/migration/edit/move cases,3 built-app integration cases
and1 real installed CLI/named MCP case pass (17 scoped cases). The CLI case also
checks human Favorite column/Yes output. Typecheck,386-source boundaries and
whitespace checks pass. No full suite or main regressions were run. User native
interaction/visual acceptance remains pending; no unrun checks are reported as
passes. Documentation/checkpoint/UX records and this ledger are updated. No
commit or push was requested/performed. Next: user can test Add/Remove from
favorites in the running app, then continue the remaining folder workflows.

The development app was closed through its normal save guard, rebuilt with the
matching Core/runtime/schema14 and relaunched on its existing profile. Source
runtime input hashes match; HTTP app.js matches the watched bundle and contains
setFolderFavorite; native process is alive. Build/signature verification passes
(/tmp/clutter-favorites-native.log). Profile comparison confirms the same path,
three Space records, five folder IDs/names/parents/icons/created dates and one
page ID. A strict post-launch comparison found one folder revision/last-edited
change while the interactive app was running; current stored data has one
favorite. No live write was issued by these checks and no state was overwritten;
do not describe that interactive period as byte-for-byte unchanged metadata.
The isolated schema13 migration test separately verifies unchanged dates/views/
activity/receipts at upgrade. Temporary private comparison was removed.
No native click/visual acceptance is claimed for Favorites; behavior is verified
through the real emitted app/Core integration, and the native build is running.
Main remains untouched. No commit/push requested or performed.
 Core folder.update
now accepts favorite, checked against its acknowledged reply. SQLite schema14
adds the default-false column and uses named columns for folder inserts. Legacy
receipts remain readable without favorite; no fingerprint rewrite. Existing
schema11/12 downgrade fixtures now remove the new column when simulating their
old schemas. UI derives favorites, shares Folder rendering/handlers, uses flat
leading and scoped menu keys. CLI exposes favorite/unfavorite and lists Yes/No.
No new Core method or named MCP tool was introduced.

Evidence:13 focused runtime/migration/folder-edit/move tests pass, installed CLI
and named MCP favorite integration passes1, built-app Favorites/create-edit/drag
integration passes3 (including three-window Space transfer, lost-reply Retry and
close-guard exact replay). Typecheck and386-source boundaries pass. The first
migration assertion compared differing object prototypes; corrected it to stable
full-value comparison, preserving every data-field assertion. Logs:
/tmp/clutter-favorites-runtime-final.log; /tmp/clutter-favorites-cli.log;
/tmp/clutter-favorites-ui-final.log. Main remains clean and untouched.
Run scoped Structured checks and feature integration tests;
prior instruction skipping regressions applied to the main port, which remains
untouched. No broad repeated suite unless failures or shared risks justify it.

Previous catalog removal checkpoint follows.

Current task: remove Reveal in Finder from the Structured shared menu catalog
and every resource profile. Source trace found the unused definition, membership
in note/folder/daily-note/asset profiles, and expected menu lists in two test
files; no handler, native operation or Core command exists to retire. Extend the
existing catalog owner only. Preserve Copy path and every other action/group;
location dividers now begin with Copy path. Main is outside this request.
Impact: resource-actions definitions/profiles and existing menu expectations;
Core/storage/CLI/MCP, shared components and CSS remain unchanged. Preserve all
pending drag work. Review source and menu membership, syntax and boundaries;
do not run regression suites. Phase: implemented and source-reviewed.
Removed the definition and all four profile memberships; updated existing menu
expectations, including the location divider moving to Copy path. Project-wide
search in packages/apps/docs finds no remaining Finder action references.
Catalog/profile syntax checks, whitespace review and386-file boundary check pass.
No regression tests were run; adjusted expectations remain unexecuted. No Core,
CLI/MCP, native handler, component or CSS change was needed. Main remains clean
and unchanged since f035c6679; no commit/push was requested for this removal.

Previous hover/main-port checkpoint follows.

Investigate and fix hover affordances staying hidden on the destination folder
after a drop while the pointer remains over that row. Caret/actions must respond
without requiring an exit/re-entry. Preserve approved single-item dragging,
keyboard/menu focus behavior, cancellation, click suppression and Core writes.
No animation or multi-select changes. User now authorizes applying the identical
shared-hook correction to Markdown main and pushing main, with no regression
tests run there. Structured branch work must remain intact and unpushed.

Git: work/structured-ui-shell at1d9f878b with the previous authorized drag/drop
implementation uncommitted. Preserve that work. Its332-test/Chrome/native-build
results below verify the preceding source, not this newly reported hover bug.
Main port authorized from clean main49ce08ead, matching origin/main after fetch.
Source review: main hook is the same pre-fix implementation plus its direct CSS
import. Preserve that import. Affected main consumers: FolderTree, PropertyList,
useTaskDragToToday and useCollectionMoveDrag. All use this owner; no consumer or
write-path duplication is needed. Main test environment lacks pointer capture;
add the API boundary double to existing Vitest setup and lifecycle assertions.
Execution of main regressions is explicitly prohibited by the user. Existing
manual-only GitHub workflow will not dispatch tests on push.

Phase: implemented and scoped verification complete; ready for user testing.

Main port checkpoint (subsequent user request): applied the identical shared-hook
fix to main, preserving its pointerDrag.css import. Updated existing Vitest setup
with the missing pointer-capture boundary API and extended existing lifecycle
assertions (threshold, release/Escape, lost capture, cancel/blur and unmount).
Self-reviewed main's four affected drag consumers; no per-feature hover or
content mutation changes. Permanent scoped evidence is in main's existing
keyboard-interaction design-system document. Source parity, esbuild syntax
transformation of the three changed TS/TSX files, and staged whitespace checks
passed. No regression tests, native checks or verification workflow were run
on main, as explicitly requested; updated tests remain unexecuted there.
Main commit f035c66793e8b7d5c01f0fc85d15789b01ab77c5
("Fix post-drop hover through shared pointer capture") was pushed normally to
origin/main from49ce08ead. Main checkout is clean; HEAD and origin/main match.
Structured branch/HEAD and pending changes are preserved; it was not pushed.

Native pointer capture begins at the existing4px threshold and releases on drop,
Escape, cancel, unexpected loss, blur and unmount. CSS hover/focus remains the
single owner of Entry/TreeEntryLeading affordances. No forceHover fallback,
synthetic hover events, animation or backend change was added.

| Impact | Owner | Required check |
| --- | --- | --- |
| Drop completion | usePointerDrag + dragVisuals lifecycle | pointer released, no ghost/source inert leak, accidental click still suppressed |
| Hover after DOM update | existing Entry/TreeEntryLeading/Folder rows | same-row leading/trailing hover resumes without leaving |
| Focus | shared native focus/navigation | mouse focus stays distinct from keyboard/menu affordances |
| Backend | unchanged move/resourceWrites/Core | no extra move, order, activity or saved-state mutation to recover hover |

Native reproduction established in a separate public WKWebView, real emitted
app + temporary Core profile, using trusted macOS mouse events. Before drop,
destination actions/caret reveal normally. After inside drop, native mousemove
reaches the destination/leading/trailing children but computed caret/actions stay
0; leaving and re-entering restores1. Reproduced with source both above and below
destination, so a destination shifting vertically is not required. No live user
data is mutated. Logs: /tmp/clutter-drop-hover-native-2.log and
/tmp/clutter-drop-hover-native-below.log. Chrome same-row checks pass
(/tmp/clutter-drop-hover-chrome.log), so Chrome alone cannot verify this fix.
A diagnostic hidden-ghost run still fails, ruling out visible ghost interception
(/tmp/clutter-drop-hover-native-no-ghost.log). Native flags are restored normally.
Safari WebDriver is unavailable because remote automation is disabled; no Safari
setting was changed. Existing macOS event-posting access permits the isolated
WKWebView check without enabling permissions. Temporary probes are Git-ignored.

Further isolation: suppressing source inert, hiding the ghost, disabling selection
lock or allowing the click default did not restore hover; removing a sibling
without dragging did not break hover. A diagnostic native pointer capture run
restored hover, then the actual source change passed the same WebKit case.
Use the supported Element setPointerCapture/hasPointerCapture/releasePointerCapture
APIs (Safari17 build target); React exposes the native pointer event/element.
Reviewed public API/spec behavior:
https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture
https://www.w3.org/TR/pointerevents/#implicit-release-of-pointer-capture
The browser supplies capture and boundary events; application integration only
owns acquisition/cleanup. No alternate gesture or hover implementation.

Verification so far: shared component suite7 passed including capture threshold,
plain/nested clicks, suppressed release click, drop, Escape-before-pointerup,
pointercancel, blur, unexpected lost capture and unmount cleanup. The first
new fixture dispatched release click after awaiting a timer; corrected it to
native synchronous click timing and reran all7 green. Existing emitted-app
folder drag/peer-window/retained-retry case passes1. Typecheck and386-file boundary
check pass. Native source-above-destination real move now reveals caret/actions
with same-row movement and a trusted caret click expands the moved child.
Logs: /tmp/clutter-hover-components.log; /tmp/clutter-hover-integration.log;
/tmp/clutter-drop-hover-native-fixed-above.log. Main was read-only during that check; see subsequent authorized main port above.

Final verification:
- Native WKWebView + emitted app + real temporary Core profile: source both above
  and below destination passes same-row centre/leading/trailing hover (caret and
  actions opacity1, no inert/ghost leak). Trusted clicks immediately open the
  destination More actions menu and expand its caret after drop. Logs:
  /tmp/clutter-drop-hover-native-fixed-above.log;
  /tmp/clutter-drop-hover-native-fixed-below-controls.log;
  /tmp/clutter-drop-hover-native-final-controls.log.
- Chrome trusted gestures pass existing ghost/source opacity, suppression,
  cancellation, reorder, inside move, move-out, More reveal and edge scroll,
  plus post-drop leading/trailing hover. /tmp/clutter-hover-chrome-fixed.log.
-7 component tests and1 built-app integration case pass; typecheck and386-file
  boundaries pass. Whitespace checks include the untracked shared pointer hook.
- The live development owner serves200 for app.js; bytes match the watched
  bundle containing capture acquisition/release/lost-capture handling, and the
  current UI process is alive. The existing guarded watcher delivered the change.
  No live user database test writes or profile rebuild were needed.
- Main was clean/read-only at that checkpoint, before the port above. Existing drag/Core/CLI/MCP implementation is
  preserved; this fix changes only shared pointer presentation lifecycle, its
  focused tests and docs/ledger. No new command, state owner, package or native
  dependency; pointer/focus styling stays in existing CSS. No main tests ran.

Previous332-test full run predates this hover fix; it was not repeated. Current
claims are the scoped native/browser and8 automated checks above. User acceptance
of the running app remains outstanding. No commit/push is requested or performed.
Next: user can test the delivered drop/leading/trailing interaction; continue
approved folder work after feedback.

Approved integration: extend existing folder.move with optional position
(anchorFolderId, before/after, expectedViewRevision). Same-parent placement only
changes the view; cross-parent placement changes hierarchy+destination Manual
order in the same existing SQLite transaction/receipt. Main's UI uses separate
writes; adapt mechanism to our existing revision/retry/close guarantees. Core
resource-sort owns the pure order transform; runtime materializes current siblings
and commits through the existing profile port. No new database/schema owner.
Plain Move remains compatible. Successful moves prune old sibling position.
UI and CLI/MCP all submit this catalogue operation, not independent placement.

| Impact | Owner / extension | Verification |
| --- | --- | --- |
| Drag mechanics/visuals | main usePointerDrag, DragGhost/feedback/CSS, shared scroll helpers | threshold, controls, source opacity, cancellation, click suppression |
| Folder target UI | existing NotesSidebarList + adapted main single-folder target/tracking | inside/edges/subtree/outdent, More500ms, edge scroll, no multi-selection |
| Atomic placement | folder.move optional position, Core pure ordering, existing SQLite transaction | any sort→Manual, move+order rollback, stale revisions/anchors, exact replay |
| Peers/lifecycle | existing WindowWorkspace resourceWrites and close guard | retained retry, no lost drop, other-window refresh, CLI/named MCP |
| Packaging | App.css/shared UI + matching native runtime rebuild | boundary/type/full checks, real browser gestures, same profile retained |

### Implementation and verification checkpoint

- Extended folder.move's existing catalogue/port/receipt with optional position;
  CLI --before/--after plus --view-revision and named MCP expose it. No schema
  version/table change. Core placeResource computes the currently displayed
  sibling sequence; shared folderMoveError supplies UI eligibility and storage
  validation. Runtime rechecks the anchor/view/folder revisions and atomically
  updates hierarchy, destination Manual/order and old-parent order cleanup.
- Same-parent placement preserves folder revision/edited date. Cross-Space
  positioning transfers subtree metadata/views through the existing move. Exact
  receipts are checked before current-state validation; replay survives scope
  changes/restart. Plain Move inputs retain their historical receipt fingerprint.
- Ported main pointer/selection-lock, frame/auto-scroll helpers, DragGhost/
  dragVisuals, DropFeedback and their CSS. Existing scrollViewportBounds was
  extended with main's clipping helpers rather than copied into a second owner.
  Adapted only the single-folder target/tracking path onto NotesSidebarList.
  Target updates rerender the feedback host, not the folder tree every frame.
  Temporary More reveal stays outside persisted window state. No multi-select
  engine/marquee/grouped payload is wired. Retired unused entry--drag-source
  opacity0 styling so shared data-drag-source owns original-row presentation.
- WindowWorkspace extends its existing Move/resourceWrites path for drops,
  retaining an uncertain admitted request and exact Retry/close replay. Failure
  feedback uses the existing Toast actions API/arrow-down-right glyph; no new
  success toast or loader. Controls and caret behavior retain the imported APIs.
- Initial packaging check exposed its unanchored host/ regex matching drag-ghost/.
  Fixed the actual directory-segment boundary and added positive/negative browser
  graph assertions. Backend host paths still fail closed; no check is disabled.
- Focused storage/CLI/MCP cases pass: rollback after a genuine SQLite trigger
  failure, stale views/anchors, read-only refusal, same-parent dates/revisions,
  cross-parent/cross-Space placement and exact replay. Rollback fixture follows
  existing close/inject/reopen pattern because the live profile holds its lock.
  Logs: /tmp/clutter-drag-storage.log; /tmp/clutter-drag-focused-final.log
  (earlier failure retained); /tmp/clutter-drag-integration.log (early fixture failures).
- Emitted-app integration passes: root order, other-window refresh, inside move
  preserving destination sort, nested move-out with subtree IDs, invalid child
  list target, temporary More reveal/cancel and exact unknown-outcome Retry.
  Log: /tmp/clutter-drag-ui-final.log (1 pass). A fixture initially mistook the
  valid enclosing-folder outdent boundary for an invalid descendant drop;
  corrected its target and kept explicit subtree-boundary assertions. Temporary
  diagnostic logging was removed. Early failed DOM-node assertions were costly
  to format; final assertions use booleans/scalars, not recursive DOM dumps.
- Shared component/geometry cases pass6 tests, including expanded-subtree after
  boundaries, horizontal depth and capped boundary rules
  (/tmp/clutter-drag-components-final.log). No main regression tests ran.
- Chrome headless drove trusted pointer/keyboard events against the actual packed
  application and real temporary Core/profile, not a replacement drag renderer.
  Verified70% ghost,30% source, inert source, hidden clone actions,2px line,
  cancel-without-write, Name→Manual, inside/cross-parent placement, temporary
  More reveal, edge scrolling and scroll cancellation, with zero browser errors.
  Logs: /tmp/clutter-drag-browser-final.log and /tmp/clutter-drag-browser-scroll.log.
  Temporary profiles/processes for these successful browser checks were removed.
- Final unfiltered `npm test` passes **332 tests**, zero failures/cancellations/
  skips, on pinned Node24.22.1/macOS in192.2 seconds
  (/tmp/clutter-drag-full.log). Typecheck and boundaries386 pass. Existing
  editor, Space, date/sort persistence and installed CLI/MCP cases remain green.
- Final tracked and new-file whitespace checks pass. Removed one copied CSS
  trailing blank line; current emitted CSS hash is identical before/after that
  cleanup. No semantic runtime change followed the full-suite run. Two owned
  interrupted test owners were stopped through their test-session admin endpoint;
  no user development owner was force-terminated.
- Ordinary macOS quit/save guard completed; old native PID exited. Matching
  native build/launch succeeded (/tmp/clutter-drag-native.log), same profile path
  and all3 Space IDs/dates,5 folder IDs/dates and1 page ID retained. Runtime
  source hashes include the new policy module and match; served JS/CSS hashes
  match current build. Private identity snapshot removed. No reset/forced quit
  or live-data test drag. Native WebKit gesture/paint acceptance is not inferred
  from Chrome/jsdom/build evidence. Main remains clean/read-only at49ce08ead.
- Source/completion review: same Core move port and SQLite writer, shared pure
  order/eligibility rules, existing pending resource/close owner; no UI SQL,
  second selection/history owner, copied Markdown services, platform-specific
  UI or DnD-only content command. Current implementation stays on the Structured
  branch; no main update, commit or push is requested for this task.

Completed requested single-folder drag/drop implementation. Next action: report
that the matching development app is running and ready for user interaction.
Animations and multi-select remain deferred. No commit/push or main update was
requested for this implementation; all changes remain in the authorized branch.

## Main single-item drag investigation — findings

- Source path: app/layouts/sidebar/Sidebar.tsx passes shared view preferences and
  callbacks into features/notes/sidebar/FolderTree.tsx. Its drag host uses shared
  usePointerDrag, DragGhost/dragVisuals, useDropTargetTracking/dropTargetStore,
  dropTarget/DropFeedback and executeDrop. Single-item payloads have no items
  array; sidebarDragGroup returns that same payload when there is no selection.
- Start: primary-button row press, drag threshold4px (Euclidean distance). Folder
  caret is an allowed grab surface; ordinary nested controls and editing rows
  cannot start it. Plain click/keyboard activation remain unchanged. Real drags
  suppress the release click. Escape, pointer cancel, window blur and unmount
  clear visuals/listeners; cancellation does not commit a drop.
- Visual owner: shared snapshot ghost keeps the source's layout position; overlay
  and feedback do not intercept pointers. DragGhost.css uses70% snapshot opacity,
  tertiary fill, large shadow and radius-lg (10px). Shared data-drag-source CSS
  dims the original using opacity-low (30%) and disables pointer interaction;
  dragVisuals also adds inert. Clone actions/borders/focus rings are stripped.
  Source rows still carry the older entry--drag-source opacity0 rule. The existing
  built artifact (18 December, not a fresh qualification of current HEAD) puts
  data-drag-source after that equal-specificity class, so its30% rule wins there.
  Reuse the actual shared visual owner/CSS; verify the current bundle/native
  cascade during implementation rather than importing competing old styling.
- Feedback CSS: a2px accent insertion line, or a1.5px accent outline/tinted
  rounded target row for inside. Layers are fixed, pointer-events none, feedback
  just below the ghost. Body cursor becomes grabbing; the shared selection lock
  applies only during an actual drag and restores prior styles afterward.
  Within the sidebar's column the single ghost stays horizontally aligned and
  tracks pointer Y; outside it follows both axes with its original grip. There
  is no ghost movement/drop animation, and sibling order is not preview-shuffled.
  End/cancel removes the overlay/indicator and restores source interaction.
- Targets: folder top/bottom25% means insertion; center50% means inside only when
  the move is eligible. Without an inside target the row halves mean before/after.
  Inside the current parent is a no-op. Self/descendant and invalid destinations
  are filtered, and move eligibility is rechecked on release. No-op adjacent
  positions and the boundary after a capped list's last visible item are omitted.
- An expanded folder's after-position follows its entire visible subtree, not
  its header. At shared subtree endings, horizontal pointer position chooses
  the nesting depth. Blank space below the tree resolves to the end of the top
  level, using the same insertion rules. Release uses the last shown target.
- **Correction to prior unaccepted proposal:** single-item positional drops work
  under any sort, not Manual only. Source: dropTarget.canJoin explicitly bypasses
  the Manual restriction for single payloads; sidebarOrderActions.placeSiblingInLevel
  starts from currently displayed order and stores Manual+order together.
  ADR055 explicitly amends the old Manual-only rule. FolderTree.reorder tests
  cover Name/date-to-Manual, destination-only switching and plain inside moves.
  Some older test comments still say Manual only; actual code, newer assertions
  and the accepted amendment agree on any-sort positional drops.
- Plain inside-folder movement leaves destination sort unchanged. Same-parent
  reordering only writes presentation order. Cross-parent positional drop runs
  existing Move first and places only after success; failed move writes no order.
  Successful moves forget old-parent saved positions. Main keeps that view state
  in its CollectionViewConfigStore, independent of Markdown content/Gate writes.
- Auto-scroll uses shared dragAutoScroll/dragFrameLoop and existing scroll owner.
  Hovering collapsed N-more for500ms temporarily reveals hidden rows for the
  current drag; clear on completion/cancel and preserve prior user expansion.
  No collapsed-folder hover-open path was found in FolderTree/tracking; folder
  opening is still the caret behavior. Do not add hover-opening as assumed parity.
- Scope exclusions: do not wire ItemSelection/marquee, checkbox/modifier multi-
  selection, grouped payloads/execution or count badges. Main also supports notes,
  assets, reserved destinations and Collection Views; these depend on capabilities
  deferred in Structured and must not be enabled as inactive targets.

## Prior investigation recommendation — now implemented above

Reuse actual shared pointer/selection-lock mechanics and CSS, DragGhost/
dragVisuals and DropFeedback/CSS; adapt main's target calculation, tracking,
temporary cap reveal and scroll helpers onto existing Structured folder rows.
Keep the current Entry, caret, disclosure, single selection and feature placement.
Existing scrollViewportBounds already has its Structured owner; reuse it rather
than import a second scroll-policy implementation. Do not copy the1000-line
FolderTree's Markdown services, main CollectionViewConfigStore or selection engine.

Existing Core collection.view.update can atomically store Manual+manualOrder
with revision/receipt guards. folder.move already validates/reparents subtrees.
Current contracts do not offer a single move-with-position operation: exact
cross-parent placement spans two guarded writes. Before wiring that path, define
safe common Core coordination/atomicity and retry semantics, preserving the
window mutation/close owner and identical CLI/MCP access. This is a real wiring
gap, not a reason to create a UI-owned storage writer or claim two calls are atomic.
The approved extension is implemented and verified at the checkpoint above.

Evidence reviewed (not run): ADR055; FolderTree.drag/reorder.test.tsx;
executeDrop.test.ts; usePointerDrag tests; shared drag visual, auto-scroll and target
sources. No regression/native/browser tests run against main in this investigation.
No native drag acceptance or test pass is inferred from this source review.

Next action: report main's single-item UX and reuse/integration findings. User
asked to investigate and report; do not start implementation. Main was read-only during that check; see subsequent authorized main port above.

## Sidebar focus correction — approved scope and checks

- Existing owners: Entry.css controls shared action reveal; inputModality.ts
  tracks document input mode. Existing row navigation, native focus, sequential
  Tab helpers and menu forceHover remain the owners of those interactions.
- Main was checked read-only: both broad rules exist there. Intentional Structured
  correction replaces unrestricted :focus-within action reveal with visible
  keyboard focus/scoped keyboard-mode focus. Keep resting sequential action
  eligibility and the zero-width slot; do not blur rows or install new listeners.
- Ignore modifier-only keydown for mode changes while still clearing pending Tab
  provenance. Real Tab/Shift+Tab, arrows, text and shortcut key events retain the
  existing path. No shortcut is consumed or disabled.
- Browser-provided :focus-visible/:has are already used by tree-leading CSS;
  reuse those and the existing document modality fallback for WebKit focus.
  No new library, focus tracker, interaction replacement or native API needed.
- Planned verification: emitted modifier regression (first against old behavior),
  existing UI interaction cases and real Chrome pointer/keyboard CSS checks;
  typecheck/boundaries/whitespace; watched development delivery. Native WebKit
  gestures/paint are not inferred from jsdom or Chrome. UI-only change leaves
  Core/SQLite/CLI/MCP/document history untouched; prior327-test baseline remains
  applicable only to its earlier source. Tests/build verification still pending.

| Impact | Owner | Required preservation / check |
| --- | --- | --- |
| Pointer leave | Entry CSS | focused selected row hides actions outside hover |
| Keyboard entry | Entry + existing row navigation | Tab/Shift+Tab, arrows and nested actions stay visible/reachable |
| Modifier keys | shared input modality | modifier-only preserves mode and DOM focus; no preventDefault |
| Open menu | existing forceHover | actions stay visible while menu owns focus |
| Packaging | App.css + watched build | current JS/CSS served; no backend rebuild required |

- The new emitted modifier regression failed on original Meta behavior, then
  passed after the central correction. All 10 focused component/menu cases pass
  (/tmp/clutter-sidebar-focus-before.log; /tmp/clutter-sidebar-focus-components.log).
- Shared Entry scopes focus-within reveal to keyboard mode and supports nested
  focus-visible controls. Modifier-only Meta/Control/Alt/AltGraph/Shift preserve
  tracked mode/focus while clearing stale Tab provenance. Tab/Shift+Tab, arrows
  and actual shortcut keys retain their existing handling.
- Chrome headless check used the real bundled Entry, styles and input tracker,
  trusted mouse/key delivery and a disposable profile. Old CSS reproduced stuck
  actions; current CSS hides actions after exit, preserves selection/DOM focus,
  hides the ring on Command alone, reveals nested actions through Tab and reverse
  Tab, retains the keyboard ring and forceHover visibility. Log:
  /tmp/clutter-shared-focus-browser-pass.log. Chrome native Shift focus-visible
  heuristics remain browser-owned; no global focus-ring suppression is added.
  Initial harness attempts lacked theme tokens and asserted beyond the reported
  Command case; the final themed check scopes its ring assertion to Command.
- Initial full branch run passed327/328. One old keyboard-context-menu fixture
  used Shift alone as a keyboard-mode signal. Updated it to genuine Shift+F10,
  preserving keyboard menu focus/selection assertions. Final full run passes **328 tests**, zero failures/cancellations/skips,
  in174.1 seconds on pinned Node24.22.1/macOS at
  /tmp/clutter-shared-focus-full-final.log; initial failure is retained in
  /tmp/clutter-shared-focus-full.log. No production workaround or weakened menu
  expectation was added for this fixture.
- Typecheck, boundary check (376 sources) and whitespace pass. Read-only live
  checks confirm matching runtime inputs, current app.js/style.css hashes and
  a running native process following the watched UI refresh. This does not claim
  WebKit gesture/paint acceptance; browser evidence above is Chrome only.
- User authorized committing/pushing both main and our branch and expressly
  excluded regression execution on main. Main's minimal port was prepared from
  clean06007769a in an isolated testing worktree, source-reviewed, with updated
  Entry assertions and portable tracker coverage authored but not executed.
  Its temporary ledger was removed in normal commit49ce08ead, after source
  checkpoint0ece3bd2e. Main was fast-forwarded and **pushed to origin/main at
  49ce08ead**. No main regression/build/native suite was run. Permanent testing
  guide records that explicit publication limit and self-review.
- Review: both checkouts extend their existing shared owners. No new event
  listeners/state/focus owner, no forced blur, sidebar override, dependency or
  Core/SQLite/CLI/MCP/history change. Main's pre-existing context-menu modality
  behavior was retained rather than overwritten with Structured's variant.

- Authorized pending branch work is committed at `e5658b80` (folder workflows,
  main component parity, shared feedback, unfiled-note correction and this fix).
  Current full run started on the same runtime/test source; ledger/docs are not
  test inputs. Final staged review also caught an extra blank line at EOF in a
  newly tracked Folder.css; removed it in the follow-up without changing CSS
  rules. Final net diff check against99550272 includes all newly tracked files
  and passes. The emitted watched CSS hash is identical before/after this EOF
  cleanup, so the runtime/behavior tested by the full run is unchanged.
- Final source review reused the recorded reviews of earlier authorized work and
  checked this shared-owner diff, affected callers, assertions and publication
  scope. No independent reviewer is claimed. Native WebKit presentation remains
  user-observed only; the app is running with current served JS/CSS.

Publication verified: push completed from99550272 to171ae257, and the local and
origin tracking heads matched exactly with a clean worktree. Main's push from
06007769a to49ce08ead completed separately. Its isolated testing worktree was
removed normally after fast-forward/push; main contains only the shared focus
fix, associated coverage and the explicit verification-limit record.

Next action: report completion. Native WebKit visual review of pointer exit and
Command focus remains unclaimed. Inbox view/note-folder placement and sidebar
drag ordering remain future work; no new implementation is started here.

## Sidebar focus investigation

- Entry.css lines156–167 uses :focus-within to reveal actions and hide metadata.
  That selector includes focus on the row itself. Clicking leaves DOM focus on
  the folder after the pointer leaves, so its actions remain visible. Selected
  row highlighting is separate from this action-reveal rule.
- inputModality.ts lines67–69 marks every keydown as keyboard input, including
  modifier-only Meta/Command. Entry.css lines112–116 then draws an outline for
  the still-focused navigation row when the document has keyboard modality.
  The screenshot also shows the tree caret because that uses the keyboard-focus
  presentation rules. No second row selection or note-opening command is needed.
- Read-only comparison found both broad rules unchanged in Markdown main's
  Entry.css and shared/interaction/inputModality.ts. Its Entry tests explicitly
  preserve nested-focus action reachability; a correction must retain keyboard
  access and open-menu visibility rather than blur the row or remove focus rings.
- An emitted inputModality module in jsdom confirms pointer mode changes to
  keyboard on a Meta-only keydown while the same row retains focus. This verifies
  the event/state cause, not native focus-ring paint. Native observations are
  the two user-provided screenshots; no automated native gesture was performed.
- Diagnosed correction, now approved: reveal actions for hover, actual keyboard
  navigation focus or an open row menu; avoid switching to navigation styling for
  modifier-only presses. Keep normal Tab/arrow navigation and nested-action access.
- Review: presentation owners are shared Entry CSS and shared input modality;
  Core, SQLite, CLI/MCP, page history and persistent selection are not involved.
  Main was read-only during that check; see subsequent authorized main port above. Only this ledger changes during this investigation.
- Investigation complete; implementation and verification are tracked above.
  Inbox view and note-folder placement remain deferred.

## Unfiled-note placement correction

- Source finding: WorkspaceSidebar appends every note from the whole-Space
  page.list index to its root folders. No note-folder relationship exists yet.
  app.jsx supplies that index for page navigation; keep it there, remove only
  the sidebar's false membership projection and unused pages input.
- The shared collection.view.update storage adapter likewise admits any note
  as a root sibling. Restrict supplied manual references to actual folder
  siblings until genuine note placement exists. Existing retained ordering
  references are preferences, not membership, and must never create rows.
- UI, CLI and MCP retain the same Core command and SQLite transaction path;
  no new DTO/schema/table/Inbox view or parallel placement writer is needed.
- Regression scope: emitted app excludes unfiled notes at every folder level,
  preserves folder sorting/disclosure across windows/reopen, and still opens
  notes through the existing native initial-page route. Shared storage and real
  installed CLI/named MCP reject unfiled-page order references without changing
  views or note data. Adapt old assertions that relied on the misplaced rows.
- Implemented the actual-folder-only projection and sibling guard; no page or
  relationship data is deleted/rewritten. CLI help now describes supported
  folder entries. Updated existing permanent scope/usage/UX records.
- Initial targeted runs exposed test-fixture assumptions: CLI write results
  include an operationId while reads do not; Core parsed objects have null
  prototypes/normalized content; reopening must use the same window identity.
  Fixed assertions to compare before/after read snapshots and retained the real
  initial-page route/window identity. No production bypass or Inbox UI added.
- Final focused run passes 4 cases, no skips/failures: emitted welcome/switching
  and persistent sorting, storage rollback/preservation, real installed CLI and
  named MCP membership rejection plus retained note access. Log:
  /tmp/clutter-unfiled-focused-pass.log (Node24.22.1/macOS,32.7s).
- Final `npm test` passed **327 tests**, zero failures/cancellations/skips on
  pinned Node24.22.1/macOS in 182.7 seconds. Log:
  /tmp/clutter-unfiled-full.log. This verifies the current dirty worktree, not a
  new commit. Final typecheck, boundaries (376 sources) and whitespace pass.
- Matching native build/launch completed through ordinary macOS quit/save guard;
  old PID exited and new PID is alive. Same profile path and all 3 Space IDs/dates,
  5 folder IDs/dates and 1 page ID are preserved. Temporary private comparison
  file removed. No reset/forced termination or live test mutation.
- Live app.js/style.css return200 and hashes match the current emitted files;
  every recorded runtime input hash matches source. The bundle is minified, so
  artifact verification compares hashes rather than relying on function names.
  Rebuilt installed CLI help advertises folder-only manual entries. Build log:
  /tmp/clutter-unfiled-native.log. Native visual acceptance is not inferred.
- Source/completion review: removed the false root projection and obsolete
  page-sibling SQL branch; no second index/placement writer, new schema/API,
  native/CLI/MCP policy fork or editor/history change. Existing folders own
  sibling membership, Core owns operation admission, SQLite validates in the
  same transaction. Shared typed sorting remains generic for future placement.
  Main stayed read-only/clean; earlier local work is retained.
- Completed this requested logic correction. Next action: report the verified
  result; Inbox rendering and actual note-folder placement remain future work.
  No commit, push or additional workflow implementation was requested.

| Impact | Existing owner | Evidence |
| --- | --- | --- |
| Folders membership | WorkspaceSidebar actual-folder projection | emitted folder-only tree; dates/sorts/disclosure retained |
| Sibling order | Core collection.view.update → SQLite adapter | existing unfiled page rejected at root/nested levels; failed write leaves view intact |
| Note retention | existing Space page index/read/editor navigation | same page read snapshot; CLI/MCP reads; actual host initial-page route and window restoration |
| Persistence/packaging | existing profile/save guard/build | temporary-profile reopen and live same-profile rebuild/identity comparison verified |


## Previous toast/Undo checkpoint and boundary review

- Main's actual Toast.tsx/ToastProvider.tsx/CSS were inspected read-only. They
  already provide a trailing actions render slot, 8s duration with actions,
  busy/non-dismissable support, hover/focus pause and scoped dismiss. They do
  not have a leading slot; add that optional presentation slot to this owner.
  Keep its existing geometry/tokens/priority/timers. The registered `copy` SVG
  is already a clipboard drawing; arrowDownRight also exists. No new SVG needed.
- Short messages: Changed elsewhere. Try again.; Couldn’t confirm the change.
  Try again.; Finish the previous change first. Keep exact retry/conflict
  behavior and underlying error codes, not technical keys in user-facing copy.
- Undo captures the accepted result's revision and current Space plus the
  original Space/parent. The window owner submits the inverse folder.move;
  UI, CLI and MCP share that operation. The guard rejects intervening root edits,
  missing parents/Spaces or name conflicts. Do not create an overwrite/restore
  writer, stale revision refresh or global editor Undo history.
- Unknown Undo outcomes retain their exact admitted operation and offer Retry.
  Window close may replay that already admitted inverse; it never silently
  abandons it if the transient toast has expired. Scope transient toasts to
  their workspace lifetime so callbacks do not target a retired window model.

| Impact | Existing owner / change | Evidence to obtain |
| --- | --- | --- |
| Leading icon | shared Toast/provider + existing glyphs | emitted copy/move glyph precedes message; main CSS/ARIA and timers retained |
| Copy feedback | Settings SpacePage | success/failure retain clipboard result, message and alert semantics |
| Short sort copy | WindowWorkspace UI feedback | three short cases, unchanged revision/exact retry and safe close |
| Move Undo | window mutation owner + feature toast actions | inverse in same/across Spaces, subtree IDs, retry identity, peer refresh and stale refusal |
| Workspace lifetime | existing provider/close owners | retired workspace dismisses toast; admitted Undo settles through close guard |

### Toast/Undo implementation checkpoint

- Implemented optional ToastMessage/ToastInput.leading and provider forwarding;
  the existing horizontal layout gets one decorative nonshrinking leading slot.
  Settings success/failure use the registered copy clipboard drawing. Move,
  pending Undo and completion use existing arrowDownRight. No SVG/dependency,
  replacement toast manager, timer or priority override added.
- Existing Toast.actions renders its shared small ghost Undo button. Busy Undo
  uses the existing non-dismissable option; success reports Move undone.
  Uncertain outcomes offer retained Retry. Undo prepares one immutable inverse
  operation ID/revision/location in WindowWorkspace; repeated attempts/replay
  after close settling use the same ID, never a fresh reverse mutation.
- WindowWorkspace.prepareFolderMoveUndo calls the same resourceWrites/Core
  folder.move path. A flagged admitted inverse is replayed by the existing close
  guard; forward Move's unknown-outcome modal still retains its previous refusal
  behavior. Workspace-keyed ToastProvider retires transient callbacks on a Space
  switch. Editor history/Core semantics/CLI and MCP contracts are unchanged.
- The new pending-sort case exposed an existing synchronous exception escaping
  the old Promise-only feature catch. Fixed the WorkspaceSidebar async adapter
  so all three short messages reach the same toast owner; no Core policy changed.
- Extended existing emitted-app cases for clipboard leading/ARIA, move leading,
  trailing Undo, same/cross-Space inverse and subtree identity, unknown inverse
  exact retry, stale root refusal, and close replay. Existing named CLI/MCP move
  case now performs/replays the same inverse. Tests retain main's error-priority
  rule instead of overriding it for another move's action toast.
- Clipboard/settings and short-sort cases pass. The Move/real CLI/named MCP
  inverse rerun passed2 cases after correcting a null-unsafe polling helper and
  respecting the prior error toast's existing timer. No priority override was
  introduced to get a pass. Logs: /tmp/clutter-toast-undo-ui.log (initial failure
  evidence), /tmp/clutter-toast-undo-ui-followup.log, and final targeted
  /tmp/clutter-toast-undo-inverse.log (2 passes).

### Final toast/Undo verification

- Final `npm test` passed **327 tests**, zero failures/cancellations/skips, on
  pinned Node24.22.1/macOS in174.6 seconds
  (`/tmp/clutter-toast-undo-full.log`). Source includes all final code changes.
  Typecheck, boundaries (376 shared sources) and whitespace pass. Existing
  editor, navigation, metadata, Space deletion and CLI/MCP regressions remain.
- Tests verify clipboard leading on success/failure with retained alert/status
  roles, decorative icon semantics, move arrow/trailing shared Undo Button,
  same/cross-Space restoration of parent/subtree IDs and creation date, exact
  inverse replay after a lost durable response, refusal after a later root edit,
  inverse settling through close, and the three short feedback/retry paths.
- Source/completion review: optional leading and trailing actions stay in shared
  Toast; feature supplies glyph/content/callback. WindowWorkspace prepares and
  retains one inverse folder.move intent and existing resourceWrites/close guard
  owns admission/retry. Core, storage, permissions and CLI/MCP catalogue are
  unchanged; actual installed clients exercise/replay the same inverse. No
  independent restore writer, global editor history or replacement menu/timer.
- Read-only live checks: app.js/style.css return200 and include leading icons,
  Undo/completion and short messages/styles. Current runtime-input hashes match
  source; the native process started after the latest watched JS. Normal guarded
  watcher reload delivered the UI; no forced restart, profile reset or new
  backend build. Main was clean/read-only at that checkpoint, before the port above. Tests used temporary profiles;
  no live folder Undo or clipboard action was performed against user data.
- Permanent UX/usage docs updated. Native toast spacing, gesture/focus and paint
  are not inferred from DOM/build evidence. Next action: user reviews the running
  copy/move/Undo feedback, then resume the approved next sidebar drag slice.
  No user acceptance, commit or push is inferred.

## Active sorting decisions, boundaries and evidence

- Approved five keys: name, created, updated, opened, manual. Root and each
  folder have independent settings. Existing shared Entry/Menu/Sort-by panels
  remain the UI; main's menu/direction/manual-order semantics are the reference.
- User corrected an accidental answer, paused, then explicitly confirmed:
  Last opened updates only when clicking a name and opening the item as a page.
  Caret expansion, passive reads, background editor preparation, rendering and
  search must not count. Folder collection pages are not wired yet; do not fake
  opened dates from selecting/highlighting a row without opening a page.
- Source: folderSortMenu only enables Name/Manual; NotesSidebarList sorts live
  data locally and WorkspaceSidebar stores choices transiently. Folder metadata
  already owns createdAt/updatedAt. Pages lack timestamp metadata. Keep those
  existing folder fields canonical; add page date storage and separate generic
  per-profile opened activity, with nullable historical dates rather than making
  up creation times. Browsing must not mutate content revisions/edited dates.
- Manual order belongs to a container's ordered typed IDs, not to a date field.
  Persist the order and view independently of content. No drag UI yet; expose
  the same operation to CLI/MCP so the next imported drag adapter calls it.
- Main sources inspected: sidebarSort.ts, core/properties/sidebarSort.ts and
  buildFolderMenuHandlers.ts. Name defaults A–Z; dates default newest first;
  reselecting a nonmanual key reverses it. Manual reuses saved order and puts
  unlisted items after it by name, with deterministic typed-ID tie breaking.

| Impact | Existing owner / intended change | Required evidence |
| --- | --- | --- |
| Dates and opened activity | Core metadata contract, profile ports, existing SQLite owner | assigned once, edits advance, read/open separation, retries, migration/reopen/purge |
| Sort/manual settings | shared Core container view and ordering helper | each-level isolation, direction/null/ties, guarded revision, retained manual order |
| Page writes/navigation | existing PageOperations commits and WindowWorkspace publication | no body mirror, actual opening only, no background/open-read pollution |
| UI | existing NotesSidebarList/sort menu and App model subscriptions | all keys enabled, live metadata, per-level persistence/peer refresh, caret preserves activity |
| CLI/MCP | existing Commander and named-tool adapters | same metadata/view commands, real client results and read-only denial |
| Packaging | existing guarded dev rebuild | matching backend/frontend, same profile and identities, native claims scoped |

### Sorting implementation checkpoint

- Implemented schema13 page_metadata, resource_activity, collection_views and
  shared operation receipts in the existing profile owner. Folder dates retain
  their existing owner; page dates commit with actual changed heads. Unknown
  legacy page dates remain null, not migration time. Folder moves transfer
  activity and attached views in the same transaction; Space deletion purges all.
- Core resource.metadata.list/resource.opened and collection.view.list/update
  serve UI/CLI/MCP; sortResources owns direction, missing-date, deterministic tie
  and typed manual order. CLI resources list/opened, folders sorts/sort/order and
  four catalogue-derived named MCP tools are implemented. No new dependencies.
- Existing NotesSidebarList/menu use the Core order helper and live metadata;
  WindowWorkspace loads all keyset page results before sorting. Its existing
  pending-folder writer was generalized to resourceWrites rather than adding a
  second pending-mutation owner. Unknown sort reselects replay original inputs;
  close guards unresolved changes and navigation-admitted activity.
- Successful explicit user navigation publication records page opening. Passive
  reads, bootstrap restoration, caret expansion and folder row selection do not.
  Folder pages are still unwired, so their opened dates remain null until real
  page navigation or an explicit integration record. No fake folder page added.
- User asked about restart persistence of sorting and disclosure. Shared sort/
  manual settings persist per Space/area/parent. Added a validated sidebar snapshot
  in WindowWorkspace's version2 opaque window-state envelope, alongside the
  unchanged navigation snapshot. Active view, section/folder disclosure, Show
  more, selection, width and visibility use the existing checkpoint/close owner
  per window/Space. Version1 saved navigation is preserved on the next save.
- Source inspection of OverflowMenu's public panel API showed preference panels
  intentionally stay open. Kept that behavior and corrected the new test helper
  to dismiss the panel explicitly; no upstream override or custom menu handler.
- Passed targeted automated checks on pinned Node24.22.1/macOS: 3 Core/storage
  date/view/migration/sort cases, 2 installed CLI/MCP cases, 4 existing migration/
  move cases, and 3 emitted UI cases (create/edit/move plus persistent mixed item
  sorting, unknown retry, cross-window refresh, nested sorts, opened filtering,
  manual-order retention and disclosure restoration). Logs:
  /tmp/clutter-sort-core.log, /tmp/clutter-sort-cli.log,
  /tmp/clutter-sort-migration-early.log, /tmp/clutter-sort-ui-final.log.
  Typecheck, boundaries (373 sources) and whitespace pass.
- Final source review moved explicit new-window activity to the child window's
  actual initial page publication, not the sender's window-request acknowledgement.
  Restoration with an existing layout never repeats that initial activity.
- First full suite found one lifecycle diagnostic still constructing WindowNavigation
  from the complete saved payload. Added one UI-owned parseWindowState decoder,
  shared by WindowWorkspace, that read-only diagnostic and its test consumer.
  Kept navigation policy in WindowNavigation and storage opaque. The previously
  failing lifecycle check now passes; its missing-locator/security assertion was
  retained, not weakened. The final focused sorting case also verifies explicit
  child opening versus restoration (2 cases, /tmp/clutter-sort-final-lifecycle.log).
  Startup/window endpoint/new-tab/new-window checks passed in
  /tmp/clutter-sort-window-state.log (4 cases). Typecheck, boundaries (374) and
  whitespace pass. The full suite is being rerun after these changes.
### Final sorting/disclosure verification

- Final `npm test` passed **327 tests**, zero failures/cancellations/skips, on
  pinned Node24.22.1/macOS in 171.4 seconds
  (`/tmp/clutter-sort-full-final.log`). This is the final sorting/window-state
  source worktree; earlier lifecycle failure is fixed at its actual reader.
  `npm run typecheck`, `npm run check:boundaries` (374 shared sources) and
  `git diff --check` pass. New tests cover model/storage, real installed CLI/MCP,
  emitted application behavior and lifecycle integration. No dependency changed.
- Completion review: one catalogue/ProfileSpaces admission path; page metadata
  joins existing accepted-head transactions through PageOperations' timestamp;
  personal activity and per-container view persistence use the same profile
  adapter; UI/CLI/MCP call those commands. Core owns one sort helper. Reused
  Entry/Menu and preference-panel behavior, no drag gestures or duplicate
  writer/history/keyboard implementation. Generic pending mutations share
  WindowWorkspace.resourceWrites and its original close guard.
- Shared sort/manual preferences and personal opened activity are separate from
  each window's validated SidebarState. WindowStateStore remains opaque and
  WindowNavigation still owns only navigation. One parseWindowState codec is
  used by the model and read-only lifecycle diagnostics. Other windows retain
  their own disclosure. Main remains read-only/clean and prior dirty work is
  preserved. No preview state was promoted into fake live dates or records.
- Requested ordinary native Quit, verified process exit, then ran
  `npm run desktop -- --new`. No forced kill, alternate profile or database reset.
  macOS release compilation, local signing and verification succeeded at build
  `2026-12-19T06-46-12-718Z`; native app is running.
- Current runtime-input hashes match source. Live app.js returns200 and contains
  all sort/activity/view controls plus sidebar-state validation. Actual bundled
  CLI exposes all four new Core commands. Current CoreClient accepts the live
  metadata/view replies. Read-only before/after comparison confirms the same
  profile, all three Space IDs, five folder IDs, one page ID and recorded
  Space/folder creation timestamps preserved. Removed the private comparison
  record; no user content, IDs or credentials entered Git or this ledger.
- No native sort, caret, resize or disclosure gesture/paint pass is claimed from
  compilation or DOM tests. Historical page dates remain null when unrecorded.
  Folder rows currently select rather than open a page, so selecting/expanding
  them leaves lastOpenedAt null; future actual folder pages call resource.opened.
- Next action: user reviews the running five-sort/restart behavior, then import
  main's actual sidebar drag-to-reorder adapter onto collection.view.update.
  Folder archive/delete and note placement remain subsequent capabilities.
  All work stays local/uncommitted; no push or user acceptance inferred.


## Current follow-up — exclude the current parent destination

- User reports Folder A offered while moving Folder B already inside A.
  Approved correction: exclude the current parent from browse/search in the
  source Space, just as the existing top-level no-op is hidden.
- Source finding: `FolderMoveDialog.destinationItems` excludes the source and
  descendants but not parentFolderId. Shared PickerList requires every visible
  parent to exist, so merely deleting A would also strand valid sibling folders.
- Fix belongs to that existing feature projection: omit the current parent row,
  attach its remaining eligible children to their nearest displayed ancestor,
  and preserve canonical ancestor paths for search. Shared tree/keyboard/Entry
  components and Core's safe receipted no-op semantics remain unchanged.
- Boundary/acceptance: extend the existing emitted-app Move case with a nested
  current parent, a sibling destination and its child. Establish the failure,
  then verify parent absent in browse/search, siblings browseable, full actual
  search paths intact, and root movement still works. Test temporary profiles;
  preserve all prior dirty work. No commit/push or live content mutation.
- Implemented and source-reviewed in the existing feature projection. Shared
  controls, keyboard policy, Core/SQLite semantics, CLI/MCP and retry/close owners
  are unchanged. No alternative writer, legacy helper or new dependency added.
- Regression before correction failed with New destination still rendered as
  the parent and the eligible sibling unreachable without choosing/expanding it
  (`/tmp/clutter-move-current-parent-before.log`). The feature correction now
  omits it, reconnects eligible children and retains full canonical paths.
  Adjusted the new zero-results assertion to distinguish existing destination
  rows from the retained Create row, which also uses picker-list__title.
- User asks whether creation should use the dialog or create immediately.
  Recommendation preserves the existing approved flow: prefill search text in
  New folder, allow icon/description/cancel, then Create saves and immediately
  selects the resulting destination. No change requested/implemented in that
  behavior; awaiting discussion does not block this parent-filter correction.
- Final focused regression passed (1 case, 13.9 seconds, pinned Node24.22.1/
  macOS; `/tmp/clutter-move-current-parent-final.log`). It covers current-parent
  omission before/after expansion and in search, eligible sibling/descendant
  reachability, canonical paths, root move, cross-Space movement and exact retry.
  Boundaries (371 sources) and whitespace pass. Live app.js returns200 and
  contains the corrected projection; native process is running. No native
  gesture/paint pass or full-suite rerun is inferred from these scoped checks.
- Next action: user reviews the corrected Move choices and the recommendation
  to retain the creation dialog. All work remains uncommitted; no push.

## Git and publication

### Active authorized capability — live folder movement

- Baseline remains published `99550272`; all subsequent folder/UI work is
  uncommitted. The user now authorizes implementing the agreed immediate Move
  picker, including the same capability through CLI and MCP.
- Command: `folder.move` with source `spaceId`, `folderId`, `expectedRevision`,
  `operationId`, `destinationSpaceId`, and nullable destination `parentFolderId`.
  Keep IDs, names, descriptions, icons and creation dates. Preserve the source
  area; reject cycles, missing destinations, stale revisions and sibling name
  collisions. A same-location request is a receipted no-op. Exact retry returns
  the original result; changed inputs/actor cannot reuse its operation ID.
- Scope evidence: no note-folder placement exists yet. Transfer folder trees
  and icon reachability atomically; extend this transaction when note placement
  exists. Notes-to-Templates conversion and durable folder activity remain
  separate decisions/work. No claim of populated note transfer is made.

| Boundary | Existing owner / change | Acceptance evidence to add |
| --- | --- | --- |
| Contract and admission | Core catalogue, ProfileSpaces, CoreClient | shared validation, read-only denial, reply correlation |
| Atomic storage | SqliteProfile + schema12 operation receipts | subtree IDs/revisions, icon grants, collision/cycle/stale rejection, rollback/reopen/retry |
| Peer tools | Commander CLI + SDK MCP catalogue adapter | real CLI and named MCP moves, explicit destination, identical Core result |
| UI and close guard | WindowWorkspace pending folder mutations + existing picker | actual selection, cross-Space refresh, uncertain retry, safe close, ordinary creation dialog |
| Packaging | existing runtime hash/watch guard | matching build, no mixed frontend/backend or data reset; native observations scoped honestly |

- Library support: use existing Commander public option/action APIs, MCP SDK
  catalogue schemas and SQLite transaction/recursive CTE support. Keep existing
  shared Entry/tree/keyboard/overlay components; no new gesture implementation.
- Next action: implement the shared contract/store first, then peer adapters
  and live picker lifecycle, and run targeted and full regression checks.

### Live movement implementation checkpoint

- Implemented `folder.move` across catalogue/ProfileSpaces/CoreClient,
  SqliteProfile, Commander and named MCP. Uses schema12 receipts, one atomic
  recursive subtree transfer, root revision guard, unchanged IDs/creation dates,
  destination icon grants and source-scoped exact replay. No migration added.
- Replaced FolderMovePreview with feature-owned FolderMoveDialog and removed
  the fake header launcher/preview creation. The shared picker remains the UI
  owner. Creation uses the actual existing New folder overlay/Core in the chosen
  Space and immediately chooses the resulting ID through the same move handler,
  matching main's reviewed onCreateFolder → onSelect interaction. Creating and
  moving are separate commands; a move failure leaves that folder and presents
  the movement error/retry rather than repeating creation.
- WindowWorkspace now shares its folderEdits retry/close owner across edits and
  moves. Unknown outcomes keep their original inputs and offer Retry move;
  controls cannot be dismissed during admission or an unresolved move. Creation
  image preparation and requests are tracked by the existing preparing owner.
- Latest user steering supersedes Outside folders: show `Move to [Space name]`
  with existing `moveRight`; hide it when already directly in that same Space.
  Cross-Space root destinations remain available. Updated UX/development docs.
- Targeted checks passed: actual installed CLI/named MCP movement/discovery;
  two SQLite/Core subtree/replay/rollback/reopen tests; emitted UI movement with
  lost durable response, guarded close, identical retry, source/destination peer
  refresh, real destination creation, and the latest root-label/icon conditions.
  A test fixture initially attempted to inspect an exclusively locked profile;
  corrected it to close/reopen through its owner before inspection. Production
  locking was preserved. No failing production behavior was hidden.
- Typecheck and boundaries (371 sources) pass. Full `npm test` is running on
  the dirty worktree with pinned Node24.22.1/macOS, log
  `/tmp/clutter-live-move-full.log`. No native presentation pass is claimed.
- Next action: finish full regression/source review, then use ordinary guarded
  development closure/rebuild so frontend and Core match. Preserve the current
  app-managed profile; stop rather than bypass a refused save guard.

### Final live movement verification and continuation

- `npm test` passed **322 tests**, zero failures/skips, on pinned Node24.22.1
  and macOS (153.7 seconds, `/tmp/clutter-live-move-full.log`). This includes
  new Core/SQLite subtree tests and real installed CLI/named MCP movement,
  existing editor/Space/window regressions, and latest root-label/icon behavior.
- Final source comparison with Markdown main retained its creation → selection
  interaction: a real new destination immediately enters the same move handler.
  That last UI refinement and uncertain-result dismissal regression passed the
  focused emitted-app case (12.3 seconds,
  `/tmp/clutter-live-move-final-ui.log`). The full suite precedes this final
  orchestration refinement; no broader rerun is claimed for that last change.
- `npm run typecheck`, `npm run check:boundaries` (371 shared sources), and
  `git diff --check` pass. Reviewed owners: Core catalogue/ProfileSpaces is the
  shared admission path, SqliteProfile its existing transaction adapter, and
  WindowWorkspace the shared pending mutation/close owner. No second writer,
  legacy move service, alternate tree interaction or preview mutation remains.
  Main stayed clean/read-only, and earlier authorized dirty changes are retained.
- The initial development command-file quit could not close the stale watched
  session after its Core fence activated. Used the ordinary application Quit
  Apple event, verified native process exit, then `npm run desktop -- --new`.
  The existing save/quit guard remained in charge; no forced kill or data reset.
- macOS release compilation, local signing and signature verification succeeded
  at build `2026-12-19T05-55-51-731Z`. The native app is running. Every recorded
  runtime input hash matches current source. Served app.js/style.css return200
  and include folder.move, destination fields, moveRight and feature CSS; the
  old fake launcher is absent. The actual bundled CLI catalogue exposes Move.
- Read-only before/after comparison confirms the same profile, all three saved
  Space IDs, three folder IDs and one page ID preserved. Current CoreClient
  validates those real owner replies. Removed the private temporary identity
  record; no private content, IDs or credentials were added to Git/ledger.
- No native move gesture/geometry/keyboard pass is inferred from compilation or
  DOM tests. Next action: user reviews the running folder More → Move to… flow.
  Note-folder placement/transfer, persistent activity, area conversion, ordering,
  archive and folder deletion remain separate capabilities. No commit/push.

- Branch is `work/structured-ui-shell`.
- Original task baseline is `8a786051f9fd59d7bfed46e68156393f0f3d4427`.
- Previous published checkpoint was `3d8d58a784b170162352f46ed0ea520f68bdcebb`.
- Reviewed and published implementation is
  `8e308d4bb99fcf990c883e5aaf0e77f107e445b3`, containing the 91-file checkpoint.
  The normal push to `origin/work/structured-ui-shell` succeeded.
- Latest reviewed and published source also includes development contract fix
  `2f4a905eb60ebdd3a70b662fbe29beaed0e06dbc`; its normal push succeeded.
- Main at the independent Markdown checkout was read-only, clean and unchanged
  at `06007769a6b6ce950bf464fcd2807b384b9ec8a2`.
- This documentation-only follow-up records the published result and replaces
  completed task detail with links. Full prior handover detail is retained in
  the published implementation commit. No tested source changes follow it.
- Keep this ledger on the task branch. Before any approved main merge, transfer
  enduring evidence, remove the ledger in a normal commit and verify the exact
  clean candidate as required by the lifecycle. No merge permission is implied.

## Approved decisions and implementation

- One app-managed SQLite content database per local profile contains multiple
  logical Spaces, immutable media references, saved content and receipts. Cache
  is rebuildable; navigation and Space history belong to each window.
- UI, CLI and MCP share the Core catalogue and one runtime writer. Installed
  connection discovery, private credentials, read-only access and revocation
  use the same profile. Terminal context remains separate from window selection.
- Profile Core assigns canonical UTC ISO `createdAt` when creating a Space.
  Schema 10 persists it in both the Space and creation receipt. Retries, rename,
  avatar changes and reopening retain that original value. Request schemas do
  not accept client-supplied creation dates or date edits.
- Historical dates are unknown and return null. The migration never substitutes
  upgrade time for the original creation time, and extends old metadata receipts
  transactionally. Direct storage fixtures may also represent unknown dates;
  product creation uses Core's clock.
- CLI readable output includes creation time; JSON and named MCP return the
  same field. The graphical UI does not display the date.
- Settings shows the selected Space ID beneath its name, using main's Location
  row layout. The ghost copy button stays a copy icon. Main's imported Toast
  and provider show `Space ID copied to clipboard` at bottom-center only after
  clipboard success. Main CSS is preserved; React imports and central stylesheet
  registration adapt to Structured. Overlay owns the toast host's modal admission.
- Permanent deletion requires the exact current name and removes scoped data
  and unshared files. Matching windows close. If all windows showed the deleted
  Space, keep the initiating UI window, or first connected window for CLI/MCP;
  use its own MRU available Space, then first listed Space, then Welcome.

## Owners and enduring evidence

| Concern | Owner and record |
| --- | --- |
| Rules and result validation | `packages/core/src/contracts.ts`, `profile-spaces.ts`; [architecture](docs/architecture.md) |
| SQLite, migration, receipt preservation | `packages/desktop-runtime/src/sqlite-schema.ts`, `sqlite-store.ts`; [storage record](docs/foundation/rebuild/space-storage-research.md) |
| Human CLI and MCP | runtime `cli.mjs`, `stdio.ts`, official SDK adapter; [usage](docs/development.md#cli-and-mcp-space-commands), [interface record](docs/foundation/rebuild/cli-mcp-interface-research.md) |
| Window identity, MRU and deletion | existing runtime lifecycle/state owners and shared UI guards; [architecture](docs/architecture.md#window-disposition-after-space-deletion) |
| UI, styles and current capability scope | shared Settings/Toast components, App.css/base.css/Editor.css; [checkpoint](docs/foundation/START-HERE.md) |

## Verification

Space verification ran on the worktree committed as the implementation revision
above. The later development fix passed the full 307-test suite as recorded below.
This handover follow-up changes only the ledger.

- Pinned Node 24.22.1 through `tools/test.mjs` passed **306 tests**, with zero
  failures, cancellations or skips. The local-only final log is
  `clutter-created-at-verified-oi2n5yrr.log` in the system temporary directory.
- `npm run typecheck`, `npm run check:boundaries` (356 shared source files),
  unstaged/staged whitespace checks and signed macOS build verification passed.
  No existing dependency versions changed.
- Tests cover assigned dates, retries after the clock changes, immutable metadata
  through rename/avatar/reopen, rejected date inputs, legacy schema upgrades,
  and full rollback when an old metadata receipt is invalid.
- Actual CLI and named MCP processes expose identical timestamps and replay
  creation exactly. A signed-bundle smoke check independently confirmed the
  UTC timestamp, same-operation replay and cross-client result.
- The corrected welcome regression captures the actual first-run response and
  verifies its timestamp in subsequent CLI/MCP lists. Settings asserts that the
  timestamp is absent from visible text. Existing multi-window data deletion,
  UI save/protection and editor regressions remain green in the full run.
- Earlier scoped Chromium checks at 1100/640 widths verified ID typography,
  truncation, copy placement, unchanged icon and main's bottom-center toast.
  Clipboard was controlled in those browser checks. Native OS clipboard
  presentation was not observed. Prior native startup executed the real frontend
  against an isolated profile; physical multi-window deletion remains unobserved.
- Tests and bundle checks used synthetic temporary profiles. The user's existing
  profile and running app were preserved. Rebuild/restart the dev session normally
  to load a changed Core/runtime; do not stop it through an unsafe process kill.

## Remaining scope and next action

- User review of this published checkpoint, then folder workflow design and
  implementation through the same Core/CLI/MCP path. Reuse main's real UI
  components and agree new folder UX before coding that stage.
- Explicitly targeted visible-window switching commands, graphical CLI
  installation, individual integration identities/restrictions, export/restore
  and cloud sync remain future capabilities. Cross-Space moves now belong in
  the folder/content design requested by the user; implementation is pending.
- Windows installed support, release notarization, broader security/durability
  qualification and the outstanding native acceptance scopes remain open.
  See [native progress](docs/foundation/NATIVE-TEST-PROGRESS.md) and the existing
  [stage plan](docs/foundation/rebuild/stage3-implementation-plan.md).

## Completed follow-up — development contract mismatch

- User reports previously created Spaces missing. Read-only inspection of the
  running development owner returned three saved Spaces from the original
  app-managed profile. The database exists (180224 bytes); no reset was observed.
- The live backend is the 13:43 build, returning the old Space response without
  `createdAt`. The watched frontend has the new required response validator.
  CoreClient rejects those responses and a fresh WindowWorkspace keeps its
  initially empty Space list. This is frontend/backend contract skew.
- Normal development and `--new` preserve the profile. Explicit `--disposable`
  selects a separate synthetic test store. Fixed-bundle no-launch test builds
  use their own locator, independently of the user's running dev profile.
- Fix the existing esbuild watch integration to refuse frontend rebuilds when
  the bundle's recorded Core/runtime inputs changed. Use esbuild's public
  onStart build errors; do not add response compatibility fallbacks or reset data.
- Restore the live session through its existing normal save guard, then rebuild
  against the same profile. Verify existing Space/page identities remain and the
  new CoreClient accepts the list. Stop if the close guard refuses.
- Timestamp implementation and ledger were successfully pushed through
  `84eab222` before this report. This follow-up is now in progress.
- Added an esbuild onStart gate using the recorded runtime input hashes, wired
  from the existing desktop build record. The new regression failed before the
  fix (HTTP 200 served a changed contract) and now passes (HTTP 503, explicit
  rebuild instruction and no frontend restart). Normal CSS/JS watcher and
  guarded supervisor checks also pass. Tests poll for esbuild's asynchronous
  change detection and rely on its public HTTP result, not internal output-file
  retention; esbuild removes failed outputs itself.
- Captured a private temporary identity-only verification record before restart.
  The current profile has three Spaces and zero saved pages. Requested normal
  guarded closure through the existing development command and supervisor.
  The native process has not exited, so no rebuild, database migration or forced
  termination was performed. Asked the user to close it normally while the full
  regression suite runs. Do not bypass the close guard.
- User confirmed normal window closure. Verified the native process exited,
  then ran the normal `npm run desktop -- --new` entry. The signed native app
  rebuilt and is running at build `2026-12-18T14-35-32-685Z` with the new gate.
- Live verification confirms the same canonical profile and root window ID,
  all three original Space IDs, and all prior saved page IDs are preserved.
  The current CoreClient/CLI accepts the Space list with createdAt null for
  the three historical Spaces. The temporary identity record was removed.
  No data reset, alternate profile, recreated Space or forced shutdown was used.
- The full suite passed **307 tests**, zero failures/skips, on pinned Node
  24.22.1. The local log is `clutter-dev-contract-final-3r38ylt5.log` in the
  system temporary directory. Boundaries (356 source files) and whitespace
  checks passed; normal UI/CSS watching and guarded supervisor checks remain green.
  The new regression proves contract skew is refused before a frontend restart.
- The development-fence correction is source-reviewed, verified and published
  as `2f4a905e`. The working app uses the same preserved profile, and the list is
  accepted by its matching client. No implementation work remains in this fix.
  Leave it running for user review, then continue the future work listed above.

## Active discussion — folder and content storage

- Discussion baseline is published `99550272`; application source remains
  unchanged. This ledger update is uncommitted and no new push is requested.
- User requirements: cross-Space movement; future cross-Space references;
  created, edited and opened dates; define archive representation. Latest
  tentative organization: Notes folders hold subfolders and notes; Assets and
  Templates use their separate sidebar areas and management hierarchies.
  Task placement on page conversion is under discussion, not a settled folder rule.
- Source-reviewed: P-01 requires identity to survive moves; P-26/K01–K09 retain
  a task's identity and single owning location through page conversion; P-29
  copies templates on application; P-11 makes backlinks/search rebuildable.
  Current sqlite-schema.ts keys roots/heads/history/recovery by Space and page.
  space-storage-research.md already requires both-Space authorization, guarded
  revisions, retained-editor/history/media policy and transactional local moves.
  Cross-Space movement is not implemented by adding a folder ID alone.
- Endorsed model: stable globally unique resource identities with
  mutable Space ownership and folder placement; separate typed content/media
  records; lifecycle archive/trash fields; revision-guarded shared Core moves;
  user/device activity records for opened dates rather than content mutations.
  Reference resolution must check current ownership and access; a link grants
  no access. Existing Space-scoped history/access invariants must be preserved
  or explicitly revised alongside the design, not bypassed by a global lookup.
- Use separate Notes/Assets/Templates trees. Recommend a shared folder
  mechanism with a library discriminator and same-library/same-Space parent
  constraints, with distinct content ownership where required. Do not implement
  three independent folder services or silently accept this schema proposal.
- Endorsed task rule, consistent with P-26 and K03/K04: a task created in a
  note stays owned by that note after page conversion; its existing inline row
  opens the same task's full page. A standalone task stays in the Tasks inbox.
  The Tasks view lists tasks from both locations without duplicating ownership.
  Conversion does not automatically create a sibling note or move the task to
  the inbox. Explicit task relocation is a separate future operation. Note
  moves must account for owned tasks, and deletion,
  archive, access and history retain their existing policy owners.
- Date semantics, move/history/deletion policy and exact storage tables remain
  discussion items, not accepted schema. Separate task record/body storage from
  the fact that its owning placement may be inside a note.
- Evidence: reviewed current schema, Core ports/contracts, product contracts,
  task conversion UX and storage research. SQLite official foreign-key and
  transaction references checked for integrity/atomicity mechanisms. No code
  changes, tests, migrations or database mutations performed in this discussion.
- Comparative research supporting the endorsed model:
  [Amplenote Tasks](https://assets.amplenote.com/help/tasks_view_mode) shows note
  tasks in an aggregate view, and [ClickUp](https://help.clickup.com/hc/en-us/articles/10552031987735-Intro-to-tasks)
  separates a home location from other task appearances. Keep one owner per
  task and use the existing `pageEnabled` distinction for opening as a page.
  [Drive folders](https://developers.google.com/workspace/drive/api/guides/folder)
  and [shortcuts](https://support.google.com/drive/answer/9700156) support the
  distinction between containment, referencing and access. Store stable target
  IDs and authorize resolution before showing target labels or previews.
  [Obsidian attachments](https://obsidian.md/help/attachments) distinguish
  imported files from embeds. In Clutter, distinguish the movable library
  asset record, a note's use of it, and the immutable bytes held by the existing
  media store, with historical/reference retention. [Notion templates](https://www.notion.com/help/database-templates)
  provide reusable content and properties for new pages, consistent with P-29.
  [Drive file metadata](https://developers.google.com/workspace/drive/api/reference/rest/v3/files)
  separates modification time, personal view time and trash state.
- Proposed first slice: Notes folder create/list/rename/move, with one folder
  mechanism scoped by Space and area and reusable by Assets/Templates. Use
  stable IDs from the start. Cross-Space moves are a planned part of the slice,
  with stable identity, same-area parent validation, subtree cycle protection,
  both-Space authorization, and explicit transfer of owned tasks and required
  media reachability. Define the treatment of history, permission changes and
  unsettled editor writes before enabling transfers of populated folders.
- Approved naming behavior: permanent IDs identify items across
  Spaces, renames and moves. Folder names are unique among siblings within the
  same Space and area, with case-insensitive matching and trimmed input. The
  same folder name can be reused under other parents or in other areas/Spaces.
  Note titles and task names can repeat. A folder move with a destination name
  conflict leaves the source intact and asks for a different name or location.
  Names are a convenience for commands only when they resolve to one target.
- Daily Notes were omitted from the initial proposal. User explicitly added them
  to the planning scope. Proposed: reuse the note document and revision path,
  give a Daily Note its own stable page ID and stored calendar day, and expose a
  calendar/list separate from Notes folders. One active Daily Note per Space and
  calendar day, enforced on creation and restore. Store the day separately from
  UTC creation/edit/open times, and resolve Today to an explicit day before Core
  mutation. Recommend preserving main's date identity through archive, transient
  empty drafts with its Today exception, and a clear conflict when another active
  note occupies the day. Main's ADR-042 and ADR-059 are UX references; they do not
  dictate path-based storage or destructive conflict resolution in Structured.
- Proposed shared version history for notes, Daily Notes, templates and tasks:
  use existing roots/revisions and preserve the same ID. Store revision timestamp
  and actor, present grouped checkpoints, retain historical media, and support
  inspect/compare/pin/export plus guarded restore as a new revision (P-17/P-18).
  Keep Undo, activity, placement, archive/trash and recovery distinct from a
  content restore. Restore a Daily Note's contents without changing its day.
  Restore a template without changing prior notes created from it. A task's
  page conversion continues the same history. Record task field changes, but
  recommend an explicit choice before restoring live completion/scheduling fields.
  When restoring note content, reconcile owned task placements through Core
  without silently reverting independent task data or re-sending old reminders.
- Source-reviewed: existing `roots`/`revisions` and `page.read` at a known sequence
  are groundwork. `task.update.restoreFrom` is a guarded conversion reversal,
  not a general restore operation. The existing Daily Notes sidebar is a
  presentation surface. Full list/compare/pin/export/restore workflows, Daily
  Note date lookup and retention policy are design/implementation work. No app
  code, migration or data changed in this discussion.
- The user moved the active scope to Folder planning. Daily Note date conflicts
  and historical access on cross-Space transfer remain open for their respective
  slices; neither is a prerequisite for root/subfolder creation and listing.

## Folder rollout plan

- Source-reviewed entry points: Structured's `WorkspaceSidebar.jsx` renders a
  flat `page.list` for live Notes and uses `NotesSidebarList.jsx` with sample
  folders in the preview. The shared menu catalogue already has a New folder
  action and folder profile. There are no live Core folder commands yet.
- Main's `NewFolderDialog.tsx`, `NewFolderContent.tsx` and associated CSS are
  the create/rename UI reference. `Sidebar.test.tsx` verifies the root creation
  entry, optional icon/description, Escape cancellation, and opening the folder
  collection on success. `Folder.tsx`, `FolderLeading` and `FolderTree.tsx` own
  row presentation and tree interactions in main. Keep Structured's shared
  components and navigation ownership when adapting them. Main's path-based
  persistence and filename validation are not the Structured model.
- First delivery: create and list real Notes folders at the Space root and
  under an existing folder. Use one folder table with stable ID, Space and area,
  nullable parent, normalized sibling-name key, display name, dates/revision,
  and the metadata needed by the real dialog. Validate same-Space/same-area
  parents, root and nested sibling uniqueness, exact retry, and empty folder
  visibility. Expose the same Core create/list path to desktop, CLI and MCP.
  Wire the existing menu into the imported dialog and real tree. Retain existing
  root notes and per-window disclosure state. Check persistence across restart
  and visibility across windows, plus keyboard/focus and collision behavior.
- Follow with note placement and folder collection actions; rename and same-
  Space moves with cycle/stale-revision checks; transactional cross-Space moves;
  then archive, trash/restore and ordering interactions. Decide historical
  access and retained-editor behavior before transferring populated folders.
  Reuse the same folder mechanism when Assets and Templates are wired. Daily
  Notes and Tasks keep the separate ownership model already discussed.
### Implemented — Folder create/list

- Authorized root and nested creation through one main-derived overlay, live empty
  state and empty folder rows, shared Core/CLI/MCP. Existing folder name rules apply.
- All feature changes are uncommitted on `work/structured-ui-shell` above
  published `99550272`. SQLite schema 11 adds folders and create receipts.
  Core validates `folder.create`, `folder.list` and scoped `folder.icon.read`.
  The profile owner uses the existing request gate and transaction. Parent foreign
  keys enforce Space/area boundaries, a normalized sibling index covers both
  root and nested names, and uploaded icons use immutable profile assets.
- The live Notes sidebar uses the shared tree and one main-derived New Folder
  dialog for the top Create menu, Folders plus and row plus. The dialog and row
  CSS match main's source files byte for byte; existing shared controls handle
  overlay, icon selection, focus and keyboard disclosure. It exposes the real
  empty section and persists empty folder rows. Creation reveals the folder in
  the sidebar; a full folder collection and note placement are later slices.
- Verified on pinned Node: installed CLI/MCP parity, root and nested IDs, scoped
  image read, duplicate and invalid parent errors, exact receipt replay and
  Space purge; schema 10 migration/reopen preserves existing Space metadata and
  folder identities. Bundled two-window UI test covers every trigger and live
  refresh. Existing welcome/Space switching passes after the test follows the
  actual Notes row. Typecheck, package boundaries (359 source files) and whitespace
  checks passed. The full suite on pinned Node 24.22.1 passed all 310 tests.
  A final bundled overlay regression then passed with the additional submit
  guard, proving that submitting the nested icon picker form does not create a
  folder. Native window presentation was not manually tested.
- The current Core and CLI have page list/read and no page-delete command. The
  installed development `pages --help` confirms this. The requested accidental
  note was left intact. No live profile writes or user-data migration were used
  for verification.
- Create/list is followed by the implemented rename/icon slice below. Folder
  moves, ordering and note placement remain subsequent capabilities, including
  the agreed cross-Space ownership rules.

## Completed source and bundled-DOM audit — imported UI parity

- User requests comparison of every main-derived component, starting with Entry,
  preserving purposeful Structured behavior. Baseline includes uncommitted folder
  create/list work above. Main was read-only during that check; see subsequent authorized main port above. Review component implementations,
  dependencies, CSS registration and actual consumers, not raw text equality alone.
- Inventory maps Structured UI to main by component name and known renamed owners.
  Normalize TypeScript/JSX and import paths for comparison, inspect remaining
  behavior/style deltas, repair omissions and extend focused integration regressions.
- Impact spans shared controls, overlay/focus/menu interactions, calendar/sidebar,
  welcome/Space settings, page/cover/image and folder UI. Preserve 200px direct
  decoded picker images, autocomplete controls, Space ID/toast/delete UX, Core
  storage wiring, window navigation and editor ownership. Pending product features
  do not become enabled merely because main has a handler.
- Entry and the source/style delta inventory were reviewed; scoped corrections
  and final verification are recorded below.

### Imported UI audit coverage and corrections

Source comparison uses main at `06007769` in its independent checkout. Shared
TypeScript was normalized against JSX to distinguish implementation differences
from imports, type erasure and formatting. Renamed calendar, sidebar and Page
parts were mapped to their actual main owners. All 73 UI stylesheets have an
import reference, and all 133 imported SVG components retain main's path,
points and viewBox data. Main's checkout is read-only throughout.

| Reviewed family | Outcome and intentional adaptations |
| --- | --- |
| Entry, EntryMenuContext, EmptyEntry, ShowMoreEntry | Entry CSS and shared activation/navigation match; preserve Structured's context-menu return target; restore ShowMore's cap data attribute. |
| Button, RoundIconButton, Caret, CountBadge | Same shared geometry and state classes; local imports and explicit React only. |
| Input and description fields | Restore main's trailing slot, icon padding, wrapper class contract, three-row multiline field, auto growth, disabled cursor and Tab-entry caret. Retain Structured's explicit compact plain mode, search appearance and shake feedback. Settings test now targets the native input inside its main-derived wrapper. |
| Base, tokens and theme | Tokens match; restore missing truncation, pseudo-element box sizing, link/selection appearance and overlay keyboard focus. Remove extra global disabled opacity that overrode shared controls. Preserve system-theme startup and fixed app scrolling. |
| Page shell, title controls, topbar and breadcrumb | Restore document bottom border, viewport clearances/fade spacing, stable empty title-controls floor, breadcrumb alignment and contained horizontal overflow. Keep shared PM title/body ownership, pane scrolling, split layout and collapse/traffic-light integration. Main's editor DOM and body reducers stay with its own app. |
| Page cover, attribution, picker and image presentation | Preserve already-portable credit layout and host link handling, Core cover persistence, loaded-image retention, 200px decoded thumbnails and disabled autocomplete. Uploaded preview images and unwired saved-image choices remain at existing scope. |
| Menu, OverflowMenu, MenuItem, group/point anchors | Main styles and library/DOM keyboard behavior retained; keep explicit return targets and labels plus Space selector children. Collision bounds use the Structured overlay padding owner. |
| Overlay, Dialog, Confirmation and focus helpers | Preserve nested modal/focus/escape behavior and shell-supplied drag chrome, toast admission and root scroll lock. Main's Markdown-editor focus-scope registration has no Structured consumer and would reference retired editor internals. |
| Calendar and date helpers | Matched main's date/header/week/month/weekday styles and used date helpers; preserve calendar navigation improvements and injected week start. Restore default focus recovery guard while a modal is open. Unused date helpers/preferences remain outside this slice. |
| Tabs, Checkbox, EmojiTray, IconPicker | Keep disabled/small tabs, scoped emoji category IDs, responsive overlay bounds and existing image adapter; restore missing keyboard hover/focus styling and modal recovery guard. |
| Pill | The previous port had only static rendering; import main's full callback-driven variants, activation/removal and CSS with Structured imports. Static callers keep their existing behavior. |
| Icons, thumbnails and SpaceAvatar | Registry shapes and thumbnail styles match; keep hash-backed authenticated image reads and portable URL handling. Restore Space initial hover surface. Retired missing-folder badges have no profile-storage meaning. |
| Sidebar frame, navigation, sections, rows and resize | Main Entry-based row geometry and shared sort/menu catalogue retained; sample Tasks/Tags/Daily Notes data remains deliberately limited. Restore missing Tags divider interaction styles. Existing window-local resize/disclosure ownership retained. |
| Folder rows and NewFolder dialog/content | Preserve imported CSS, main's layout/fields and consistent overlay entry points. Core transaction owns metadata/retry, including image icons. Full folder collection, note placement and moves remain planned. |
| Welcome and Space creation | Preserve name-only database setup, welcome/in-app variants and approved 320px dialog, with existing avatar and save guards. Legacy folder-location selection is purposefully absent. |
| Settings, Space page and Toast | Keep Spaces-only navigation, ID/copy/toast, exact-name permanent deletion and existing Core operations. Restore shared SettingsEntry's 4px content gap. Toast CSS and priority/expiry match main. |
| Startup and shared interactions | Preserve actual staged editor startup, failure reporting, focus recovery, owned scrollports and native adapter boundaries; no old startup/profiling pipeline imported. |

Verification added to existing bundled folder flow checks native textarea semantics
and persisted description text. A focused built-component regression covers Entry
keyboard activation/nested controls, Input trailing slot and sequential-focus caret,
Page title control footprint, and Pill activation/removal isolation. Build CSS checks
cover delivery of truncation, input slots/background/multiline and Page border rules.
The first full run exposed a missing React import in the freshly translated Input;
this was corrected before the final full run. These are DOM/bundle/source checks,
not a native screenshot or pixel-parity qualification. The work is uncommitted.

Final verification on this uncommitted worktree passed all **311 tests** on pinned
Node 24.22.1, with no failures/skips. Log: `/tmp/clutter-ui-parity-final.log`.
The subsequent CSS delivery/interaction checks passed both tests after the final
Tags divider style correction (`/tmp/clutter-ui-parity-css.log`). Typecheck,
package boundaries (359 source files) and whitespace checks passed. Main is clean
and remains at `06007769a`. No user profile writes, commit or push occurred.

Next action: user review of Page/Entry/description presentation in the rebuilt
development app; then continue the previously planned note-placement capability.
Native visual comparison remains unobserved and must not be inferred from these
source and DOM passes.

## Implemented — Folder rename and icon changes

- User authorizes rename followed by emoji/image editing through shared Core,
  CLI and MCP. Preserve folder identity, parent/children and creation time.
- Impact: guarded folder metadata commands and transactional receipts in Core
  and SQLite; expected-revision checks, sibling collisions and retry safety;
  shared menu handlers and main's rename-dialog variant plus row-anchored
  IconPicker; CLI/MCP adapters and cross-window refresh. Existing current folder
  create/list and UI audit changes remain uncommitted and must be preserved.
- UI decision uses main's existing NewFolderContent rename variant (name-only,
  Save/Cancel) in the shared dialog. Main also has inline sidebar rename tied to
  its continuous metadata channel; Structured uses explicit guarded Core writes.
  Icon selection reuses the current page/Space IconPicker with same menu anchor.
- Verify rename collision and stale update rejection, stable IDs and dates,
  image read scope, replacement/removal, reopening and actual CLI/MCP parity,
  plus UI focus/dialog lifecycle and two-window convergence. Main was read-only during that check; see subsequent authorized main port above.
- Implemented catalogue/client validation for `folder.rename` and `folder.update`.
  Schema 12 adds transactional operation receipts with schema 11 and earlier
  upgrade coverage. Writes guard the expected revision, preserve identity,
  hierarchy, description and createdAt, update updatedAt/revision, and return the
  original receipt for exact retries. Sibling uniqueness remains database-backed.
- UI menu uses the main-derived name-only rename dialog with Save/Cancel and
  shake/duplicate feedback. Change icon opens the existing picker at the menu
  trigger and supports emoji, linked images, uploaded images and removal. Core
  handles image validation and immutable storage through existing media owners.
  The window lifecycle tracks image preparation and admitted writes, and retains
  unresolved commands for an exact retry before allowing a safe close.
- CLI exposes `folders rename` and `folders icon`, requiring the revision shown
  by `folders list`; named MCP tools derive schemas from the same catalogue.
  Shared resource-menu ordering and the audited styles/components are preserved.
- Focused verification passed four actual runtime/CLI/MCP cases, including
  metadata persistence/reopen, parent isolation, duplicate and stale revision
  refusal, read-only access, image read/removal and receipt replay after later
  edits. The bundled two-window UI regression also passed rename, duplicate
  feedback, convergence, emoji/remove and real uploaded-image bytes. It drops a
  successful rename response and verifies the retry sends the identical command.
- No user database changes, native app restart, main edit, commit or push.
  Native visual interaction has not been observed for this slice. Typecheck,
  boundary and whitespace checks passed.
- Final full regression run passed **313 tests**, zero failures/skips, on pinned
  Node 24.22.1 (`/tmp/clutter-folder-metadata-final.log`). The final transaction
  review also added cross-method operation-ID reuse guards. All four focused
  runtime/CLI/MCP cases passed again with those guards, including create/edit
  operation-ID collision checks (`/tmp/clutter-folder-edits-verified.log`). The
  enhanced bundled UI case passed with uploaded PNG bytes and an identical
  uncertain-rename retry (`/tmp/clutter-folder-edit-ui-final.log`).
- Source review confirms same Core/catalogue path for all clients, existing
  profile writer/media store and window save guards. The UI adapts main's
  existing rename-dialog variant instead of its channel-driven inline rename.
  Main and user data remain untouched. Native visual behavior is still unobserved.
- Presentation superseded by the approved Edit dialog refinement below;
  guarded rename and quick icon commands remain independently callable.

### Approved and implemented — Edit folder dialog

- User approved replacing only the folder Rename menu item with Edit, using the
  existing main-derived creation dialog with prefilled name, description and
  emoji/image, Save/Cancel and existing validation/focus. Change icon remains
  the row-anchored quick action. Dialog CSS is byte-identical to Markdown main;
  no legacy metadata channel or storage owner was imported.
- Core `folder.update` accepts a nonempty patch of optional name, description
  and icon. Omitted fields remain untouched; null clears description/icon.
  `folder.rename` remains a convenience using the same normalization and storage
  operation. Metadata, revision, asset reachability and retry receipt commit in
  one profile transaction. Existing schema 12 needs no further migration.
- CLI adds `folders edit` for combined changes and `folders description` for
  independent text/clear, alongside existing rename/icon commands. Named MCP
  update schema comes from the same catalogue; there is no new semantic writer.
- Ownership/impact review: catalogue/client validate partial fields; ProfileSpaces
  normalizes them; existing SqliteProfile transaction persists them; WindowWorkspace
  owns admission, image preparation and retries; the folder feature stages the
  draft with existing Dialog/Input/IconPicker/Entry components. App now subscribes
  directly to the folder collection with the existing selector API. No editor,
  native-window or history ownership changed.
- Focused installed CLI/MCP and storage checks passed: combined edits increment
  once, omitted fields and creation time survive, null clears fields, sibling and
  revision guards hold, exact receipts replay after later edits, empty/conflicting
  inputs and read-only writes are refused. An injected SQLite failure after name
  and description changes rolls back all fields and the receipt; retry after
  reopening succeeds once. Evidence: `/tmp/clutter-folder-combined-verified.log`
  (three non-UI cases passed; its UI failure was the test host's missing Blob URL
  implementation, corrected in the final bundled case).
- Bundled two-window UI passed: root/nested creation, duplicate rejection,
  prefilled name/description/icon, combined Save, identical retry after losing
  the successful response, peer-dialog metadata refresh, same-emoji selection
  followed immediately by removal, uploaded PNG bytes, reopening an uploaded
  icon, description-only clearing with image preservation, Cancel and unchanged
  Save with no mutation. Evidence: `/tmp/clutter-folder-combined-ui-final.log`.
- Verification found and fixed two integration defects: App previously read
  folders without subscribing, leaving row revisions stale until the page poll;
  the Edit image preview needed a source guard until scoped bytes load. Both are
  exercised in the passing bundled case. Existing Edit catalogue action is reused.
- Typecheck, package boundaries (359 shared sources), CSS parity and whitespace
  checks passed. `npm test` completed on pinned Node 24.22.1 on macOS with
  **315 passed, zero failed/skipped** against this uncommitted worktree
  (`/tmp/clutter-folder-edit-full.log`, 143.5 seconds). This includes the emitted
  application, installed CLI, official MCP client and actual temporary SQLite
  profiles. `npm run typecheck`, `npm run check:boundaries` and `git diff --check`
  also passed. The required architecture/source review is complete at this scope.
- Native visual behavior remains unobserved. User/main data remain untouched;
  no app restart, commit or push. Existing unresolved-command close guards retain
  their prior scope; no new recovery policy or folder move/delete behavior added.
- Next action: report the completed Edit folder refinement. User can verify the
  native presentation in a rebuilt development app; subsequent folder actions
  remain separate authorized work.


### Implemented and verified — shared Move picker import and UX discussion

- Main source at 06007769 is `components/move-destination-picker/MoveDestinationPicker.tsx`.
  Imported that UI plus its trigger hook, PickerCard, PickerList/types, Search/types,
  Popover and search-text helper into their corresponding shared UI owners.
  The user approved: destination Space chooser at the top; main's flat alphabetical
  folders with parent paths; immediate movement on destination selection. A
  destination Space change is independent of the current window's workspace.
  Permanent decisions are in [stage3 UX](docs/foundation/rebuild/stage3-ux.md#shared-move-destination-picker--18-december-2026).
- Scope complete: shared presentation foundation and UX agreement. Actual Space
  selector controls, eligible destination queries and Core move commands remain
  subsequent work. No product Move menu entry is enabled. No Core/storage/CLI/MCP
  contract, dependency, native lifecycle or editor/history ownership changed.

| Impact | Existing owner / import | Preserved and verified |
| --- | --- | --- |
| Destination surface | main MoveDestinationPicker, PickerCard, Popover | same card layout, anchored/centered hosts, dismissal and focus return |
| Searchable rows | main PickerList/Search, existing Entry/Pill/icons | flat paths, root labels, sections, Show more/less, search and keyboard selection |
| Tree leading | existing Structured TreeEntryLeading | current main-derived caret composition reused, no duplicate folder leading |
| Root identity | existing SpaceAvatar with supplied props | destination avatar can change independently of current window identity |
| CSS delivery | App.css plus main PickerCard/PickerList/Popover CSS | exact copied styles, effective two-line row overrides, scroll fade flag |
| Actions and data | existing resource catalogue/Core/window owners | move actions stay unwired; real installed CLI/MCP regression remains passing |

- Intentional architecture adapters: relative imports and explicit React imports
  for the existing build; Space-root terminology and presentation sentinel rather
  than a vault ID; caller-supplied root avatar rather than main's active-Space
  context. The optional creation callback requests the existing New folder overlay;
  no async creation-and-move orchestration or second writer lives in shared UI.
  Main's MembershipSelector, file paths, reserved-folder conversions and move
  service were inspected as references and excluded from the port.
- Styles: PickerCard.css, PickerList.css and Popover.css match main byte-for-byte.
  MoveDestinationPicker has no stylesheet of its own. Search's browser appearance
  normalization is already owned by existing Input.css and is reused there.
  An emitted-style regression caught PickerList being registered before Entry:
  the base row height overrode two-line rows. It failed before reordering and
  passes with picker styles after Entry/Menu. Evidence:
  `/tmp/clutter-move-picker-css-before.log`, `/tmp/clutter-move-picker-ui.log`.
- Verification: `npm test` on pinned Node 24.22.1/macOS passed **318 tests**, zero
  failures/skips (`/tmp/clutter-move-picker-full.log`, 145.3 seconds). Four focused
  emitted-component cases cover the prior shared controls plus the new picker:
  card/list CSS, row height/alignment, paths/icons/section cap, search/keyboard,
  root-null selection, injected destination identity, scroll fade flag,
  anchored/centered hosts, repeated openings, dismissal/focus return, revoked
  openings, creation delegation, shared tree disclosure and Search clear control.
  Full regression includes installed CLI/MCP, SQLite and multi-window workflows.
  `npm run typecheck`, `npm run check:boundaries` (368 shared sources) and
  `git diff --check` pass. Source architecture/completion review is complete at
  this presentation-only scope; native visual/geometry behavior is unobserved.
- Git/user state: preserved prior uncommitted folder/UI work on
  work/structured-ui-shell at 99550272. New ports and documentation remain local
  and uncommitted. Main stayed clean/read-only. No user profile changes, native
  app restart, commit or push.
- Next action: implement the agreed destination Space selector using the shared
  controls, then build eligible folder destinations and guarded move through the
  same Core for UI/CLI/MCP. Agree any remaining movement semantics before enabling
  moves; preserve IDs/subtrees and validate cross-Space lifecycle behavior.


### Implemented and verified — in-app Move picker UX preview

- User explicitly requested rendering/testing the component in the app before
  implementing movement. Preview is available in Notes through the move-icon
  button beside Folders (including an empty Space), or a folder's existing
  More actions → Move to… catalogue entry. This is a preview-only handler.
- Shared MoveDestinationPicker now composes a destination Space chooser from
  existing Entry/Menu/Popover/SpaceAvatar controls. PickerCard has optional
  content/list-key slots, preserving the original layout while resetting search
  when changing Space. Spaces use IDs; choosing one leaves the window unchanged.
- FolderMovePreview owns the transient trial. Existing WindowWorkspace Core
  folder.list and scoped icon reads supply real records, emoji/images and paths.
  Stale/unmounted reads are ignored and Blob URLs retired. Visual projection
  excludes a real source and its descendants; this is not Core move validation.
- Selecting a destination immediately shows the existing preview toast. The
  existing NewFolderDialog opens for a missing search result, prefilled with the
  query and explicitly titled Preview. Create previews the destination and
  persists nothing. The window's data, navigation and original Space stay intact.
  Current Space is retained while the initial Space list loads.

| Impact | Owner | Verified scope |
| --- | --- | --- |
| Space chooser | shared Move picker and existing menu/avatar controls | selected identity, independent destination Space, nested menu, reset search |
| Card slots/status | existing PickerCard + feature status | main styling, preview notice, loading/error and retry |
| Preview launch | NotesSidebarList/Folder/WorkspaceSidebar | root button and row menu, captured source and trigger |
| Data | existing WindowWorkspace Core reads + preview projection | real folder paths, explicit Space scope, no mutation requests |
| Selection/creation | preview feature + existing Toast/NewFolderDialog | immediate feedback, ephemeral creation, no persisted changes |
| Architecture | unchanged semantic Core/storage/runtime/CLI/MCP | shared writer/commands and view/history owners retained |

- Verification: full `npm test` passed **319 tests**, zero failures/skips, on
  pinned Node 24.22.1/macOS (`/tmp/clutter-move-preview-full.log`, 152.7 seconds).
  That run includes the shared selector and read-only row-menu preview, installed
  CLI/MCP, SQLite and multi-window behavior. The final small Folders-header launch
  addition was verified afterward with **five passing focused cases** against
  the rebuilt current bundle (`/tmp/clutter-move-preview-final-focused.log`).
- The final emitted-app case checks source-subtree filtering, parent paths,
  cross-Space browsing without workspace switching, reset search, read error and
  retry, immediate selection toast, New folder preview, the always-available
  header launcher and an empty destination Space. It compares all test Space
  folder records before/after and asserts zero Core mutation requests. Shared
  picker keyboard/style/focus and menu ordering cases also pass.
- `npm run typecheck`, `npm run check:boundaries` (370 sources), and final
  `git diff --check` pass. Source review confirms shared UI has no feature/native
  imports, no new semantic writer or persisted preview state, and no legacy main
  move service. Original main PickerCard/PickerList/Popover CSS is preserved;
  new selector and preview feedback use shared tokens in their own stylesheets.
- Running dev source/owner compatibility was checked read-only. Its app.js and
  style.css return 200 and include the preview/selector and matching styles;
  the native window process started after the latest served JS, confirming the
  normal guarded watcher reload. No forced close or manual restart was used.
  Native click/paint/geometry remain unobserved and are the user's requested trial.
- Existing user/main data and prior dirty work are preserved; tests use temporary
  profiles. No commit or push. [Preview usage](docs/development.md#folder-move-picker-preview)
  and approved UX are updated. Core movement/creation remains unwired in preview.
- Next action: user trials the component via Notes → Folders → Preview Move
  picker or a folder's Move to… menu. Apply UX feedback before implementing the
  guarded folder move command shared by UI, CLI and MCP.


### Active discussion — cleaner Move picker, recency and Templates

- User supplied a Notion screenshot for learning, explicitly not exact copying.
  They dislike duplicate information in the preview and propose replacing the
  Move to heading with the Space chooser, search underneath, then folder rows.
  The user subsequently confirmed one flat folder list ordered by recently
  opened or used destinations, explicitly rejecting separate Recent and Folders
  sections/headings. Moving a Notes folder into Templates remains a question.
- Source evidence: MoveDestinationPicker hardcodes the title Move to and adds
  MoveSpaceSelector in a separate beforeList slot. FolderMovePreview independently
  prepends a root item titled space.displayName, so the Space name repeats.
  PickerList sorts flat folders alphabetically through flattenDestinations.
- Confirmed existing data: folders have createdAt and updatedAt, Space ID, area
  (notes/assets/templates) and same-area/same-Space parent constraints. No folder
  last-opened field/activity implementation exists. updatedAt tracks folder
  metadata changes, not editing a note inside it. Preview listFolders currently
  requests only notes. Page kinds currently support note/task; template content
  behavior and cross-area conversion are not implemented.
- Existing endorsed direction remains separate Notes/Assets/Templates trees,
  shared folder mechanics and user/device activity for opened dates rather than
  content revisions. Template application makes copies. Do not interpret the
  physical-folder conversions in Markdown main as accepted Structured semantics.
- Proposed UI: one Space selector/avatar in the header beside close; search;
  a pinned Notes root instead of another Space-name row; flat folder rows with
  parent paths. Use the same surface with Templates as root for template actions.
  Confirmed sorting is recently opened/used first in one list, with no Recent
  or Folders sections. A–Z fallback and stable order during an opening remain
  recommendations. Real recency needs its planned activity
  data; do not fake last-opened with folder metadata update time.
- Proposed semantic choice: ordinary Move stays within the source area, including
  another Space. Template folders can move within Templates. A Notes folder sent
  to Templates needs an explicit conversion/copy decision for its contents;
  recommend a separate Save as templates action that keeps original notes.
  Template semantics remain proposed. The single-list/recency correction is
  approved and recorded in stage3-ux.md, but not yet implemented in the preview.
- Latest user question reconsiders flat browsing after noticing expansion arrows
  in the supplied screenshot. Screenshot evidence supports expandable rows;
  no claim about other Notion modes was researched or inferred.
- New recommendation, pending acceptance: tree browsing when search is empty;
  flat matching results with parent paths when searching. Keep one continuous
  list without Recent/Folders sections. Arrow expands/collapses without choosing;
  choosing the row keeps the approved immediate-destination behavior. Sort
  recency within each parent for browsing, globally among search matches, with
  stable order while open. Explain this recency tradeoff before superseding the
  confirmed flat-list decision. Shared PickerList already has tree/search
  primitives, so use those if approved rather than another picker implementation.
- Next action: agree tree versus flat browsing and the recency scope, then resolve
  Notes-to-Templates copy/conversion semantics before changing preview behavior
  or implementing Core movement. Ledger only changed in this discussion;
  prior automated/native verification claims retain their recorded scopes.


### Implemented and verified — shared sidebar tree behavior in Move

- User explicitly approved proceeding with the hybrid preview: tree browsing,
  flat matching results with parent paths, existing sidebar caret/expand visuals
  and behavior, and Clutter's own controls/styles. Do not reproduce Notion UI.
- Keep one list without Recent/Folders sections. Space selector becomes header
  beside close; search follows directly; root destination is Notes, not another
  Space name. Move remains preview-only, and Templates semantics stay undecided.
- Recency scope: order siblings by destination use, search matches globally by
  use, with alphabetical fallback and stable ordering while open. Preview can
  retain destination choices only in window-local transient feature state;
  persistent folder-open/destination activity remains future Core/UI-state work.

| Impact | Existing owner and change | Verification |
| --- | --- | --- |
| Header/root labels | PickerCard/MoveSpaceSelector/preview projection | Space appears once, Notes root, search directly below header |
| Tree rows | existing PickerList/Entry/TreeEntryLeading/Caret | expand/collapse separate from selection, ancestor visibility, no copied tree UI |
| Hierarchy keys | existing sidebar policy + shared keyboard hooks | extract the sidebar row-key policy to shared interaction helper and reuse it |
| Search | existing PickerList + paths/filtering | flat nested matches, caret-free results, recency ranking |
| Recency | Move comparator + preview feature state | sibling ordering, used destinations remembered for current window only |
| Data | existing read-only Core reads and preview callbacks | zero mutation calls and unchanged records; no template conversion |

- Existing source issue to cover: PickerList checked only an immediate parent's
  expansion, which can leave a grandchild visible after collapsing its ancestor.
  Verify that case while adapting the existing shared tree behavior.
- Implementation and scoped verification completed below; user UI review is
  in progress.

- Implemented the cleaned-up header (Space selector plus existing close button),
  Notes root label, one unsectioned tree list and flat path search. Removed the
  obsolete flattenDestinations path and beforeList card slot. Preview notice is
  below the list, so search directly follows the header.
- Reused Entry/TreeEntryLeading/Caret without a new caret implementation. The
  sidebar's existing hierarchy-key policy is extracted into navigateTreeRow and
  used by both sidebar and PickerList, retaining their existing focus hooks.
  PickerList retains its active row when expanding and uses the existing search
  preference policy when filtering. The active-row regression caught the need
  to choose useMenuKeyboard's public retain option for browsing.
- Fixed the shared PickerList ancestor-visibility bug; tests expand three levels,
  collapse the top ancestor, and verify all descendants hide and later restore
  appropriately. Search results have no caret and show parent paths.
- Destination-use recency is transient in WorkspaceSidebar, keyed by destination
  Space and captured at picker opening. Order siblings by use and search matches
  globally, with alphabetical fallback. No real folder-open activity or new
  persistent state is invented. Creation and movement remain preview-only.
- Focused emitted app and component checks pass: header uniqueness, no sections,
  shared tree controls, expansion versus selection, hierarchy keys, nested paths,
  recency order, independent Space selection, read failure/retry, preview creation,
  empty Space and zero mutations. Source count 371; typecheck/boundaries/whitespace
  pass. Full current regression result and user observation are recorded below.

- Final `npm test` passed **319 tests**, zero failures/skips, on pinned Node
  24.22.1/macOS (`/tmp/clutter-move-tree-full.log`, 161.6 seconds). Four focused
  component cases also passed (`/tmp/clutter-move-tree-components.log`); the full
  emitted-app preview case verifies hierarchy browsing, Space changes, recency,
  search paths, read-only selection/creation and unchanged folder records.
  Existing sidebar, editor, CLI/MCP, SQLite and multi-window regressions pass.
- Final typecheck, boundaries (371 shared sources) and whitespace checks passed.
  Completion/source review confirms the existing caret/row components and shared
  hierarchy policy, no duplicate writer or new persistence/commands, and removal
  of the obsolete flat-only Move projection and sectioned Move list.
- Live development app.js/style.css return 200, include the new recency/header
  code and styles, and the native process restarted after the latest watched JS.
  Source function names are minified, so literal function-name probes do not
  establish their presence; emitted-app behavior tests establish the integration.
  No manual/forced restart or user-content mutation was performed.
- User-supplied screenshot now confirms the new Space header/search/root rows
  and preview footer render in their native app. Native expansion/keyboard
  interaction remains unobserved; DOM regressions passed. The user asks what
  Notes / Top level means. It represents parentFolderId=null within Notes,
  displayed directly in the selected Space's Folders sidebar list. Recommend
  labeling it Space root without the secondary Top level text. This wording
  change is proposed only, not implemented or treated as approved.
- Next action: user reviews the updated component; resolve the root label
  wording and any further UX feedback before live Core movement. Templates
  conversion/copy behavior and durable activity remain separate pending decisions.


### Implemented and verified — friendly destination label and inline Space caret

- User rejects technical Space root wording and the note icon for a folder
  destination, and requests a caret immediately beside the Space name like the
  footer. Changed preview copy to Outside folders, removed Top level, and used
  the existing folder icon. The null-parent destination identity is unchanged;
  its selection toast derives the same label from the selected item.
- Cause of caret spacing was the Move header selector's flex:1 filling all
  available width. Applied the existing footer selector's flex:0 1 auto,
  width:auto, min-width:0 and content sizing. Name retains truncation and the
  footer's medium weight. No absolute-position fix or feature-style import.
- Owners: FolderMovePreview supplies label/icon; shared MoveSpaceSelector/CSS
  owns its header layout. Existing Entry/Menu/Popover interactions and the
  approved tree/search/recency behavior remain. No Core/runtime/storage/CLI/MCP
  code or dependency changes; no new semantic action or persisted state.
- Updated existing emitted UI checks rather than adding a test suite. **Five
  cases passed** on pinned Node24.22.1/macOS
  (`/tmp/clutter-move-label-caret-final.log`): real selector sizing/shrinkability,
  folder icon/friendly label without secondary text, tree/search and keyboard,
  Space selection, preview creation, error/retry, unchanged records and zero
  mutation commands. Boundary check (371 sources) and whitespace check pass.
  Full 319-test result remains scoped to the preceding tree refinement; this
  small copy/style fix received the applicable focused checks.
- Read-only live asset checks: app.js/style.css return 200 and contain the new
  label/title class and intrinsic selector sizing. Native process start is after
  latest watched JS. No forced/manual restart or user-content mutation. Final
  native caret/text paint awaits the user's visual review; no such pass claimed.
- UX document and ledger updated. All changes remain local and uncommitted.
  Next action: user checks the running preview; apply further UI feedback before
  implementing Core movement. Templates conversion and durable activity remain
  pending decisions outside this fix.

### Implemented and probed — stuck row checkbox after right-click menu and Move to

- User report: right-click a row, choose Move to, press Escape; the row keeps
  its checkbox after the pointer has moved away. Reproduced in Chromium and
  Playwright WebKit with the real pointer (probe story removed afterwards).
- Root cause: a menu handed to a picker is reopened by the picker's Escape
  (`useMenuHandoff` finish-back). The Escape has already made input modality
  `keyboard`, so the reopened menu's `useOverlayFocus` recorded itself as
  keyboard-opened. Its own Escape then restored focus to the row, and
  `:focus-visible`/`:focus-within` drew the checkbox.
- Fix at the owners: new `components/overlay/hooks/overlayOpenedBy.ts` keeps the
  opening modality of the trigger's menu across a handoff (the picker's opening
  does not replace it; a resumed menu reuses it). `useOverlayFocus` takes an
  `anchorRef` (passed by `Overlay`) and resolves its opening through it;
  `useMenuHandoff` begins/ends the handoff on the trigger.
- Second fault, same symptom: `SelectableLeading.css` revealed the checkbox on
  any `:focus-within`, so pointer focus (a click, or a menu that restored focus)
  looked hovered. Focus now reveals only under
  `html[data-overlay-input='keyboard']`, the gate `Entry.css` already uses.
  Hover, checked and selecting states are unchanged.
- `App` now calls `trackInputModality` at its root, so the document attribute
  exists even when no overlay or input has mounted yet.
- Probe results (both engines): left click then pointer away → unchecked; right
  click, Move to, Escape, Escape → focus on BODY, unchecked; keyboard Tab →
  focused row shows its checkbox. Static checks pass: typecheck, boundaries,
  lint (4 existing warnings, 0 errors), whitespace.
- Not done: no test suite run (user instruction). The real-pointer Playwright
  spec required by AGENTS.md for hover/focus-visible work is not yet added.
- Separate finding, not changed: a menu opened with the keyboard `ContextMenu`
  key (Chromium) does not return focus to the row on Escape. Identical before
  and after this change; needs its own investigation.
- Uncommitted; no commit or push.
