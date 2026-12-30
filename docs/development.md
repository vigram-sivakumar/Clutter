# Development

Run development commands from the user-authorized Structured task checkout.
For active work, reconcile the root `WORK_IN_PROGRESS.md` with the current Git
branch and worktree. The separate Clutter Markdown checkout runs the existing
application.

Install with `npm ci --ignore-scripts`. Root lock contains only the five new
workspaces and their exact reachable dependencies. No CM6/Lezer/Markdown parser,
legacy Tauri frontend plugins or old automation stack is required. Do not run a
blanket npm audit fix or install a new dependency graph to hide a missing lock entry.

| Command | Purpose |
| --- | --- |
| npm run desktop | Start the watched desktop session and reopen its saved workspace |
| npm run desktop -- --new | Build a new native host for the existing development profile |
| npm run desktop:build -- --new | Build and launch a fixed bundle for packaged checks |
| npm run desktop:build -- --new --no-launch | Compile/package/signature-verify without launching a window |
| npm run desktop:reopen | Reopen the last fixed bundle and its Space |
| npm run desktop:check | Facts-only platform/bootstrap requirements; no compilation/pass inferred |
| npm test | Core/editor/storage/transport/React integration tests; Node24.24.0 |
| npm run typecheck | Strict Core/runtime TypeScript checks |
| npm run check:boundaries | Package directions, retired source/dependency absence |
| node tools/check-lifecycle.mjs --prepare | Prepare the bounded native quit-refusal check in a fresh empty disposable Space; [checklist/reset](foundation/rebuild/view-lifecycle-review.md#staged-native-quit-refusal-check--2026-12-17) |
| node tools/check-lifecycle.mjs --prepare-recovery | After verified refusal saves, prepare the same session for [hidden-tab protection and controlled restart](foundation/rebuild/view-lifecycle-review.md#staged-hidden-tab-protection-and-controlled-restart--2026-12-17); no rebuild |

Root and runtime-workspace `npm test` use `tools/test.mjs`, which selects the
same pinned runtime as desktop. Its single checked-in lock is
`packages/desktop-runtime/src/host/runtime-lock.json`, consumed by bootstrap,
build, bundled owner and test runner. On macOS it reuses desktop's checksum-verified
archive cache when the current Node version differs; it does not change global
Node. On other platforms, install/run Node24.24.0 explicitly. Test-runner options
are forwarded, for example `npm test -- --test-name-pattern='bundled launcher'`.

The branch-scoped `.github/workflows/structured-runtime.yml` runs that same
suite on a clean Linux runner after `npm ci --ignore-scripts`, typecheck and
package boundaries. It reads the Node version from the existing runtime lock.
It excludes Storybook, browser, icon geometry and native presentation checks;
a hosted runtime pass does not establish native Mac acceptance.

[Runtime run 51957195633](https://github.com/vigram-sivakumar/Clutter/actions/runs/51957195633)
qualified exact source `508c869c9ab51c82fdc18540e739cc2c9c079b53` on
26 December 2026: clean install, typecheck, 464-source boundaries and all
551 runtime tests passed on pinned Node24.24.0/Linux, with no failures or
skips. The earlier 60 listener-blocked cases all have passing named entries.

For day-to-day frontend work, run `npm run desktop` from a Mac Terminal and keep
that Terminal open. CSS changes update in the existing window. React/JavaScript
changes request application quit through the existing all-window save/protection
guard, then reopen the same window identity and Space automatically. A refused
close keeps the app and watcher running. Ctrl+C or Ctrl+X in that Terminal
requests the same guarded quit. Cmd+Q ends the development session too.
In the watched dev window, press Option+Command+I or choose Inspect Element
from the context menu to open Web Inspector. Builds made before Inspector
support was enabled require one rebuild with `npm run desktop -- --new`.

The watched session has its own `development.json` locator alongside the fixed
bundle's `latest.json` under Git metadata. Its first run builds the native host.
Fresh builds use the development app identifier's profile at
`~/Library/Application Support/com.clutter.structured.desktop.dev/profile/`.
The profile contains `clutter.sqlite` and media. An empty profile shows the
ported welcome screen. Enter a Space name to continue. Reopening an existing
locator retains the profile or disposable Space it already points to.
After native host changes, use
`npm run desktop -- --new` to rebuild. Core/runtime source changes also need a
fresh build so the immutable owner bundle matches them. The watcher uses the
recorded Core/runtime input hashes to reject frontend builds after those
inputs change. The watcher reports the required full rebuild instead of serving
a frontend with a different API contract from its running owner. Ordinary UI
and CSS changes retain their existing live-update behavior. Normal development
and `--new` preserve the app-managed profile; `--disposable` explicitly selects
a separate temporary test database and does not delete the normal profile.
The development window uses the existing owner/API/SQLite path and a loopback
esbuild server for frontend assets;
the fixed bundle retains its checked resources and integrity verification.

The shared native window builder uses 1020x920 initial and 600x500 minimum
dimensions. macOS uses a decorated Overlay titlebar with hidden title and
the original system traffic lights positioned by the existing desktop sidebar
motion adapter (`apps/desktop/web/traffic-lights.mjs` and
`apps/desktop/src-tauri/src/macos_traffic_lights.rs`). The builder does not install
a competing traffic-light inset. Fully collapsed controls are explicitly hidden
and parked inside the window after their exit settles. Public AppKit resize
notifications refresh the cached motion inside the native tracking loop. System
recording/sharing indicators remain system-owned; their anchoring and live resize
still require observation in a rebuilt macOS app. See the
[window top layout](architecture.md#window-top-layout).
The Page has a 6px outer gutter; the 40px tab strip and its 6px bottom gutter
collapse in real flex layout when auto-hide is on and the pointer is away.
The in-window hover region follows the page’s 6px outer gutter; it and the
topbar boundary are owned by shared UI, without background native cursor sampling. See
[window top layout](architecture.md#window-top-layout).
The Page topbar sits above the document content and uses main’s medium
control height and 6px padding. Tauri's built-in window drag regions supply
dragging and native double-click behavior. Over the Page, the topbar uses
Tauri's subtree drag region so the breadcrumb button can receive clicks.
Only its two window gesture permissions are granted to the exact loopback
frontend and our window labels. System theme selection happens before the
existing startup reveal.
Other platforms retain standard window chrome.
No whole-window transparency or private AppKit API is used.

A stationary click on an overlay's drag strip dismisses it immediately, through
the same path as an ordinary backdrop click. The first click of a double-click
also dismisses the overlay. Native dragging and double-click behavior remain
Tauri-owned; the overlay leaves press/release events alone and excludes moved
window gestures from click dismissal.

For the native shell check, close the previous development session normally and
rebuild with `npm run desktop -- --new` when native source has changed. Confirm traffic lights,
drag/double-click in the empty header, minimum resize, fullscreen enter/exit,
Light/Dark changes and editor interaction below the header. Check a child window
when the replacement UI exposes that action. Automated DOM/build checks do not
qualify native geometry or gestures.

The native runner bootstraps checksum-pinned Node24.24.0, requires the previously
verified existing Rust1.90.0/Xcode environment, copies exact checked-in native
manifests/locks, uses npm ci and locked Cargo acquisition then locked/offline compile.
Its generated projects, runtime, bundles and locator live under Git metadata
clutter-structured53; nothing under node_modules/build outputs is source evidence.
No old experiment project/report/cache is required. Native dependency root crate names
remain the exact exported locked identity; this is one host, not a second app.
The approved macOS termination adapter directly pins objc2 0.6.5 and objc2-app-kit
0.3.2, already present in that lock. Root references and checked-in provenance
hashes are updated; no registry package version changed. Its delegate proxy uses
public Cocoa APIs and the same all-window guard. Force Quit is outside that check.

For checks that require a fresh disposable Space, use
`npm run desktop -- --new --disposable`. Reopen requires an existing session.
For fixed-bundle checks, compile
source changes with `npm run desktop:build -- --new`; reopen reuses that bundle.

The profile workspace lists saved notes and shows the active Space name.
The Create menu writes a new note through Core. Disposable development
sessions retain the sample sidebar. Profile startup reveals the shell before
preparing a restored editor. Save and recovery controls used in earlier
capability checks are retained in test fixtures. See the current
checkpoint before reproducing a historical UI checklist.

## Local component quality tools

These account-free development checks use a separate preview; they are not
part of the desktop app, and never open a real Space or write user data.
Storybook telemetry is disabled. Install the locked packages with
`npm ci --ignore-scripts` as usual, then install the browser once with
`npx playwright install chromium`. Use the existing pinned Node runtime
for the standard application test suite.

| Command | Purpose |
| --- | --- |
| `npm run storybook` | Component catalogue on localhost:6006, with light/dark theme and axe accessibility panel |
| `npm run storybook:build` | Build the catalogue into ignored dist/storybook |
| `npm run test:browser` | Every story's render, `play` function and axe scan in both themes, plus real-pointer interaction specs. It starts its own catalogue on loopback; set `CLUTTER_STORYBOOK_PORT` when another catalogue already holds 6006 |
| `npm run lint:hooks` | UI React hook rules and dependency warnings |
| `npm run check:unused` | Advisory Knip report; dynamic native/bundler entrypoints and test imports require source review before removing anything |

The preview imports the actual `packages/ui/src/App.css` and shared component
implementations; no duplicate CSS or feature behavior is maintained. Every
component folder has a story, and the design-token catalogue is built from
`tokens.css` and `theme.css`. The [shared component contracts](architecture.md#shared-component-contracts)
and their [verification requirements](foundation/AGENTS.md#shared-component-verification)
say what a component change must prove. Do not treat package installation, a
story or an axe scan alone as component acceptance. Preserve the existing
emitted-app tests, Core/CLI/MCP coverage and the required target macOS/WKWebView
observations. The existing boundary checker remains the architecture authority.
Knip is advisory: its dynamic native and bundler entry points need source review
before anything is removed. Hosted Chromatic and Sentry are not configured.
Story interactions use
`storybook/test`; the runtime's direct ProseMirror/Yjs test imports are
declared as exact test dependencies at the runtime workspace. Package lock
entries for actual desktop composition and runtime entry points are not
removed solely because an import scan misses them.

### Scheduling picker catalogue

Components/Schedule picker/Playground renders the reusable SchedulePicker
with the actual Calendar, Entry, Input and Button controls. With time and repeat
starts with both fields populated; In popover uses the shared modal Overlay.
No date demonstrates the disabled optional fields before choosing a day.
Use the catalogue theme toolbar to compare light and dark.

The final 256px component holds a disposable draft. Selecting a date keeps it
open; Time and Repeat replace Calendar within the same surface. ScheduleTimeMenu
offers No time and 96 quarter-hour choices in time order; a custom time sits
in its place between them. Typing selects
live: 9/09 selects 09:00; 09:1 selects 09:15; 09:3 selects 09:30; 09:4 selects
09:45. Raw text/focus remain unchanged. Native nearest-edge scrolling leaves an
already-visible matching row still and reveals a clipped row with minimal movement.
Opening Time on an unset draft stages 09:00 and puts the caret at the end
of the input. The input has no clear button; clearing its text or the Time row's
dismiss removes time immediately. Unmatched/incomplete input keeps
the previous choice; complete valid custom times remain supported. Back keeps
the live picker draft; preset click or optional Enter returns to Calendar.
Only main Done applies that draft outside the picker. ScheduleRepeatMenu
offers presets in the final Every… sentence style; Custom expands inline with a
number interval, shared OverflowMenu unit choices and optional weekly day buttons.
Ending controls are absent. Custom Done stages the rule and returns to Calendar;
only the calendar's Done emits date/time/repeat together. Individual clear buttons
remove time/repeat; the footer Clear removes the whole draft schedule. Dismissal
discards the draft. The caller mounts a fresh draft for each opening.

Both menus reuse Menu/MenuItem/MenuGroupTitle and Menu.onBack; Overlay owns
layered dismissal/focus. Native input pattern/validity owns time syntax; the shared
preset projection resolves admitted prefixes without a second time parser. IME
composition does not publish intermediate selections, and the shared keyboard
guard preserves composition and modifier ownership.
Input.css hides number steppers globally while retaining native min/max/step.
Structural date pieces use the shared calendar format helper. Monthly/yearly
rules retain previous-valid-day policy; Core still owns recurrence calculation.
The emitted wall time remains presentation input pending future command/zone
integration. Daily Note callers remain date-only Calendar compositions.
Story state is synthetic; no task, persistence or notification wiring is implied.

The existing story contracts now follow replacement menus, live prefix selection,
unchanged typed text/focus, immediate clear, Back/optional Enter/choice staging,
nested unit selection/Escape and final Custom controls. Obsolete inline
time and ending-control assertions are retired. All contracts and runtime/visual/
accessibility checks remain UNRUN for this cleanup, at the user's instruction.
The real-browser interaction contracts also cover native select-all/replacement
in inline and modal Time inputs, visible-row scroll stability and clipped-row
reveal. These additions are UNRUN; the reported browser Storybook Cmd+A failure
has no identified source blocker and remains pending reproduction.

### Task schedule pill catalogue

Components/Schedule pill renders the controlled scheduling trigger. Empty is an
xs 20px square; DateOnly, WithTime and Repeating demonstrate persistent due labels
and the trailing repeat button. All controls use existing Button filled/xs props.
Caption/glyph slots are 12px, gap/end padding 4px, with native Button state paint.
The rounded group fill matches the surface-hover role in breadcrumb parents.
The shared date formatter/clock supply Today/Tomorrow/calendar labels and optional
localised wall-clock time without constructing an actual due instant.

Editor/Task/CompletionProgress shows the undated control after its count, revealed
on task hover or keyboard focus and retained while its modal picker is expanded.
ScheduleDate, ScheduleWithTime and RepeatingSchedule show dated controls that stay
visible at rest. ScheduleInteraction covers staging/clear and retained trigger
identity; real-pointer contracts cover actual hover/open retention in both themes.
All new contracts remain UNRUN. These are controlled presentation examples only.

### Design tokens

The global roles in tokens.css use text-page/lh-page/ls-page for document/page
typography, editor-indent for block indentation and text-underline-* for link
decoration. The old Markdown-named definitions and obsolete marker/block surface
tokens are removed, without aliases. This changes names, not the current visual
values; the complete intentional heading scale remains available. Medium-size
tokens (radius-md, height-md, icon-md and shadow-md) retain their existing meaning.
The Tokens catalogue reads the production CSS declarations directly, so it picks
up these names/removals without a second table or generated catalogue file.

### Editor block catalogue

The Editor stories mount `createEditorReplica` through the browser entry and
reuse `App.css`, schema rendering, selection/handle plugins and rich NodeViews.
Paragraph covers empty, filled, wrapping, formatting, indentation, selection,
read-only and narrow-width states. The Reorderable story exposes actual gutter
hover, selection and dragging for the existing real-pointer interaction spec.
The toolbar changes the theme; story controls change the sample, width and modes.

Editor/Blocks/Comparison is one fifteen-block document with all three headings,
Paragraphs, bulleted parent/child, a numbered pair, Quote, Divider and Task with sample progress.
Only the wrapped Paragraph and Task start selected through the existing block-
selection API; the selected control removes that initial selection. Width and
the shared light/dark toolbar remain. The former Mixed composition is folded
into Comparison. The manual 8px story gap and comparison class are removed.
All spacing comes from production Editor.css: default 4px, H1/H2/H3 entry
24/20/16px and heading exit 4px. One top margin on the following block resolves
each boundary, with zero bottom margins and no first-body or nested-task gap.
The page title keeps its separate clearance. Selection paints the actual block
surface and excludes the gap; Task controls/details share that surface.
There are no copied blocks, spacer nodes, alternate selection or Core wiring.

Editor/Heading/Heading1, Heading2 and Heading3 expose the three variants directly;
Playground provides level 1–3, filled/empty/wrapped, width/read-only/selection
controls. Typography uses existing tokens at 24/32, 20/28 and 16/24px. Spacing
shows adjacent headings and the first-body rule; Editable uses real history.
Empty shows the level-specific Heading 1/2/3 prompt and has an authored typing/
undo contract. One replica placeholder plugin projects page/task/heading prompts
as view-only decorations. EditorStage includes its padded margins in the existing
marquee canvas and excludes preview captions/status as editor UI. The real-pointer
gutter/caption contract and all new placeholder contracts are UNRUN.
The creation catalogue uses the same three levels. Stored higher-level headings
remain readable without a content rewrite. Editor/List/Bulleted
and Numbered use the real flat schema and pure list-markers projection. The trial
uses 28px minimum, 2px vertical/6px horizontal padding, 24px slots/body line
height, 15px text, 4px radius and 8px leading gap. Numbers centre in fixed 24px
columns; oversized labels ellipsize without changing content origins. Full labels
remain in data-marker. NumberedLong shows 1–22 and NumberedThousands exposes the
oversized-label case. The shared-reference/hidden-pseudo sizing is retired.
Normal replicas and bounded read-only previews share the sole derived counter.
All updated contracts remain UNRUN; no tests/builds/runtime checks ran.

Editor/Quote/Playground uses the shared EditorStage and real retained replica.
Empty, Wrapped, Multiline and Keyboard expose its prompt, wrapped rail, explicit
inline break and shared editing behaviour. Variant/width/read-only/selection
controls remain available. Paragraph/Multiline also shows a real hard_break.
Quote has one inline content hole, 15px/24px text and a 3px rail left-aligned
in the 24px slot. Outer clearance is 2px vertically and 6px horizontally.
Enter creates Paragraph; Backspace at offset
zero converts without joining another Quote. The generalised text-block owner
shares body Shift+Enter and list marker conversion, retaining table/title guards
and slash priority. Quote participates in slash insertion, both accepted-content
validators and foreign-text history protection, using the existing Core path.
New keyboard/undo/save/HTML, CLI/MCP and Storybook contracts are authored UNRUN;
no tests, builds, typecheck, lint, boundary, browser or native checks were run.

Editor/Divider has Playground, Geometry and Keyboard over the existing separator
node and EditorStage. Controls show standalone, between paragraphs, after heading
and indented fixtures, plus read-only/selection/width. The native empty hr uses
the shared 28px frame with a restored straight 1px line, centred and inset 6px
at each end. editor-divider-mask defaults to none; editor-divider-stroke-height
aliases space-1. PenDrawn retains the optional original 2px rounded pen stroke
through hr-handdrawn-mask and an 8px band, selected by story-level token overrides.
The penDrawn control can combine it with narrow/read-only/selected fixtures.
Default stories, Comparison and bounded read-only rendering use the straight line.
Both paints use editor-divider-color (neutral-600 dark / neutral-300 light,
matching main) and the shared production/drag CSS. Header PageDivider is unchanged.
Object selection paints the frame without an extra outline. Existing object
keyboard/history handles Enter/deletion; external handles centre on the row.
Geometry, full-frame pointer, history/save/HTML and Quote clearance contracts are
authored UNRUN; the mixed-block Comparison uses production margins throughout.

Editor/Image adds Playground, Selected, ReadOnly, Unavailable, Geometry and
KeyboardActions over the real image NodeView and offline sampleWide image.
Controls vary fixture/read-only/selection/width. Image actions report requests
in the preview only; they do not perform file operations. Comparison includes
one image after the final Paragraph and now has fifteen body blocks. Images
reuse common spacing/selection and default 4px block radius, with 6px padding on
all sides. Image pixels and the selected pixel overlay use explicit 2px corners.
The figure fills available width; the image fills the space inside the 12px total
horizontal padding, preserving its aspect ratio even when enlarged. Hover/focus-within reveals ButtonGroup
(2px padding) with small Buttons and 14px icons, 12px from the block top/right
(6px frame padding + 6px image inset). Replace uses refresh; Delete ghost-danger.
Group radius is radius-sm (6px); existing ButtonGroup rules derive concentric
4px child radii after its 2px padding. Only this instance overrides the radius.
Small icon buttons have 24px height, aspect-ratio:1 and zero padding, defining
24px square boxes; group height is 28px. Rendered geometry is UNRUN.
Existing PM object selection, Enter continuation and deletion remain. Source and
whitespace review only: tests/builds, play functions, pointer hover, axe, native
and visual qualification were not run, per user instruction.

The new space-3 primitive also replaces nine matching spacing/offset declarations
in PageCover, StackedBreadcrumb, CalendarDate, Input, EditableText and SpaceDetails.
Their computed dimensions do not change. Literal pixel expectations/prose and
existing semantic elevation recipes remain intentional; editor padding stays
derived from its frame and slot roles.

Paragraph/Heading/Quote/List share a toDOM content spec and the real editor-block row
class with Task: 28px minimum, 2px vertical/6px horizontal padding, 4px radius and no content inset.
List text uses the 24px band; headings use their per-level line heights, so
larger headings grow naturally. External handles read the actual first line.
The five global gap roles alias existing space primitives; nested lists use the
common gap until a relationship-specific rule is approved. Authored heading/list
DOM mapping, HTML roundtrip/history, three-level slash menu and Storybook
typography/margin/geometry contracts remain UNRUN under the no-tests instruction.

Task uses the production task NodeView and a real nested task-title replica,
with filled, empty, completed, task-page, wrapped, indented, selected, busy,
loading, retry, inactive and read-only samples. CompletionProgress,
CompletionNotStarted and CompletionFinished show sample counts through the
existing Progress; WithoutDetails/Geometry show no metadata gap and a 28px row.
OpenWithoutContent and OpenWithContent show the xs (20px/default 16px glyph) task action.
At rest only a task with hasContent shows the actual shared NoteCard task variant
at its default 20px height, without another filled circle;
hover anywhere on the row replaces that with the foreground arrow. Without
content the resting action is transparent/non-pointer-interactive, with its
20px box and 24px-minimum slot reserved. One shared Button retains the same
DOM/Tab stop through swaps. Keyboard focus reveals its arrow through shared
input modality. The arrow keeps foreground-primary fill, surface-primary inverse
glyph and opacity-high (75%); button hover/focus brings it to 100%. The additional
secondary-foreground appearance and colour-transition extension are removed.
TaskBlockActions composes Button/AppIcon/NoteCard and reuses existing round
foreground CSS classes for the arrow. No RoundIconButton API or drawing changes.
RoundIconButton delegates all icon
sizes to AppIcon's 16px default; the old xs-specific 12px constant is removed.
Components/Button/ForegroundRoundIcon covers both glyphs and disabled state;
RoundIcon checks the common default icon size.
The existing pointer spec covers actual hover/focus paint and both task content
states, reserved slot geometry and unchanged text position in both themes (UNRUN).
The Boolean hasContent story control
changes presentation only, never the task document or accepted state.
Completion/conversion callbacks
change controlled preview metadata and opening reports an ID; these are not
Core operations or persistence tests. Titles use the real PM/Y history and the
note's shared ordered-history object. TaskPage now includes a non-empty hidden
body and keeps the title editable, including edit/Undo and trailing-button
navigation. ReadOnlyTaskPage covers the same body in read-only mode. Page-enabled
titles use the same live EditorWorkspace session and title-only PM filter;
the alternate title-link renderer is removed. Converted-page structural exit
guards remain unchanged. The fixture retains title replicas across
view removal until disposal; it does not recreate content on ordinary edits.
New task creation, saved title settlement, recurrence, conflict and navigation
flows must still be verified through the existing app/Core/CLI/MCP paths.

Paragraph/Task Geometry stories exercise 28px minimum, 2px top/bottom and 6px
left/right padding, 24px slots/line height, 4px radius, 8px leading gap and 72px
trailing gap. The task adapter uses default Checkbox (16px SVG/20px target),
centred in a 24px slot: visible SVG clearance is 6px above and 10px left.
Paragraph/Quote start at 6px; exact text ink clearance depends on font metrics.
This trial does not provide equal optical spacing. No production runtime check
was run. Comparison and existing component contracts describe the trial.
Selected blocks use that same radius-xs token, including both mixed-comparison
blocks. Task uses the same
shared Checkbox adapter as the app. The approved 29 December trial sets actual
Paragraph/Task title line height to lh-page-body (24px), with zero
inner vertical padding. Geometry assertions target those actual text nodes,
including the inline h1's font-reset cascade. Headings/lists now share the
structure as described above; native wrapped-caret behaviour is unverified.
Existing pointer contracts cover wrapped
slot/handle alignment and collection/editor marquee paint parity. The paragraph
content column/text span are produced by the real schema, not by the stories.
The Task NodeView places its actual title root and optional details inside
the same content-column layout. Details are non-editable, aligned under the
title with a 4px gap, and inherit the 12px caption tokens. Details have a 20px
minimum height with no bottom padding; items are centred vertically and left
aligned. An empty slot still takes no space. UI-owned TaskBlockDetails
and TaskBlockActions reuse Progress, Button, AppIcon and task NoteCard through the injected
renderTaskControls adapter (both app and preview supply it). Only preview samples
supply progress, hasContent and SchedulePill sample state through an optional
renderDetails content slot; there is no Core count/content/scheduling wiring.
Existing production conversion/open/retry callbacks are preserved. The native-caret
and saved-model/DOM mapping checks remain separate from layout assertions.
Inline tasks mount the existing slot directly through ProseMirror's supported
mount option. Geometry checks target the actual title band, not only its outer
container; the existing pointer case measures the first text range as well as
the control/handle bands. The body remains hidden inline. These assertions do not
constitute executed native visual evidence; see the branch ledger.

`editorSamples.mjs` contains synthetic document inputs. `editorPreview.mjs` seeds
an initial Y document with the library conversion and shared root prefix, then
uses the production browser codec/replica. The fixture is local and disposable;
edits are not saved to a Space. React owns the host/status only. Changing a story
option starts a new fixture, while ordinary typing stays in the existing replica.
Pending setup and mounted editors are disposed when a story changes or unmounts.
Play contracts and pointer specs do not imply they have run; see the branch
ledger for executed evidence. Saved-data/CLI/MCP and native checks remain separate.

### Adding or changing a shared component story

1. Put the story in `tools/storybook/stories/<Component>.stories.jsx`. A named
   export is a story, so helpers belong in `tools/storybook/storyHelpers.jsx`
   or a neighbouring module. Import the production component; use
   `storybook/test` for `expect`, `userEvent`, `screen` and `fn`.
2. Put behavior in a `play` function. A story that needs hover, hit-testing or
   focus-visible behavior is driven by a real pointer in
   `tools/playwright/interactions.spec.mjs` instead.
3. Run `npm run test:browser`. A new axe violation is fixed at the component.
   Only an existing production finding goes in the allow-list in
   `tools/playwright/catalogue.spec.mjs`, with its reason.
4. Stories use fixed dates, local stand-ins for Unsplash images and no network,
   so results do not depend on the day or the connection.

## CLI and MCP Space commands

The bundled command uses its own pinned Node runtime. It connects to the
app-managed profile and can start its owner without an app window or a
development session path. The default macOS profile stays under
`~/Library/Application Support/com.clutter.structured.desktop.dev/profile`.
Desktop startup and the CLI use the same private `connection` directory beside
that profile. `CLUTTER_PROFILE_ROOT` selects an isolated root for qualification;
it must be a canonical private directory.

From a built app, run `Contents/Resources/CoreData/bin/clutter --help`. Run that
executable with `cli install` to create a command wrapper in `~/.local/bin`, or
use `cli install --directory DIRECTORY`. This explicit action refuses existing
files and prints PATH guidance when needed. It does not edit shell profiles.
The app does not yet expose a graphical command-installation action.

```sh
clutter spaces list
clutter spaces create "Work" --emoji "🍊"
clutter spaces rename SPACE_ID "Studio"
clutter spaces avatar SPACE_ID --file /absolute/path/avatar.png
clutter spaces avatar SPACE_ID --clear
clutter pages list --space SPACE_ID --json
clutter spaces delete SPACE_ID --confirm-name "Studio" --no-input
```

Find the Space ID below its name in Settings; the adjacent copy button copies
the full value. Names must be unique to serve as a CLI target. Prefer IDs in scripts. Omit a new
name in an interactive terminal to receive a prompt. Permanent deletion requires
the exact current name at the prompt or through `--confirm-name`. The adapter
forwards the same Core command used by Settings. Mutations accept
`--operation-id ID`. If a result is uncertain, retry identical inputs with that
ID; a new ID is a new operation. CLI errors include the assigned operation ID.
JSON mode emits the result value on success and
`{ "ok": false, "error": { "code": "...", "message": "..." } }` on failure,
with an optional operation ID. Exit status is zero for success and nonzero for
failure. `--json` and `--no-input` never prompt. Help works offline.

Space creation, list, rename and avatar-update results include `createdAt` as a
UTC ISO string such as `2026-12-18T10:11:12.345Z`. Core assigns it once; exact
retries return the original value. Clients cannot supply or edit it. For Spaces
created before recording began it is `null`. Human CLI output labels unknown
dates as `Unknown`; JSON and MCP retain null. The date is not shown in Settings
or other graphical UI yet.

Bare `clutter` in a terminal starts a persistent command session. Use the same
commands without the executable prefix. `spaces use "Work"` selects its
terminal context; `pages list` can then use that Space. It never switches an
app window. Use `help` and `exit`, Tab completion and command history. Context
lasts for that terminal session. If another client deletes it, the next scoped
command clears the context and requires another selection.

Configure an MCP client to launch `clutter` with the single argument `mcp`.
When PATH is unavailable to that client, supply the absolute executable path.
No development token, temporary directory or per-Space enrollment is needed.
Named tools are `clutter_space_list`, `clutter_space_create`,
`clutter_space_rename`, `clutter_space_delete`, `clutter_space_update` and
`clutter_space_avatar_read`. Input schemas derive from the Core catalogue.
Writes require a caller-supplied `operationId`; deletion also requires
`confirmationName`. `clutter_command` retains advanced raw Core access.
Results include JSON text and structured content, with `isError` for rejected
operations. The official SDK owns protocol negotiation and bounded stdio.

```sh
clutter access status
clutter access enable --read-only
clutter access enable
clutter access revoke
```

These controls manage one connection for the local user/device across Spaces.
Enable rotates its credential, requiring existing clients to reconnect.
Revocation takes effect on the next request; already admitted work can finish.
Private OS-owned files are the local trust boundary. Another process running
as that user is trusted. This slice does not add individual AI-client identities
or a graphical permissions screen. Installed qualification is macOS ARM64.
Windows distribution, notarization and broader installed security and durability
gates remain open.

An idle owner from another bundle can hand over after pending work has drained.
An open window prevents automatic handover. Quit those windows before launching
a different build. A foreign endpoint never creates a fallback writer.

### Shared recurrence query

`recurrence.next` is a read-only Core calculation, available through raw CLI and
`clutter_recurrence_next`/`clutter_command` MCP. It never alters a task; task repeat configuration and completion use
the existing page.create/task.update commands below. The original `anchor` stays fixed; `after` is a strict cutoff.

```sh
clutter command '{"apiVersion":1,"method":"recurrence.next","anchor":{"type":"date","date":"2027-01-31"},"rule":{"frequency":"monthly","interval":1,"invalidDate":"previous"},"after":"2027-02-28"}' --json
```

This returns `{"next":{"type":"date","date":"2027-03-31"}}`. A timed anchor
uses the same `{type: time, at: canonical UTC, timeZone: original named zone}`
value as a task due date, with a canonical UTC cutoff. Hourly needs a timed
anchor. All-day calculations use plain calendar days, independent of host zone.
Future presets compose data:

| Preset | Frequency | Interval | Weekdays |
| --- | --- | --- | --- |
| Hourly | hourly | 1 | — |
| Daily | daily | 1 | — |
| Weekdays | weekly | 1 | MO, TU, WE, TH, FR |
| Weekends | weekly | 1 | SA, SU |
| Weekly | weekly | 1 | — |
| Every 2 weeks | weekly | 2 | — |
| Monthly | monthly | 1 | — |
| Every 3 months | monthly | 3 | — |
| Every 6 months | monthly | 6 | — |
| Yearly | yearly | 1 | — |

Monthly task callers must select `invalidDate: previous` to clamp a short month
and restore the original day later. The generic calculator also supports
`invalidDate: omit`; yearly task leap-day UX is not decided by this capability.
Optional `end: {type: count, count: N}` counts scheduled matching occurrences
from the anchor, including a matching anchor, rather than task completions.
`end: {type: until, value: DATE_VALUE}` is inclusive and must match the anchor's
date/time kind. Omission means no end. Intervals and counts are bounded to
1–10000; nonempty unique `weekdays` are supported for weekly rules.

Timed calendar recurrence uses the original zone's wall time; the library
omits nonexistent local times at a DST gap. This describes the calculation,
the same policy used by configured task rules; graphical picker controls remain later. Failures refuse with
`RECURRENCE_UNAVAILABLE`; `next: null` means the rule has no remaining occurrence.
No background timer, notification or custom date-arithmetic fallback is added.

### Task queries

Human `tasks list`, named `clutter_task_list` MCP and raw/generic `task.list`
share the accepted-state Core read. No notification, opening activity or task
mutation occurs. Examples:

```sh
clutter tasks list --space SPACE_ID --json
clutter tasks list --inbox --space SPACE_ID --json
clutter tasks list --note NOTE_ID --space SPACE_ID --json
clutter tasks list --day 2027-03-12 --time-zone Asia/Kolkata --space SPACE_ID --json
clutter tasks list --focus --space SPACE_ID --json
clutter tasks list --completed --space SPACE_ID --json
```

Raw/MCP `filter` is `{type: all}`, `{type: inbox}`, `{type: note, noteId}`,
`{type: day, day: YYYY-MM-DD}` or `{type: focus}`; omission means all. The first
four include both completion states unless optional `completed` is supplied.
Focus always excludes completed tasks and rejects `completed: true`. Human CLI
accepts one view flag and optionally `--completed`/`--incomplete`.

Results contain `tasks`, optional `next` and `context: {now, timeZone}`. A task row
has identity/title/accepted head and sequence, full task state, optional cover
reference and derived `dueToday`/`overdue`, without its body. Tasks with no due
are never overdue. Dated tasks outside notes stay in Inbox. Inactive tasks and
tasks under trashed notes or folders are excluded, across existing note roles.

Day filters the current due date in the requested zone, rather than completion
history or future repeat expansion. Optional `now`/`timeZone` (human `--now` and
`--time-zone`) override read classification only. Defaults come from Core's
clock/local zone; returned context can be retained for pagination. Use
`afterId: next` (human `--after`) with `limit` 1–100 (default50), the same filter,
completion selection and returned context. Identity order is transport order,
not a sidebar sort. Results are live accepted reads, not a multi-request snapshot;
refresh after peer changes, moves, Trash/restore and repeat advancement.

### Task page commands

Tasks are independent pages with completion state in the same Core
page/root path. Omit the destination for Inbox. Create them with the human CLI
or `clutter_page_create` using
`kind: task`. `clutter_task_update` exposes the existing guarded task command;
human Complete/Reopen calls that same command. These entry points do not open
or navigate a graphical window.

```sh
clutter tasks create "Review designs" --body "Keep the reference notes" --space SPACE_ID --operation-id CREATE_ID
clutter tasks create "Review brief" --note NOTE_ID --note-head NOTE_HEAD --space SPACE_ID --operation-id NOTE_TASK_CREATE_ID
clutter pages read TASK_ID --space SPACE_ID --json
clutter tasks complete TASK_ID --head CURRENT_HEAD --space SPACE_ID --operation-id COMPLETE_ID
clutter tasks reopen TASK_ID --head COMPLETED_HEAD --space SPACE_ID --operation-id REOPEN_ID
```

Recurring tasks reuse the shared rule and original anchor, preserving the same
body. Complete advances due and leaves the task incomplete. There is no repeat
completion-log or repeat Undo feature. The existing immutable revisions and exact
receipts remain intact. Configure a schedule separately from completing it.

```sh
clutter tasks create "Monthly review" --due 2027-01-31 --repeat '{"frequency":"monthly","interval":1}' --space SPACE_ID --operation-id CREATE_ID
clutter tasks repeat TASK_ID --head CURRENT_HEAD --rule '{"frequency":"weekly","interval":1,"weekdays":["MO","TH"]}' --space SPACE_ID --operation-id SET_REPEAT_ID
clutter tasks repeat TASK_ID --head CURRENT_HEAD --clear --space SPACE_ID --operation-id CLEAR_REPEAT_ID
```

`repeat` in page.create/task.update accepts that rule; null in task.update stops
repeat while retaining due. A due date is required. Monthly rules use the last
valid day in a short month, then restore the original anchor. Core skips missed
slots using the later of completion and current due, so early completion still
advances past the existing deadline. Date-only completion uses Core's current
local day; timed rules keep their original zone. Finite rules finish at their
last due date when no next occurrence remains. Rule edits preserve the original anchor. An explicit due edit re-anchors
a retained rule; clearing due clears repeat. Omitted fields are preserved.

Read the current `head` before a new change; retain the same head, inputs and
operation ID for an uncertain retry. CLI creation derives a stable task ID from
the Space and operation ID unless `--page-id` is supplied. `pages read/edit`
accesses the task's title/body/properties/cover through existing page commands.
Completion/reopen preserves those details, attachments and identity. Notes
refuse task completion with `TASK_REQUIRED`. Inbox tasks cannot undo page
conversion into inline presentation. Note-owned tasks retain their existing
inline conversion/history path.

Older standalone roots without task state read as initially incomplete,
page-ready Inbox tasks through the shared Core default. Reading and reopening
the profile do not rewrite their accepted bytes, historical heads or exact
receipts; the first semantic edit persists the field. These defaults do not
guess due dates, recurrence or historical completion times.

Selected-note creation uses `--note` and `--note-head` together, with a stable
block ID derived from the Space and operation ID. Named/generic MCP and raw CLI
use `page.create` with `kind: task` and `inNote: { noteId, expectedHead, blockId }`.
Choose a unique block ID in that note. Core appends the block and creates the
independent page in one transaction; both heads are in `changedHeads`, and
`pageId`/`head` refer to the task. A task page cannot be the destination.
Destination scope, Trash and head guards refuse without falling back to Inbox.
Existing template/Daily Note body eligibility is preserved; no Daily Note is
automatically created or selected. The GUI picker eligibility is a later UI slice.
The host settles retained note edits before admission. If this changes its head,
read and review the destination before retrying a refused creation with a new
head; an uncertain result always uses the original complete input. Exact accepted
replay returns its old receipt after later note edits or Trash. Permanent purge
retires the affected creation operation with PAGE_DELETED; retry cannot
resurrect the task. Cross-Space ownership guards also remain authoritative.

Move the same task with the guarded human command or named `clutter_task_move`:

```sh
clutter tasks move TASK_ID --head TASK_HEAD --from-note SOURCE_NOTE_ID --from-note-head SOURCE_NOTE_HEAD --note DESTINATION_NOTE_ID --note-head DESTINATION_NOTE_HEAD --to-space DESTINATION_SPACE_ID --space SOURCE_SPACE_ID --operation-id MOVE_ID
clutter tasks move TASK_ID --head TASK_HEAD --from-note SOURCE_NOTE_ID --from-note-head SOURCE_NOTE_HEAD --inbox --to-space DESTINATION_SPACE_ID --space SOURCE_SPACE_ID --operation-id MOVE_ID
```

Omit both source-note flags only for an Inbox task. Choose exactly one of --note
(with --note-head) and --inbox. Omit --to-space for the current Space. Named/raw
requests use `task.move` with `pageId`, `expectedHead`, `fromNote: null` or
`{ noteId, expectedHead }`, `destinationSpaceId`, and `inNote: null` or
`{ noteId, expectedHead, blockId }`. The CLI derives a stable destination block
ID from source Space/operation ID. A folder is not a task destination; select a
note inside it. Same-note moves preserve the block position and ID. Existing
inline presentation and completion persist; Inbox becomes page-ready.

The single public result includes the task head/state and Space-qualified
`changes` (pageId/head/sequence). Source and destination histories use the
existing per-Space root writer inside one profile transaction with full rollback.
Body, properties, cover, media, protected drafts and historical heads follow the
same task. Exact retries return the stored result before checking old note heads;
current ownership and permanent deletion guards still apply. Read-only access,
Trash, stale heads, missing destinations and task/media identity collisions
refuse. Host settlement flushes affected retained edits in both Spaces first;
if this changes a head, review a fresh attempt. Uncertain retries keep every
original input. These commands do not navigate a graphical window.

Task due values are canonical task state, independent of custom date properties.
Use a calendar day or an already-resolved UTC instant and original named zone:

```sh
clutter tasks create "Review" --due 2026-12-27 --space SPACE_ID --operation-id CREATE_ID
clutter tasks due TASK_ID --due-at 2026-12-27T03:30:00.000Z --time-zone Asia/Kolkata --head CURRENT_HEAD --space SPACE_ID --operation-id SET_DUE_ID
clutter tasks due TASK_ID --clear --head CURRENT_HEAD --space SPACE_ID --operation-id CLEAR_DUE_ID
```

`tasks due --due YYYY-MM-DD` changes to a date-only value. Choose exactly one of
--due, --due-at or --clear; --due-at requires --time-zone. The same options work
at task creation except --clear. Named/generic MCP and raw requests pass `due`
to page.create/task.update as `{ type: date, date: YYYY-MM-DD }` or
`{ type: time, at: UTC_TIMESTAMP, timeZone: ORIGINAL_ZONE }`. task.update accepts
null to clear; omission keeps the current value. Real calendar days, canonical
UTC timestamps with milliseconds, named zones and exclusive shapes are validated
in Core. Notes cannot receive the task-specific creation field.

No due date means never overdue. Calendar-only tasks become overdue after their
day ends in the current local zone. Timed deadlines become overdue after their
fixed instant has passed; travelling changes local display rather than the
stored instant. Completed/inactive tasks are excluded from active overdue
classification. Core's pure taskDueStatus takes explicit now/timeZone and returns
dueToday/overdue facts for future discovery; it creates no clock or stored flag.
Current page.read exposes raw task.due, not live task views. Set/clear/completion,
conversion, note copies and Space moves retain body/history/media and due values
through the existing command, root and receipt owners. Old roots with no due
field remain undated without passive rewriting. Recurrence does not advance a
due date yet. No local-time-to-UTC parser or DST ambiguity fallback was added to
the CLI; supply a resolved instant. Graphical input resolution remains later.

These slices add no repeat options, task discovery or graphical task creation/Move/date
UI. The live Tasks sidebar and New-tab task card remain unavailable until those
operations are wired. Notifications are outside this milestone. Scope/evidence
is recorded in the [Tasks implementation plan](foundation/rebuild/stage3-implementation-plan.md#first-core-slice--27-december-2026).

### Note page commands

The human CLI and named MCP tools use the existing Core page operations. A CLI
create makes a saved unfiled note in the chosen Space (conceptual Inbox).
Creating without a title is valid; the list displays **New note** without
saving placeholder text. Duplicate titles are valid. Use the page ID, not the
title, to address a saved note. The shared namespace is `pages`: list/read/edit
can also address task pages; `pages create` produces notes, while `tasks create`
produces Inbox task pages.

```sh
clutter pages create "Planning" --body "First paragraph" --space SPACE_ID
clutter pages create --space SPACE_ID
clutter pages daily --space SPACE_ID
clutter pages daily 2026-12-22 --space SPACE_ID
clutter pages create --day 2026-12-22 --space SPACE_ID
clutter pages create "Meeting notes" --template --space SPACE_ID
clutter pages create "Agenda" --template --folder TEMPLATES_FOLDER_ID --space SPACE_ID
clutter pages list --space SPACE_ID
clutter pages list --space SPACE_ID --limit 20 --after PAGE_ID
clutter pages read PAGE_ID --space SPACE_ID --json
clutter pages read PAGE_ID --space SPACE_ID --at-sequence SEQUENCE --json
clutter pages read PAGE_ID --space SPACE_ID --at-head HEAD --json
clutter pages rename PAGE_ID "Project plan" --space SPACE_ID --head CURRENT_HEAD
clutter pages edit PAGE_ID --space SPACE_ID --head CURRENT_HEAD --title "Project plan"
clutter pages edit PAGE_ID --space SPACE_ID --head CURRENT_HEAD --revision REVISION --title "Project plan" --description "About this note" --emoji "🍋"
clutter pages edit PAGE_ID --space SPACE_ID --revision REVISION --clear-description --clear-icon
clutter pages edit PAGE_ID --space SPACE_ID --head CURRENT_HEAD --patch-file /absolute/path/patch.json
clutter pages edit PAGE_ID --space SPACE_ID --head CURRENT_HEAD --cover-file /absolute/path/cover.jpg
clutter pages metadata --space SPACE_ID
clutter pages description PAGE_ID "About this note" --space SPACE_ID --revision REVISION
clutter pages description PAGE_ID --clear --space SPACE_ID --revision REVISION
clutter pages icon PAGE_ID --emoji "🍋" --space SPACE_ID --revision REVISION
clutter pages icon PAGE_ID --image-url "https://images.unsplash.com/photo-..." --space SPACE_ID --revision REVISION
clutter pages icon PAGE_ID --file /absolute/path/icon.png --space SPACE_ID --revision REVISION
clutter pages icon PAGE_ID --clear --space SPACE_ID --revision REVISION
clutter resources list --space SPACE_ID
```

A Daily Note is a note whose stored role is `daily-note` and whose stored calendar
day is set only at creation; the title is never what identifies it. `pages daily
[day]` opens the Daily Note for a day (default: today in your time zone) or creates
it, and prints `pageId`, `day` and `created`. `pages create --day` is the explicit
form (no title, folder or content file). One active Daily Note exists per Space and
day; a second create fails with `DAILY_NOTE_EXISTS`, and Trash frees the day.
`pages metadata` shows each note's type and day. `pages create --template` makes a template: it lives in Templates (the top level, or a folder made with `folders create --area templates`), never in a Notes folder, and a note cannot go in a Templates folder. A Daily Note cannot be renamed,
moved or duplicated. The named MCP `clutter_page_create` accepts `role` and `day`
and `clutter_page_metadata_list` returns them.

Ordinary `pages create --folder FOLDER_ID` (with no title, body,
content file or properties) lets Core apply that Notes folder's active default.
Use `--blank` for an explicit empty note, or combine `--template --blank` to
create an empty template in Templates. Explicit content/properties bypass the
default. `pages create` translates supplied plain title/body into the editor's
existing structured page format, with one paragraph per body line. Alternatively supply
`--content-file` containing the structured content envelope instead of title
and body; optionally set typed properties with `--properties JSON`.
`--page-id` is optional; otherwise a stable ID is derived from the Space and
operation ID so an uncertain create can be retried with identical arguments
and the returned `--operation-id`. Keep the same source file contents on retry.

`pages list` reports ID, kind, head, sequence and title; JSON includes its next
pagination token. A head is an optimistic concurrency token for a saved page,
not a folder's numeric revision. `pages edit` accepts exactly one of
`--title TEXT`, `--patch JSON`, `--patch-file PATH` or `--cover-file PATH`.
The cover file shortcut sends the original image bytes (up to 20 MiB) through
the same `page.update` cover patch as the UI and named MCP
`clutter_page_update`: `{ "cover": { "provider": "upload", "name": "cover.jpg",
"mime": "image/jpeg", "payload": "BASE64_BYTES" } }`. A cover upload is read
as a scoped media reference via `page.read` and `media.read`; `cover: null`
in a patch removes the current cover, retaining its history.
The title shortcut
preserves the existing title block ID, body and metadata. An empty string clears
a plain title. For a title containing links, dates or references, use a reviewed
structured patch instead; the shortcut refuses to silently remove them.
`pages rename` and `pages edit --title` send `page.update` with `patch.title`.
Core translates that input into the existing structured title node, preserving
its block ID and the body. There is no separate persisted title field. Exact
retry uses the same head, operation ID and title even after later edits.

`pages edit` can combine title, description and icon changes. Add `--revision`
for description/icon and `--head` for title or other document changes. Icon
flags are `--emoji`, `--image-url`, `--file` or `--clear-icon`; description uses
`--description` or `--clear-description`. A combined document/metadata edit is
one `page.update` with optional `metadata: { expectedRevision, patch }`, committed
atomically with one receipt. A metadata-only edit uses `page.metadata.update`
and leaves document head/history unchanged. Conflicting writes preserve the
form draft; uncertain replies must retry the original complete input.

For example, a reviewed properties-only patch may be:

```json
{"properties":{"priority":{"type":"text","value":"high"}}}
```

Supplied content/properties replace those fields in the existing Core patch;
omitted fields stay unchanged. To edit a title or body, read the current
structured content, keep the existing block IDs and unrelated content, and
place the reviewed content envelope inside the patch's `content` field. Do not
replace a rich document with a plain-text projection. Cover uses the existing
Core patch contract. A stale head is rejected; reread and review before a new
operation rather than retrying a conflicting patch against a different head.
For an uncertain result, retry the original head, operation ID and inputs.

| Named MCP tool | Core operation and input |
| --- | --- |
| `clutter_page_create` | `page.create`: spaceId, pageId, kind, operationId; optional content, properties, parentFolderId, role, day. Omit content/properties for ordinary default-template resolution; supply either to bypass it. |
| `clutter_page_list` | `page.list`: spaceId, optional limit/afterId; each page includes its `cover` when it has one |
| `clutter_page_read` | `page.read`: spaceId, pageId, optional atSequence or atHead |
| `clutter_page_update` | `page.update`: spaceId, pageId, expectedHead, patch (including plain-title shortcut), optional metadata { expectedRevision, patch }, operationId |
| `clutter_page_metadata_list` | `page.metadata.list`: spaceId (current notes only) |
| `clutter_page_metadata_update` | `page.metadata.update`: spaceId, pageId, expectedRevision, patch: nonempty, optional description (string or null), optional icon (shared avatar input or null), optional favorite (boolean), operationId |
| `clutter_page_trash` | `page.trash`: spaceId, pageId, expectedRevision, operationId |
| `clutter_page_restore` | `page.restore`: same guards; restores own Trash only |
| `clutter_page_move` | `page.move`: spaceId, pageId, expectedRevision, expectedHead, destinationSpaceId, parentFolderId, operationId |
| `clutter_page_delete` | `page.delete`: spaceId, pageId, expectedRevision, expectedHead, confirm:true, operationId |
| `clutter_page_icon_read` | `page.icon.read`: spaceId, pageId, hash (current uploaded note icon only) |

`pages metadata` reports note IDs, descriptions, icons, favorite status and independent numeric metadata
revisions (initially 1). `pages description` accepts text or `--clear`, trims
surrounding whitespace and treats blank text as cleared. Reuse the same revision,
operation ID and inputs on retry; on conflict reread the latest metadata.
Description mutations update the edited date without altering the content head,
sequence, body, title or opened date. Historical page reads remain historical
document reads; current description and icon are read separately. Task page metadata remains out of scope. The saved-note title-section menu
opens the description field; it saves through the same guarded command with
no success toast. Escape cancels pending input, not admitted changes.
`pages icon` accepts exactly one of `--emoji`, `--image-url`, `--file` or
`--clear`. Linked images and file validation follow the folder/avatar rules.
Named MCP uses the same metadata update with e.g.
`patch: { "icon": { "type": "emoji", "emoji": "🍋" } }` or
`patch: { "icon": null }`; a validated upload uses mime and base64 payload.
Description, icon and Favorites share the metadata revision, so reread after an accepted
edit or a conflict. The title-section menu offers Change icon without a
visible identity; the visible identity opens the same picker directly.
Saved note rows in Folders and Favorites, and the page More menu, offer the
same Change icon action in catalogue order. The picker stays anchored to its
invoking control and edits that captured note without opening it or changing
the active page. Each opening captures the metadata revision, uses the existing
WindowWorkspace mutation/close guard, and reports conflicts or uncertain replies
inside the picker. Trashed notes retain only their lifecycle menu actions.
Selection/removal saves immediately, without a metadata Save button or success
toast. Image URL selection retains its existing validation/confirmation control.
Icon edits preserve the content head, sequence and description.

```sh
clutter pages favorite <page-id> --space "Studio" --revision <revision>
clutter pages unfavorite <page-id> --space "Studio" --revision <revision>
```

Named MCP uses `clutter_page_metadata_update` with explicit `patch: { favorite: true }`
(or false), the same expectedRevision and stable operationId. Current metadata
includes the flag. Schema 19 starts existing notes and old receipts unfavorited,
without changing dates or document history. Favorite-only accepted changes
follow folder metadata revision/Last edited semantics. Topbar and sidebar
switch the stored flag immediately; the mixed alphabetical shortcuts remain
in the current Space without creating or moving a note. No success toast.


Schema 21 retains `parentFolderId` in current note metadata. Null means
unfiled (conceptual Inbox), not the Folders root. `page.create` accepts the
folder; `page.move` changes placement. Metadata updates cannot change it.
Old metadata receipts still project their original null location.

```bash
clutter pages create "Plan" --space "Studio" --folder FOLDER_ID
clutter pages move PAGE_ID --space "Studio" --revision REVISION --head HEAD --folder FOLDER_ID
clutter pages move PAGE_ID --space "Studio" --revision REVISION --head HEAD --to-space "Personal" --inbox
clutter pages trash PAGE_ID --space "Studio" --revision REVISION
clutter pages restore PAGE_ID --space "Studio" --revision REVISION
clutter pages delete PAGE_ID --space "Studio" --revision REVISION --head HEAD --confirm
```

Trash preserves content/history and enforces read mode through all clients.
Metadata includes optional effective `status: trashed`, own `trashedAt`, or
`restoreFolderId` for inherited Trash. Restore the identified folder through
`folder.restore` when the note has no own Trash date. Permanent deletion
requires effective Trash and removes the note's owned tasks/history/media
references, retaining objects still referenced elsewhere. These commands
share exact retries; use the same operation ID and complete input after an
uncertain outcome. Live source windows must save before a headless move,
Trash or purge, too; unsafe windows refuse the change.

Historical reads follow the current owning Space. `atSequence` selects an
original historical revision and `atHead` an exact committed content head;
selectors are mutually exclusive. Moves preserve original commit identities,
including older colliding Space sequences. New sequences use a profile-wide
monotonic clock. Deleting the original Space retains moved-note history.
These are storage revisions, not the deferred version list/restore UI.

Global Create remains unfiled; folder-row + creates a note in that folder;
the Folders heading + creates a root folder. Blank title remains placeholder
New note, not stored title content. An untouched saved blank note is not
automatically removed. Inbox is a live collection of unfiled notes with its own
saved view; the standalone Trash collection remains deferred.

### Folder Move picker

Open a folder's **More actions → Move to…**. Choose a Space in the header,
then browse its folder tree or search for flat results with parent paths.
Arrow clicks expand; choosing a destination moves immediately. The current
window stays in its original Space. Other windows refresh from the same Core.

The destination directly in the selected Space is labeled **Move to [Space
name]**, with the shared arrow-down-right icon. Hide this destination when the source
folder is already directly in that same Space. The source folder, its subfolders
and its current parent are excluded as destinations. Other eligible folders
inside that parent stay available; search keeps their full original paths.

Recent destination choices lead their siblings on subsequent openings during
this window session; durable folder-open activity remains future work. With no
matching folder, Create opens the existing New folder dialog. Creating saves a
real destination in the selected Space and immediately chooses it through the
same Move command, matching main. Creation and movement are separate guarded
commands: if movement fails, the new folder remains and the picker shows the
move error/retry without creating another folder.

The move toast shows the arrow-down-right icon and a trailing **Undo** button.
Undo returns the folder subtree to its original Space and parent through another
`folder.move`, using the accepted move's revision. It preserves IDs and creation
dates. A later root edit/move or missing original destination is
rejected by the same Core guards. Undo is available while that transient toast
is shown; hover/focus pauses its existing 8-second action-toast timer. A confirmed
inverse reports **Move undone**. Uncertain Undo offers Retry with its original
operation identity; the close guard also settles an admitted inverse. Switching
Spaces retires the previous workspace's transient toasts.

CLI/MCP can perform the same inverse using `folders move` / `clutter_folder_move`:
source the accepted move's destination Space, target its original Space/parent,
and use the accepted revision with a new operation ID retained for retries.
There is no independent Undo writer or editor-history operation.

A failed move keeps the picker open. An uncertain result offers **Retry move**
with the original operation ID, revision and destination. Closing a window waits
for admitted mutations and refuses an unresolved outcome. Resolve the retry
before dismissing its picker. A stale source revision requires reopening the
control with the latest source revision and destination.

### Folder commands

Folders have a single recoverable Trash lifecycle. **Move to Trash** in
a folder's existing sidebar menu hides it and its descendants from active
folders and Favorites. The Undo toast restores via the captured Core revision;
its leading slot and the menu/footer use the Trash icon (the former archive
glyph); text remains Trash. The former bin glyph is now the Delete icon. The footer **Trash** view is deferred; restore and
permanent deletion are available through the CLI or named MCP:

```sh
clutter folders trash FOLDER_ID --space SPACE_ID --revision REVISION --operation-id OP_ID
clutter folders list --space SPACE_ID --status trashed
clutter folders restore FOLDER_ID --space SPACE_ID --revision REVISION --operation-id RESTORE_ID
clutter folders delete FOLDER_ID --space SPACE_ID --revision REVISION --confirm-name "Folder name" --operation-id DELETE_ID
```

Use the current revision from listing; reuse the entire request on an uncertain
result. Named MCP tools are clutter_folder_trash, clutter_folder_restore,
clutter_folder_delete, and clutter_folder_list. Status is active (default),
trashed, or all. Own trashedAt is a UTC instant; inherited Trash does not
overwrite a child's own date. Restore clears the own flag; an independently
trashed child stays hidden after restoring its parent. Folder name, favorites
and sort metadata survive reversible Trash. Permanent deletion requires effective
Trash and the exact folder name, removes only folders/subfolders and unshared
folder assets, including contained notes and owned tasks; unrelated unfiled notes remain. Schema16 safely converts any
temporary archived folder data to Trash, without retaining a second lifecycle API.

Folder Favorites use `folder.update` with `patch: { favorite: true }` (or false),
`expectedRevision` and a stable `operationId`. The menu, CLI and named MCP share
this command; a retry sets an explicit value rather than toggling the stored flag.
The CLI conveniences are:

```sh
clutter folders favorite <folder-id> --space "Studio" --revision <revision>
clutter folders unfavorite <folder-id> --space "Studio" --revision <revision>
```

Named MCP uses `clutter_folder_update` with the same folder/Space IDs, revision,
operation ID and `patch.favorite`. Folder listing includes favorite status.
Schema14 adds a checked default-false column without rewriting existing folder
IDs, dates, activity, sort settings or old receipts. A historical receipt without
the field means false; new folder results and current listings include the flag.
Favorite edits use existing folder metadata revision/last-edited semantics.
Flags follow folder identity when moved within or between Spaces; children are
independent. Space deletion removes them with its folder data. No separate saved
Favorites array exists. The UI derives this Space's alphabetical shortcuts from
its folders and reuses the same row, icon loader and catalog actions without a
caret or child count. Section expansion remains window-local. Note Favorites and
manual favorite ordering are outside this slice. Uncertain menu writes retain an
exact Retry and participate in the existing close guard.


```sh
clutter folders create Projects --space "Studio"
clutter folders create Research --space "Studio" --parent <folder-id>
clutter folders list --space "Studio"
clutter folders list --space "Studio" --root
clutter folders list --space "Studio" --parent <folder-id>
clutter folders rename <folder-id> "Client projects" --space "Studio" --revision 1
clutter folders icon <folder-id> --space "Studio" --revision 2 --emoji "🍊"
clutter folders icon <folder-id> --space "Studio" --revision 3 --file /path/to/icon.png
clutter folders icon <folder-id> --space "Studio" --revision 4 --clear
clutter folders cover <folder-id> --space "Studio" --revision 5 --file /path/to/cover.jpg
clutter folders cover <folder-id> --space "Studio" --revision 6 --url https://example.com/cover.jpg
clutter folders cover <folder-id> --space "Studio" --revision 7 --clear
clutter folders description <folder-id> "Client work" --space "Studio" --revision 5
clutter folders edit <folder-id> --space "Studio" --revision 6 --name "Projects" --description "Planning" --emoji "🍋"
clutter folders edit <folder-id> --space "Studio" --revision 7 --clear-description --clear-icon
clutter folders move <folder-id> --space "Studio" --parent <destination-folder-id> --revision 8
clutter folders move <folder-id> --space "Studio" --to-space "Personal" --root --revision 9
```

Use a Space ID or unique Space name. Folder placement uses the parent ID from
`folders list`. The default area is Notes. `--description`, `--emoji`,
`--image-url` and `--file` set the same metadata as the creation dialog.
For automation, use `clutter_folder_create` and `clutter_folder_list` in MCP.
Create takes `spaceId`, `area`, `parentFolderId` (null for root), `name` and
`operationId`, plus optional `description` and `icon`. Retry an uncertain
creation with the same operation ID and inputs. List accepts an optional
`parentFolderId`. Omit it to list the tree or use null for root folders.

Folder listing includes each folder's current revision. All folder edits
require `--revision` so a change can be rejected if another window/client edited
the folder first. Keep the same revision, inputs and `--operation-id` when
retrying an uncertain result. `clutter_folder_rename` takes `folderId`, `spaceId`,
`expectedRevision`, `name` and `operationId`. `clutter_folder_update` takes those
identity/revision fields and a nonempty `patch` with optional `name`, `description`
`icon` and `cover`. Omitted fields stay unchanged. Null clears description, icon or
cover; an empty or whitespace-only description also clears it. Icon accepts an
emoji, image link or upload. Cover accepts exactly what a note cover accepts: an
Unsplash photo, an HTTP(S) image link or an uploaded image (original bytes, up to
20 MiB). `folders cover` takes one of `--file`, `--url` or `--clear`; an Unsplash
photo is set through MCP or the UI (or `clutter command`). An upload is stored
once by hash like a folder icon, never in a note document, and a folder in Trash
refuses cover edits. `clutter_folder_cover_read` reads the current uploaded cover
by Space ID, folder ID and hash (schema 24). The folder page sets and clears the cover
through the same `folder.update` patch. The sidebar Edit dialog and `folders edit` save all changed
fields in one transaction and advance the revision once. `folders rename`,
`folders description` (text or `--clear`) and `folders icon` edit one field using
the same Core path. `clutter_folder_icon_read` reads the current uploaded image by
Space ID, folder ID and hash. These operations preserve identity, children,
untouched metadata and original creation time.

Moves use `folder.move` in the same Core. The CLI requires exactly one of
`--parent <destination-folder-id>` or `--root`. `--to-space` defaults to the
source Space, and accepts an ID or unique exact name. Folder targets use IDs.
MCP uses IDs for both Spaces and folders:

```json
{
  "spaceId": "SOURCE_SPACE_ID",
  "folderId": "FOLDER_ID",
  "expectedRevision": 1,
  "operationId": "move-projects-1",
  "destinationSpaceId": "DESTINATION_SPACE_ID",
  "parentFolderId": "DESTINATION_FOLDER_ID"
}
```

Call `clutter_folder_move` with those arguments; `parentFolderId: null` places
it directly in the destination Space. Advanced raw commands add `apiVersion: 1`
and `method: "folder.move"`. Retry an uncertain request with all inputs unchanged,
including the original source Space, revision and operation ID. The CLI generates
an operation ID when omitted and includes it in errors; scripts should supply
`--operation-id` explicitly. A successful move returns the moved folder and its
operation ID. Exact replay returns the original accepted result, even after later
edits, while its source Space/receipt still exists. Deleting that source Space
also deletes its scoped receipts.

Movement preserves folder/subfolder IDs, area, names, descriptions, icons and
creation dates. Cross-Space movement transfers the whole tree and icon grants
in one transaction and advances each transferred folder's revision. Same-Space
reparenting advances only the moved root; a same-location request is a receipted
no-op. Cycles, missing destinations and stale revisions
leave the source intact. Notes, Assets and Templates remain separate areas.
Note placement is implemented using page.create and page.move. A cross-Space folder move transfers its tree, icons, notes, owned tasks and history atomically. Unfiled notes stay in the Space's Inbox view, not the Folders root; no synthetic folder is created.

### Note and folder duplication

Notes and folders can be duplicated in place without opening the result:

```sh
clutter pages duplicate NOTE_ID --space SPACE_ID --head CONTENT_HEAD --revision METADATA_REVISION --operation-id COPY_ID
clutter folders duplicate FOLDER_ID --space SPACE_ID --revision FOLDER_REVISION --operation-id COPY_ID
```

Named MCP tools are `clutter_page_duplicate` and `clutter_folder_duplicate`.
A Notes folder can have a default template: `clutter folders default-template FOLDER_ID TEMPLATE_ID|none --space SPACE_ID --revision FOLDER_REVISION` (`folder.update` with `defaultTemplateId`; a live template of the Space, `NOT_A_TEMPLATE` otherwise, `FOLDER_HAS_NO_DEFAULT_TEMPLATE` on a Templates folder). Core applies it for ordinary creation across UI, CLI and MCP; explicit empty creation or supplied content/properties bypasses it. The stored choice is kept if the template is trashed, and a duplicated folder does not copy it (schema 27).
Apply a template: `clutter pages from-template TEMPLATE_ID [--folder FOLDER_ID] [--template] --space SPACE_ID --head CONTENT_HEAD --revision METADATA_REVISION`. Omit `--template` for an ordinary note in Notes; include it for a new template in Templates. Both keep the template title, not a Copy of prefix. The named MCP operation is `clutter_page_duplicate` with `fromTemplate: { parentFolderId, role? }` (omit role or use note for Notes; template for Templates, null parent denotes the area's top level). Core refuses non-template sources and mismatched destinations. Templates have no default template.
They take the same IDs, guards and operation ID. Retain the entire request on
retry; an exact replay returns the same copied identities. For ordinary duplication only, the selected
note title or folder name gets `Copy of `, with no number. An untitled note's copy
stays untitled. Subfolder/note names
inside a copied folder remain unchanged. Copying a copy adds another prefix.
Only active folders/notes are copied; a trashed folder and its whole branch are
skipped, as are directly trashed notes. Included resources receive new IDs and
fresh history, including owned tasks and media attachments. Description, icon,
content, task values, cover and internal container sorts are copied. Links to
other notes keep their targets.
Favorite status is not inherited by any copied note or folder, including
descendants. The originals remain in Favorites. Task completion, dates and
properties remain unchanged.
CLI/MCP and sidebar duplication keep graphical navigation unchanged. The note
topbar opens the accepted copy in its invoking pane unless newer user navigation
supersedes it. Folder pages open from the sidebar with a shared collection page
shell (title, icon, description, cover, top bar menu, and a title actions slot holding
Preferences and Create); the body is the folder's notes as a table or a list (see Collection table and list in architecture.md; empty folders say "No notes yet"). Notes and daily
notes share the slot and the page divider; see the page title section in
docs/architecture.md. Folder disclosure
stays unchanged; no copy starts inline renaming. Identical folder names are
allowed for all operations; use IDs to distinguish them. Schema 22 removes the
earlier sibling-name restriction.

### Persistent sorting and item dates

The Folders menu sorts the Space top level; each folder's Sort by panel sorts
only its children. All five choices are enabled: Name, Created, Last edited,
Last opened and Manual. Name starts A–Z; date choices start newest first.
Selecting an active nonmanual key reverses direction. Unknown/never-opened dates
stay last. These settings and manual orders survive restart and refresh in other
windows. Sorting uses actual siblings; the current live tree has only folders
alongside actual placed note siblings. Manual keeps its saved typed-ID
order, then unlisted items by name. An unfiled page ID is rejected with
INVALID_ORDER and cannot add a note to the tree.

```sh
clutter folders sorts --space "Studio"
clutter folders sort --space "Studio" --by created --revision 0
clutter folders sort --space "Studio" --parent FOLDER_ID --by opened --ascending --revision 0
clutter folders order --space "Studio" --items "folder:FOLDER_ID,folder:ANOTHER_FOLDER_ID" --revision 1
clutter folders properties --space "Studio" --parent FOLDER_ID
clutter folders set-properties --space "Studio" --parent FOLDER_ID --show opened --hide cover --revision 0
clutter folders set-properties --space "Studio" --parent FOLDER_ID --order cover,updated --revision 1
clutter folders layout --space "Studio" --parent FOLDER_ID
clutter folders set-layout --space "Studio" --parent FOLDER_ID --layout list --revision 0
clutter resources list --space "Studio"
```

`folders sorts` exposes saved revision values; unsaved containers have revision
zero. `--area` defaults to notes; `--area unsorted` addresses the saved view of the Inbox page (the notes with no folder) in `folders sorts`, `properties` and `layout` (schema 28). Omit `--parent` for the Space top level.
`folders order --items ""` clears an explicit order. Changing only the sort
preserves the order.

`folders properties` reports which properties (the table's columns) a folder shows:
`available`, `visible`, `locked` (Name is always shown) and `sortable`, resolved from
Core's property registry and the saved choice. `folders set-properties` shows or
hides properties, the same for every layout, with `--show`
and `--hide` (comma-separated IDs: name, description, created, updated, opened,
cover), puts them in an order with `--order` (a property left out follows; in a list Name divides the leading properties from the trailing ones; `folders properties` reports `order`; `--order ""` restores just the default order) or returns the properties to their defaults and default order with `--reset`. `folders layout` reports the layout a folder opens in (`layout`, what is `saved`, the `default` and the `offered` layouts) and `folders set-layout` chooses `table`, `gallery` or `list` with `--layout`, or returns to the default with `--reset`; MCP does the same with `layout` (null returns to the default). It is the same
`collection.view.update` the app uses; a saved choice is only what differs from the
default, and it is kept when the sort or order changes. The app's Properties panel reorders by drag or Alt+Arrow and
saves through the same operation. Retry every mutation with the original inputs, revision and
`--operation-id`. If sorting is uncertain, select the same key again to retry
its admitted command. The short toast messages are “Changed elsewhere. Try
again.”, “Couldn’t confirm the change. Try again.” and “Finish the previous
change first.”

Named MCP tools `clutter_collection_view_list` and
`clutter_collection_view_update` expose `spaceId`, `area`, nullable
`parentFolderId`, `sort: {key, descending}`, `expectedRevision`, `operationId`,
optional `manualOrder: [{resourceType: "folder" | "page", resourceId}]` and optional
`properties` (`{visibility: {opened: true, cover: false}, order: ["cover", "name"]}`, shared by every layout, true shows and
false hides; null clears every choice; omitted keeps them). Alternatively, `propertiesPatch` uses the same shape to change only the supplied visibility IDs and, if supplied, the order. An empty order restores the default order, preserving visibility. Core applies the patch inside the existing revision-guarded transaction; UI and CLI send the intent without rebuilding a full snapshot, so intervening edits do not change an exact retry. Never combine `properties` and `propertiesPatch`. Existing full-replacement requests retain their receipt identity. An update must supply at least one of sort, manualOrder, properties, propertiesPatch or layout.
View listing needs only the Space and area. Manual uses descending false.
`clutter_resource_metadata_list` returns createdAt, lastEditedAt and lastOpenedAt
for every folder/page in the Space. Unknown historical page dates are null;
upgrading never substitutes the upgrade time. Existing folder dates are retained.

Last opened changes only for an actual explicit page opening, never for a list,
passive read, restored/background editor or folder expansion. Folder pages do not
record an opening yet; when they do they will call the same `resource.opened`
path as notes. Explicit integrations that
have opened an item may record it with `clutter resources opened folder FOLDER_ID
--space SPACE_ID` or MCP `clutter_resource_opened` (Space, resourceType,
resourceId and operationId). This records activity; it does not open a desktop
window. Opening never changes the item's edited date or content revision.

Sidebar disclosure is different from shared sorting: expanded folders, section
collapse, Show more, active sidebar tab, selection, sidebar width and visibility
save with that window's layout for that Space. Reopening the same window restores
them; another window keeps its own state. The existing close guard covers their
checkpoint. These local view controls do not change item activity.

### Development JSON transport

The shared CLI and MCP catalogue includes profile-scoped `space.list` and
`space.create`. Use a running local-profile session. Send `{"apiVersion":1,"method":"space.list"}`
to list Spaces. To create a Space, send
`{"apiVersion":1,"method":"space.create","operationId":"cli-test-space","name":"CLI Test Space"}`.
Repeating the same operation ID and name from the same integration returns
the original Space. Use the sidebar’s Space menu to switch the current window.
The window first saves or protects pending work, then restores its own saved
layout for the selected Space. The selection persists when reopening the window
or rebuilding against the same development profile. CLI and MCP note commands
use their explicit `spaceId`, independently of the Space selected in a window.
The sidebar’s **New space** uses `space.create` and the same guarded switch.
A refused switch leaves the created Space in the profile. Retrying the same
form submission reuses its operation ID.

For Space avatars, both creation dialogs and the Space menu’s Settings use
the page icon picker. The shared commands accept the following shapes through
CLI JSON or the MCP `clutter_command` tool:

- Create with an emoji: `{"apiVersion":1,"method":"space.create","operationId":"create-studio","name":"Studio","avatar":{"type":"emoji","emoji":"🎨"}}`.
- Replace an avatar: `{"apiVersion":1,"method":"space.update","spaceId":"SPACE_ID","operationId":"studio-avatar-1","patch":{"avatar":{"type":"emoji","emoji":"📚"}}}`.
- Remove the avatar and restore the initial by setting `patch.avatar` to `null`.
- For uploads, use `{"type":"image","mime":"image/png","payload":"BASE64_IMAGE_BYTES"}` as the avatar.
  The result and `space.list` return the hash and image metadata. Use
  `space.avatar.read` with the Space ID and hash to retrieve its current image.
  HTTPS image URLs on the existing Unsplash image hosts are also accepted as
  `{"type":"image","src":"https://images.unsplash.com/..."}`.

Space Settings uses main’s pencil editing and the shared confirmation components.
Enter or leaving the name field saves a changed name. Escape cancels editing.
Rename preserves the Space ID and updates open windows without recreating their
editors.

**Delete space** opens a confirmation that requires the exact current name.
The current name is the input placeholder. The Delete button stays available
before a match. An empty or incorrect submission focuses and shakes the input
using the shared rejection animation. The button is busy during deletion.
The page says “Permanently delete this space, including all notes and files.”
Deletion purges the Space’s notes, tasks, revisions, protected drafts, avatar,
file references, unshared media bytes, ingress journals and saved navigation.
Windows displaying the deleted Space dispose its editing contexts, including
provisional edits, and close through the normal native close guard. A window
displaying another Space continues its existing workspace.

When every open window displays the deleted Space, keep the UI window that
initiated deletion and close the others. For CLI or MCP deletion, retain the
first connected affected window. The survivor opens its most recently visited
Space that still exists, then the first available Space in the list, then Welcome.
The runtime tracks live window connections and applies this same decision for
all deletion clients. Per-window recent Spaces persist in the existing selection
record. Ordinary close/save protection still applies outside permanent deletion.

CLI JSON and MCP use these same Core commands:

- Rename with `{"apiVersion":1,"method":"space.rename","spaceId":"SPACE_ID","operationId":"rename-studio-1","name":"Design"}`.
- Delete with `{"apiVersion":1,"method":"space.delete","spaceId":"SPACE_ID","operationId":"delete-studio-1","confirmationName":"Design"}`.

The confirmation name is checked in Core against the target ID. A rename during
confirmation requires the updated name. Retry an uncertain deletion with its
original operation ID and confirmation name. The minimal deletion receipt and
retired creation-operation IDs prevent a retry from recreating deleted content.
A durable cleanup queue finishes interrupted filesystem deletion on reopen.

Schema 9 replaces the earlier retained-removal prototype. Previously hidden
Spaces become visible again for explicit permanent-delete confirmation. The
removed/restore commands are retired. Schemas 4 through 8 upgrade through the
existing store path. The original journal identity remains stable when the
startup Space changes.

Uploaded image bytes use the existing content-addressed media objects.

## Capability and verification records

Use the [current checkpoint](foundation/START-HERE.md) for implemented
features and pending native checks. The [implementation records](foundation/rebuild/README.md)
link to scoped editor, client and lifecycle reports. Their historical patch
and test results apply to the recorded builds.

## Launcher entry regression — 2026-12-16

Sixteen local-owner integration failures shared one startup defect: the bundled
launcher compared `fileURLToPath(import.meta.url)` with `process.argv[1]` as raw
strings to decide whether to run main. Node resolves module URLs through path
aliases while argv retains the invoked path (`/tmp` versus `/private/tmp`, and
similarly `/var` on macOS). The false comparison skipped main and exited zero
with no output. No owner started, so later HTTP/UI requests failed with connection
refusal or remained Connecting. A representative baseline failure had established
that the defect predated this task; it did not establish that failures were harmless.

The launcher now uses the pinned runtime's `import.meta.main`. This changes only
entry detection; private session canonicalization, runtime identity, authentication
and bundle-integrity checks remain enforced. The regression in
`foundation-desktop.test.mjs` launches the actual bundled entry through a directory
alias, checks it reaches the same real owner, and verifies importing it stays inert.
It failed with empty output before the correction and passes afterward.

Verification on the task worktree: the affected integration file passed **22/22**,
including all 16 previously failing cases. The complete pinned-runtime suite and
standard `npm test` each passed **254/254**, without force-exit, exclusions or skips.
The runtime-workspace command also passed the alias regression with an explicit
name filter. Global Node was24.11.0; the standard test command selected24.22.1.
Strict TypeScript, 68-file package boundaries and diff checks passed. A native
build containing the launcher correction compiled, was ad-hoc signed, passed
signature verification and reported `native-window-launched-not-qualified`.
These results describe the launcher correction at that checkpoint. They do not
establish additional native editor acceptance or release qualification.


### Single-folder sidebar drag

Drag a folder row or its caret/icon past4px. Row actions keep their normal click
behavior. The floating preview follows both pointer axes at its original grab
point, inside and outside the sidebar; it has no sidebar horizontal lock. A line places before/after a sibling; a highlighted folder accepts an
inside move. Positions work under every sort and switch only that destination
level to Manual, seeded from its currently displayed order. Inside moves keep
the destination sort. An expanded folder's after-position follows its entire
subtree; the pointer's horizontal position chooses nesting at shared boundaries.

The shared main ghost/feedback styles and edge scrolling are reused. Hovering
More for500ms temporarily reveals rows until the drag ends. Collapsed folders
do not open on hover. Escape, pointer cancel, blur and unmount cancel; no order
is written until a valid release. Multi-select and animation improvements are
deferred. Dragging currently targets folders in the open Space.

The shared pointer hook captures on the stable document root after the drag
threshold, keeping capture off the visual source row. Release, Escape,
cancellation, lost capture, blur and unmount relinquish it. This preserves native
WebKit destination-hover recovery without retaining hover on the source during
drag or after invalid release. Entry and TreeEntryLeading use their normal hover/
focus styles; no source-specific caret/action/background exceptions, hover state,
synthetic events or delayed cleanup are needed.

CLI and named MCP use the same optional positioning on folder.move:

```sh
clutter folders move FOLDER_ID --space SPACE_ID --root --revision 1 \
  --before ANCHOR_FOLDER_ID --view-revision 0 --operation-id POSITION_OPERATION_ID
```

Use --parent instead of --root for a nested destination. --after is the other
edge; supply exactly one edge and the destination view revision from folders
sorts (zero if absent). MCP clutter_folder_move accepts position with
anchorFolderId, edge (before/after) and expectedViewRevision. Reuse the entire
request on an uncertain result. Move, destination Manual sort/order, source-order
cleanup and receipt commit together. A stale view/invalid anchor changes nothing.
Same-parent positioning leaves folder revision and edit time unchanged.


### Media and resource-failure diagnostics

Stored media is displayed through owner-served `/media/v1/...` URLs. See
[shared media presentation](architecture.md#shared-media-presentation).
The WebView's HTTP cache holds bytes, and every display revalidates through Core
(`304` after a `payload: false` authorisation), so a fresh reference is always
authorised. To diagnose a media slot that won't display:

- Check the request in the WebView network panel. `403` means the
  `clutter_media` cookie is missing: no UI-token reply has reached this window
  since the owner started. `404` with `no-store` means Core refused the reference,
  or the reply's hash or MIME did not match. `503` means the owner is draining.
- The owner traces the underlying Core read like any other command.
- WebView storage is a disposable cache. Deleting the app's WebKit data store is
  safe and only costs refetching.

The runtime codec test and the foundation owner-route test cover the codec,
cookie gating, `ETag`/`304`, denial after removal and the response headers. The
emitted-app tests cover saved icons, breadcrumbs, peer windows, covers across
placement and duplicates. The editor tests cover image blocks with bounded
retry. Storybook covers shared avatars and same-content cover copies.

Each runtime connection directory (beside its `session.json`) contains private
`diagnostics.jsonl` and at most one rotated `diagnostics.jsonl.1`, 2 MiB each.
Files are mode 0600 and unsafe symlink/hardlink targets are refused. Logging is
best effort and cannot alter command replies. Logs project IDs, method, stage,
request/operation IDs and window settlement IDs, never full command bodies.
Exception details are bounded and redact paths, URLs, credentials and named
content fields. Review diagnostics before sharing; arbitrary dependency error
messages can contain unexpected data.

For a failed permanent deletion, match `page.delete` / `operationId` across
`command.start`, `core.failure` or `owner.command.failure`, and `command.result`.
The original Core exception includes its safe bounded stack/code and SQLite
error number before conversion to a public reply. `settlement.prepare`,
`settlement.ack` and `settlement.failure` explain peer-save refusal or timeout;
settlement IDs link acknowledgements to their initiating operation. The UI also
prints `[Clutter resource failure]` with the stage and IDs to the console and
sends the same allowlisted fields to the authenticated UI-only `/diagnostics`
endpoint. Stages distinguish metadata preparation, window save, head guard,
command submission and reconciliation. Media reads also receive runtime traces;
metadata polling successes are not logged on every refresh.

The injected-purge-failure regression uses a synthetic SQLite trigger in a
disposable test profile. It verifies the original SQLite error is logged,
correlated and rolled back, without deleting the note or logging its title/body.
It does not establish the cause of an individual native-session failure.
The emitted CSP regression verifies the exact Tauri IPC origins, `'self'` owner
media and approved HTTP(S) image delivery. Actual macOS WebKit paint/devtools behaviour still needs
native observation after building these sources.

A reproduced deletion defect involved an existing collection-sort fingerprint
with an absent optional `manualOrder`. That replay identity is not necessarily
JSON. Resource replay now uses the validated input for its metadata guard;
note/folder cleanup reads canonical saved receipts to find affected content.
This preserves exact retry identities, including old sort/duplicate receipts,
without changing serialisation, schema or repairing arbitrary JSON. The copy
purge regression seeds the sort receipt and verifies purge, replay and reopen;
the packed UI/owner test exercises the same sequence. The native-session cause
still requires matching its own failure record.
