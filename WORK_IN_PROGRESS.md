# Work in progress — Inset ordered marker anchor

Branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).

## Objective/status — 30 December 2026

- Authorised trial: move ordered numbers' common right edge 6px inward inside
  the existing 24px leading slot. Single-digit markers sit near the centre;
  added digits grow left. Keep text and bullets in place. Update Storybook/docs/
  ledger and push. The proposed shared leading-content gap increase is deferred.
- Phase: implemented/source-reviewed/published; awaiting user visual review. No
  tests/builds/typecheck/lint/boundary checks, Storybook plays, browser or native
  checks may run. Source/Git/whitespace review only; contracts remain UNRUN.
- Checkout: /workspace/scratch/848cb15164d7/Clutter-tasks; authorised branch
  work/structured-ui-shell. Clean starting/fetched HEAD:
  f1d5a17210f86734176c74738763d2728a6ab1db; no concurrent changes found.
- Prior source 92d05bc85 implemented 4px bullets/right-aligned numbers;
  f1d5a1721 recorded publication. Their scope does not qualify this new trial.
- Published source: d721e26d74a6f1a0e216fbbe9047a5301941ce16, tree
  b8c31967bc74ad314bac9b5fdc80a2a1e6ec86dc. Fetch/fast-forward readback
  matched reviewed HEAD/origin/tree with a clean worktree. Only this final
  ledger publication record follows. No merge/release/native work.

## Decision/owners

- User's Superlist screenshot suggests an inset common number edge; its exact
  CSS was not verified. This is Clutter's approved 6px design trial, not a claim
  of identical source/optical bounds across fonts or reference applications.
- Editor.css owns marker positioning. Retain flex-end; add space-6 inline-end
  padding with border-box sizing to the ordered slot only. Its outer width stays
  24px. Number end-to-text layout clearance becomes 6 + existing 4px content
  inset = 10px. Extra digits extend left from the same anchor. No global gap,
  content origin, row height, unordered circle or other block positioning change.
- Read root/working instructions and architecture/development/START-HERE/Stage 3
  UX; current CSS/schema, shared slot/tokens/global box sizing, List/Comparison
  stories, real EditorStage caller and existing 1–12 sample. No new library API.
- Schema/PM text hole, derived numbering/data-marker, keyboard/graph/history and
  Core remain unchanged. Keep existing List/NumberedLong and Comparison fixtures;
  update their slot-width/inset/10px-clearance assertions without executing.

## Retained boundaries/open issues

- Unordered bullet circles remain 4px/space-4/currentColor and centred. Shared
  slot-to-content-band clearance remains 4px; only numbers' interior anchor moves.
- Quote's 3px rail remains at the 7px Paragraph/Task checkbox edge. Divider stays
  a simple 1px line in its 30px frame; labelled Divider and Code remain deferred.
- Heading scale/gaps, fourteen-block Comparison and space-3 audit remain intact.
  Body Shift+Enter/table/single-line-title contracts and sample-only Task metadata
  retain their earlier scope. No new interaction or persistence owner.
- Cmd+A time-input runtime report, native traffic-light motion, typed-@ picker,
  embed/refined media/table catalogue and relationship-specific gaps remain
  separate; see [plan](docs/foundation/rebuild/stage3-implementation-plan.md) and
  [checkpoint](docs/foundation/START-HERE.md).

## Verification/publication

- Implemented: space-6 padding and border-box sizing in the existing ordered
  marker selector only; existing List/Comparison assertions updated for the
  preserved 24px width, 6px inset and 10px clearance. All remain UNRUN. Durable
  docs now describe this trial instead of the far-edge anchor.
- Source/cascade/geometry review and git diff --check passed. The ordered-only
  border-box padding keeps the outer width/text origin fixed; only its number
  anchor moves. Fresh origin fetch matched starting HEAD f1d5a1721. No tests,
  builds, typecheck/lint/boundary checks, Storybook plays, browser or native
  checks ran; visual qualification remains pending.
- Publication: git diff --cached --check passed; remote tree matched the staged
  candidate. Comparison confirmed exactly eight reviewed files, one commit ahead/
  none behind. Non-forced expected-head update succeeded with [skip ci]; fetched
  readback confirmed exact source SHA/tree and clean state. Next: user visual review in List/NumberedLong and
  Blocks/Comparison before deciding whether to increase the shared gap.
