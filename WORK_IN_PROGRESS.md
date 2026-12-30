# Work in progress — List marker size and alignment

Branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).

## Objective/status — 30 December 2026

- Authorised: paint unordered bullets as explicit 4px circles using space-4,
  centred in the existing 24px leading slot. Right-align ordered numbers in
  that slot so one-/two-digit markers share an end edge and text gap. Update
  Storybook/docs/ledger and push. Supersedes centred ordered-marker presentation.
- Phase: implemented/source-reviewed/published; awaiting user visual review. No tests,
  builds, typecheck, lint, boundary checks, Storybook plays, browser or native
  checks may run. Source/Git/whitespace review only; all contracts remain UNRUN.
- Checkout: /workspace/scratch/848cb15164d7/Clutter-tasks; authorised branch
  work/structured-ui-shell. Clean starting/fetched HEAD:
  85d3faef77f93dbf6b8c308678a452b2718b83ff; no concurrent changes found.
- Prior source 32f694686 corrected Quote's visible edge to 7px (Paragraph/Task
  glyph edge); 85d3faef7 recorded publication. Historical results keep their scope.
- Published source: 92d05bc85129fbb3b26fb25bad8bd6b7e06c6691, tree
  836e9ab5d1fbcd94db24130ec79331e4b32bc82c. Fetch/fast-forward readback
  matched reviewed HEAD/origin/tree and worktree was clean. Only this final
  ledger publication record follows. No merge/release or native work.

## Owners/approved implementation

- Read root instructions, architecture rules, working rules, START-HERE,
  development, Stage 3 UX and ledger against actual Git/source.
- Existing schema textBlockDOM renders a noneditable, aria-hidden marker slot.
  textBlockInteractions derives numbering/data-marker/--list-marker once; PM
  still owns document content, IDs, selection, hierarchy and history.
- Editor.css owns marker paint and shared row geometry. Keep the derived marker
  projection intact; use empty pseudo-content and a 4x4px currentColor circle
  for unordered paint. Override only ordered-slot justification to flex-end.
  No document/schema/keyboard/numbering/counter/DOM-wrapper/token changes.
- Preserve 30px minimum row, 3px padding, 4px radius, 24px first-line band/slots,
  body typography and text origin. Ordered marker end-to-text clearance uses
  the existing 4px content inset. Bullets stay centred; other slot owners keep
  their alignment, including Quote's corrected 3px rail at the 7px visible edge.
- Read List/Comparison story callers, production EditorStage/preview replica,
  list sample producers and App.css registration. Update existing style/geometry
  contracts and expose NumberedLong (real 1–12 fixture) to inspect digit widths.

## Retained boundaries/open issues

- Divider stays a simple line: labelled divider work explicitly deferred. Code
  block is also deferred by the user. Do not start either in this slice.
- Heading scale/gaps, fourteen-block Comparison, Divider paint/frame, space-3
  audit, Quote alignment and body Shift+Enter retain their current source scope.
- Table and single-line title contracts stay intact. Story Task progress/date
  metadata remains sample presentation; no Core/native changes in this slice.
- Cmd+A time-input runtime report and native traffic-light motion qualification
  remain pending. Typed-@ picker, embed and refined media/table catalogue remain
  separate; relationship-specific list gaps are unapproved. See
  [plan](docs/foundation/rebuild/stage3-implementation-plan.md) and
  [checkpoint](docs/foundation/START-HERE.md) for broader work.

## Verification/publication

- Implemented: two scoped Editor.css rules, existing List/Comparison assertions
  updated, NumberedLong catalogue entry over the existing twelve-item fixture,
  and coordinated durable docs superseding centred ordered markers. No new token,
  wrapper, schema, numbering/keyboard/history or Core/native implementation.
- Source/cascade review and git diff --check passed. Scoped selectors override
  the common slot defaults only for the intended list kinds; underlying marker
  projection and schema remain intact. Fresh origin fetch matched starting HEAD
  85d3faef7. No tests/builds/typecheck/lint/boundary checks, Storybook plays,
  browser or native checks ran; visual/input qualification remains pending.
- Publication: git diff --cached --check passed. Remote tree matched the staged
  candidate; comparison confirmed eight reviewed files, one commit ahead/none
  behind. Non-forced expected-head update succeeded with [skip ci]; readback
  confirmed exact source SHA/tree and clean status.
  Next: user visual review of
  Editor/List/Bulleted, NumberedLong and Editor/Blocks/Comparison.
