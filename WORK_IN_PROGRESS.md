# Work in progress — Live time selection and retained editor work

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent authorities remain the existing architecture, product and UX documents.

## Live time preset matching — 29 December 2026

- Objective: update the Time menu as the user types, preserving raw input and
  keeping the menu open. Approved mappings: 9/09 -> 09:00, 09:1 -> 09:15,
  09:3 -> 09:30, 09:4 -> 09:45. Highlight/scroll the matching selected row.
  Clear removes time immediately; Back keeps the picker draft, main Done applies
  all schedule fields. Enter is optional. Keep complete custom times supported.
- Git: work/structured-ui-shell, clean local/origin starting af10c5e975cafb3d8318bf36215b9848682a2625;
  latest fetch found no concurrent commits. Prior schedule-pill scope retained.
- Phase: published and source-reviewed; runtime/visual qualification pending.
  Read current ScheduleTimeMenu and SchedulePicker caller,
  Input, Menu/MenuItem/MenuGroupTitle, RoundIconButton and live usages; public
  selected/preferred-active props, native validity and shared keyboard guard.
  Read architecture/working rules and current UX/catalogue/checkpoint docs.
- Retired the parent's combined time-select/close callback: onChange now stages
  time while the menu stays mounted; explicit choice/optional Enter calls Back.
  Menu retains native
  focus/keys/back; use existing selected props for highlight, existing list
  scroll owner for visibility. No custom keyboard, global listeners or debounce.
- Implemented one time-preset projection/helper over the existing 96 values. Native
  input pattern admits hour shorthand and partial minute prefixes. A prefix with
  no available match retains the previous selected value; invalid input never
  publishes. Complete valid custom HH:mm stays supported. IME composition does
  not select a partial value. Keep the 256px panel, selected-first order and
  existing child-choice/Enter return-to-calendar behaviour.
- Existing selected props highlight the matched row, with the existing bounded
  list scroll keeping it visible. Raw input and selection stay separate without
  rewriting text/caret. Explicit clear returns focus to the retained field.
  No time choice and explicit preset click retain the existing return behaviour.
- Updated current architecture, UX, development and START-HERE descriptions;
  replaced the Enter-required contract and the old Escape-discard-local-time
  expectation. Added LivePresetMatching and LiveShorthandAndClear stories for
  the approved mappings, unchanged text/focus, selected row visibility, custom
  complete values, unmatched prefix, clear and main Done application. All UNRUN.
- Verification: source/Git/whitespace only. No tests/builds/lint/typecheck/boundary/
  browser/native checks, per standing instruction. Update existing story contracts
  as UNRUN. No Core, persistence, UTC/date format, metadata or button-paint change.
  No package/dependency, global listener, timer, native adapter, model/history,
  extra keyboard owner or style definition changed. Shared native Input validity,
  Menu/MenuItem state/keys, RoundIconButton and overlay Back remain authoritative.
  git diff --check and staged git diff --cached --check have no diagnostics on
  the nine-path candidate. Fresh origin fetch still matches af10c5e9. No runtime,
  focus/caret or visual pass is claimed.
- Published source `721f7e198d33b0f879b96d5ee6c3bb0e6e19733b` from af10c5e9
  with [skip ci]. GitHub created exact staged tree
  `271f71f3a24c4cd22be391165a4f9c3fc9183cbe`; comparison confirmed exactly
  nine reviewed paths, one ahead/zero behind. Expected-head non-forced branch
  update, trusted-CA fetch and local fast-forward succeeded. Local/origin source
  SHA/tree match and the worktree was clean. This follow-up edits only the ledger.
- Next: user review in Components/Schedule picker/Playground, LivePresetMatching
  and LiveShorthandAndClear. The approved source change is delivered; all story,
  accessibility, build, native and executable checks remain UNRUN as instructed.

## Task details schedule pill — 29 December 2026

- Objective: after task completion progress, add a hover-revealed calendar blank
  button opening the final SchedulePicker. Keep its trigger revealed while open;
  once dated, always show the date/time pill and append the repeat icon if set.
  User approves a rounded filled wrapper matching the pill's hover colour, 12px
  text/calendar glyphs, equal visible end padding and a square icon-only control.
- Git: work/structured-ui-shell, clean local/origin starting
  `c904974bd5a635c305857e59c60b24c1d480378f`; fetched latest before editing.
- Phase: published and source-reviewed; runtime/visual acceptance pending.
  Existing xs Button size is 20px, sufficient for a 12px
  slot plus 4px each side. No new Button/RoundIconButton size API is necessary.
- Owners read: TaskBlockDetails/renderTaskControls and the PM NodeView details
  slot; actual editor sample/Storybook host; Progress, Button, AppIcon, Overlay
  and SchedulePicker with live callers; StackedBreadcrumb parent CSS and page
  breadcrumb usage; dateDisplay/dateClock and their actual display consumers.
- Implemented: reusable controlled SchedulePill beside SchedulePicker, using the shared
  modal Overlay, date formatter and clock. Feature CSS owns task hover reveal;
  aria-expanded owns open retention. Native button/Overlay retain keyboard,
  dismissal and focus. True 12px icon slots remove AppIcon's default 20px width.
  Use surface-hover for the filled rounded wrapper as in breadcrumb parents.
  Latest correction: blank calendar, dated control AND repeat control all use existing
  Button variant=filled, size=xs. No custom control paint/hover/active state CSS;
  only caption/icon dimensions and equal padding are scoped to this composition.
- Integration: TaskBlockDetails gains an optional content slot after Progress;
  the existing UI adapter passes caller content into it. Preview owns schedule
  sample state and provides the controlled pill. Live callers have no new edit
  control until actual Core/date command integration is separately authorised.
  No Core, task state/history, editor DOM/schema or due-instant conversion is added.
  Follow-up user instruction: remove details bottom padding; use a 20px minimum
  height with items vertically centred and left aligned. Empty details remain
  display:none. This updates the existing editor details-slot CSS owner only.
- Verification: no tests/builds/lint/typecheck/boundary/browser/native checks,
  per standing user instruction. Author story and real-pointer contracts as
  UNRUN; source/Git/whitespace review only. No rendering/geometry pass claimed.
  Source review covers package direction, App.css delivery, actual 12px icon
  slots/equal 4px padding, native filled/xs props, shared Overlay trigger/focus,
  empty/due/open reveal branches and empty metadata-slot collapse. The picker
  remains unchanged, and Button/RoundIconButton source/CSS have no diff.
- Contracts authored/updated, all UNRUN: SchedulePill empty/date/time/repeating/
  disabled stories; actual Editor/Task ScheduleDate, ScheduleWithTime,
  RepeatingSchedule and ScheduleInteraction; pointer hover/open-retention and
  persistent-due geometry in both themes; date-label preservation across zones
  and a DST gap in the existing date-display contract file. Preview state is
  held in the Storybook host and never enters the task root or accepted history.
- The formatter reuses dateDisplay/dateClock and existing Intl/date-fns; its
  fixed UTC clock is only a clock-face formatting anchor, not a selected-date
  deadline or a new Core resolver. No dependencies, tokens, scheduler, history
  owner, native adapter, body mirror or semantic subtask changes.
- Updated architecture, development, START-HERE and stage3-ux at this scope.
  git diff --check and staged git diff --cached --check have no whitespace
  diagnostics across the nineteen-path candidate. Runtime/native qualification
  remains pending; this implementation does not claim a visual pass.
- Published source `fcb18a8fac6253963cd9452422862e24fe7eed0b` from c904974b
  with [skip ci]. Remote tree exactly matches staged
  `4465ea3c3df360f66a7a056b64274ca047ada18e`; comparison confirmed nineteen
  reviewed paths, one ahead/zero behind. Expected-head non-forced branch update,
  trusted-CA fetch and local fast-forward succeeded. Local/origin source SHA/tree
  match and the worktree was clean. This follow-up changes only this ledger.
- Next: review Editor/Task/CompletionProgress, ScheduleDate, ScheduleWithTime,
  RepeatingSchedule and Components/Schedule pill in the user's catalogue. The
  requested component slice is delivered; no Core wiring or executable checks
  have been added to the authorised scope. All authored contracts remain UNRUN.

## Scheduling picker final-design cleanup — 29 December 2026

- Objective: review the user's final scheduling component and retire superseded
  draft code, filenames, story assumptions and documentation. Preserve the final
  design from their commit; no new UX, task/Core wiring or recurrence engine.
- Git: work/structured-ui-shell; clean starting local 0b6f3a71, fetched and
  fast-forwarded to final user commit
  `608edfc6a1caf377b3e65481f009201679d11edf`. Earlier preview source was
  415d255d (publication recorded at 0b6f3a71); its inline-time and ending-controls
  design is superseded. The user's Input.css and Editor.css changes are retained.
- Phase: cleanup published and source-reviewed; runtime checks remain UNRUN.
- Final design accepted as the baseline: 256px panel, date-only Calendar reuse,
  replacement Time/Repeat menus, selected time first, native editable HH:mm input,
  quarter-hour choices and No time, Repeat never/sentence labels, inline Custom
  interval/unit/weekday controls, Clear/Done footer. Ending controls are removed
  from the UI; Core's existing recurrence ending model is unchanged. Steppers
  are already hidden once in the shared Input.css; no picker override is needed.
- Retired the old Field/Editor filenames in favour of ScheduleTimeMenu and
  ScheduleRepeatMenu, without compatibility exports. Updated the sole live
  imports and renamed shared submenu/row classes to match their actual use.
  All remaining picker CSS selectors have current consumers. The 64px interval
  column now consumes its existing space-64 token at the same value.
- Removed the duplicate JS time regex: native input pattern/validity now owns
  the same empty-or-HH:mm rule. Enter reuses allowsInputCommand for IME,
  modifiers and held-key ownership. Core remains the recurrence rule parser.
  Routed short month labels through the existing structural date formatter;
  the final month/day order and locale are preserved. Named the existing unit
  dropdown for its purpose/current unit instead of inherited More actions.
- Replaced superseded story assumptions with final-menu contracts: Time entry
  and Enter/quarter-hour selection, custom time preservation, invalid input,
  keyboard selection/back focus, inline Custom without ending controls, single
  field clears and footer Clear, nested unit choice/Escape and draft discard.
  Updated current architecture/development/START-HERE/stage3-ux descriptions;
  obsolete inline-time/ending-control directions are replaced, not duplicated.
- Source read: SchedulePicker and its two live menu children, Calendar/Daily Note
  caller, Input and story/callers, Menu/MenuItem/MenuGroupTitle/useMenuKeyboard,
  OverflowMenu, Button/RoundIconButton, date-label helpers and current catalogue.
  Existing Overlay/Menu back-action, package and styling entry owners remain.
- Ownership review: no new dependencies, design-token definitions, Core command,
  storage/native/editor/history changes, document mirrors or keyboard/overlay
  algorithms. App.css retains the existing picker stylesheet import. The user's
  Input.css number rule and Editor.css change have no cleanup diff. Daily Note
  Calendar callers stay date-only. No task wiring or removed ending UI restored.
- Verification: source/Git/diff review only. User instruction remains no tests,
  builds, lint, typecheck, boundary, browser or native checks. Updated contracts
  remain UNRUN. No new visual, runtime or native acceptance claim. Source searches
  find no retired component imports/classes or obsolete story/UX instructions.
  git diff --check and staged git diff --cached --check have no diagnostics.
  The candidate has thirteen logical paths, including two renames; no Input.css
  or Editor.css changes are staged. Native/browser layout is not qualified.
- Published cleanup `29905fe15cfb3619bd016b55eaef28fa673b377f` from 608edfc6
  with [skip ci]. GitHub created exact staged tree
  `1ae5f1a3a506ba3318eebc2dd98d13f1c7229e49`; comparison confirmed thirteen
  logical paths (two renames), one ahead/zero behind. Expected-head non-forced
  branch update, trusted-CA fetch and local fast-forward succeeded; local/origin
  source SHA/tree match and the worktree was clean. This handoff edits only
  this ledger. No tests/builds/lint/typecheck/boundary/browser/native checks ran.
- Next: continue from the final design in Components/Schedule picker when the
  user requests the next change. No component cleanup remains in this scope;
  task integration and executable/native qualification remain deferred.

## Traffic-light entrance hand-off — 28 December 2026 (IST)

- User confirms the resize repair now keeps collapsed traffic lights hidden
  during resize. The earlier entrance mismatch remains: lights appear before
  the floating sidebar. User authorises fixing and pushing this slice, with the
  standing instruction not to run tests/builds or other qualification commands.
  This observation accepts only that resize visibility behaviour, not native
  motion, recording-indicator placement, fullscreen or overall qualification.
- Starting published head: `b30881528085d730c11b69a40a299c66f420a68c`
  on `work/structured-ui-shell`, retaining native repair `ebf98a47` and the
  newer editor-design ledger. GitHub is the source of current branch identity;
  review copies are in `work/Clutter-entrance-review` in this task's workspace.
  It is a partial source review, not the other cloud task's runnable checkout.
- Phase: implemented and source-reviewed; native acceptance pending. Preserve
  the resize observer, explicit hiding/parking, original native controls/hierarchy, shared CSS timing and all
  independent editor work. No dependency, Core, UI semantics or token change.
- Owners/source read: desktop traffic-lights observer and main.mjs live caller,
  bootstrap validation, macos_traffic_lights, Workspace.css and sidebar controls,
  existing window-host contracts and the architecture/working rules.
- Source finding: absence of an observed active transition currently creates a
  duration-zero end-pose plan without checking rendered geometry. Native unhides
  after staging its start through an animator proxy. These are unguarded entrance
  paths; their occurrence in the user's native session has not been captured.
- Implemented correction: a zero-duration plan requires rendered controls to match
  the requested end pose. Retry from public transition lifecycle events/ready/
  finished promises, not a delay or polling driver. Stage the native initial
  frame directly with implicit animation disabled before unhiding, then retain
  the existing remaining-curve animator. Preserve nonce/sequence/elapsed timing.
- Existing window-host contract extended for absent-transition collapse/reveal,
  lifecycle retry, pending readiness, cancellation with intermediate geometry,
  unrelated child transitions, settled arrival, reduced motion and disposal.
  All remain UNRUN. The synthetic reduced-motion fixture now supplies the actual
  end pose that disabled CSS transitions expose, rather than intermediate bounds.
- Ownership review: changes are confined to the existing desktop/native adapter,
  its existing integration contract and architecture/ledger. No shared UI/Core,
  native hierarchy, library/package, bootstrap payload, token, persistence or
  per-frame IPC change. Resize observer and hide/parking logic are unchanged.
- Public API review: Web Animations getAnimations/ready/finished and CSS
  transitionrun/start/cancel/end, plus AppKit frame/animation-context APIs.
- Verification: source/diff review only; exact candidate diff has no whitespace
  diagnostics from `git diff --no-index --check`. No tests, builds, lint, typecheck,
  boundaries, browser or native commands. New contracts will remain UNRUN.
- Delivery: publish the enclosing correction commit from the reconciled head with
  [skip ci] and an expected-head non-forced update. No merge. The exact native
  trigger remains unmeasured; source corrections do not imply a native pass.
- Next action: pull the published branch and rebuild with
  `npm run desktop -- --new`, then review native entrance, reversal/pinning and
  preserved collapsed resize visibility. System indicators remain system-owned.

## Native sidebar resize repair — 28 December 2026 (IST)

- Current user report: collapsed traffic lights reappear throughout live window
  resize and disappear on release; a macOS recording/sharing indicator follows
  their off-window position. User prefers no other native indicators if public
  APIs support that. This repair is independent of the retained editor work below.
- Reviewed published baseline: `6f94a4c3498f7e635974dc21e342c2394f33a63a`
  on `work/structured-ui-shell`. The cloud task checkout named below is not on
  this Mac. Historical local checkouts are unchanged. Shell GitHub DNS failed;
  current source and branch identity were read through connected GitHub.
  Review copies are in the current task workspace under `work/Clutter-native-review`;
  that directory is a partial source review, not a runnable full checkout.
- Reconciled newer editor handoff `564734862ba43227161ade6aab2b9c5d1efa1d80`.
  Native sources/architecture were unchanged; retained its Task/editor catalogue
  ledger and development changes. This repair is based on its complete tree.
- Phase: implemented and source-reviewed; native validation pending. Follow standing
  no-tests/builds direction and preserve unrelated Paragraph/Task work.
- Owners read: desktop traffic-lights observer, scoped bootstrap, main native
  event wiring, macos_traffic_lights and sibling termination adapter; live
  Workspace.css sidebar transform and existing window-host contracts.
- Source finding: collapsed x is negative. Native code animates actual standard
  button frames there without setting NSView.hidden. Tauri Resized delivery is
  the only resize hook; deferred delivery can repair the position after native
  tracking instead of protecting it during tracking. The reported indicator
  movement is consistent with off-window button anchors, but its private
  positioning implementation has not been verified.
- Implemented repair: explicitly hide a fully off-window settled group and park its
  frames at an in-window anchor; retain actual CSS-timed entrance/exit motion.
  Observe public window resize/end-resize/fullscreen-exit notifications directly
  with a window-scoped owned NSObject, calling the same native presentation owner.
  Do not replace the Tauri delegate or standard controls or move their parent.
  Position the reveal start pose while still hidden before unhiding. The cached
  accepted plan/spacing remains one native owner. Stop replaying delayed Tauri
  Resized deliveries; focus/scale still refresh the same owner. Window destruction
  explicitly unregisters its notification observer before releasing the handle.
  Existing parse/sequence/fullscreen/elapsed-curve logic and original hierarchy
  are retained. No per-frame IPC, timer, delegate proxy or dependency added.
- API review: installed Tao0.37.3 layout/resize source, objc2 0.6.5 public class
  examples and existing termination adapter; Apple's NSView.hidden and
  NSWindow resize notifications. No supported selective hide API for the system
  recording/sharing indicators was found. Do not manipulate private system views.
- Added a native unit contract covering settled hidden, ongoing exit, partial
  visibility, floating reveal and pinned states; UNRUN. This does not prove native
  paint or system-indicator anchoring. Updated existing architecture and corrected
  stale development text which still named the removed builder position writer.
- Verification: source/diff inspection only; no whitespace diagnostics from
  `git diff --no-index --check` for the exact five candidate files. No tests, builds, typecheck,
  lint, boundary, browser or native execution. Native compilation, live resize,
  recording/sharing anchors, reveal/reversal and fullscreen remain unverified.
- Delivery: the enclosing repair commit is based on the reconciled tree named
  above; publish its exact five paths by non-forced expected-head update with
  [skip ci]. No merge or release/native qualification is implied.
- Next action: a full native rebuild (`npm run desktop -- --new`) is required
  before the user reviews
  collapse/recording/live resize, floating reveal/pin/reversal and fullscreen.
  Frame parking occurs after exit settles; system indicators may still follow
  AppKit's moving frames during the brief transition. No suppression or guarantee
  about Apple's private indicator placement is claimed.

## Current objective, Git and authority — 28 December 2026 (IST)

- Active checkout: `/workspace/scratch/848cb15164d7/Clutter-tasks`.
  Branch: `work/structured-ui-shell`. Leave the older `Clutter` recovery checkout
  untouched; do not reset, rewrite history, switch main or merge.
- Initial catalogue starting HEAD and fetched origin: `bd758a59498a2739aae9209a31ef9644a730f752`,
  tree `0fb0e8f7425e9f08d6dd85402db3402279e08fa0`; worktree clean before this edit.
  During step 1 publication, a concurrent sidebar commit advanced origin to
  `dc3ffd0b42f921d492d9c040ff5b5532b75d407c`. The expected-head update refused;
  fetched and fast-forwarded that disjoint change without overwriting staged work.
  Paragraph publication preserved that head; do not restore the earlier parent.
- Current user scope: apply approved 30px Paragraph/Task geometry, collection
  selection/marquee styling and the existing shared Checkbox to the editor and
  both existing catalogues; keep this ledger current, and push after
  every completed step. No tests/builds/typecheck/lint/boundary/browser/native
  checks will run. No merge, new library or unrelated editor redesign is implied.
- Phase: **Resting task NoteCard presentation published/source-reviewed; runtime review pending — 29 December 2026**.
  Starting clean local/fetched head e05702a613168abec3169cf88b49082706f46395.
  User replaces the resting description icon button with the existing NoteCard
  task variant. That shared miniature page owns its surface, shadow and checkbox;
  render it directly at rest without another filled circle. Keep hasContent
  gating, hover/keyboard arrow, one opening action/Tab stop, 20px action box,
  24px slot minima and 72px content-to-slot clearance. No Core/body wiring.
  Compose the existing Button with NoteCard/task at rest and AppIcon/arrowRight
  on reveal, reusing RoundIconButton's existing shape/foreground CSS classes for
  the arrow. Retain one Button DOM node through the swap; do not add shared
  RoundIconButton props or duplicate its paint recipe. Shared component source/
  styles and current live caller/Icons story are the design authority.
  Implementation/source review: TaskBlockActions composes existing Button with
  NoteCard/task and ghost rest paint, AppIcon/arrowRight and existing round
  foreground classes on reveal. No new shared prop, copied SVG, fallback icon
  or second button/Tab stop. NoteCard drawing/CSS and shared Button/RoundIconButton
  files are unchanged; only NoteCard's stale Storybook-only comment is corrected.
  Read NoteCard source/styles and Icons story usage, AppIcon/defaults,
  Button/RoundIconButton and TaskBlockActions/adapter composition, existing
  NodeView slot owners, App.css registration and relevant architecture rules.
  NoteCard owns its 17:20 aspect ratio and default 20px height; arrow stays16px.
  Existing Task and Comparison stories now assert the actual note-card output;
  pointer contracts cover card-to-arrow and return in both themes, existing
  geometry/paint and one retained action. All are UNRUN. Permanent UX,
  architecture, development and checkpoint docs agree with the new visual.
  `git diff --check` is clean. No schema, PM/plugin/selection/history, Core/
  persistence, native, dependency or import-boundary direction change. Hover/
  keyboard adapter, body flag, 72px clearance and 24px minima remain unchanged.
  No tests, Storybook play/build, app build, lint, typecheck, boundary, browser
  or native checks ran; actual paint/focus/caret acceptance remains pending.
  Publication: source `da6fdac37f18f72c2a70b3f28f48a5e1528d5d00`, tree
  `6312fff86db8ffc8b2a519c3f053a3092556c4ad`, parent e05702a6. Connected
  GitHub creation matched the staged tree; compare one ahead/zero behind and
  exactly ten reviewed paths. Expected-parent non-forced update succeeded;
  trusted-CA fetch/local fast-forward read back matching HEAD/origin/tree with
  a clean worktree. Commit uses [skip ci]. Final handoff is ledger-only; no
  native or automated acceptance is implied.
  Next: await user review/next scoped instruction. Task/OpenWithContent and
  Blocks/Comparison show the supplied resting task NoteCard; row hover/focus
  shows the existing arrow. Live body flags remain deferred and earlier
  runtime/caret limitations retain their recorded scopes. No merge authorised.

- Previous checkpoint: **Filled description restored and 72px trailing clearance published/source-reviewed; runtime review pending — 29 December 2026**.
  Starting clean local/fetched head ec3bfbd0c1b2284e65195cdf0db7c637946ea953.
  User explicitly reverses the secondary-foreground description treatment:
  description should reuse existing normal filled Button styling; arrow keeps
  foreground appearance, 16px default icon and 20px size. Remove the newly added
  foreground-secondary shared API/CSS/story instead of copying Button's recipe.
  User selects 72px total content-edge-to-trailing-slot clearance in response to
  the spacing question. Existing content inset contributes 4px, so trailing
  margin contributes 68px; express the total role as space-64 + space-8 and
  derive margin from it. Preserve leading spacing and minimum 24px slot width/
  height. No extra leading/content DOM wrapper is needed in the existing flex row.
  Keep one button, hover/focus/hasContent scope, editable task titles and Core
  unchanged. Update existing source contracts, docs and ledger; push without tests.
  Implementation: resting TaskBlockActions selects the existing default filled
  appearance; RoundIconButton's secondary API/CSS/catalogue case and added colour
  transitions are removed. Foreground arrow paint/opacity and default 16px icons
  remain. Button.jsx/Button.css are not copied or changed. Rest conceal returns
  to its simple feature selector. Global editor-block-trailing-gap aliases 64+8;
  existing editor-block__trailing derives its 68px margin from total minus inset.
  No JSX/schema/NodeView DOM change; the content column still flexes between
  existing slots and the trailing minimum remains 24px in both directions.
  Source review covers RoundIconButton/Button and task actions/callers, existing
  schema/NodeView flex structure, token/Editor.css import path and Storybook/
  pointer contracts. No alternate renderer, hover/focus owner, Core/CLI/MCP,
  task model/history/body wiring, native code, dependency or package change.
  Existing contracts now assert 68px margin/72px inner-column clearance and
  normal Button-derived resting paint with foreground arrow on hover/focus;
  they remain UNRUN. Permanent architecture/UX/development/checkpoint docs agree.
  `git diff --check` is clean. No tests, app/Storybook builds, play functions,
  lint, typecheck, boundaries, browser or native commands ran. Native appearance,
  wrapping and earlier runtime limitations remain unqualified.
  Publication: source `66cc7825de291109b78f787bf0098fab0201c670`, tree
  `d1591b1ef4c1f7f9c52ea665e22e314626afda31`, parent ec3bfbd0. Connected
  GitHub tree matches staged source; compare one ahead/zero behind, exactly
  fourteen reviewed paths. Expected-parent non-forced ref update succeeded;
  trusted-CA fetch/local fast-forward read back matching HEAD/origin/tree and
  a clean worktree. Commit uses [skip ci]. This final handoff is ledger-only;
  no automated or native acceptance is implied.
  Next: await user review/next scoped instruction. Geometry and pointer contracts
  record 72px total clearance and normal resting fill; wrapping/hover/caret
  checks remain UNRUN and live body flags remain deferred. No merge or new
  manual qualification campaign is authorised.

- Previous checkpoint: **Default icon sizing and consistent inverse task controls published/source-reviewed; runtime review pending — 29 December 2026**.
  Starting clean local/fetched head 13b3972d9e3b1cda514e00f310fc6e0915d966f1.
  User requests the default icon size instead of the xs-specific 12px override.
  Use AppIcon's existing 16px default in RoundIconButton, preserving button size;
  all xs RoundIconButton consumers now share that default rather than a second
  glyph-size rule. Larger sizes already use it. Reviewed search/cover callers.
  User explicitly approves the async design choice: keep both states inverse
  glyphs in filled circles, resting fill foreground-secondary (the description's
  old glyph colour), row-hover fill foreground-primary. Keep surface-primary
  inverse glyph, both at opacity-high (75%) until button hover/focus reaches100%.
  Add a reusable foreground-secondary appearance; share colour/opacity transition
  rules with foreground. Task body flag, hover/keyboard owner, one action/focus,
  reserved 24px minima, 20px button, title editing and Core remain unchanged.
  Source finding: the prior row swap changed the glyph, fill polarity and opacity
  (normal filled description at 100% to foreground arrow at 75%) together. The
  approved recipe keeps inverse treatment/75% in both states and transitions
  the fill secondary-to-primary with the existing duration/easing tokens. This
  is source analysis, not captured native evidence of perceived smoothness.
  Removed XS_ICON_SIZE; RoundIconButton now renders AppIcon without size override.
  Added reusable foreground-secondary appearance and shared colour/opacity
  transition; TaskBlockActions selects it at rest. Strengthened feature-owned
  conceal specificity to keep empty resting controls transparent despite the
  new inverse-opacity recipe. One button/Tab stop and 24px slot geometry remain.
  Read owners/callers: RoundIconButton/Button and AppIcon/defaults, task actions/
  adapter and feature stylesheet, Search/cover existing callers, token/theme
  values, existing catalogue and pointer contracts. Shared appearance ownership
  remains with RoundIconButton; no feature copy of its fill recipe, new token,
  dependency, editor/Core/session/history/native change or body derivation.
  Updated existing RoundIcon/ForegroundRoundIcon/Task stories and pointer checks
  for 16px glyphs, both token fills/inverse colour, stable opacity and hidden
  empty action. All are UNRUN. Permanent presentation/UX/checkpoint docs agree.
  `git diff --check` is clean; no tests, play/build, typecheck, lint, boundaries,
  browser or native checks ran. Native size/transition acceptance remains pending.
  Publication: source `2a480ea1adf48ce41dccf4270f5d6f2642891f5f`, tree
  `df669ffce308b07f4884abf23625a66ec98ad5bd`, parent 13b3972d. Connected
  GitHub creation matched the staged tree, with compare one ahead/zero behind
  and exactly twelve paths. Expected-parent non-forced update succeeded;
  trusted-CA fetch/local fast-forward read back matching HEAD/origin/tree and
  a clean worktree. Commit uses [skip ci]. Final handoff is ledger-only; no
  automated or native size/transition acceptance is implied.
  Next: await user review or next scoped instruction. Both task stories and
  Button/RoundIcon/ForegroundRoundIcon show the revised defaults/appearances.
  Live body flags remain deferred; the previous title/caret/runtime limitations
  retain their recorded scope. No merge or new manual campaign is authorised.

- Previous checkpoint: **Task trailing hover/rest behaviour published/source-reviewed; runtime review pending — 29 December 2026**.
  Starting local/fetched head fb3114800b6ecf146b1a1d8c9c3fa6da6deabfd3,
  clean before this slice. User revises controls to Xsmall (20px/12px glyph):
  hover anywhere on a task shows the foreground arrow; at rest show a normal
  filled description only when caller-supplied hasContent is true. Never show
  both. Keep trailing minimum width AND height at 24px; centre the button and
  reserve the slot while concealed. Existing component-only hasContent scope
  remains: do not add Core/body discovery wiring in this presentation slice.
  Reuse one RoundIconButton, changing its existing icon/appearance props through
  UI-owned renderTaskControls. Native pointer/focus events observe the owning
  task row; no mirrored document or PM selection/gesture changes. Keyboard
  focus also reveals the arrow, through existing input-modality tracking. One
  action/Tab stop retains focus while the icon switches. Resting empty actions
  are transparent/non-pointer-interactive, but keyboard reachable. No timers.
  Implementation/source review: TaskBlockActions reuses one xs RoundIconButton;
  reveal chooses arrow/foreground and rest chooses description/default only
  when hasContent. Retry height also returns to xs. renderTaskControls owns
  row-local native pointer/focus/key observation and uses existing
  getLastInputModality; listener removal and root disposal share its existing
  destroy path. No custom focus movement, selection or gesture handler.
  Feature-owned TaskBlockActions.css conceals only the empty resting action;
  App.css imports it for live and catalogue. Editor.css already reserves both
  24px slot minima and is unchanged; Geometry now explicitly asserts them.
  Source/usage read: TaskBlockActions, renderTaskControls, Button and
  RoundIconButton/CSS, existing node-view slots, shared inputModality and its
  SelectableLeading/Entry consumers, App.css and story/pointer callers. No
  schema, Core, persistence, task title/body binding, PM/plugin, native or
  dependency changes. Shared button styles/tokens remain unchanged.
  Updated existing Storybook contracts for 20px/rest appearance and keyboard
  activation; pointer contracts cover both content flags/themes, full-row hover,
  button hover, leave, keyboard focus, one action and unchanged title geometry.
  Those contracts are UNRUN. Permanent presentation/UX/development/checkpoint
  docs now record the revised rule. `git diff --check` is clean. No tests,
  Storybook play/build, app build, lint, typecheck, boundaries, browser or native
  execution. Native hover/focus/caret and live body detection remain unqualified.
  Publication: source `4ff63a06766085e06906bb6608479e9916bc8f35`, tree
  `2eb913732021dcae778c4d9bf6afd3eb00252ca1`, parent fb311480. Connected
  GitHub tree matched the staged tree; compare confirmed one ahead, zero behind
  and the exact eleven intended paths. Expected-parent non-forced update succeeded;
  trusted-CA fetch/local fast-forward read back identical HEAD/origin/tree and a
  clean worktree. Commit uses [skip ci]. This handoff updates the ledger only;
  it does not add runtime acceptance or claim live body-content detection.
  Next: await scoped user review or next instruction. OpenWithoutContent and
  OpenWithContent expose the two component flags; Geometry records 24px slot
  minima. Hover/leave/focus and body-derived live flags remain at their recorded
  unverified/deferred scopes. No merge or new manual test campaign is implied.

- Previous checkpoint: **Inline task-page editing and foreground trailing controls published/source-reviewed; runtime review pending — 29 December 2026**.
  Starting local/fetched head `53c317d8faa1cfead6fe7469cbc377d5a76f2ff8`,
  worktree clean. User approves retaining inline title editing after task-page
  conversion, with the trailing action opening the page and the task body hidden
  inline. This explicitly supersedes Stage 3 K04's title-as-link presentation.
  Keep ledger/Storybook current and push; no tests/builds or other runtime checks.
  Impact/owners: remove the alternate title link from the existing task NodeView;
  allow the existing EditorWorkspace title replica to edit active page-enabled
  tasks; keep the title-only PM transaction filter, normal read-only/exiting
  gates and converted-page structural exit guard. No new editor, model or writer.
  Existing task.update conversion/open, state/identity, title session/history,
  body storage/hidden CSS and 30px geometry remain with their owners. Preview
  editability must match production; replace the obsolete page-link story with
  an editable task-page example, including a non-empty hidden body. Update the
  existing integration expectations and permanent K04/presentation docs.
  New user direction on resume: task trailing controls use 24px size; opening
  uses a primary-foreground circular fill and inverse arrow, retaining the
  paragraph glyph for hasContent. Reuse opacity-high (75%) at rest and 100%
  on hover/focus. Tokens already exist: foreground-primary/surface-primary,
  opacity-high and height-sm. Button Primary means brand fill, so add a reusable
  foreground appearance to RoundIconButton rather than changing Primary or
  feature-local button overrides. The inverse glyph is painted with
  surface-primary; this is not a transparent SVG hole. Keep the real existing
  arrow/paragraph assets. Task open is 24px square with a 16px glyph; textual
  Retry uses 24px height and retains its label's intrinsic width.
  Current edits: both live title gates removed; obsolete link DOM/CSS retired;
  preview retains page-enabled title editing and matches the existing converted
  structural exit guard. TaskPage/ReadOnlyTaskPage stories cover non-empty hidden
  body and title edit/Undo. Existing integration contract updated for persisted
  page title editing, unchanged body, completion/conversion history and refusal
  of inline body/readonly edits. All contracts remain UNRUN.
  Completion review: actual owners/callers read: task-block-view,
  EditorWorkspace/inlineTaskTitle and replica composition, Core's existing
  task.update path; Checkbox and renderTaskCheckbox, Button/RoundIconButton,
  AppIcon/assets and PageCover/live caller, renderTaskControls and TaskBlockActions,
  production App.css, existing story harness and integration/pointer contracts.
  Public PM editable/attributes/filterTransaction APIs retain title/body editing;
  no new plugin, custom selection/gesture, history, codec/schema, Core command,
  persistence owner, native code, dependency or package import is introduced.
  Existing read-only/inactive/exiting and converted structural guards remain.
  Body filtering/CSS remains in place; no body content is copied into React.
  Retired the alternate link DOM/CSS and obsolete PageLink story. Updated Stage 3
  K04 and presentation/checkpoint/development docs, preserving existing Enter/
  Backspace rules for unconverted tasks. Added reusable foreground button story
  and actual-pointer contracts for rest/hover/focus/disabled paint in both themes.
  Arrow/description assets are reused; default/white and brand Primary appearance
  are unchanged. 30px block tokens and numbered-list alignment are untouched.
  Verification: source/diff review only; `git diff --check` is clean. Authored
  integration, Storybook play and pointer contracts remain UNRUN. No tests,
  builds, typecheck, lint, boundaries, browser or native execution. Runtime
  title/caret/body-persistence/hover/focus acceptance remains pending; earlier
  native acceptance retains only its recorded scope.
  Publication: source `0d1f7384fa46b0cc51968dd3f8849b622db448af`, tree
  `d26f8499911a83093cbeb227ad5e6c511673ad9e`, parent 53c317d8. Connected
  GitHub creation matched the staged local tree. Compare confirmed one commit
  ahead, zero behind and the exact seventeen reviewed paths. Expected-parent,
  non-forced branch update succeeded. Trusted-CA fetch and local fast-forward
  read back matching HEAD/origin/tree with a clean worktree. Commit uses
  [skip ci]; this final handoff is ledger-only. No automated/native acceptance.
  Next: await user review/next instruction. Review surfaces are Editor/Task/
  TaskPage and ReadOnlyTaskPage, OpenWithoutContent/OpenWithContent and
  Components/Button/ForegroundRoundIcon; real app title persistence, body
  preservation, caret and hover/focus remain unqualified under the no-tests
  direction. No merge or new manual test campaign is authorised by this handoff.

- Previous checkpoint: **Approved 30px block structure published/source-reviewed; native review pending — 29 December 2026**.
  Starting local/fetched head `d129b1c3ed70d589e0d4cb0f6801c94d11a8cc2e`,
  clean before this slice. User accepts the chat's 30px proposal and explicitly
  authorises applying padding/height/radius/slot sizing and pushing. Keep slot
  children centred; leave numbered-list alignment and unrefined list rendering
  unchanged. No tests/builds/typecheck/lint/boundaries/runtime checks will run.
  Approved structure: height-lg (30px) minimum, 24px content line and slots,
  equal outer padding derived as (30 - 24) / 2 (3px), radius-xs (4px),
  4px horizontal content-column inset and no extra content/slot gap. Controls
  keep their existing 20px targets and 16px/12px glyphs. Slots stay top-aligned
  with the first line; children are centred within their slots.
  Impact/owners: global editor-block aliases in UI tokens; Paragraph/schema and
  Task/NodeView consume the shared editor CSS without new DOM or attributes;
  existing Storybook Geometry/Comparison contracts and permanent geometry docs
  must agree. Remove the superseded preview-only Optical padding override.
  Preserve PM/Yjs selection/history, Checkbox internals, task details/Core,
  lists, native/sidebar work, dependency and package boundaries.
  Implementation: five global editor-block aliases reuse existing height-lg,
  space-24/space-4/radius-xs and derive outer padding; the existing Editor.css
  consumes them for both real block types. The shared content column supplies
  its horizontal inset, slots centre children and trailing can grow for retry.
  Removed the obsolete Optical padding Storybook control/class override; retained
  the Comparison-only 8px sibling gap. Updated existing Geometry and pointer
  assertions for the deliberate 30px/3px/24px/inset change; all are UNRUN.
  Permanent architecture, Stage 3 UX, development and START-HERE now agree.
  Source review: existing schema content hole, Task NodeView and block-handle
  first-line positioning remain unchanged; App.css imports production tokens
  and the editor stylesheet for both live UI and Storybook. Pinned PM CSS has
  no row geometry API to replace: this is application presentation only, with
  no custom PM interaction, schema, model, selection, history or Core changes.
  Checkbox/round button dimensions and internals stay unchanged. Reviewed final
  CSS and story callers; no alternate block renderer, list-marker change,
  native code, dependency/import or write-path change. No boundary or runtime
  acceptance is claimed from this review. Previous native caret risks remain.
  Verification: `git diff --check` passes after removing the obsolete override's
  trailing blank line. Exact source diff reviewed across the twelve intended
  paths. `git diff --exit-code` confirms schema, Task NodeView, gutter positioning,
  Checkbox/button sources and theme.css are unchanged. No tests, Storybook play,
  app/Storybook builds, lint, typecheck, boundaries, browser or native checks ran.
  Publication: source `a6d3d25c793726df6637bb8d6545b73cc5cd424d`, tree
  `fe9f66c586062ae9a576598427f4a83de56a7fbc`, based on d129b1c3. The connected
  GitHub tree matched the staged local tree. Comparison confirmed one commit
  ahead, zero behind and exactly the twelve intended paths. Non-forced ref
  update required that exact parent; trusted-CA fetch and local fast-forward
  read back matching HEAD/origin/tree with a clean worktree. Commit uses
  [skip ci]. This final handoff changes the ledger only and records that source
  publication; it does not imply native or automated acceptance.
  Next: review the live Paragraph/Task and Editor/Blocks/Comparison geometry,
  including wrapping, task details, centred controls and native caret, or await
  the user's next scoped instruction. No new manual qualification request or
  merge is implied; all earlier native limitations retain their recorded scope.

- Previous checkpoint: **Exact-component optical-padding Storybook preview published/source-reviewed — 29 December 2026**.
  New baseline 98b65760 matches the clean checkout and published branch before
  this slice. User requests an example matching the actual blocks to review
  proposed 4px vertical / 8px horizontal padding. This authorises a preview,
  not a production padding change. Standing no-tests/push direction applies.
  Current source `3da052f43921cf5961dc1ad7973a03a2c2c1d805`, tree
  `038008a44b8de4d8c22ae200dc9ab9ecdc54f5e8`, published/read back cleanly.
  Next: review Optical padding in the existing Comparison story or await next
  instruction. This final handoff is ledger-only; no screenshot was produced.
  Starting baseline 772e6019 matches fetched origin and clean worktree. User
  approves trying fixed 24px line height after discussing the source-recorded
  WebKit wrapped-caret workaround. This authorises superseding that treatment
  for the refined Paragraph/Task text band, not a native acceptance claim.
  Current source `6ce68ad75818c03367802e87e16650493c5ae54d`, tree
  `c0907b2f5012d09837ea7b03d3c9327336794849`, published/read back cleanly.
  Next: await scoped spacing/wrapped-caret observation or next instruction.
  Final handoff is ledger-only. No tests/builds/runtime checks ran.
  New baseline c1744d92 matches fetched origin and clean worktree. User asks
  for a gap between the blocks in Storybook. Apply an 8px space-8 gap only to
  Editor/Blocks/Comparison; no production editor layout/token change. Standing
  ledger/push/no-tests/builds direction remains in effect.
  Current source `40f2b0b46beb2acd802f55f2f59f8f39094486ea`, tree
  `e9a4c5b60eead12c6a8099b033fa206afd390369`, published/read back cleanly.
  Next: await review or next instruction. Final handoff is ledger-only.
  Baseline now `a370ea6dee5af82ac0dc53bb140c4b8f1fa11637`; fetched/reviewed
  its separate PageBreadcrumb caret change and fast-forwarded cleanly from
  6c9868e2 before this slice. Preserve that independent change. User explicitly
  authorises deleting old md tokens; this overrides the standing protection
  against unapproved token deletion for this scoped retirement only.
  Current source `70d7380520a84b03651c36d950682f209b35bf2e`, tree
  `3d5dcc17af18aec1ab2791c23cae82b6ae6bbde2`, preserves a370ea6d.
  Exact reviewed publication and clean readback succeeded. Next: await review
  or the user's next instruction; no further token deletion or due-date work.
  Final handoff changes only the ledger. Tests/builds/runtime checks remain UNRUN.
  Starting baseline `b6200ceca6b5290e0d631d6875818f9ecd7dea33` matches
  fetched origin and the worktree is clean. User asks how selection is painted
  and requests one additional story showing exactly these two block types in
  one mixed document, not a catalogue of all states. Standing push/no-tests
  direction remains in effect. No selection architecture or production styling change.
  Later radius steering changes only the existing shared block/selection radius.
  Current source `4dab1e3a3b069c5bc64159806955d84cfe87134b`, tree
  `3424a139fadfe1ff2417dac2059955913d1525ca`, preserves comparison `b7a6622b`.
  Source publication/readback succeeded and the tree was clean. Next: await
  component review or the user's next instruction; no due-date/Core wiring or
  selection redesign. Final handoff is ledger-only; runtime checks remain UNRUN.
  New baseline `0be34c24d090a21715593f242b697a63ab5f6471`; fetched origin matches,
  working tree clean before this slice. User authorises implementation, catalogue
  updates and push, with no tests/builds. No Core progress/content wiring.
  Previous task-presentation source `bacd22beb9ba770ad9059498958aee5d84ea7e16`, tree
  `d4040b84bccc9aba1b3f2186bded910de75fcb07`, parent `0be34c24`.
  Exact 21-path/tree comparison, expected-head non-forced publication and clean
  fetch/fast-forward succeeded. No tests/builds or runtime checks ran.
  Next: await the user's component review or next instruction. Do not begin
  due-date work or Core progress/content wiring. This final handoff changes
  only the ledger and records the source publication; no runtime acceptance.
  Previous direct-mount correction `5a3ad77e7b2ad97ca8986d3a5c8b217d81a53f2b`, tree
  `f2931ebfbfcdafc55081e16493d33cc77d2b9752`, parent `9484655d`.
  Exact 13-path/tree comparison, expected-head non-forced update, trusted-CA
  fetch and clean local fast-forward succeeded. Local/origin HEAD/tree match.
  This final ledger-only handoff records publication; no runtime acceptance.
  Next: await scoped user observation of inline Task alignment and title editing,
  or the user's next instruction. The task body remains hidden inline and is
  available through the task page. No tests/builds or runtime checks ran.
  Previous geometry/shared Checkbox source `983a4cf28cabd0fe787aa70b186e7d62c14ab9a5`, tree
  `2f2a0d0a658e7e3e6dd19885a4f719fd4bdfabd2`, preserves 3e571ff3 as its parent.
  Exact 19-path/tree compare, expected-head non-forced update, trusted-CA fetch
  and clean local fast-forward succeeded; local/origin source HEAD/tree match.
  This follow-up records publication only; it changes no production source.
  Paragraph source `6f94a4c3498f7e635974dc21e342c2394f33a63a`, tree
  `04f6b8bdabefafece8348c93f4fd34557bcde03e`, preserves concurrent `dc3ffd0b`.
  Exact 10-path/tree compare and expected-head non-forced publication succeeded;
  fetched/fast-forwarded cleanly. No tests/builds or runtime checks ran.
  Step 2 starts from that clean published commit; no other source work was present.
  Task source `61d5590246e8e1abd0ec61676ad6faa8dcf3a39e`, tree
  `0f683271c06a1597551708cfdec9fc95a2f74b1b`, was published from 6f94a4c3.
  Exact 10-path/tree compare, expected-head non-forced publication, trusted-CA
  fetch and clean local fast-forward succeeded; source HEAD/origin/tree matched.
  This final follow-up records the handoff and adds a static Filled Task story
  so state review does not require the Editable story's interaction demonstration.
  Existing editor functionality remains implemented at its previously recorded
  scope; this decision is not a fresh runtime or native acceptance.
- This compact handover replaces repeated plans, stale HEAD/next-action claims
  and obsolete per-note task disclosure rules. Exact earlier decisions, source
  reviews, commands, failures and publication evidence remain in the
  [pre-compaction ledger at 828b1416](https://github.com/vigram-sivakumar/Clutter/blob/828b1416edc4b389d2c2dafbb6e677b64845bc21/WORK_IN_PROGRESS.md).
  Historical results below qualify only their recorded revisions and scopes.

### Authorised delivery and impact

1. Record the shared block contract in existing durable authorities and add
   Paragraph stories over the actual editor replica; source-review and push.
2. Reuse the fixture for Task's production NodeView and nested title editor,
   with explicit preview-only controlled states; source-review and push.
3. Apply the subsequently approved geometry/selection/shared Checkbox slice to
   production owners and the same catalogues; source-review and push, no tests.

| Impact | Existing owner / preservation | Planned evidence |
| --- | --- | --- |
| Sample seeding | Storybook-only synthetic PM/Y documents, canonical schemas, root prefix and browser codec; no backend imports or private data | Source-review root shape, disposal, remount and async cancellation. |
| Editable preview | Actual createEditorReplica, insertion/formatting adapters and external handles | Stories/play contracts and existing real-pointer spec extended, all UNRUN. No copied editable HTML/CSS or alternative selection/history. |
| Task states | Actual taskBlockView via existing attach/open callbacks and real nested title replica | Static/controlled sample metadata only; no saved-data, Core/CLI/MCP or persistence qualification claimed. |
| Packaging | Existing Storybook discovery, App.css and helpers; no new library/package | Source-review imports/direct dependency declarations and existing catalogue discovery; build/runtime checks deliberately unrun. |

Library review: read pinned y-prosemirror public conversion declarations and
the existing codec's initial-import usage, plus public ProseMirror/Storybook docs.
Use supported initial synthetic-document seeding and existing replica APIs;
do not rehydrate running editors from JSON on changes. React owns only the host
and status. Sample documents are recreated only on story option changes.

## Approved editor block and handle direction

User accepted the researched recommendation on 28 December 2026, then requested
this ledger update/cleanup and publication. Treat the following as the current
approved direction, replacing the earlier in-chat universal-wrapper proposals.

- Define one shared block-control contract across body block types, retaining
  semantic content markup and existing richer NodeViews. Consistency does not
  require identical inner DOM or a new wrapper around every editable node.
- Retain the existing shared external gutter/handle layer, a sibling of the
  ProseMirror document within the editor surface. Do not relocate a handle into
  every block solely to make the DOM self-contained.
- Each body block supplies its canonical `blockId` and rendered bounds to the
  shared handle system. One owner targets/selects/drags blocks and will host
  block actions. Handles are logically associated controls, not saved content.
- Keep bullets, derived list numbers and task checkboxes with their block
  content; they are distinct from the gutter handle. Preserve the existing
  flat block graph: `parentId` and indentation own visual relationships.
- Text remains ProseMirror-owned. React owns surrounding controls; no mirrored
  document, extra history, new persistence path or semantic wrapper node.
- Handle visibility must survive traversal into its controls and remain while
  its menu is open or dragging is active. This is the agreed target, not a
  claim that every menu/visibility behaviour is already implemented.
- Keep page title behaviour separate from body-block indentation/handles;
  title and body retain the same semantic inline capabilities and ordered history.
- Reuse current block definitions, insertion/conversion, selection, retained
  EditorSession and Core ownership. Read component source plus live usage before
  composition, and inspect pinned library public APIs before interaction changes.

### Actual owners and current editor state

| Owner | Source-reviewed current state |
| --- | --- |
| `packages/editor/src/schema.mjs` | Paragraph, H1–H6, list item, task, image, table and separator nodes; inline note reference/date atoms and link marks. Plain text blocks use schema rendering. |
| `packages/editor/src/block-definitions.mjs` | Shared declarative insertion/conversion registry and per-type placement/focus policies. |
| `packages/editor/src/replica.mjs` | Live PM/Y composition; table, task, image and date NodeViews. |
| `packages/editor/src/block-handles.mjs` | External layer inserted with `view.dom.after(layer)`, canonical-ID association, shared selection/drag and geometry observation. Clicking currently selects; do not claim a block-actions menu is wired. |
| `packages/editor/src/block-handle-drag.mjs` and `block-structure.mjs` | Existing drag integration and flat canonical block graph; preserve current operation/history owners. |
| `packages/ui/src/editor-workspace.mjs` | Retained sessions, UI adapters, task/media callbacks and shared date presentation injection. |
| `packages/editor/src/readonly-body.mjs` | Non-editable preview using the real schema and applicable NodeViews, not a second renderer/content store. |

Paragraphs, headings, bullet/numbered lists, inline tasks, images, preset tables
and separators already have implementation foundations. Selection, indentation,
conversion, formatting and block dragging already exist. The initial Paragraph
and Task catalogues are now implemented. Slash/formatting
chrome still needs review against the current shared component system. Do not rebuild
these capabilities from scratch or claim new visual qualification.

### Mentions and research limits

- Stage 3 T03 already approves note/date/URL references in title and body;
  P-31 keeps date mentions fixed while their display labels can change.
- `note_reference` stores page identity/label and renders inline. `date` stores
  a fixed date; the injected date NodeView supplies relative presentation.
  Link formatting exists. A unified typed-`@` discovery/insertion picker is not
  wired. Stored mention support is not proof of working search/navigation UX.
- Quotes, code blocks and embeds are absent from the current schema. Embeds
  remain deferred; do not silently add new block types or alter approved scope.
- Official Notion docs confirm hover-revealed left-margin drag/action handles;
  Superlist docs confirm block/format controls and task dragging; Craft docs
  confirm block movement and whole-table handle selection. Their live editor
  DOM was not inspected. No claim about their internal DOM/framework is made.
- ProseMirror's NodeView `dom`/`contentDOM` supports controls beside editable
  content; Tiptap documents a floating handle. These establish supported options,
  not evidence that a competitor uses either. No new dependency was selected.
- Research sources:
  - https://www.notion.com/help/writing-and-editing-basics
  - https://help.superlist.com/en/articles/22661-create-and-organize-lists
  - https://help.superlist.com/en/articles/23853-create-tasks-and-subtasks
  - https://support.craft.do/en/introduction/documents
  - https://support.craft.do/en/write-and-edit/tables
  - https://github.com/ProseMirror/website/blob/master/markdown/guide/view.md
  - https://tiptap.dev/docs/editor/extensions/functionality/drag-handle

## Retained task decisions and current UI

Durable behaviour and owner/gap detail live in
[Stage 3 UX](docs/foundation/rebuild/stage3-ux.md),
[product contracts](docs/foundation/product-contracts.md),
[architecture](docs/architecture.md) and the
[implementation plan](docs/foundation/rebuild/stage3-implementation-plan.md).

- Navigation: New task, Inbox, Today, Week, Tasks. New task is the deferred
  creation form; Inbox is standalone placement, not an undated filter. Today,
  Week and Tasks view-page layouts remain deferred to their own UX discussion.
- Focus shows incomplete due-today/overdue tasks, overdue first using Core facts.
  Notes follows and lists current-Space notes with open tasks, independent of
  the active page. Inbox and completed-only notes are excluded. Completing the
  final open task removes its group. Templates are excluded from global task
  discovery; their tasks remain authorable and ordinary/Daily Note copies eligible.
- Notes rows use SidebarNoteEntry, open directly and have persistent trailing
  shared Progress showing completed/total. No per-note disclosure or inline task
  children. Section collapse and capped lists remain. Counts read all accepted
  completion states through paginated Core task.list, not body scans or storage.
- Progress is reusable value/max/label: filled sector, 14px circle, 12px caption,
  16px line and 4px gap using Clutter tokens. Count current task state, not past
  recurring occurrences. Focus task rows use one Entry with leading Checkbox.
- Period controls: each chevron has its own raised ButtonGroup; the centre
  reset/calendar button is standalone ghost. Preserve existing sizing/callbacks.
- One task identity and location: Inbox or one note. A task can open its own
  page without another body owner. Moves preserve identity/body/history/media.
  Existing task pages reject task blocks; visual indentation is not subtasks.
- Creation foundation supports atomic task plus selected-note placement; planned
  form defaults to Inbox, offers due/time and opens the created task page.
  Invalid/trashed destinations refuse, without an Inbox fallback.
- Due is optional: undated is never overdue; date-only overdue starts next local
  day. Timed due preserves its original UTC instant and original zone for travel.
  Separate scheduled/start dates, notifications and general reminders are deferred.
- Recurrence advances/reopens the same task with body/details retained. No repeat
  Undo, completion log or separate occurrence page. Monthly original-day anchor,
  previous-valid-day for short months and skip-missed policy are approved.
- Open UI questions: recurrence controls and other frequency edges, ambiguous
  wall-time input/yearly leap-day choices, Today overdue/completed presentation,
  and task-page body restrictions. Do not reopen resolved decisions.

## Published checkpoints and evidence retained

Detailed commands, trees, parent checks and limits are archived in the
pre-compaction ledger linked above; durable records remain authoritative.

| Slice / source | Recorded evidence and limits |
| --- | --- |
| Earlier runtime `508c869c` | Historical Node24.24.0/Linux 551/551, typecheck/boundaries at that revision; not qualification of later work. See docs/development.md and run 51957195633. |
| Plan/audit `2390df20`, `4b5d18c9` | Owner/gap audit and contracts published before Core implementation. |
| Inbox `6b17a50b` | Foundation published; earlier full run 554/556 was not a clean final-tree pass. Socket helper passed separately; icon expectation aligned to approved 1.2. Socket flakiness unproven. |
| Note creation `67e8f2e3` | 96 distinct affected cases, typecheck and 465-source boundaries at its scope; no full-suite/native claim. |
| Task movement `078aa4da` | 267 distinct affected cases across scoped runs; atomic cross-Space moves, retained contexts and exact receipts. No whole-repo/native qualification. |
| Due `92f80301` | 61 distinct affected cases, typecheck and 467-source boundaries; actual packaged app/CLI/MCP and codecs included. |
| Recurrence engine `9900e2c7` | 19 distinct scoped cases, typecheck and 468-source boundaries; public library adapter and emitted delivery checked. |
| Task repeat `c4dcccec` | 32 distinct scoped cases, typecheck and 469-source boundaries; no UI/native acceptance. |
| Queries `e7e0f185` | 18 distinct scoped cases, typecheck and 470-source boundaries; first installed-query concurrent timeout retained, isolated rerun passed. No live-view/scale claim. |
| Sidebar `a5e91f88` | 24 distinct scoped cases, Storybook build, typecheck, 471-source boundaries and hook lint passed. Two packaged CLI/MCP rechecks timed out on SIGKILL including isolated retry. Browser/axe blocked then by unavailable binary/HTTP403 and fallback; no native/full-suite pass. |
| Chrome `c9c71d62`, Notes `b4d3eb50`, template exclusion `fc589178` | Published and source-reviewed; tests/builds unrun by user instruction. Earlier Notes disclosure is replaced by 37af20b7. |
| Floating sidebar merge `01368b6a` | Typecheck, 474-source boundaries, lint, Storybook build and 16 scoped integration cases at that merge; no browser/native/full-suite acceptance. |
| Caret/title `d64e3c06`, white cover button `8f366141` | Published/source-reviewed; runtime/browser/native checks and added stories/contracts unrun. Specific macOS flicker not reproduced here. |
| Daily heading/period `9c9f10bd`, separate controls/task Entry `4aab9dc9` | Published/source-reviewed; tests/builds and updated stories/contracts unrun. Later caret complaint retracted; TreeEntryLeading crossfade retained. |
| Filled Progress/Notes `37af20b7`, handoff `445b80f8` | Published/source-reviewed; all updated stories/contracts unrun. Preserve newer user chrome/cover/breadcrumb commits in ancestry. |
| Native traffic-light motion `0757ef6b`, handoff `828b1416` | Exact source/tree/expected-head publication and clean local fast-forward recorded. Source-reviewed only; no native compile or runtime checks. |

The traffic-light fix uses actual CSS transition timing/geometry for one sequenced
native motion plan, not per-frame IPC. A single panel transform and AppKit button
writer replace competing position paths. Original system buttons remain; spacing
is retained and native focus/resize reapplies the same plan. Native module/build
fingerprint and bounded bridge contracts were updated. A full native rebuild with
`npm run desktop -- --new` is required before observation. Compilation, reveal/pin
onset and velocity, fast reversal, resize stability, reduced motion, scale,
fullscreen, hover and tiling remain unverified. Do not report the fix as accepted.

## Remaining scope and exact continuation

- The initial Paragraph/Task catalogue is complete at source-review scope.
  User approved the block appearance table and authorised implementation in the
  editor and both existing catalogues. This slice is published/source-reviewed;
  await the next block/control instruction. Heading/
  list/image/table/divider stories and the mention picker remain separate work.
- Preserve the deferred task form/view-page designs and all existing pending
  peer/browser/native qualification. Standing no-tests/builds instruction means
  do not rerun those checks without new authority.
- Tags, standalone Trash UI, folder-open activity, copy-link semantics, retained
  version UX, sync/interchange and release/security/durability/scale/platform
  qualification remain separate work. Do not change sidebar naming or tokens.
- Before any eventual main merge, transfer lasting facts to existing durable
  authorities and delete this temporary ledger by normal commit; obtain explicit
  merge approval. This push is not a merge gate or release qualification.

## Step 1 — Paragraph catalogue and shared preview foundation

- Implemented synthetic sample data and initial-document seeding under existing
  tools/storybook ownership. Reuses pinned public Y conversion, canonical schema,
  shared envelope prefix/hash/base64 and unmodified browser codec/replica. No
  backend import, fixture codec, saved root writer or JSON-driven edit rerender.
- EditorStage is presentation scaffolding in storyHelpers: a real editor host,
  loading/error status, width and lifecycle. Shared InlineMessage owns errors;
  its source and SpaceDetails usage were read. Production App.css supplies all
  block styling. No editor or shared product component source changed.
- Paragraph stories cover filled, empty, wrapped, formatted, indented, selected,
  read-only, narrow and reorderable samples. Play contracts cover async mount,
  typing/undo, external-handle association, selection and read-only state.
  Added a real-pointer contract in both themes for hover continuity, selection,
  drag preview/drop and order. All new contracts remain UNRUN.
- Updated existing architecture/UX/development/checkpoint authorities. No package,
  dependency, token/theme, Core command, storage, native or product interaction
  changed. Runtime task attach/update support is the next step, not implied here.
- Source review traced seed/codec shape, identity/flat graph, production adapters,
  selection/drag, styles, catalogue discovery and cancellation/disposal. Pending
  seeding cannot attach after cleanup; mounted views and handles use replica
  destroy. No native/global/test-only bridge is introduced.
- Verification: source/diff review only; git diff --check passes. No tests,
  builds, typecheck, lint, boundaries, Storybook/browser or native execution.
  Browser paint, typing/Undo, selection/drag, accessibility and packaged delivery
  remain unverified. Existing historical failures/limits remain above.
- Publication completed as 6f94a4c3, preserving dc3ffd0b; exact reviewed tree,
  10-path compare, expected-head update and clean fast-forward are recorded above.

## Step 2 — Task catalogue on the same foundation

- Re-read the real task NodeView, inline title and EditorWorkspace attachment
  caller before composition. Task stories mount that production NodeView through
  the existing replica options, and attach a real task-title replica using the
  same browser codec and shared OrderedHistory as the parent preview.
- Added filled, empty, completed, page-link, wrapped, indented, selected, busy,
  loading, retry, inactive and read-only samples. Static busy/loading and one-time
  attachment failure expose the renderer's own disabled/retry behaviour without
  timers, fake DOM or network. Pending loading attachments reject on disposal.
- The Storybook-only host controls sample completion/pageEnabled flags and
  reports open requests. It does not call or replace Core task.update, verify
  saves/settlement, provide a task creation service, or claim repeat/conflict/
  lifecycle/accepted completion-history behaviour. The preview labels this limit.
  Ordinary title edits remain PM/Y-owned; there is no React content mirror.
- Title replicas are retained across individual view removal; listeners/views
  are released separately. Entire-fixture disposal destroys retained replicas,
  pending attaches, history and parent handles. Async setup checks disposal and
  target connection before mounting. Group semantics on the task host avoid a
  textbox containing the checkbox/buttons; the nested title remains a textbox.
- Authored play contracts for title edits/Undo, controlled completion and page
  conversion, empty title, completed state, page-open callback, retry and read-only
  controls. Added real-pointer coverage in both themes for nested-title hover
  targeting the single outer task handle and checkbox activation without block
  selection/navigation. All new and prior catalogue contracts remain UNRUN.
- Updated existing development/checkpoint docs. Source review caught direct
  Storybook fixture imports of already-locked y-prosemirror/Yjs; root devDependencies
  and the matching root lock entry now explicitly declare the same 1.3.7/13.6.33
  pins. No package version, resolution, integrity or installed bytes changed;
  no dependency download/install ran. No product component, editor renderer/
  selection/history source, Core command, native, database, token/theme or
  unrelated sidebar change. Preserved the concurrent 8px sidebar
  hover width without changing it.
- Source review traced task IDs/metadata, attachment callbacks, nested content,
  scoped selection/drag, history sharing, teardown and catalogue discovery.
  git diff --check passes. No tests/builds/typecheck/lint/boundaries/browser/native
  commands ran. All render/input/accessibility/build qualification remains open.
- Published as 61d55902 with [skip ci], exact reviewed tree and non-forced
  expected-head update; source publication/readback evidence is recorded above.
  The final Filled story reuses the same default fixture and async-ready contract;
  it adds no renderer or behaviour. All stories/contracts remain UNRUN.
  git diff --check passes for the follow-up. Push this reviewed handoff from
  61d55902 with [skip ci]; record its own resulting hash in the user response.
  No tests/builds or merge authorised. Next: await the user's next block/control.

## Block appearance and design-system alignment — 28 December 2026

- User requests a 32px block height, equal spacing around the rounded block,
  and collection-view selection/marquee colours and styling through Clutter's
  design system. User subsequently accepted the table and explicitly authorised
  updating the editor and the existing Paragraph/Task components/catalogues.
- Source finding: selected editor blocks already use surface-selected-accent.
  The mismatches include 2px accent outlines with inconsistent offsets, absent
  shared radii, hardcoded paragraph/list/task spacing and gutter dimensions.
  Editor marquee has an opaque accent border and literal z-index 6; collection
  marquee uses the shared tint, 35% accent border, radius-xs and z-overlay - 1.
  Do not incorrectly record all editor selection colours as literal values.
- Approved geometry: 32px minimum for an ordinary single-line
  row (height-xl), 24px content line (lh-md-body) and 4px padding on all sides
  (space-4). Wrapped text, headings and large objects must be allowed to grow;
  a literal fixed height for every block would clip valid content.
- Approved rest of layout: radius-lg (10px, as collection list/card), leading
  20px-wide marker/control slot aligned in the 24px first-line band, trailing
  auto-width controls, 8px content/slot gaps and 4px internal control gaps.
  Reuse current tokens; do not change token/theme definitions.
- Reuse collection checked-selection tint without the editor-only thick accent
  frame; keyboard focus and native text selection are separate states. Share
  the marquee presentation recipe without moving semantic editor selection
  into the collection's React selection hook or violating editor -> UI direction.
- Preserve the existing natural-line-height WebKit caret treatment when turning
  this layout into CSS. A render-only paragraph span supplies the inner 24px band,
  retaining the natural line height plus inner leading compensation, with 4px
  equal padding on the real paragraph root. Task's existing title host/link supplies
  the same band, with explicit leading/trailing layout slots. Do not regress it to
  force a numerical line-height. No new library/dependency or renderer selected.
- Source reviewed: Editor.css and block-marquee/handle presentation, collection
  List/Table/Card checked states, shared marquee.css, Checkbox and its live task
  sidebar caller, and existing typography/spacing/radius/theme tokens.
- Catalogue/handoff source is 56473486. Fetched and fast-forwarded the newer
  disjoint branch checkpoint ebf98a47 before this ledger-only update; preserve
  that work. No tests/builds or runtime checks ran. Diff review only.
- Next: await the user's next block/control instruction after this published style
  change across the relevant real renderers and catalogue states. User's standing
  ledger-maintenance/push/no-tests instruction remains. No merge authorised.

### Geometry implementation impact and evidence plan

Baseline b3088152, fetched origin matches and worktree clean before this slice.
Preserve ebf98a47's independent native repair and all recorded native limits.

| Impact | Existing owner / implementation | Preservation / planned evidence |
| --- | --- | --- |
| Paragraph | schema.toDOM and Editor.css: semantic p with render-only span content hole, 32px minimum, 4px outer inset and 24px natural-line-height band | No node/attribute/codec/root/history migration. Update DOM-text fixtures for the new contentDOM, keeping offset assertions. |
| Task | taskBlockView layout slots and Editor.css; UI-injected existing Checkbox | User explicitly requests shared Checkbox. Replace native input once through a UI render adapter; preserve task identity, binding/update/open/convert/retry and nested editor. No editor -> UI import or React body. |
| Selection/marquee | Editor selection rules and existing UI interaction/marquee.css | Same collection checked tint and marquee recipe; retain PM membership and external gutter. UI owns shared non-document overlay paint, with no editor import of UI. |
| Gutter | existing block-handles positioning plus token CSS | Paragraph/Task first-line alignment follows rendered content bands; retain existing selection/drag gesture owners. |
| Catalogue/docs | Existing Paragraph/Task stories, pointer specs, architecture/UX/checkpoint/ledger | Add geometry/state/persistence-shape contracts, all UNRUN. No tests/builds/typecheck/lint/boundaries/browser/native execution. Source/diff review only before push. |

Library review: public ProseMirror DOMOutputSpec nested content hole and existing
table/schema examples support the presentation span without a new NodeView or
semantic document node. Read installed public stylesheet/default selection paint;
scope overrides to body blocks. No library fallback/dependency change required.

User reiterates library-first implementation and specifically requires the existing
Checkbox. Read Checkbox/styles and its live SidebarTaskEntry caller, current
slash/formatting React adapters, task NodeView and EditorWorkspace injection path.
Use public React createRoot/render/unmount only inside the UI-owned non-editable
slot adapter. The replica requires the injected renderer when attachTask is used;
there is no retained native-input implementation or fallback. Both app and
Storybook supply the same renderer. PM still owns text, selection and history.

### Geometry and shared Checkbox implementation/source review

- Paragraph and Task now share Editor.css's 32px minimum, equal 4px outer padding,
  10px radius and existing body-font token. Natural line height remains; a 24px
  minimum content band has inner leading compensation. Wrapping grows naturally.
  Paragraph stays a semantic p with one span in its supported toDOM content hole;
  no custom paragraph NodeView, new stored node/attribute or codec change.
- Task's leading slot is 20px by 24px, content/slot gaps 8px, trailing auto-width
  at 24px minimum height and internal gap 4px. Empty trailing chrome is hidden.
  Both title editor and page-link use the same band. Existing callbacks, task
  identity, conversion/retry and binding/Core command path remain in place.
  Retired the inline task h1's inherited page-title minimum height; its host now
  owns the 24px band, avoiding a second minimum that would enlarge a 32px row.
- Existing Checkbox is rendered by the UI-owned renderTaskCheckbox adapter and
  injected by EditorWorkspace and the Storybook host. The editor only calls its
  update/destroy interface. Removed native input creation, checked writes/change
  handler and styles; no parallel checkbox or fallback. The shared Checkbox owns
  its 20px target, 16px glyph, hover/focus, disabled state and checked artwork.
- Body-block multi-selection and Task NodeSelection now use the existing accent
  selection tint without the additional thick frame. Keyboard focus remains
  distinct. Legacy image/divider atomic styling and their component refinement
  are outside this two-block slice, not silently claimed complete.
- Retired the separate editor marquee paint rule. Existing UI interaction CSS
  now owns the identical collection/body marquee recipe (35% accent border,
  shared tint, 4px radius and z-overlay - 1). App.css already delivers it; editor
  imports no UI code. PM selection/marquee gesture state and Core stay unchanged.
- Gutter sizes/gap/radius and drag chrome use existing tokens; handle position
  reads the rendered first-line band for Paragraph/Task instead of a fixed 14px
  centre. Other types retain the prior 28px band through the existing token.
- Extended existing Geometry stories and pointer specs for exact row/inset/slot
  sizes, wrapping, first-line handle alignment, selection frame removal, shared
  Checkbox and collection/editor marquee parity. Updated old DOM-range fixtures
  to target the new span's text, retaining all offsets/assertions. Task integration
  fixtures now observe the real shared control's aria-checked state, retaining
  completion/retry/Undo/peer assertions. Added canonical-content/DOM-position
  mapping contract. All are authored/updated but UNRUN.
- Updated existing UX/architecture/development/checkpoint authorities. Read live
  schemas/replica/task/handles/marquee, EditorWorkspace, read-only preview, shared
  Checkbox/AppIcon and SidebarTaskEntry caller, production controls and current
  stories/styles. Checked installed public PM defaults and DOMOutputSpec plus
  public React root lifecycle. No custom library selection/history/editing/drag
  replacement, private API, framework patch, dependency or token/theme change.
- Source review traced both injected render callers, NodeView lifecycle, style
  delivery, canonical JSON/root shape and package directions. git diff --check
  passes. No tests/builds/lint/typecheck/boundaries/Storybook/browser/native runs.
  No runtime, accessibility, Core/CLI/MCP recheck, native caret or visual acceptance
  is inferred. Publishing is explicitly source-reviewed and unqualified.
- Before publication origin advanced to 3e571ff38d91eb85997b533eb18edb205d4cf6d9
  (independent traffic-light entrance repair). Safely stashed only this slice,
  fast-forwarded and reapplied; ledger/architecture merged without conflicts.
  Source/fixture diffs against the saved slice and the new adapter's blob hash
  match exactly; newer native source/contracts and evidence remain intact.
  Published as 983a4cf2 from that preserved head using [skip ci] and a non-forced
  expected-head update. Exact reviewed tree and clean readback are recorded above.
  No tests/builds or other runtime checks ran; contracts/stories remain UNRUN.
  Final handoff changes only this ledger. No main merge or history rewrite.

## Task wrappers and alignment — user observation, 28 December 2026

- User's screenshot shows the visible Task text above the leading/trailing
  controls; do not describe the 983a4cf2 layout as visually accepted. Latest
  source/handoff remains 983a4cf2 / 3b202dfa. Fetched origin matches the current
  checkout before this ledger update; production source is unchanged here.
- Supplied DOM: inline-task-title is the application mount/layout host, its
  ProseMirror child is the independent task EditorView, h1 is the canonical
  task title. The following p/span is the task document's required body, hidden
  in the inline surface by existing CSS. It does not visibly add another line.
  Schema remains title block+; hiding the body preserves task-page identity/body.
- Source finding: leading/trailing controls have a 24px band, but actual title
  uses natural line-height inside nested h1. Compensation padding is on the
  outer host, not the text node. Min-height reserves space and is not itself
  vertical alignment or an explicit 24px line-height. Exact computed line boxes,
  padding and pixel cause are not captured; do not claim a reproduced CSS root
  cause from HTML/screenshot alone. Current alignment mechanism needs review.
- User supplied Craft paragraph and two task DOM samples. Both use the same
  data-slate-editor / data-slate-node text/leaf structure. Task adds a leading
  container declaring height:24px and align-items:center, an 8px text-row gap,
  and metadata below the text (4px margin/gap in the shown task details). Each
  block has a separate data-selection-box element. Hashed-class CSS/computed
  metrics were not supplied: no claim about Craft's actual text line-height,
  complete layout roles, drag-handle location or framework-wide architecture.
  Wrapper count alone is not evidence of a rendering defect.
- Public ProseMirror EditorView supports {mount: existingElement}; this can
  remove the separate inline mount-host/root nesting without replacing the
  editor or reducing the task to mirrored text. This is a proposed simplification,
  not implemented. Review retained session/view teardown, classes/attributes,
  focus, parent hit testing and all callers before adopting it.
- Proposed direction: give Paragraph/Task's actual text band one alignment
  owner, keep native caret constraints explicit, and distinguish row min-height
  from text line-height. Do not add padding patches, change font size or delete
  the task body to conceal the mismatch. No new rendering engine or independent
  content/history owner. Exact correction is still pending source/geometry review.
- This investigation read the live schema, task NodeView, inline-title plugin,
  replica, EditorWorkspace attachment, CSS and public EditorView mounting API.
  No tests/builds/browser/native checks or source edits. Preserve standing
  ledger/push/no-tests instructions; publish this finding as ledger-only.

### Authorised correction — 28 December 2026

User says Proceed after the direct-mount/shared-band proposal and confirms the
task body must not be shown inline. Baseline 9484655d; origin matches and local
tree is clean before this slice. No tests/builds/runtime qualification authorised.

| Impact | Existing owner / correction | Preserve / planned evidence |
| --- | --- | --- |
| Inline mount | replica mounts existing task-title host via public EditorView {mount: target}; ordinary page mounts unchanged | Keep inline-task-title/inline-task-editor classes, existing context/session lifecycle, native input/focus and library destroy. No custom view/mount fallback. |
| Text band | Inline-title plugin adds a view-only class to the actual h1; same Editor.css recipe as Paragraph and page-link | Move compensation off outer host, remove conflicting title minimum override, retain natural line height and approved row geometry. No stored node/attribute/body/history changes. |
| Hidden body | Existing title-only view/CSS and canonical title block+ task document | Keep p/body in document and hidden in inline surface. Full task page retains same owner/content. No task body deletion or second schema. |
| Catalogue/contracts | Existing Task/Paragraph geometry and pointer fixtures plus retained-task integration cases | Cover direct root identity, shared actual text band, first-line alignment, hidden body, empty/page-link states and unchanged title/body lifecycle. All UNRUN. |

Read installed prosemirror-view constructor/attributes/destroy implementation and
public EditorView/Decoration docs. Inspect only; no library internals are imported
or modified. PM's mounted view clears its managed content on destroy and retains
the supplied container, which the owning task NodeView removes. Re-read live
EditorSession.mount, EditorWorkspace attachment, Task NodeView, inline-title
plugin, styles and actual Storybook caller before adapting them.

### Correction implementation and source review

- Replica uses public EditorView {mount: target} only for inline-title views.
  Existing slot is now the editable root with both layout/editor classes and a
  textbox role; removed the second editor div. Ordinary page views unchanged.
  EditorSession/EditorWorkspace still own the same retained contexts and leases;
  use the library's existing destroy, without manual child removal or remount code.
- Inline-title plugin applies a node decoration to the actual h1 for filled and
  empty states. It shares editor-block__text with Paragraph and the page-link.
  Removed compensation from the mount host and the conflicting h1 zero minimum.
  Same CSS recipe now owns the actual 24px text band in all three presentations,
  using natural line height and the existing leading correction. No font change,
  fixed-height clipping, new wrapper node, stored attribute, body reducer or history.
- Body is still present in the canonical task document and hidden by a selector
  scoped to the inline ProseMirror root; full task pages remain unaffected.
  Checkbox/leading/trailing slots, 32px minimum, outer 4px padding, radius/tokens,
  completion/open/convert/retry and parent/task identity are unchanged.
- Existing Task Geometry/Empty/PageLink contracts now assert direct slot/root,
  actual h1/link band and hidden body. Existing pointer contract checks first
  text-range centre as well as the outer control/handle bands. Extended retained
  task integration to assert actual mount identity/no nested PM root. Removed
  Storybook's duplicate textbox role assignment so it consumes the real renderer.
  All contracts remain UNRUN; do not claim pixel/native correction is verified.
- Reviewed view decoration vs stored JSON, CSS specificity, empty/filled/link
  states, library mounted-container destruction, session release, parent hit
  testing and existing live callers. PM owns selection, transactions and history;
  no replacement of library behaviour, internal API use or new dependency.
  Updated existing UX/architecture/development/checkpoint docs.
- git diff --check passes. No tests/builds/typecheck/lint/boundaries/browser/native
  commands ran. Actual user screenshot mismatch has not been reproduced with
  computed bounds here; browser/font metrics, caret, focus, mount/unmount,
  accessibility, clipping and saved/peer regressions remain unqualified.
- Publish this reviewed correction and ledger from 9484655d using [skip ci] and
  an expected-head non-forced update. Preserve newer branch work if it arrives;
  no main merge. After publication await the user's scoped observation or next
  instruction; task body must remain hidden inline.

### Correction publication and final handoff

- Published correction `5a3ad77e7b2ad97ca8986d3a5c8b217d81a53f2b` from
  `9484655d6ca222ac7dfad441b38b0191ce2d2e8b` with [skip ci]. Connected GitHub
  created the exact staged tree `f2931ebfbfcdafc55081e16493d33cc77d2b9752`;
  comparison confirmed one commit ahead, zero behind and exactly the reviewed
  13 paths. Expected-head, non-forced ref update succeeded on
  `work/structured-ui-shell`. Trusted-CA fetch and local fast-forward succeeded;
  source local/origin SHA/tree match and working tree was clean.
- Workspace restart preserved all staged changes. Reconciled origin again
  before publication; it remained 9484655d. No concurrent work was overwritten.
- Current user requests resume and progress. Implementation, source review,
  durable docs and correction publication are complete. This follow-up changes
  only the ledger and is also published with [skip ci]. No tests, builds,
  typecheck, lint, boundaries, browser or native checks ran. Updated contracts
  remain UNRUN; native text alignment/caret/focus are not accepted by this record.
- No further source change is authorised here. Await the user's scoped
  observation or next instruction; preserve the title-only inline surface,
  shared Checkbox and one canonical task document/body/history owner.

## Shared content/details and Task presentation — 28 December 2026

- User approves a content column containing title/text followed by optional
  details, beside leading/trailing slots; apply the shared presentation contract
  to Paragraph and Task without forcing identical DOM on unrelated block types.
  Details use 12px caption text and a 4px vertical gap; empty details take no room.
  Task body remains hidden inline. No new stored node, schema attribute or history.
- Add sample completion progress using existing Progress; no Core query/count,
  semantic subtasks, inferred body count, due-date/repeat UI or persistence work.
  Add a Boolean hasContent presentation prop for the page button: arrowRight
  when false, existing paragraph-lines (description) icon when true. Show both
  states and progress/empty details in the real editor Storybook catalogue.
- Source finding: WelcomeScreen's small arrow badge is bespoke CSS, not the
  shared RoundIconButton. Use the existing named, filled RoundIconButton (20px,
  12px glyph) and arrowRight for this task, retaining the shared button states.
  Do not copy welcome scaling/paint or change onboarding outside this scope.
- Existing task convert/open/retry callbacks retain their established owner;
  new component presentation props are supplied only by synthetic previews.
  Live app receives no invented progress/content values and no new Core operation.

| Impact | Owner / implementation | Preservation / evidence |
| --- | --- | --- |
| Shared content column | Editor.css; paragraph's public toDOM content hole and Task NodeView | Shared editor-block__content/text/details layout; paragraph semantic p/span and actual inline title root retained; no universal React editable block. |
| First-line gutter | Existing block-handles rendered-band lookup | Follow content-column text band for Paragraph and existing leading band for Task; no new drag/selection owner. |
| Non-editable controls | UI task feature renderer injected into Task NodeView like the existing Checkbox | Reuse Progress and RoundIconButton/AppIcon; sample progress/hasContent separate from accepted task state. Library roots own render/unmount; PM owns editable title. |
| Open action | Existing Task binding update(convert:page) and open callbacks | Replace custom arrow button chrome, retain current conversion/open/retry identity and guards; no new command or write path. |
| Catalogue | Existing real-replica Task/Paragraph stories, sample adapter and existing integration assertions | Cover content nesting, below-title alignment, no empty gap, 12px progress, arrow/paragraph icons, read-only/loading/retry. All UNRUN. |

- Read root/rulebook, mandatory architecture review, UX/checkpoint/development,
  product contracts and implementation plan. Read Button, RoundIconButton, AppIcon,
  Progress, Checkbox, welcome badge, their real callers and App.css registration;
  task NodeView/replica, EditorWorkspace composition, paragraph schema, external
  handles and actual catalogue mount/sample owners. Reviewed public PM nested
  DOMOutputSpec/content-hole and NodeView APIs. New layout uses those existing
  mechanisms; no custom paragraph NodeView, library replacement or dependency.
- Next: implement the approved presentation slice; source-review and diff-check,
  update durable authorities and publish exact reviewed tree with [skip ci] and
  expected-head non-forced update. Tests/builds/runtime checks remain UNRUN.

### Implementation/source review checkpoint

- Paragraph's public toDOM now renders p > span.editor-block__content >
  span.editor-block__text; Task groups its unchanged editable root/page-link
  and non-editable details in the same content-column class. Shared slot classes
  own leading/trailing geometry. Paragraph has no empty control/details wrappers.
  Details hide via :empty; content gap is space-4, captions use the 12px token.
  Existing first-line handle owner follows Paragraph's nested text band and
  Task's leading band. Selection/radius/outer padding/natural text height stay
  with their existing rules. No new stored node/attribute/JSON or paragraph NodeView.
- UI feature components TaskBlockDetails and TaskBlockActions reuse the actual
  Progress and RoundIconButton/Button/AppIcon. renderTaskControls injects two
  non-editable UI roots into PM-owned slots using the established Checkbox
  adapter lifecycle. App and Storybook supply it; replica requires it when
  attachTask exists. No fallback glyph/button copy, UI import in editor, new
  dependency, token/theme change, private API or custom editable renderer.
- Existing task convert/open/retry callbacks retain their binding/context
  owners. The trailing button is now named Open task page and remains available
  on a converted task to invoke the existing open callback. Read-only inline
  conversion stays disabled; converted page navigation remains available.
  Superseded native button construction/custom styles were removed, not layered.
- Progress (0/2, 1/2, 2/2) is synthetic presentation only. TaskBlockActions'
  Boolean hasContent defaults false; stories expose that Boolean and both
  arrowRight/paragraph-lines examples. Live composition supplies no new counts
  or body-derived flag. Due dates/recurrence UI and real content/progress wiring
  remain future work. Canonical task body remains present and hidden inline.
- Existing Task/Paragraph catalogue contracts now cover nested content, empty
  details/no gap, aligned 4px metadata separation, 12px Progress and filled 20px
  page-button/icon variants. Existing editor/React integration selectors follow
  the deeper paragraph band without changing caret/history/save expectations;
  actual-task case still checks conversion/Undo/retry and now asserts no live
  sample progress. All contracts remain UNRUN. Story option changes recreate
  only the synthetic fixture; ordinary edits remain in their retained replica.
- Reviewed all live attachTask compositions, new component imports, App.css
  delivery declarations, CSS visibility/specificity, async attach/disposal,
  hidden body, first-line handle lookup, sample-vs-stored metadata and existing
  Core/session call path. No Core, CLI/MCP, storage or native source changes;
  their existing operation semantics are preserved by source review only.
- Updated architecture, Stage 3 UX, development catalogue and checkpoint docs.
  git diff --check passes. No tests/builds/typecheck/lint/boundary/browser/native
  checks ran. Runtime delivery, exact native geometry/caret/focus/accessibility
  and retained save/history behaviour are not requalified by this source review.
- Next: publish the reviewed slice and this ledger with [skip ci], expected-head
  non-forced branch update, fetch/readback and final ledger-only handoff. Do not
  merge main or begin due-date work; await the user's next instruction afterwards.

### Shared content/details publication

- Published `bacd22beb9ba770ad9059498958aee5d84ea7e16` from `0be34c24`,
  with [skip ci], on work/structured-ui-shell. Connected GitHub created exactly
  the staged tree `d4040b84bccc9aba1b3f2186bded910de75fcb07`; comparison
  confirmed one commit ahead, zero behind and exactly the reviewed 21 paths.
  Expected-head non-forced update succeeded. Trusted-CA fetch and local
  fast-forward succeeded; local/origin source HEAD/tree matched and tree clean.
- Implementation, source review, catalogue/contract updates and durable docs
  are complete at their stated scope. The current follow-up is ledger-only.
  No tests/builds/typecheck/lint/boundaries/browser/native checks ran; new and
  adjusted contracts remain UNRUN. No visual/native/input/save qualification
  or user acceptance is inferred from source publication.
- Await component review or the user's next instruction. Details currently
  provide sample progress only in Storybook; hasContent remains a Boolean
  presentation input. No due-date work or real count/content wiring has begun.

## Paragraph/Task comparison story — 29 December 2026

- Scope: one Editor/Blocks/Comparison entry, with a wrapped Paragraph and Task
  with sample progress in the same real editor. Both initially selected so the
  complete surfaces can be compared. Keep individual block stories unchanged;
  no extra comparison variants, fake due dates or new Core wiring.
- Selection finding: supplied Craft HTML includes a separate data-selection-box
  element inside each block wrapper. Its hashed-class CSS/computed paint are not
  supplied; cannot claim exact fill/opacity/position implementation. Our existing
  block-selection plugin maps view-local selected IDs to public Decoration.node
  classes on outer blocks. Editor.css paints selected-body-block with the shared
  surface-selected-accent token/radius and no extra outline, encompassing the
  Task slots/details. Task NodeSelection uses the same fill. No selection box is
  added. The drag marquee is separate non-document chrome. Do not change either
  mechanism for this catalogue-only request.

| Impact | Owner / planned change | Preserve / evidence |
| --- | --- | --- |
| Mixed sample | Existing editorSamples.mjs initial synthetic input | Exactly two sibling body blocks; one sample task/progress, no duplicate renderer or saved state. |
| Initial selection | Existing mountEditorPreview fixture + public selectBodyBlocks | Optional sample selectedBlockIds for the two initial IDs; existing single-block fixtures retain their current selection. No custom gesture/history algorithm. |
| Story | Existing stories directory/discovery + EditorStage live usage | One export/variant in Editor/Blocks; actual PM styles/selection/Checkbox/Progress/page action. Source-reviewed only, any authored play checks UNRUN. |

- Read current root/rulebook, mandatory review and block architecture, Stage 3
  UX, development/checkpoint/product contracts and implementation plan. Read
  EditorStage plus actual Paragraph/Task callers, sample/replica mount lifecycle,
  task details/actions, selection plugin/public helper and CSS/marquee owner,
  Storybook discovery/theme imports. Only established APIs are reused.
- Next: implement one mixed sample/story and initial two-ID selection support,
  document the catalogue entry, source-review/diff-check and push with [skip ci]
  through expected-head non-forced publication. No tests/builds/runtime checks.

### Comparison implementation and review

- Added exactly one Editor/Blocks/Comparison story. It mounts the existing
  EditorStage in one real note replica, with one wrapped Paragraph and one
  wrapped Task, 1/2 sample progress and the content-present page icon. Both
  initially selected; only selected and width controls, plus shared theme.
  Existing single-type states/stories remain unchanged. No due metadata or
  copied block/selection markup/CSS was introduced.
- editorSamples owns the synthetic two-block input; selectedBlockIds is fixture
  metadata outside the document. mountEditorPreview passes those IDs to the
  existing public selectBodyBlocks helper, defaulting to the previous single ID
  for all existing samples. No custom selection model, state mirror or history.
- Added story assertions for exactly two top-level body blocks, their real
  content columns, initial selected membership/shared fill/no outline, sample
  progress contained by Task and the existing external handle layer. All UNRUN.
  Source reviewed helper lifecycle, IDs/order, real schema/NodeView composition,
  Storybook automatic discovery, App.css/theme imports and optional single-ID
  fallback. Product source, Core, CLI/MCP, persistence, native code, tokens and
  selection paint are unchanged; no package or dependency change.
- Updated the existing development catalogue/checkpoint. git diff --check passes.
  No tests/builds/typecheck/lint/boundaries/browser/native checks ran. No visual,
  native, save/history or accessibility acceptance is claimed. Supplied Craft
  selection-box CSS remains unavailable; findings describe DOM structure only.
- Next: publish the exact six-path candidate from b6200cec with [skip ci] and an
  expected-head non-forced update; fetch/readback and ledger-only handoff, then
  await user review or next instruction. Do not begin due-date or selection redesign.

### Comparison publication and radius steering

- Published comparison `b7a6622b7090c168440c2fa497fd762d30e2ae89` from
  b6200cec with [skip ci]. Exact staged tree
  `f08d455c296baa3356b67a3deb32e94cffec8ca6`, one commit ahead/zero behind
  and exactly six reviewed paths were confirmed. Expected-head non-forced update,
  trusted-CA fetch and clean fast-forward succeeded; local/origin source match.
- Before final handoff, user requests radius 4px. Apply to the shared
  Paragraph/Task outer surface and body selection paint using existing radius-xs
  (space-4), replacing radius-lg/10px. No token/theme definitions, rounded task
  page button, drag-ghost, breadcrumb/tab or unrelated chrome changes.
- Impact: Editor.css owns the actual block/selection radius; existing Paragraph
  and Task Geometry stories and the mixed Comparison story assert 4px. Existing
  durable block geometry docs/checkpoint must reflect 4px; historical ledger
  geometry evidence remains scoped to its earlier revision. No Core/CLI/MCP,
  stored document/history, new selection element or algorithm change.
- Next: update the radius and assertions/docs, source-review/diff-check and push
  from the clean b7a6622b baseline, then record publication. All tests/builds and
  runtime checks remain UNRUN under standing instruction.

### Radius source-review checkpoint

- Editor.css now uses radius-xs (4px) for the Paragraph/Task block surface and
  selected-body-block paint. Task NodeSelection inherits the actual Task radius.
  The shared selected-body-block rule also gives other selected body blocks the
  same 4px corners. No additional selection DOM/layer or stored attribute.
- Paragraph/Task Geometry and the one mixed Comparison story now assert 4px;
  updated the existing architecture/UX/checkpoint/development block contract.
  Breadcrumb/tab 10px geometry, drag ghost and filled circular page button are
  outside the block-surface scope and retain their existing styles.
- Reviewed exact CSS consumers, token value, selected/unselected and Task
  NodeSelection specificity. No token/theme definitions, Core, CLI/MCP, native,
  document schema/history, component state or library API changed. No duplicated
  paint owner. git diff --check passes; all tests/builds/runtime checks UNRUN.
- Publish this reviewed nine-path slice from b7a6622b with [skip ci] and an
  expected-head non-forced update. Final ledger-only handoff follows source
  readback; then await review or next instruction. Native appearance unverified.

### Comparison/radius final handoff

- Published radius correction `4dab1e3a3b069c5bc64159806955d84cfe87134b`
  from comparison `b7a6622b` with [skip ci] on work/structured-ui-shell. Connected
  GitHub created the exact staged tree `3424a139fadfe1ff2417dac2059955913d1525ca`;
  comparison confirmed exactly nine reviewed paths, one ahead/zero behind.
  Expected-head non-forced ref update and trusted-CA fetch/local fast-forward
  succeeded. Local/origin source SHA/tree match; working tree was clean.
- One comparison story and the requested 4px block/selection radius are complete
  at implementation/source-review scope. This final follow-up changes only the
  ledger and also uses [skip ci]. No tests/builds/typecheck/lint/boundaries/browser
  or native checks ran; story assertions remain UNRUN. No visual/input/native,
  accessibility or saved-data acceptance is inferred from publication.
- Next: user can review Editor/Blocks/Comparison (one Paragraph + one Task,
  initially selected, sample 1/2 progress). Await review or next instruction.
  No new selection layer, due dates, Core counts/content or other state variants.

## Old Markdown token retirement — 29 December 2026

- User asks to delete old md tokens to avoid confusion. Scope is Markdown
  token names/obsolete Markdown-only block/marker/selection declarations, not
  medium-size primitives such as radius-md/height-md/icon-md/shadow-md. Keep
  tokens.css/theme.css and all unrelated/reserved design roles intact.
- Source finding: ten marker/list-marker/block-radius/selection-overhang tokens
  form an old Markdown-only group with no code consumers (only token-internal
  references/catalogue enumeration). Remove them. Remaining Markdown-named
  typography, indentation and underline roles have current consumers and must
  be renamed rather than deleted out from under those consumers.
- Rename text-md/lh-md/ls-md families to text-page/lh-page/ls-page, retaining
  all current values and the intentional complete heading scale. These roles
  serve document editor and shared page/New-tab typography, not only editor
  blocks. Rename md-indent to editor-indent and md-underline-* to text-underline-*.
  No old-name compatibility aliases or independent token table.
- The old data-markdown-italic-font selector has no current producer/consumer;
  retire that obsolete preference override. Retain generic font-italic primitives
  and their reserved values, relabelling comments for current document typography.

| Impact | Existing owner / change | Preserve / evidence |
| --- | --- | --- |
| Definitions | UI design-system/tokens.css | Remove ten obsolete tokens, rename 27 current roles with exact retained values; keep medium-size primitives/theme and reserved current type scale. |
| Consumers | Editor.css, existing handle computed-style read; PageTitleSection, New-tab ViewPane, StackedBreadcrumb CSS | Update all literal/imperative reads together. Preserve font sizes, line heights, letter spacing, indent, 4px block radius and first-line alignment. |
| Link presentation | Button/CoverAttribution shared styles | Same underline offset/thickness under general text tokens; no component interactions or appearance change. |
| Catalogue/contracts/docs | Existing raw-token catalogue/parser, served-style assertions, durable architecture/development/checkpoint | Catalogue reads tokens.css/theme.css without generated copies; inspect dynamic readers, update existing expected names. No tests/builds or runtime checks. |

- Read root/rulebook, mandatory architecture review and current durable docs;
  token/theme ownership, definitions, App.css consumers and dynamic token catalogue.
  Read shared Button, PageTitleSection, CoverAttribution source/styles and live
  page/cover callers; StackedBreadcrumb source/style has no current JSX caller,
  but its stylesheet remains registered in App.css. Read ViewPane current use,
  real editor CSS/handle read and emitted-style contract. No library API change.
- Next: apply the coordinated retirement/rename, source-scan remaining references
  and compare retained declarations/consumers, update durable docs/ledger and push
  with [skip ci] and expected-head non-forced ref update. No tests/builds.

### Token retirement implementation/source review

- Removed exactly ten obsolete Markdown marker/list-marker/block-radius/selection
  overhang declarations and their internal references. Replaced 27 remaining
  Markdown-named roles with purpose-named page/editor/text roles, updating
  current CSS, the handle computed-style read and emitted-style expected names.
  No compatibility aliases. Removed the obsolete Markdown italic preference
  override; generic reserved font primitives remain.
- Read-only declaration comparison against a370ea6d reports 27 renames, ten
  removed names, zero changed retained values and zero unrelated root declaration
  changes. Full page heading scale remains available. Theme and medium-size
  roles are unchanged; 4px block radius, selected fill and all geometry values
  remain current. No new design primitives or editor-block token family.
- Source searches in packages/apps/tools/docs/AGENTS find no remaining old
  Markdown token references, data-markdown-italic-font or markdownIndent source
  pointer. Historical ledger evidence is deliberately retained at its recorded
  revisions. Dynamic Tokens catalogue reads declarations/raw values from the
  same production files, with no Markdown prefix filter or second value table.
- Reviewed Button, CoverAttribution and PageTitleSection live consumer wiring;
  ViewPane New-tab typography and registered StackedBreadcrumb styles; editor
  title/body/indent/text-band styles and external handle placement. Changed only
  token names at these consumers. No Core/CLI/MCP, schema/storage/history,
  selection algorithm, component event/focus logic, dependency or native change.
  Existing App.css still imports the actual token and consumer stylesheets.
- Updated existing architecture/development/checkpoint and the emitted-style
  contract's expected names. No new test suite. git diff --check passes after
  removing an extra end-of-file blank line. No tests/builds/typecheck/lint/
  boundary/browser/native checks ran; runtime typography/caret/focus/delivery
  remain unqualified for this revision. Source comparison is not a visual pass.
- Next: publish the exact 13-path reviewed candidate from preserved a370ea6d
  with [skip ci] and expected-head non-forced update, fetch/readback and final
  ledger-only handoff. Then await review or next instruction; no due-date work.

### Token retirement publication and final handoff

- Published `70d7380520a84b03651c36d950682f209b35bf2e` from preserved
  a370ea6d on work/structured-ui-shell with [skip ci]. Connected GitHub created
  exact staged tree `3d5dcc17af18aec1ab2791c23cae82b6ae6bbde2`; comparison
  confirmed one commit ahead/zero behind and exactly 13 reviewed paths.
  Expected-head non-forced update and trusted-CA fetch/local fast-forward
  succeeded. Local/origin source HEAD/tree matched and working tree was clean.
- Source retirement/rename, all current consumers, existing expected names,
  durable docs and catalogue ownership review are complete at source-review
  scope. This follow-up is ledger-only. No tests/builds/typecheck/lint/boundaries/
  browser/native checks ran; existing contracts remain UNRUN. No runtime/visual,
  caret/focus or emitted-artifact acceptance is inferred from source publication.
- Next: await review or the next instruction. Current global tokens use page
  typography, editor indentation and text decoration roles with preserved values.
  Ten obsolete Markdown tokens and the obsolete italic preference override are
  removed; 27 roles renamed without aliases. Theme/medium-size roles and the
  intentional heading scale remain intact. No further broad token purge authorised.

## Comparison story spacing — 29 December 2026

- User requests space between the two blocks in the comparison story. Use
  existing space-8 (8px), scoped to a comparison wrapper in Storybook preview.css.
  Select only consecutive top-level body block siblings; exclude the hidden
  document title and nested Task title/body so their internal geometry stays.
- Owners read: EditorStage source and actual EditorBlocks caller; preview.css
  imported by preview.jsx, current block margin rule/token, development catalogue,
  block architecture/checkpoint/UX and standing working rules. This is authorised
  story presentation scaffolding, not a new block renderer or product default.
- Scope/evidence: one wrapper class and scoped margin rule, documented in the
  existing catalogue entry. Keep the same two samples, real renderer, selection,
  details and external handles. No library/API/Core/history/token changes and
  no added test for this small presentation-only change. Source/diff review only;
  tests/builds/typecheck/lint/boundaries/browser/native checks remain UNRUN.
- Next: implement and source-review/diff-check; push with [skip ci] using the
  expected-head non-forced update, record readback in final ledger handoff.

### Comparison spacing implementation/source review

- EditorStage passes an optional className to its existing section; Comparison
  supplies editor-block-comparison. No extra wrapper, editable markup, fixture
  lifecycle or sample change. Other stories omit this class and are unaffected.
- Storybook preview.css, already imported by preview.jsx, adds space-8 margin
  only between consecutive top-level non-title blocks under that class. It
  outranks the production margin reset for this preview and excludes hidden
  title/nested Task body. Selection/slot/details geometry and production CSS stay.
- Updated the existing development catalogue entry to distinguish preview gap
  from product spacing. Reviewed selector scope, existing token, CSS import,
  optional helper prop and the unchanged real renderer/handles. No package,
  Core, persistence, history, tokens or library integration change.
- git diff --check passes. No new tests authored for this small preview change;
  no tests/builds/typecheck/lint/boundaries/browser/native checks ran. Exact visual
  presentation remains unverified. Publish the five reviewed paths with [skip ci]
  from c1744d92 using expected-head non-forced update, then ledger-only handoff.

### Comparison spacing publication

- Published `40f2b0b46beb2acd802f55f2f59f8f39094486ea` from c1744d92
  with [skip ci] on work/structured-ui-shell. Connected GitHub created exact
  staged tree `e9a4c5b60eead12c6a8099b033fa206afd390369`; comparison
  confirmed one ahead/zero behind and exactly five reviewed paths. Expected-head
  non-forced update, trusted-CA fetch and local fast-forward succeeded;
  local/origin source SHA/tree match and working tree was clean.
- Final follow-up is ledger-only. No tests/builds or runtime checks ran; no
  visual acceptance is claimed. Await review of the 8px comparison-story gap
  or next instruction. Production spacing and all other stories remain unchanged.

## Fixed 24px text line-height trial — 29 December 2026

- User screenshot observes unequal visible whitespace; source confirms 20px
  Checkbox target in a 24px slot, with a 16px glyph inside, plus current outer
  4px padding. Equal CSS padding does not equal visible glyph clearance.
  28px row/2px vertical padding and 6px inline padding were discussed but not
  approved. Keep 32px minimum, 4px outer padding/radius and 24px slots unchanged.
- User now explicitly says to try fixed line-height 24px. Use existing
  lh-page-body for actual Paragraph text, inline Task h1 and task page-link;
  remove their inner vertical leading compensation. Keep other headings/list
  treatment, page-title typography and metadata captions unchanged.
- Prior WebKit concern is recorded in CSS/architecture; current native
  reproduction and necessity were not verified here. This is an authorised
  presentation trial, with existing no-tests/builds/runtime-check direction.

| Impact | Existing owner / change | Preserve / evidence |
| --- | --- | --- |
| Text band | Shared Editor.css text-band rule | Line-height lh-page-body (24px), padding-block 0; one owner for Paragraph, actual Task h1 and page-link. Account for later title font shorthand in CSS specificity. |
| Row/controls | Existing row, content/details slots and handle positioning | 32px minimum, 4px outer padding/radius, 24px control/first-line band, sample metadata, selection and 8px preview gap unchanged. Wrapped lines grow at fixed pitch. |
| Catalogue | Existing Paragraph/Task Geometry/PageLink assertions | Assert actual text line-height and zero internal padding, retain actual geometry/hidden-body checks. UNRUN; no tests/builds/browser/native checks. |
| Docs | Existing architecture/UX/checkpoint/development | Record explicit supersession for Paragraph/Task only; previous natural-line-height evidence is historical, not a qualification of this new trial. |

- Read root/rulebook/mandatory architecture and current UX/development/checkpoint,
  implementation plan and actual live schema/NodeView/decorated-title usage;
  Editor.css page/title reset, first-line handle/token reads and current catalogue
  consumers. CSS-only presentation integration; no library API/dependency/schema,
  Core/CLI/MCP/storage/history or independent editor owner change.
- Next: implement, update existing assertions/durable docs, source-review/diff-check
  and push exact candidate with [skip ci] and expected-head non-forced publication.

### Fixed line-height source-review checkpoint

- Shared text band now has line-height: var(--lh-page-body) and padding-block:0,
  retaining its 24px minimum. Inline h1 selector includes the actual decorated
  title/data-title so this one recipe beats its later font:inherit shorthand;
  Paragraph spans and page-link use the same recipe. No second text-band owner.
- Existing Geometry assertions cover actual Paragraph text and Task h1 line
  height/padding; PageLink checks actual line height. All UNRUN. Existing wrapped
  pointer/caret/geometry assertions remain intact; native caret observations
  are still required before describing this trial as accepted.
- Outer 32px minimum/4px padding/4px radius, first-line controls/handles, font
  size, metadata caption, document title styles and 8px comparison-only gap are
  unchanged. Other heading/list natural-line-height compensation remains.
  Wrapped Paragraph/Task title lines intentionally grow with a fixed 24px pitch.
- Reviewed real schema/title decoration/NodeView and stylesheet delivery, CSS
  specificity for empty/filled/linked titles, unchanged handle band and existing
  catalogue consumers. No new API, package/dependency, Core/CLI/MCP, document
  node/attribute, state mirror/history, task body rendering or native code.
- Updated existing architecture/UX/checkpoint/development to record the scoped
  user-approved trial, superseding current natural-line-height claims for these
  types only. git diff --check passes. No tests/builds/typecheck/lint/boundaries/
  browser/native checks ran. No current WebKit bug reproduction or resolution
  is claimed; visual/native caret/focus/wrapping remain unqualified.
- Next: publish exact eight-path candidate from 772e6019 with [skip ci] and
  expected-head non-forced update, then fetch/readback and ledger-only handoff.

### Fixed line-height publication and final handoff

- Published `6ce68ad75818c03367802e87e16650493c5ae54d` from 772e6019
  with [skip ci] on work/structured-ui-shell. Connected GitHub created exact
  staged tree `c0907b2f5012d09837ea7b03d3c9327336794849`; comparison
  confirmed one ahead/zero behind and exactly eight reviewed paths. Expected-head
  non-forced update and trusted-CA fetch/local fast-forward succeeded;
  local/origin source SHA/tree match and working tree was clean.
- Shared Paragraph/inline Task title/page-link now use the 24px token line
  height and zero inner compensation. Row/slots/font sizes/metadata/selection
  and preview gap remain as recorded. This follow-up changes only the ledger.
- No tests/builds/typecheck/lint/boundaries/browser/native checks ran; updated
  story assertions remain UNRUN. The approved trial is implemented/source-reviewed,
  not native-qualified or accepted. Await spacing/wrapped-caret observation or
  the user's next instruction; no further geometry, due-date or Core work.

## Optical-padding example — 29 December 2026

- Goal: show the actual Paragraph/Task together with proposed outer padding
  (block 4px, inline 8px), retaining current 15px font, fixed 24px line height,
  4px radius, real Checkbox/Progress/page action and sample state.
- Requested visual-render attempts: local Chromium launcher has no installed
  binary. Official Playwright browser download received network 403 and was
  stopped; managed browser preparation refused without a supported headed runtime.
  Connected browser could not reach workspace localhost; error-page observation
  was rejected by URL policy. Stopped that browser activity, without bypass.
  A safer temporary DOM export attempt did not finish actual task rendering.
  No screenshot or finished exported visual was produced; do not claim one.
- Only temporary preview helpers/assets were prepared outside the Git project;
  no application build, test runner, Storybook play function, native checks,
  Core data or private Space was involved. Temporary dev server was stopped.
  Preview packaging occurred; it does not qualify the application/runtime.
- Deliver the concrete example through existing Editor/Blocks/Comparison instead:
  one Boolean Optical padding control, initially on, adds a story-only class;
  off restores existing 4px inline padding. Same actual components in the user's
  running browser and font stack; one composition, no additional state matrix.
- Scope: preview.css owns scoped padding override; existing EditorStage className
  updates without remounting its retained replica. No product CSS/token/Core/
  schema/history/interaction changes. Update the development catalogue and ledger,
  source-review/diff-check and push. Tests/builds remain unrun; the earlier
  requested preview-render attempts are not test/acceptance evidence.

### Optical-padding preview source review

- Existing Comparison story now exposes Optical padding, initially true. It
  adds editor-block-comparison--optical to the existing EditorStage section;
  preview.css changes only top-level Paragraph/Task padding-inline to space-8.
  Off removes that class and restores production space-4 padding. No additional
  composition/variant, copied block HTML, font override or product stylesheet.
- Read the existing helper and actual caller: className is passed to the existing
  section and excluded from replica lifecycle dependencies, so toggling this
  display proposal does not recreate the editor or sample state. Existing
  schema/NodeView/Checkbox/Progress and title/body/history owners remain.
- Reviewed CSS import/specificity, top-level scoping, 4px block padding/4px radius,
  15px font/24px line-height and unchanged 8px preview sibling gap. No new tokens,
  library APIs, runtime dependencies or backend/private data. Catalogue docs now
  explain the proposal and switch; current product padding stays unchanged.
- git diff --check passes. No tests/Storybook play/native checks/application build
  ran. Temporary preview packaging/render attempts above failed and do not
  establish visual correctness. No inline screenshot/export is being delivered.
- Next: publish exact four-path candidate from 98b65760 with [skip ci] and
  expected-head non-forced update; fetch/readback and final ledger handoff.

### Optical-padding example publication and handoff

- Published `3da052f43921cf5961dc1ad7973a03a2c2c1d805` from 98b65760
  on work/structured-ui-shell with [skip ci]. Connected GitHub created the exact
  staged tree `038008a44b8de4d8c22ae200dc9ab9ecdc54f5e8`; comparison confirmed
  exactly four reviewed paths and one ahead/zero behind. Expected-head non-forced
  update, trusted-CA fetch and local fast-forward succeeded; local/origin source
  SHA/tree matched and the working tree was clean.
- The source-reviewed exact-component example is delivered in the existing
  Editor/Blocks/Comparison. Optical padding starts on (4px block / 8px inline);
  off restores current product padding. Shared app/editor styles remain unchanged.
- No screenshot or standalone finished visual was captured. Temporary preview
  rendering/packaging attempts failed as recorded above; they were not tests or
  app/native acceptance. No test runner, Storybook play or application build ran.
  This final follow-up changes only the ledger. Await user review/next instruction;
  no global padding adoption, due-date or Core wiring is implied.

## Time input keyboard review and conditional reveal — 29 December 2026

- User reports Cmd+A does not select the Time input in browser Storybook and
  requests latest source review. Also requests no recentering when the matching
  time is already visible. Standing no-tests/builds/runtime-checks instruction
  remains; completed source changes are to be pushed on work/structured-ui-shell.
- Recovered checkout at af10c5e9 with only our superseded live-time plan dirty.
  Saved that ledger to /tmp/clutter-select-all-superseded-ledger.md, removed only
  that known stale local draft and fast-forwarded to origin ddeffea5. The user's
  chronological times, caret-at-end entry, 09:00 prefill and final repeat/input
  design are the current baseline. No user source changes were discarded.
- Read Input and its Time caller, Menu/useMenuKeyboard/keyboardEvent, Overlay
  input guards, input modality, Storybook setup and editor/global shortcut paths.
  Source shows native text input ownership: modifier shortcuts pass through;
  caret placement occurs on entry, not on every key. No Cmd+A blocker identified
  and no runtime reproduction or fix claimed. Do not add a custom select-all
  handler to conceal the unresolved report.
- Confirmed scroll defect: ScheduleTimeMenu writes a centred scrollTop on every
  selectedId change. Replace that calculation with native scrollIntoView using
  nearest alignment on both axes, already used by the shared tabs owner. The
  browser supplies visible-row no-op/minimum reveal; no new reveal algorithm,
  scrolling state, focus transfer or geometry tokens. Existing Daily Notes'
  deliberately centred reveal remains outside this change.
- Add focused real-keyboard/scroll contracts in the existing Playwright owner;
  leave them UNRUN. Update the scheduling catalogue and source-review final diff.
  Cmd+A remains pending browser reproduction; no Core/native/date changes.

### Conditional reveal source review and publication candidate

- ScheduleTimeMenu now calls the standard scrollIntoView nearest/nearest API
  instead of assigning a calculated centred scrollTop. Selection identity,
  chronological/custom-time projection, raw draft, autofocus, prefix matching,
  Enter/Back and final Done state are unchanged. No shared Input, Menu, Overlay,
  Daily Notes scrolling, design tokens, dependencies or platform code changed.
- Reviewed the native nearest usage in useScrollingTabs and current shared
  scrollRowIntoView/scrollReveal/viewport owners. The latter intentionally owns
  centred Daily Note reveal; no second reveal algorithm or focus/selection state
  was introduced. Time keeps its existing layout-effect integration point.
- Existing real-Storybook Playwright interaction suite now has native Cmd/Control+A
  selection and typed-replacement contracts for inline/modal Time inputs, plus
  visible off-centre row stability and above/below nearest-edge reveal in both
  themes. These are authored only and UNRUN, not evidence the Cmd+A report is
  resolved. Catalogue docs describe conditional reveal and this open report.
- Final source/ownership review covers exactly four paths: Time menu, existing
  interactions spec, development catalogue and this ledger. git diff --check
  passes. No tests, build, lint, typecheck, boundary, Storybook play, browser or
  native checks ran; behaviour/native paint remain unqualified. Cmd+A still
  needs runtime reproduction. No new task data/persistence/Core wiring.
- Next: publish the reviewed candidate from ddeffea5 with [skip ci], using an
  expected-head non-forced update; fetch/read back source and record handoff.

### Conditional reveal publication and handoff

- Published bc8a22753c2cd29669d573baca7bf34e5409f837 from ddeffea5 on
  work/structured-ui-shell with [skip ci]. Remote tree exactly matched staged
  0d50e183366aa8c81db00e5206745348d9911621; compare confirmed exactly four
  reviewed paths, one ahead/zero behind. Expected-head non-forced update,
  trusted-CA fetch and local fast-forward succeeded; HEAD/origin/tree matched
  with a clean checkout. This final follow-up changes only the ledger.
- Conditional time reveal is implemented and source-reviewed, not runtime
  qualified. All new keyboard/scroll contracts remain UNRUN; no tests/builds
  or browser/native checks ran. Cmd+A has no identified source blocker and
  remains pending browser reproduction. No custom select-all workaround added.

## Next text blocks on the shared structure — 29 December 2026

- User requests the next set of editor blocks to exercise the structure now
  established for Paragraph/Task. Scope: existing Heading levels 1–6, bulleted
  and numbered List blocks; add individual catalogue controls and one mixed
  document alongside the existing two-block Comparison. No new block kinds.
- Latest fetch confirms d940a340 on work/structured-ui-shell, clean baseline.
  Read current schema/Editor.css, Task NodeView, listInteractions, replica,
  read-only preview, insertion catalogue, sample/preview/stage owners, existing
  Paragraph/Blocks stories, tokens and relevant editor contracts. Standing
  no-tests/builds/runtime-checks instruction and push-on-completion remain.
- Impact: schema toDOM owns semantic h1–h6/list roots and one inline content
  hole; PM/Yjs retain editing, selection, formatting and history. Extract the
  existing text content DOM spec for reuse, without new stored node types,
  React editors, NodeViews or document migration. Real root class shares the
  existing row CSS with Task. Existing heading typography tokens are available.
- Lists retain the current flat graph/parentage and listInteractions numbering
  policy. Render its existing marker projection in a noneditable, centred 24px
  leading slot; no new counter/normalisation or Enter/Tab behaviour. Preserve
  the 30px minimum/3px padding/4px radius/4px text inset and existing selection.
  Heading text grows with its existing per-level line-height tokens.
- The installed prosemirror-model DOMOutputSpec/renderSpec supports nested
  presentation wrappers with one content hole; use it directly, as Paragraph
  already does. No custom editable lifecycle or wrapper-selection workaround.
- Catalogue state stays synthetic in existing editorSamples and mounts actual
  retained replicas. Author focused structure/editing/roundtrip contracts and
  leave them UNRUN. Runtime/native caret and marker alignment remain pending.
  Divider/media/table and new quote semantics are outside this text-block slice.

### Text-block implementation and source review

- Paragraph/Heading/List now use one textBlockDOM DOMOutputSpec factory with
  semantic outer tag, optional noneditable leading marker and content/text spans.
  Task's existing NodeView receives the same editor-block root class; one CSS
  rule owns flex row, 30px minimum, 3px padding and 4px radius. Content inset and
  trailing/details owners remain. No new schema node/attrs, codec, Core command,
  document lifecycle, history manager, React editor or text NodeView.
- Heading levels consume existing global size/line-height/letter-spacing tokens.
  Lists use the existing 24px text band and centred 24px leading slot. The same
  listInteractions numbering projection sets data-marker and --list-marker for
  generated slot paint, without saved marker content or a CSS counter. Retired
  the superseded heading rem sizes/margins, natural-line compensation and
  absolute-positioned list marker rules. List keyboard/grouping is unchanged.
- Traced external handle geometry: its fixed body-band cap would misalign the
  newly explicit larger Heading band. Existing handle owner now reads that
  rendered band's line height, keeping its prior fallback for other blocks.
  Handles stay in the sibling layer, not editable block DOM.
- Catalogue adds Editor/Heading (all six levels through controls) and
  Editor/List/Bulleted/Numbered (empty/wrapped/nested/12-item controls). Existing
  Editor/Blocks/Comparison remains exactly two blocks; new Mixed is one seven-
  block document with Heading/Paragraph/bullet parent-child/numbered pair/Task.
  Only Paragraph/Task start selected. Both compositions share preview-only 8px
  sibling spacing and real editor samples/replicas/controls. Added meaningful
  preview labels instead of calling Heading/List editors Paragraph editors.
- Authored a current editor integration contract for native DOM mapping, model
  HTML roundtrip, undo and unchanged accepted content across all Heading levels
  and lists, plus catalogue geometry/marker/selection/handle assertions. Declared
  the already-pinned prosemirror-model 1.25.13 as a direct runtime-workspace
  test dependency and mirrored that declaration in the lock; no new upstream
  library/version/resolution or application dependency.
- Updated architecture/development/start-here to retire the old unchanged-
  headings/lists descriptions. Source review confirms App.css still imports
  the shared Editor.css, PM public DOMOutputSpec/Decoration APIs own integration,
  and no platform/UI imports entered Editor. Existing UI/Core/persistence paths
  remain untouched. git diff --check passes. No tests/build/typecheck/lint/
  boundary/Storybook play/browser/native checks ran. All new contracts are
  UNRUN; wrapping/caret, marker paint and visual acceptance remain pending.
- Next: publish reviewed source on work/structured-ui-shell with [skip ci],
  expected-head non-forced update and fetch/readback, then record publication.

### Heading/List publication and handoff

- Published 0daa9831c28c12484ecb5fcc16c986e9ed67b622 from d940a340 on
  work/structured-ui-shell with [skip ci]. Connected GitHub tree matched staged
  c7c74c93a9dd36fc3ecc74c9a6a6d1128675873d; compare confirmed exactly 18
  reviewed paths and one ahead/zero behind. Expected-head non-forced update,
  trusted-CA fetch and local fast-forward succeeded. Local/origin source SHA
  and tree matched with a clean checkout. This follow-up changes only the ledger.
- Shared Heading/List structure and the new catalogue entries are implemented
  and source-reviewed. No tests/builds/typecheck/lint/boundary/browser/native
  checks ran; all authored contracts remain UNRUN. Native caret/wrapping,
  optical alignment and runtime visual acceptance remain pending user review.
- Review Editor/Heading, Editor/List and Editor/Blocks/Mixed next. Divider,
  media/table and new quote block semantics remain outside this slice. The
  separate Cmd+A report also remains pending browser reproduction.
