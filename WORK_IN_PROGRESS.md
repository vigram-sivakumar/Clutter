# Work in progress — Heading placeholders, sizing and Storybook marquee

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent decisions remain in the linked architecture/product/UX records.

## Objective and status — 30 December 2026

- Authorised: apply approved heading sizes 24/20/16px, retaining line heights
  32/28/24px and all existing before/after gaps. Show Heading 1/2/3 placeholders
  while empty, like Task title: inherited typography, muted paint, not saved
  content. Restore marquee selection from Storybook's note margins. Maintain
  the concise ledger and push completed work.
- Phase: source work complete and published; awaiting user visual review. No tests, builds, typecheck, lint, boundary checks,
  Storybook plays, browser or native checks may run under standing instruction.
  Source/Git/whitespace review and publication are authorised. No merge/release.
- Checkout: /workspace/scratch/848cb15164d7/Clutter-tasks.
  Branch: work/structured-ui-shell. Starting baseline:
  57ba5f4ce938d9a74296eb85acd2e3ebd462e3c6. Worktree was clean; no concurrent
  commits found. Previous source a25df5fe delivered three creation choices,
  production top-margin spacing and the consolidated Comparison catalogue.
- Published source: f03e9c108a241ecc1613c8deed44aa147631f86e, tree
  e87abbf1c1c7d491ec254f2773bd7f2c26cbd9ef. Fetched readback matched
  HEAD/origin and the reviewed candidate; worktree was clean. This final ledger
  publication record is the only subsequent change.

## Approved decisions and boundaries

- Global tokens: editor-block-gap = space-4; heading-1/2/3-gap-before =
  space-24/20/16; heading-gap-after = space-8. Names use the editor- prefix
  agreed in chat. All values alias existing design primitives.
- One top margin on the following body block, bottom margin zero. First body
  block gets no leading margin; page title spacing stays separate. Heading
  entry replaces the default/previous-heading exit; values never add together.
- The common 4px gap applies to all refined block pairs, including nested lists,
  until relationship-specific spacing is separately approved. Parent/indent data
  and horizontal 28px indentation remain unchanged. No nesting gap resolver now.
- Keep existing 30px minimum, 3px internal padding, 4px radius, centred 24px slots,
  shared content column, PM content hole and external handle layer. Selection
  excludes margins. No spacer nodes/widgets, extra wrapper, saved spacing attrs,
  JS pixel resolver, replacement editor, history or persistence path.
- Creation/catalogue offers H1–H3 through the existing shared block definitions.
  Existing H4–H6 documents remain readable/editable without rewriting content;
  preserve schema/codec acceptance and reserved typography roles. No destructive
  document migration or removal of unrelated design tokens.
- New approval supersedes only font sizes: H1/H2/H3 = 24/20/16px; body stays
  15px and line heights stay 32/28/24px. The uniform 24px-before proposal was
  rejected in favour of the existing level-dependent 24/20/16px gaps.

## Owners, evidence and implementation impact

- Read current root/working instructions, architecture block/owner rules,
  development catalogue, START-HERE, Stage 3 UX and current ledger against Git.
- Existing owners: UI tokens.css defines values; Editor.css owns common row and
  boundary styling; schema.mjs/textBlockDOM supplies semantic text DOM; shared
  block-definitions.mjs feeds insertion and UI slash choices. PM/Yjs and the
  retained replica/session own content, selection and history. No new library API.
- Reviewed Heading/Blocks/Paragraph/List stories and their real EditorStage,
  editorSamples and editorPreview callers. App.css supplies the production
  Editor.css to both app and catalogue. Removed preview.css's obsolete 8px
  comparison-only sibling margin and the now-unused comparison class.
- Existing handles/marquee/reorder use canonical IDs and rendered block bounds.
  Preserved those owners. Scoped spacing/heading assertions are authored, UNRUN.
- Placeholder finding: titleInteractions and inlineTaskTitle each supply title
  placeholder decorations; headings have none. Consolidate view-only prompt
  projection in one PM decoration owner, installed in the retained replica,
  keeping title locking/class/keyboard owners intact. Do not store placeholder
  attributes in the schema or implement a replacement editable component.
- Marquee finding: the existing engine and shared paint are installed. Story
  section owns 32px padding, but its inner unpadded editor-content is the canvas.
  Twelve blocks can fill its height, losing the short fixture's blank start
  area; outer gutters cannot start the existing gesture. Repair EditorStage's
  canvas boundary to include its existing padded frame and mark captions/status
  as editor UI. Keep one canvas/gesture owner, not a Storybook marquee handler.
  This is source evidence, not a runtime reproduction of the reported failure.
- Reference only: Markdown main 2b79cbb used CM-specific separator widgets.
  Its old typography is reference only; the current approved scale is 24/20/16px.
  Superlist official docs confirm H1–H3. Exact Superlist editor sizes were not
  verified: public app remained blank after one reload. No estimate treated as fact.

## Retained implemented work and open issues

- Paragraph/Task/Heading/List share production row/content structure. Inline task
  titles remain editable after page conversion; body stays hidden. Checkbox,
  Progress, NoteCard task and opening action use existing UI composition.
  Progress/content/scheduling metadata in stories is controlled sample state,
  not proof of live Core wiring. Current scope adds no such wiring.
- SchedulePicker final user design, live prefix selection and nearest-edge
  conditional time reveal are published/source-reviewed. Cmd+A report in browser
  Storybook remains unresolved: no source blocker found or runtime reproduction.
- Native floating-sidebar traffic-light motion/recording/fullscreen qualification
  remains pending. User accepted only the recorded collapsed-resize visibility
  repair; do not treat it as broad native acceptance or touch native code here.
- Unified typed-@ picker, quote/code/embed blocks and refined divider/media/table
  catalogue remain separate work. Other task views/creation UX and broader product
  gaps follow [implementation plan](docs/foundation/rebuild/stage3-implementation-plan.md),
  [START-HERE](docs/foundation/START-HERE.md) and [product contracts](docs/foundation/product-contracts.md).
- Historical verification applies only to its original revision/scope. Old
  checkpoint chronology, superseded button/padding proposals and repeated
  publication instructions are removed at the user's request. Their original
  record remains in Git at 342bc5afe:WORK_IN_PROGRESS.md; durable documents and
  existing qualification records retain authority. No historical result qualifies
  these new heading/spacing changes.

## Implemented outcome and verification

- Global heading fonts are 24/20/16px. Line heights 32/28/24px, body 15px,
  before gaps 24/20/16px, after gap 8px and common gap 4px are unchanged.
- One textPlaceholders PM plugin now projects empty page/task titles and body
  heading hints. Existing title hiding/locking, Task band/keyboard behaviour and
  schema remain intact. Heading hints use the actual 3px frame + 4px text inset,
  inherited typography and existing muted paint. No saved hints or extra DOM.
- Editor/Heading/Empty exposes the prompt through level controls. Authored
  typing/undo, model/history/HTML serialization/save contracts remain UNRUN.
- EditorStage's existing padded section is its one selection canvas. Captions,
  status, errors and opened-task output opt out through existing data-editor-ui.
  Existing gesture/selection/paint owners are unchanged. Authored full-comparison
  gutter/caption real-pointer contracts remain UNRUN; no runtime reproduction.
- Read the changed token/CSS, placeholder/title/task owners and replica caller,
  EditorStage/Heading/Comparison stories, sample producers, marquee/selection
  owners, InlineMessage and its caller. No new dependency or library API; PM
  Plugin/Decoration APIs already used by the installed owners are retained.
- Architecture/development/START-HERE/Stage 3 UX describe the current scale,
  prompts and canvas boundary. Older scale/status prose is retired here.
- Source review and git diff --check passed on the source candidate; the
  pre-publication fetch matched starting HEAD 57ba5f4c. No tests/builds/typecheck/lint/boundary,
  Storybook plays, browser or native checks run. Interactive caret/typing/undo,
  gutter/marquee and native paint acceptance remain pending.
- Publication: git diff --cached --check passed. Connector comparison confirmed
  exactly the 16 reviewed paths, one commit ahead/none behind; non-forced expected-
  head ref update succeeded with [skip ci]. Fetch/fast-forward readback confirmed
  the exact source SHA/tree and clean worktree. No merge/release approval implied.
- Next: inspect Editor/Heading/Empty and Editor/Blocks/Comparison in Storybook.
  Other block types, relationship-specific gaps and Core wiring remain separate.
