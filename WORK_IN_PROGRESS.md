# Work in progress — Quote block and shared Shift+Enter

Branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).

## Objective/status — 30 December 2026

- Authorised: implement Quote using the existing shared block structure; Enter
  creates a Paragraph, Shift+Enter inserts an inline break, Backspace at the start
  removes only the marker and converts to Paragraph even after another Quote.
  Add real Storybook examples and a Quote in Comparison, update docs and push.
- Phase: implemented, source-reviewed and published; awaiting user review. No tests, builds,
  typecheck, lint, boundary checks, Storybook plays, browser or native checks may
  run. Only source/Git/whitespace review; all authored contracts remain UNRUN.
- Checkout: /workspace/scratch/848cb15164d7/Clutter-tasks; authorised branch
  work/structured-ui-shell. Clean starting/fetched HEAD:
  4c29387aa4d924f40e1bd1ea46a89e573ac5cd94; no concurrent changes found.
- Previous source f03e9c108 delivered 24/20/16px headings, view-only heading
  prompts and padded Storybook marquee canvas; 4c29387aa recorded publication.
- Published source: a44e5c184fdbce4d272c803f98ad8275dc301701, tree
  01f72309fccd487091b675d094b0f063afa04803. Fetch/fast-forward readback matched
  the reviewed candidate and HEAD/origin with a clean worktree. Only this final
  ledger publication record follows. No merge/release or native changes.

## Approved structure and behaviour

- Quote is one flat inline text block, not a container of Paragraphs. Keep one
  external handle, canonical block ID/indent/parent and the native PM content hole.
- Same 15px/24px text, 30px minimum frame, equal 3px padding, 4px radius, 24px
  leading slot, 4px content inset and common 4px gap. Thin muted rounded rail
  centres in the leading slot and stretches with wrapped text/inline breaks.
- Use normal text/background/selection tokens. Placeholder Quote is view-only.
  No attribution field, extra quote editor, container UX or custom save path.
- Enter exits to Paragraph; Backspace at offset zero converts without joining a
  preceding Quote. Reuse shared marker conversion, graph repair and PM commands.
- User restores Shift+Enter and reports it already works in Storybook. Source
  confirms explicit list/table hard_break insertion; Paragraph/Heading rely on
  browser defaults, while titles consume it and validation disallows title breaks.
  Make body text behaviour explicit once in the shared text-block owner, preserving
  single-line page/task titles and table editing/selection/navigation contracts.
- Retain heading font sizes 24/20/16px, line heights 32/28/24px; before gaps
  24/20/16px, heading exit 8px, first-body zero and title clearance separate.

## Owners/evidence and implementation plan

- Read root instructions, architecture rules, working rules, START-HERE, Stage 3
  UX, development catalogue and current ledger; reconciled actual Git/source.
- Schema/textBlockDOM owns semantic native text; blockDefinitions owns insertion.
  page-model/page-codec validate admitted JSON/Y roots. Quote enters both
  validators, not just the permissive Storybook browser projection.
- The former list-interactions owner is now text-block-interactions, sharing
  body line breaks and marker conversion while preserving list continuation,
  child detachment and numbering. Kept existing
  table/selection/slash priority; insertion's generic Backspace guard delegates
  marked Quote/List to shared conversion instead of crossing the title boundary.
- PM splitBlockAs public source/API was read: use its split transaction with a
  Paragraph destination for Quote, rather than implementing another split engine.
  The existing replica still assigns IDs inside each original local transaction.
- Schema/CSS shared leading/content structure, placeholder decoration owner,
  EditorStage/live replica adapter, existing Paragraph/Heading/Comparison stories,
  browser/backend codecs, formatting and indentation consumers were read.
- Implemented: one native blockquote using textBlockDOM; body JSON/XML validators
  and Y history protection admit Quote. No new persistence path or dependency.
- Authored UNRUN contracts: Quote Enter at start/middle/end, marker removal after
  Quote/Paragraph/object/title, child detachment, body line breaks/undo/save,
  HTML/content-hole mapping, foreign-text undo, CLI/MCP and slash conversions.
  Storybook adds Quote Playground/Empty/Wrapped/Multiline/Keyboard, Paragraph
  Multiline and one Quote in the now thirteen-block Comparison. Real-pointer
  Quote keyboard contracts for light/dark are authored and UNRUN too.
- Architecture/development/START-HERE/Stage 3 UX now describe Quote, the renamed
  shared keyboard owner, thirteen-block catalogue and preserved table/title
  contracts. Superseded container-quote/Shift+Enter proposals are retired.
- Source review covered PM splitBlockAs and retained replica/ID/history callers,
  both codecs/validators, common DOM/CSS/slots, block definitions/slash adapter,
  insertion/indent/marker/selection/handles, EditorStage and real preview callers,
  new samples/stories and scoped contracts. No UI/runtime/Core ownership violation,
  copied editable renderer, legacy import or new dependency was introduced.
- git diff --check passed. Pre-publication fetch matched starting HEAD 4c29387aa.
  No tests/builds/typecheck/lint/boundary checks, Storybook plays, browser or native
  checks ran; no runtime pass or broader acceptance is claimed.
- Publication: git diff --cached --check passed; remote tree matched git write-tree.
  Connector comparison confirmed 21 files (22 paths including the rename), one
  commit ahead/none behind. Non-forced expected-head update succeeded with
  [skip ci]. Exact source SHA/tree and clean worktree were confirmed by readback.
- Next: user visual/input review in Editor/Quote/Playground,
  Multiline/Keyboard and Editor/Blocks/Comparison. No other block work now.

## Retained scope/open issues

- Inline task title stays editable after page conversion; body is hidden there.
  Progress/scheduling metadata in stories remains sample presentation, not Core
  integration. Cmd+A time-input report remains without runtime reproduction.
- Native sidebar/traffic-light motion qualification remains pending. Do not touch
  native code or extend previously scoped user acceptance.
- Typed-@ picker, code/embed and refined divider/media/table catalogue remain
  separate. Relationship-specific list gaps remain unapproved. See
  [plan](docs/foundation/rebuild/stage3-implementation-plan.md) and
  [checkpoint](docs/foundation/START-HERE.md) for broader work.
- Earlier check results qualify only their original revisions/scopes. User's
  Shift+Enter observation is not acceptance of this new Quote implementation.
