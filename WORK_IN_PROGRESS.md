# Work in progress — Structured architecture integrity

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities are the architecture, product contracts and scoped evidence.

## Objective, Git and status

- Approved 26 December 2026: reconcile the work since 21 December against the
  existing Structured architecture, restore Core/UI/CLI/MCP integrity, retire
  false, duplicate and unnecessary paths, including CSS and outdated guidance.
  No replacement of the selected foundation, parallel semantic layer, unrelated
  feature work, legacy migration project, history rewrite or merge.
- Task branch: `work/structured-ui-shell`. Architectural comparison baseline
  `b63050546e6931df3bf36b392eba822b4e542a8e` (21 December).
  First cleanup checkpoint `c53ef58601587c26850aff6e797a807c7b7575f0`.
  A07 checkpoint `3da7e99ed13ff16e882a25d4fdafc8b9bf13d594`.
  A08 checkpoint `d202d8bca15ed64086a16133f2f6c2d211a03437`.
  B02 checkpoint `548a189078a536f90ddae5f4a424d0bc8faec769`
  (26 December IST); verified all eleven changed base/blob identities, exact
  single-parent compare and branch ref. No tests rerun at user's direction;
  no merge. Subsequent user commit `95d1df7742beaff1a9e264cd214d172074db1696`
  updates the WindowTabs implementation (eleven files). B05 is based on that
  commit and was published as `9f4d772c25ac75b70ea20623fc2d8af7003af680`
  (26 December IST), without rerunning checks. All nine existing B05 base blobs
  were unchanged by the user commit. The exact candidate compare from the
  user's commit contained only B05's ten changed paths; the branch ref update
  was non-forced and verified. The user's redesign is preserved. No user
  profile changed. B07 was published at `fc500ded883cb940585963e5a62c9519328806f3`
  (26 December IST). All fourteen base and new blob identities matched;
  candidate was one commit ahead with exactly fourteen paths. Non-forced
  ref update verified. No tests rerun. B08 was published at
  `05c0f3d55f880cd873b742b4c948f5c4d56534ab` (26 December IST).
  Exact candidate compare was one commit ahead of B07, with seventeen paths
  (sixteen modifications and one deletion); non-forced branch ref verified.
  Final cross-cutting cleanup published at
  `fb0f74a53ad536726115b5400465016b799369e9` on B08 (26 December IST).
  All fifteen base and candidate blobs matched, exact one-ahead compare
  contained fifteen modified files and no design-system paths, and the
  non-forced branch update was verified. No tests rerun. The follow-up
  attachment/CSS refinement was published at
  `99feba69ce7a6686b30e378016a5aba4c1de8ac9` (26 December IST).
  All five base/candidate blob identities matched, exact one-ahead compare
  contained five paths and no design-system files; non-forced ref verified.
  The schema control-flow cleanup below is authorised for publication on
  that reviewed base.
- The preceding ledger is archived in Git at
  [3bdd43142](https://github.com/vigram-sivakumar/Clutter/blob/3bdd43142381a504d20e944f26a4bc3c6f94eb0a/WORK_IN_PROGRESS.md).
  Old "uncommitted", "planned" and "push next" labels are historical, not live
  status. Replace those outdated phase transcripts with this current handover.
  Retain prior scoped evidence and outstanding native/manual checks in Git and
  existing permanent records; do not present older checks as current passes.
- Previous read-only audit: 20 commits, 369 changed paths; 421 source-level
  tests passed across two runs on Node 24.24.0/Linux, not pinned 24.22.1.
  Boundary and type checks and Storybook build passed. Four hook warnings,
  installed owner unavailable, browser executable unavailable; earlier ledger
  records 65 baseline catalogue failures and full foundation suite not
  requalified. No release or merge approval.

## Verified capability — Daily Note invariants (A01)

**Implemented and source-verified.** Creation and accepted editor/page updates own canonical title
semantics in Core; a single metadata transaction used by the independent
metadata command and combined page update must enforce role eligibility. UI
presentational menu offerings remain appropriate. Do not change approved
Daily Note date presentation, day uniqueness, body, sticky content, history or
Trash policy. Allow clearing an old invalid favourite; never silently rewrite
existing title/history. No real user's development profile was inspected.

| Boundary | Owner | Required evidence |
| --- | --- | --- |
| Creation / title | Core PageOperations, editor engine canonical content | reject nonempty title; reject title-node mutations in page and editor writes; valid body edit and exact replay |
| Metadata | shared applyPageMetadata transaction / Core role policy | reject favourite true through both command paths with no root/revision change; preserve legal icon/description |
| Clients | human CLI and named/generic MCP through catalogue, UI menu profile | same accepted rule, CLI/MCP errors and help, UI menu unchanged |
| Product contracts | docs/foundation/product-contracts.md, architecture | actual role and canonical title, not obsolete promises |

Evidence: three isolated new regressions failed on the audited source. The
canonical PM projection now supplies one title-node assertion to Core create,
page.update and editor.apply; the earlier display-text comparisons and CLI-only
creation restriction are removed. Favorite true is rejected by one Core role
policy in the metadata transaction, including combined content/metadata edits;
exact replay precedes the guard. Named MCP and human CLI tests exercise the same
result and command help is corrected. Existing invalid favorites can be cleared;
no data migration or title-history rewrite.

Verified before publication of the first checkpoint, Node 24.24.0/Linux:
`npm run typecheck` pass, `npm run check:boundaries` pass (465 sources);
`node --test --test-concurrency=2 packages/desktop-runtime/test/{daily-notes,runtime,editor}.test.mjs`
**255 passed / 0 failed**, including CLI, named MCP, full-title-node mutation
via editor, valid body changes, role/favorite guards, durable replay, storage and
prior Daily Note behavior. Installed/native/browser remain unverified. No
user acceptance or publication inferred.

## Verified capability — collection membership (A03)

Implemented and source-verified: one role/parent-to-collection rule across Core, store manual
order/placement membership and UI note collection projection. Preserve existing
Trash restore ordering; reject new references to unavailable siblings and prune
references on moves/purge. Templates root allows its own template pages; Notes
root is the folder tree; Inbox owns unfiled notes; Daily Notes and tasks are not
collection note entries. Three role/area membership checks that disagreed have been replaced by
Core's shared collection membership rule (Core's positional projection, store
validation and UI collection projection). Previous manual-order source is
derived from its actual area. The regression failed on the original Inbox
order check; verified **109 passed / 0 failed** for templates, collection-page,
note-table and runtime source tests, including CLI order, root template mixed
position, move/restore, exact replay, and prior collection tests. Typecheck
passed. Updated outdated Inbox and order documentation/help.

## Verified capability — canonical collection settings (A04)

Implemented and source-verified. Store only effective nondefault choices; required Name is never
saved as hidden; explicit default visibility or canonical order disappears.
Retain established operation request fingerprint (historical exact receipts
must still replay) independently from canonical accepted settings. Read
existing settings canonically without rewriting production profiles. Keep
legacy on-disk upgrade until schema equivalence is verified (A08). Verify
CoreClient reply validation, UI/CLI choices, sort/layout independence and
reopen/copy. Both new regressions failed before implementation and pass after.
Canonicalisation uses the existing property visibility/order rules in Core;
accepted writes and reads now agree; old request compaction is retained
solely for historical operation identity. CoreClient validates equivalent
effective settings while returning the exact receipt. Intentional test
expectation updates cover canonical full nondefault order instead of partial
order and no override for canonical/default choices. No exception to schema
validation. Remove obsolete per-layout settings and untitled-copy statements
from the architecture. Typecheck passes; **122 passed / 0 failed** in
collection-properties, runtime, templates, note-table, collection-page.
Installed CLI/MCP and browser acceptance remain blocked.

## Verified capability — accepted folder cover effect (A05)

Implemented and source-verified. Replace current-cover scanning and guesswork by the already
accepted transaction outcome (fresh vs exact replay plus previous cover).
One Core comparison for a new Unsplash selection across note/folder. Preserve
existing operation/asset/receipt shapes and current cover semantics. No
external exactly-once guarantee across a crash; at-most-once reporting from
an acknowledged fresh accepted selection. Before correction the added
regression reported the same photo twice after a later cover upload.
`updateFolder` now distinguishes an internal fresh outcome from a durable
replay; removes currentFolderCover and uses the same Core photo-change
predicate as a note. No public command/result or stored receipt shape changed.
Typecheck passes; **4/4** focused folder/note cover tests passed, including
replay after replacement and reopen; media reachability, scope and purge remain
verified by the original cases.

## Verified capability — revision-aware gallery previews (B01)

Implemented and source-verified. Read the requested accepted head through the existing page.read
atHead command, reject a mismatched head before inserting into the cache, use
the installed LRUCache rather than a parallel LRU implementation. Keep
concurrency limitation and per-window scope; preserve read-only PM and bounded
preview JSON. A failed read is unavailable, not an indefinite skeleton.
Before fix the mismatch regression silently succeeded; **7/7** targeted
preview/read-only tests now pass, including mismatched head rejection, actual
window command, cache bounds/sharing and read-only PM. Source passes the
existing requested head to Core and verifies it before caching. Installed
LRUCache replaces hand-maintained eviction. Editor owns a single preview block
limit; caching is bounded before retention, renderer retains its own
standalone bound with the same constant. Failed preview no longer looks like
loading; approved card geometry and real read-only PM remain intact. Updated
the production-component Storybook fixture to supply explicit sample heads.
Browser/native acceptance remains open.

## Verified capability — exact template destination intent (A06)

Implemented and source-verified. An existing pending resource write owns one
exact operation. A different from-template destination is a new intent: it
must not replace or silently replay the previous captured destination.
Preserve the existing retry/close guard and navigation focus epoch.
New regression failed before the correction; 15/15 template source tests
passed after it.

## Verified capability — default template creation (A02)

Approved 26 December: normal New note in a folder with a default template
creates a copy of that template, regardless of the UI, CLI or MCP entry point.
A deliberate Empty note action or explicit supplied content/properties bypasses it.
An unavailable/trashed template falls back to blank.

Core owns the ordinary creation intent (omitted content/properties), using
accepted destination/default state, the same copy planner as explicit
template duplication, and one storage transaction under the requested new
page ID and existing page.create receipt. The store checks the accepted copy
sources; note/task identities and copied page metadata use the existing copy
mechanism. Do not derive that intent in the folder pane or create a second
copy path. CLI --blank, UI Empty note, and explicit page.create content or
properties bypass the default; named MCP documents the same semantics.
The owner settles the accepted source editor(s) using existing resource
admission and window settlement; correlation allows only the originating
pending creation to settle its source. Exact replay does not create another
copy or resolve the folder's changed default again. No new public storage
schema or receipt type. Pending exact-operation destination protection (A06)
remains in force.

Verified regressions cover ordinary, explicit blank/content, copied tasks,
cover and metadata, not copying favorites, exact replay after changing the
default, missing/trashed default, CLI and named MCP, source-window settlement,
and the emitted desktop web bundle's folder and sidebar plus and deliberate
blank creation. Source tests and both selected bundled desktop tests pass.

## Verified capability — explicit creation menus, Notes and Templates

Approved 26 December, refined after pausing:
- Notes folder collection dropdown: Empty note, New folder, From template;
  preserve the separate Default template group. Empty note is always offered
  regardless of whether a default exists. The ordinary plus uses Core's
  default resolution and does not gain an extra control.
- Notes folder row, favorite and subfolder card: Empty note, New subfolder,
  From template first, keeping the remaining action order.
- Templates root and every template folder: Empty template, New folder,
  From template; no Default template group or default setting. The corresponding
  template folder context actions are Empty template, New subfolder, From
  template. Both actions create templates there, not ordinary Notes notes.
- Explicit template application never changes the source or folder default.
  The existing picker is reused with its menu handoff, including return focus
  and positioning from the card's context menu.

One catalogue action supplies the area-appropriate label and icon; shared
profiles choose membership; app/window owner passes explicit creation intent
to the one existing command path. Applying a template uses the existing
page.duplicate fromTemplate with optional role (note by default, template
when requested) and the same copy plan, guarded destination transaction and
receipt. Omitted role keeps the old exact request identity. CLI
pages from-template --template and the named MCP command expose this role;
the corresponding blank creation is pages create --template --blank.
Pending from-template retries guard both destination and role. No second
template writer, duplicated picker or default resolution in React.

Source regressions failed first for the missing menu actions, role in the
copy operation and pending role conflict, then passed all 26 focused
template/menu tests. Named MCP test confirms template-copy role, folder
placement, title and exact replay. Final bundle tests exercise the Notes
header, sidebar plus, folder menu, favorite and subfolder card, with and
without default; plus Templates root, subfolder header, favorite and card.
A first bundle retry exposed the test waiting on an old active editor;
the corrected test waits for the specific newly accepted page. The MCP
fixture compares transport JSON rather than object prototype. Five selected
final bundled tests passed. No new UI styling or native owner required.

## Verified capability — honest unavailable states and distinct body rules (B03–B04)

Approved 26 December: keep the New tab Task creation and Search visibly
disabled with an explanation. The three real creation actions stay enabled.
Retired the nonfunctional Search query state; disabled controls explain they
are Coming soon. The live task/tag surfaces disclose that discovery is not
available instead of claiming a verified empty list. Sample projections stay
in their existing preview scope; real discovery is not implemented here.
No real task or tag data is removed.

Core's hasSubstantiveBodyContent is the activity policy; the editor's
isBodyPreviewEmpty describes structural renderability. They are intentionally
different for blank headings and lists, rather than two competing implementations
of one rule. Renamed and tested each existing policy without changing it.

## Verified capability — navigation, smaller shared owners, honest command help

B06: one location predicate used for selection, navigation, closure,
unavailable-resource cleanup and persisted closed-tab restoration. Transient
New-only tabs are not considered recently closed; preserve mixed histories.
Regression failed before the change and passes now.

Retired unused useMoveDestinationTrigger (the actual shared useMenuHandoff
owner remains); test fixtures exercise the real picker. Removed unused tab
reveal pointer bookkeeping, not native polling. Entry and WindowTabs reuse
the same existing interaction duration/easing and icon-wrapper tokens with
unchanged computed values. Removed obsolete commented CSS. No unverified
geometry or semantic token substitutions. A07: corrected named MCP
collection layout help and destructive folder/page deletion declarations.
CLI partial settings exact retry remains unresolved.

## Combined checkpoint — 26 December 2026

Exact-source snapshot subsequently published as the first cleanup checkpoint,
not a deployed or installed build. Regressions were added to existing owners and tests; the first combined
run had three fixture failures due to an import of the retired hook. After
correcting those fixtures, the final combined source run passed.

- Node 24.24.0 / Linux (pinned 24.22.1 unavailable).
- Final combined checkpoint: 410 passed / 0 failed / 0 skipped across daily-notes, runtime, editor,
  templates, collection-properties, collection-page, note-table,
  note-preview-source, readonly-body, media, unsplash, navigation,
  ui-components, resource-menu, window-host. Command: `node --test --test-concurrency=3 packages/desktop-runtime/test/{daily-notes,runtime,editor,templates,collection-properties,collection-page,note-table,note-preview-source,readonly-body,media,unsplash,navigation,ui-components,resource-menu,window-host}.test.mjs`.
- Final selected emitted desktop bundle tests: 5 passed / 0 failed, including
  folder Create and Preferences, existing From template with/without source,
  all explicit Notes creation paths and Templates root/subfolder creation. Command: `node --test --test-name-pattern='bundled default template|bundled Templates page|bundled folder page Create and Preferences|bundled From template' packages/desktop-runtime/test/foundation-desktop.test.mjs`.
- Attempted installed CLI/MCP suite separately in this environment: 3 passed,
  18 failed (17 OWNER_UNAVAILABLE_NO_FALLBACK; the remaining wrapper case
  exited 1 before its expected successful command). No installed/native claim.
  The source CLI and named MCP transport tests pass. Browser binary missing.
- Typecheck passed; boundaries passed (464 shared sources); Storybook
  production build passed. Hook lint: zero errors, four pre-existing app.jsx
  exhaustive-deps warnings. No browser binary available for interactive,
  visual or accessibility acceptance.
- Handoff: all 62 original changed-file blob SHA values independently rechecked
  against the stated exact parent revision. The user authorized publication
  of this verified checkpoint without rerunning tests; no merge authorized. Previous phase transcripts removed from
  active ledger; preserved at the published Git revision above.

## Implemented capability — exact collection settings intent (A07)

Implemented, source-reviewed and published at
`3da7e99ed13ff16e882a25d4fdafc8b9bf13d594`. The user authorised publication
without tests on 26 December; verification is pending.
The former CLI pre-read assembled a complete settings replacement from the
latest view: retrying identical arguments and operation ID after a peer write
could generate a different fingerprint. Core now accepts a mutually exclusive
`propertiesPatch` alongside the existing full-replacement/reset contract.
The established transactional receipt lookup precedes revision validation and
patch application. Only supplied visibility IDs and order are changed.
UI submits the same intent and retains the admitted revision for uncertain
retries, before checking for a no-op against newer projections. CLI no longer
pre-reads settings to construct a write; MCP exposes the same catalogue schema.
No new operation, persisted field, storage layer or separate policy. Existing
full-replacement fingerprints remain unchanged; an invocation originally
issued by the old CLI must replay its admitted full request, not be translated
into a new partial request. Empty CLI order now explicitly resets only order.

Regression cases authored for CLI exact replay, unrelated settings, invalid
patches, legacy full replay, named MCP schema and retained UI intent. No tests,
typecheck, build or lint run by user direction. This slice requires verification
before claiming qualification. No merge authorised.

## Implemented capability — canonical collection schema (A08)

Source review found three collection-view table definitions and two consecutive
CHECK-constraint rebuilds. The gallery rebuild omitted the Inbox area; a
second rebuild reintroduced it. Older schema 4–20 profiles could return before
either check. One `profileCollectionViewSchema` plus the shared layout column
now owns fresh and rebuilt SQL. One migration checks the actual stored schema,
retains every row and converts only the former layout name; already-current
schemas are left alone. Older upgrades reach the same check on the first open.
The per-layout settings reader and other established historic upgrade paths
remain because real profile equivalence is unknown; no reset or real profile
access is authorised. Extended the existing dual-legacy regression to compare
fresh/upgraded table and trigger SQL and exercise the Inbox. Source-reviewed and published at `d202d8bca15ed64086a16133f2f6c2d211a03437`
without running tests. Do not claim database migration qualification.

## Implemented capability — revision-tagged accepted page projection (B02)

Found a duplicate window cover map plus partial editor writes into page-list
records that did not advance head or sequence. Core and the accepted editor
checkout now use the same page summary projection. Authoritative rebases
publish their exact accepted root, not the merged local/protected draft.
One window index supplies the page cover, gallery preview and guarded
actions; stale list/checkout responses cannot overwrite a newer sequence.
Immediate edited titles are presentation-only, tagged by their accepted base;
the collection panel retains accepted title/cover/head consistency. Cover
receipts reuse an already-current accepted summary or read the current page
once for every cover kind (including removal), never treating picker input as
the saved reference. Existing retry and close/settlement guards remain.
Source changes and targeted regression cases authored for stale lists, drafts
and cover receipts; published at `548a189078a536f90ddae5f4a424d0bc8faec769`
on user authority without tests, typecheck, lint or build. Do not claim
verified UI or release behaviour. Folder-open activity remains a distinct
deferred capability, not part of this projection repair.

## Implemented capability — collection drag origin and destination (B05)

Source review found global resource-ID lookups for selected drag visuals and
global card geometry for destinations. Another pane or sidebar representation
could stand in for a dragged resource; a note-only drag could highlight an
incompatible template folder before Core refused it. Capture the visible,
writable originating collection and selection at press, resolve ghost rows
only there, and use actual hit testing for visible writable same-area cards.
The Notes sidebar tree retains its existing hierarchy/insertion resolver;
Templates cannot target the Notes tree. Revalidate origin, membership and
destination against current projections at release. Reuse the shared
multi-scrollport autoscroller, pointer lifecycle, ghost and existing Core
move/placement path. Consolidate the identical collection and sidebar
indicator stores into the existing DropFeedback owner and remove the
feature-local duplicate. No separate write path, new CSS or new control.
Sidebar single-folder dragging remains tree-only; no new drag capability
outside the collection's existing move flow.

Source-reviewed; targeted regression authored for a duplicate resource in
another pane/sidebar, hidden tabs, overlapping/other-area hit targets,
inert items and stale origin. Neither it nor other tests, typecheck, build,
lint or native interaction checks were run, as directed. B05 is published at `9f4d772c25ac75b70ea20623fc2d8af7003af680`. Real pointer, autoscroll and keyboard/cancel behaviour
remain unqualified.

## Implemented capability — window tabs real-layout auto-hide (B07)

At user commit `95d1df7742beaff1a9e264cd214d172074db1696` the new per-window
`autoHideTabs` preference is persisted by WindowWorkspace, but the redesign
removed its visual consumers. The previous hook and native 40ms cursor
sampling had no effective hidden layout. User clarified on 26 December:
retain auto-hide, expand the page and cover like sidebar/cover collapse,
use a 32px hover trigger and hide after the pointer leaves the topbar.

Keep the new WindowTabs visuals and its saved preference. The existing
Workspace flex column now collapses the tab strip's basis and bottom
gutter to zero, using the shared sidebar/cover layout transition tokens;
Page and cover occupy the actual freed space. No page transform, overlay
trigger, timers, native cursor worker or global native callback.
`useTabStripReveal` owns only in-window transient pointer state while tabs
and auto-hide are enabled. The trigger is the top 32 CSS px over the page
region; measured strip and PageTopBar bounds keep it open through the
topbar (including its gap), with the strip alone for a launcher without
a topbar. Fast top exit is handled by the existing DOM event, not an
outside-window poll. Keyboard-visible focus and the open tab menu retain
visibility; shared overlay ownership prevents moving an open anchor.
The separate bar reveal attribute and unreferenced spring tokens are
retired. Updated old geometry descriptions and product/UX contracts.

Authored source regression for hover threshold, page/sidebar scope, topbar
boundary, fast exit, drag and disabled preference; extended browser geometry
assertions for actual reclaimed space. No tests, build, typecheck, lint,
browser or native interaction checks run by user direction. Actual layout,
focus/overlay transitions and macOS titlebar pointer delivery remain
unqualified. No changes to Core, CLI, MCP or saved window schema.
B07 published at `fc500ded883cb940585963e5a62c9519328806f3` on the B05 parent without tests. No merge.

## Implemented capability — independent window-tab controls (B08)

On reviewing the user's latest WindowTabs design, a dismiss button was
nested in the pane's role=tab Entry, and a split selection invoked both
tab selection and pane selection. Tabs also used the tab ID instead of
the surviving pane ID after a split became single. The auto-hide preference
had only a decorative visual switch, with no announced checked state.

The same visual cell now contains independent sibling selection and close
buttons, in the named Open tabs group. A pressed selection button describes
the active pane (several panes in a split may be visible simultaneously).
The shared Entry, Button, AppIcon and roving focus owners remain; arrows
visit choices, Tab reaches the sibling close. The same icon slot is reserved
and swapped, including in compact cells. Close hands actual close-button
focus to its own choice before removal, so shared recovery selects the
surviving focus target, not a second bespoke focus controller. Frozen
choices expose disabled semantics. Actual pane IDs survive split-to-single
changes. The complete cross-tab pane destination is accepted in one
existing WindowWorkspace/WindowNavigation intent; active-tab pane selection
keeps its current immediate path. No Core, CLI, MCP or saved schema change.

The existing OverflowMenu accepts a boolean checked leaf, supplies the
existing switch appearance and menuitemcheckbox state, and uses the one
menu keyboard/activation owner. The tab feature no longer builds a separate
decorative switch. Retired the unreachable old WindowTabsMenu component
(no source/story callers); kept recently closed navigation history and
reopen operations, not claiming there is a live picker.

Authored isolated regressions for exact destination and invalid pane,
independent close/selection, sequential identity, checked menu keyboard
activation; adapted existing Storybook interaction and browser slot
geometry assertions. No tests, build, typecheck, lint, accessibility
audit or native interaction checks run by user direction. Browser and
screen-reader/native behaviour remains unqualified. B08 published at `05c0f3d55f880cd873b742b4c948f5c4d56534ab` without tests; no merge.

## Cross-cutting cleanup — published; source-reviewed without tests

Reviewed the previous advisory unused report against the current source,
native/bundler entry points, package exports, locked dependencies, styles,
Storybook and direct test imports. An unused export is not necessarily unused
logic: editor commands, dynamic host entry points, declarations and internal
helpers still have live consumers. Retained those owners instead of deleting
them to satisfy the advisory report. Retired the unused blockCommands alias,
the image visibility helper and its thumbnail re-export, and the unreachable
overlay return-target helper/re-export; existing insertion, media presentation,
menu exit and return-focus owners remain unchanged.

User decision: preserve the complete design system, including all 33
previously proposed token removals, for future use. Restored tokens.css
byte-for-byte to the B08 base; theme.css remains untouched. An unused token
alone is not grounds for deleting an intentional design-system definition.
Breadcrumb typography now references the defined shared letter-spacing
token; the checked menu switch and Card story no longer reference
nonexistent fallback tokens. Read PageBreadcrumb and its live app
topbar caller, OverflowMenu and WorkspaceTabs, Card and FolderCardGrid,
AppThumbnail and PageHeaderControls, the image presentation hook and its
thumbnail/progressive consumers, Overlay interaction owner and its live
Overlay/Menu callers, and the editor's insertion plugin and replica.

Removed two unused root testing-library declarations and their twelve
exclusively reached development lock nodes. Removed an unused editor package
Core declaration (no editor source imports it). The runtime's direct
ProseMirror state/tables/view and Yjs test imports now explicitly declare
the existing exact locked versions as devDependencies. Preserved the desktop
composition dependencies and all remaining locked package resolutions.
No npm install or lock regeneration was run. Source inspection is not a
fresh installation check. Updated the active resume guide to remove stale
sample-only, deferred folder pages/Inbox/placement, and inactive topbar
claims; durable product decisions remain in their existing authorities.

## Header attachment and CSS consistency — implemented, source-reviewed

Previous hook lint identified three unnecessary dependency warnings in
NoteView's separate DOM host memos and a missing dependency in its focus
effect. These dependency pairs represented real identity lifetimes; simply
deleting them could share a description or divider portal across pages.
The caller now passes WindowNavigation.viewKey (the same owner already
used by SurfaceRegistry and editor preparation) instead of encoding the
pane identity again in React. One memoised attachment groups the three
header hosts with their actual page/view identity. The existing attach,
detach, mountPageHeaderSlot and portal paths consume that attachment;
the pane frame, retained PM surface, editor/session/history and Core
command path remain intact. Focus subscribes to the owner's explicit
focus revision and checks live ownership inside its effect; unrelated
metadata renders do not create new focus dependencies. No lint suppression,
extra focus controller, key-driven pane remount or duplicate view key.

Read NoteView/Panels, SurfaceRegistry, WindowNavigation/WindowWorkspace
focus and settlement paths, the editor's mountPageHeaderSlot, shared
PageTitleSection/PageDescription/PageDivider and live collection and
note usage. Existing bundled page layout regression is extended to
check metadata host stability, distinct header hosts between two notes
in the same pane, retained editor identity on Back, and unchanged document
history. Authored only; not executed. The four historical warnings are
addressed structurally, not claimed to pass lint.

Reviewed the remaining style variable consumers: the unmatched CSS
definitions are runtime values from CardGrid, GradientGrainy, previews,
Overlay, covers, PickerList, Workspace, Table and Entry; EditableText's
caret-room variable has an intentional documented fallback. Retain
those and all design-system tokens. WindowTabs uses the existing icon
slot and padding tokens to derive the compact cell's 32px width, uses
the existing 16px token for split separators, and removes a redundant
compact inline padding rule. No change to the user's current tab widths,
auto-hide, hover, close hit targets, motion or layout owners. Read
WindowTabs/WorkspaceTabs, Entry and the tab strip styles. No style
computed-state, native, browser, lint, build or test checks run.
Actual visual/keyboard and lifecycle qualification remains pending.

## Historical Structured schema review — implemented, source-reviewed

Reviewed SqliteProfile constructor, sqlite-schema.ts, the marked disposable
path, migration/history/receipt verification, collection property readers,
asset registration and existing runtime fixtures. Current schema is 28;
schema numbers 4–27 are explicitly supported Structured profile versions,
not another product's storage. Schema 3 is a separate marked temporary
development store only; it cannot be opened as an installed profile. Older
or future unknown versions still refuse with UNSUPPORTED_STORE.

Simplified the long enumerations and nested exclusions in the profile
constructor to one bounded integer profile-upgrade gate and ordered
historical thresholds. The same SQL steps run for each admitted old version:
4 adds profile Space tables and restores the initial selection; through 5
adds avatars; through 6 adds lifecycle; through 7 adds avatar receipts;
through 8 adds permanent-deletion schema; through 9 adds creation time;
through 10 folders; through 11 folder editing; through 12 resources; through
13 favorites. Versions 14–20 retain column-based lifecycle, metadata,
receipt and history checks; 21–27 retain the shorter current-column path.
Both use one ensureCurrentResourceColumns owner for the identical five
existing checks. No SQL table/column/index change, schema bump, migration
deletion, new compatibility layer, change to transaction or ordering, or
change to media, Core, CLI/MCP or user profile. Reviewed the old conditional
sets against the new thresholds; all SQL checks, receipt updates, foreign
key fence and verifications remain in their original sequence. No tests
or actual database opening performed.

Retirement assessment: retain collection schema repair (even a version 28
table may lack the Inbox or support the former card name) and
upgradePropertySettings (version 28 can still contain per-layout JSON).
Retain historical folder Archive conversion and receipt retirement,
Space creation/deletion/metadata upgrades and history ownership conversion:
they preserve data or exact replay identities, not a second active API.
Removing them without verifying the actual minimum admitted profile would
reject older valid profiles or lose saved state. No inspection of private
profile data or assumption about its version.

Two concrete evidence gaps remain:
- Fresh folders have the composite (space_id, cover_hash) foreign key to
  space_assets. The schema-23 column upgrade adds cover_hash as TEXT without
  that composite constraint. Existing guarded asset registration remains,
  but actual fresh/upgraded constraint equivalence is not established.
  Existing schema-23 regression checks columns and a linked cover, not the
  composite FK or an uploaded cover. Compare schema/FK/index/trigger shape
  and asset reachability using disposable fixtures before canonicalising.
- The v3 marked disposable importer initializes page_metadata before
  copying old heads; the ordinary resource-schema backfill consequently
  precedes that import. Source indicates imported pages can lack metadata
  until a later changed-root write. The historical storage research records
  a schema-3 import smoke check for receipts/image, but it predates current
  metadata and is not evidence of current equivalence; no current automated
  v3 migration fixture was found. Decide explicitly whether to retire the
  marked disposable import or qualify/repair it; do not infer removal from
  the absence of current fixtures or change the importer untested.

The fresh profile schema still composes some historical SQL fragments; do
not replace them or drop supported versions without comparing the actual
resulting constraints, triggers, defaults, row contents, historical receipts
and reopen behavior. This checkpoint simplifies control flow only, preserving
all admitted development profiles. Design tokens and theme CSS untouched.

## Progress (16 original findings; not a release readiness measure)

10 source-verified and published: A01–A06, B01, B03, B04, B06.
6 published without rerunning tests: A07, A08, B02, B05, B07, B08.
All sixteen original findings and the separate cross-cutting cleanup are
published, including the header attachment/CSS refinement. The schema
control-flow cleanup is implemented and source-reviewed, authorised for
publication in this checkpoint;
it is not release qualification. No tests, typecheck, lint, build, install or native/
browser runs performed after the user's instruction to skip tests.

## Remaining cleanup and qualification

1. Confirm publication of the authorised schema control-flow cleanup,
   checking the latest branch and preserving concurrent user work.
2. Obtain explicit scope and qualification evidence before deleting any
   historical reader or upgrade. Decide on v3 marked disposable support;
   qualify fresh/upgraded constraints and old profile/receipt equivalence.
3. Qualify A07, A08, B02, B05, B07, B08 and the cross-cutting checkpoints
   once checks are authorised. Verify actual rendered CSS states, NoteView
   portal/focus lifetimes and the four historical hook warnings. No removal
   of intentional design tokens.
4. Full pinned/installed owner CLI/MCP and desktop suite, baseline catalogue
   failures, browser/accessibility, macOS caret/close/window chrome and media,
   and manual regression/user acceptance. A fresh locked install is pending.
5. Folder-open activity, task/tag/Trash/link discovery and other deferred
   product features are separate scope, not part of this cleanup.

Prior phase evidence, approved product decisions, and qualified and deferred
checks remain in the historical ledger and linked permanent documents. Do not
treat source review as release or merge qualification. Delete this task ledger
only at the actual merge gate after transferring lasting facts and receiving
merge approval.

Next action: confirm the authorised publication of the schema control-flow
cleanup. Agree whether v3 disposable support needs retirement or
qualification and which scoped checks may run. Full migration equivalence
and runtime qualification remain deferred by user direction; do not
inspect real profiles, merge or retire historical data-preserving paths
without approval/evidence.
