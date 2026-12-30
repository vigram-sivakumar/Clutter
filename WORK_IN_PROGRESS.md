# Work in progress — Divider, Quote alignment and space-3 audit

Branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).

## Objective/status — 30 December 2026

- Authorised: implement the Divider shared block/Storybook presentation and use
  Markdown main's actual editor-divider colour instead of the proposed subtle
  page-header border. Add space-3; Quote rail becomes 3px and left-aligned so its
  visible left/top/bottom frame clearance is equal. Scan relevant hardcoded 3px
  values and substitute the shared primitive. Update ledger/docs and push.
- Phase: implementation/source review complete and published; awaiting user review. No tests/builds,
  typecheck/lint/boundary/Storybook plays/browser/native checks may run. Source,
  Git and whitespace review only; authored contracts remain UNRUN.
- Checkout: /workspace/scratch/848cb15164d7/Clutter-tasks; authorised branch
  work/structured-ui-shell. Clean starting/fetched HEAD:
  3057f07dcf0cfa79a0e6c78f3aed1b6b476225d6. No concurrent changes found.
- Prior source a44e5c184 implemented flat Quote/body Shift+Enter; 3057f07dc
  recorded publication. Those source results retain their original scope only.
- Published source: 852262400efca2a81ab7c487014ef604fecd2ba9, tree
  af2c71bcf26103579d52abd28adc75ed4cddbc78. Fetched HEAD/origin/tree matched
  the reviewed candidate and worktree was clean. Only this final ledger handoff
  record follows. No merge/release or native changes.

## Decisions and reference evidence

- Divider is the existing atomic separator schema node/command. Keep its content,
  canonical IDs/graph, public PM NodeSelection and shared object continuation/
  deletion/history. No new node type, NodeView or React document renderer.
- Shared frame: 30px minimum, 3px outer padding, 4px radius, selection fill from
  surface-selected-accent. One 1px line centres vertically, inset 7px per end
  (frame padding + existing text inset). No reserved leading/trailing controls.
  Existing default/heading top-margin rules apply; no manual preview gaps.
- Markdown main fetched at 2b79cbb38526364f1ef118261841ef65cb7cb357. Its
  markdownDivider.css supplies neutral-600 dark / neutral-300 light, consumed by
  MarkdownEditor.css and read-only NotePageCanvas.css. PageDivider's subtle
  colour is a separate header role. Preserve actual body-divider values through
  editor-divider-color in current theme.css; do not revive retired md tokens or
  import CM6 source. Page-header divider stays with its current owner.
- Quote keeps the 24px slot/text origin; only its stretched rail moves to inline
  start and uses space-3. With existing 3px frame, left/top/bottom clearance is
  equal. Other leading markers stay centred; Quote typing/placeholder/history
  and restored body Shift+Enter behaviour do not change.
- Pixel audit: nine relevant declarations across PageCover, StackedBreadcrumb,
  CalendarDate, Input, EditableText and SpaceDetails CSS. Substitute existing
  spacing/offset/shake dimensions without changing computed values. Keep literal
  computed-value test assertions and prose. Existing semantic shadow-token
  recipes are elevation, not spacing; leave those calibrated recipes intact.
  Derived editor-block-padding remains (minimum height - slot size)/2, not a
  hardcoded 3px. Font sizes containing 13px are unrelated.

## Owners/implementation plan

- Read current root/working instructions, architecture, START-HERE, development,
  Stage 3 UX and ledger against Git. Read main's real divider stylesheet,
  declaration/import chain and relevant colour contracts as reference only.
- Schema toDOM supplies the native hr frame; Editor.css owns its centred line,
  margins and selection. Refine the existing handle positioning owner to centre
  refined atomic frames; keep text first-line and unrefined-object placement.
- Existing objectInteractions/replica/selection/drag and real EditorStage/sample
  callers own interactions. Reuse them without a Divider keyboard handler.
- Add Editor/Divider samples/stories and one Divider to Comparison. Update
  geometry/selection/paint/handle and Quote rail contracts without executing.
- Read affected shared UI sources and live callers: Input/ScheduleTimeMenu,
  EditableText/CollectionPage, CalendarDate/CalendarWeek, PageCover/PageWithCover
  and SpaceDetails/CreateSpaceDialog. StackedBreadcrumb has no current component
  caller; its source and App.css registration were inspected without wiring it.
  App.css remains the single shared stylesheet entry.
- Implemented: native hr shared frame/line, theme paint, refined atomic handle
  centring, Quote rail alignment/space-3 and nine equivalent UI substitutions.
  Existing object/keyboard/history/schema/storage paths stay intact.
- Added Editor/Divider Playground/Geometry/Keyboard with controlled fixtures and
  one Divider in the now fourteen-block Comparison. Updated Quote clearance/width
  contracts. Added pointer/selection/continuation/history and DOM/HTML/save
  assertions; all authored executable contracts remain UNRUN.
- Updated architecture/development/START-HERE/Stage 3 UX with current values,
  colour evidence, reused owners and runtime qualification boundaries. Removed
  superseded centred 2px Quote/thirteen-block catalogue prose.
- Source review covered all changed code, styles, stories/contracts and docs,
  including the main paint/token/import chain, native PM hr and object selection
  APIs, handle geometry and live composition. No legacy imports/dependencies or
  parallel editing/selection/history/persistence paths were introduced.
- git diff --check passed. A fresh fetch still matched starting HEAD 3057f07dc.
  Raw pixel and implicit JSX-dimension scans found no remaining relevant 3px UI
  spacing literals; only the primitive, computed-value assertions and existing
  elevation recipes remain. No tests/builds/typecheck/lint/boundary checks,
  Storybook plays, browser or native checks ran. Visual/input acceptance pending.
- Publication: git diff --cached --check passed. Remote tree matched the local
  staged tree; connector comparison confirmed exactly 22 reviewed files, one
  commit ahead/none behind. Non-forced expected-head update succeeded with
  [skip ci]; fetch/fast-forward readback confirmed exact SHA/tree and clean state.
- Next: user visual review in Editor/Divider/Playground and
  Geometry, Editor/Quote/Multiline and Editor/Blocks/Comparison. No further block
  or variant work is authorised by this slice.

## Retained boundaries/open issues

- Heading fonts 24/20/16px, line heights 32/28/24px; default gap 4px, heading entry
  24/20/16px and exit 8px. Title clearance/first-body/nested-task exclusions stay.
- Table line breaks/navigation and single-line page/task titles retain their
  contracts. Inline task body remains hidden; story scheduling/progress is
  controlled sample presentation, not Core integration.
- Cmd+A time-input runtime report and native traffic-light motion qualification
  remain pending. No native work or broad acceptance is implied.
- Typed-@ picker, Code/embed and refined media/table catalogue remain separate.
  Relationship-specific gaps remain unapproved. See [plan](docs/foundation/rebuild/stage3-implementation-plan.md)
  and [checkpoint](docs/foundation/START-HERE.md) for broader remaining work.
