# Work in progress — Three headings and shared block spacing

Temporary branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).
Permanent decisions remain in the linked architecture/product/UX records.

## Objective and status — 29 December 2026

- Authorised: expose three heading blocks; H1 26/32px, H2 22/28px, H3 18/24px
  (font size/line height). Add the agreed shared top margins to the refined
  Paragraph/Heading/List/Task blocks. Update the actual Storybook Comparison
  to include all three headings, remove its manual spacing override, and show
  individual heading examples. Keep the ledger concise and push when done.
- Phase: published and source-reviewed; runtime acceptance pending. No tests, builds, typecheck, lint, boundary checks,
  Storybook plays, browser or native checks may run under standing instruction.
  Source/Git/whitespace review and publication are authorised. No merge/release.
- Checkout: /workspace/scratch/848cb15164d7/Clutter-tasks.
  Branch: work/structured-ui-shell. Starting baseline:
  342bc5afe80af4f3030ab4e1e64a041606db11e5, source change 0daa9831.
  The restored af10c5e9 checkout had only our stale
  live-time ledger plan dirty; saved it to /tmp/clutter-heading-spacing-superseded-ledger.md
  and fast-forwarded to the published baseline. No user source was discarded.
- Published source: a25df5fe6138d2bba7d9b5b8801b9567a7c77227;
  tree 8ccff3ed0142a2fb73f0a1ba53600e979e55db01. Exact staged/remote tree
  matched; compare confirmed 13 reviewed paths, one ahead/zero behind. Expected-
  head non-forced update, trusted-CA fetch and local fast-forward succeeded;
  HEAD/origin/tree matched with a clean checkout. This follow-up records only
  the publication in the ledger; no implementation remains uncommitted.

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
- Reference only: Markdown main 2b79cbb used CM-specific separator widgets.
  Its typography was 26/32, 22/28, 20/28; this approved H3 becomes 18/24.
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

- Global gap tokens and H3 18/24px are implemented. Editor.css owns one top
  margin per direct refined body boundary; low-specificity sibling matching
  and heading entry rules resolve the approved precedence. No new JS logic,
  imports/dependencies, stored attributes, NodeViews or Core/native changes.
- Shared block definitions now expose exactly H1–H3. Existing schema/codec and
  six-level stored-content/history tests remain; creation/conversion contracts
  cover three choices and negative H4–H6 queries. Updated the slash-menu count
  for the three removed creation choices; existing input/task availability
  filtering is unchanged. All executable contracts remain UNRUN.
- Editor/Heading has Heading1/Heading2/Heading3, Playground, Spacing and Editable.
  Comparison is one twelve-block composition including all headings, paragraphs,
  nested bullets, a numbered pair and Task. Folded the former Mixed fixture/page
  into Comparison, preserving selection/marker/slot contracts and authoring
  actual margin/boundary geometry, heading scale, first-body/adjacent-heading
  and inline-title assertions. No catalogue layout gap override remains.
- Architecture/development/START-HERE/Stage 3 UX describe the current scale,
  common gap, title/nested-task exclusions and deferred relationship rules.
  Ledger is condensed to current decisions, owners, scope, open issues and
  evidence; superseded chronology remains recoverable from Git.
- Reviewed full source diff, selectors/cascade, existing rendering/creation
  callers, stale references and package direction. git diff --check passes.
  No tests/builds/typecheck/lint/boundary/Storybook play/browser/native checks ran.
- Interactive caret/click-in-gap, Arrow navigation, wrapped/nested selection,
  gutter/drag and native paint acceptance remain pending; do not claim a pass.
- git diff --cached --check also passed for the published candidate. Commit uses
  [skip ci]; publication is not runtime/native qualification or merge approval.
- Next: user review of Editor/Blocks/Comparison and Editor/Heading/Heading1,
  Heading2, Heading3 and Spacing. Requested source work is delivered; await
  observations/next instruction. No relationship-specific gaps or other blocks
  should be implemented without their own approved scope.
