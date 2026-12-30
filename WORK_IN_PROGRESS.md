# Work in progress — Quote rail content-edge alignment

Branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).

## Objective/status — 30 December 2026

- Authorised correction: align the Quote rail's visible left edge with Paragraph
  text and Task's checkbox, as clarified by the user's Comparison screenshot.
  Keep 3px thickness, the existing slot/text position, and push the correction
  with current docs/ledger. This supersedes equal left/top/bottom frame padding.
- Phase: implemented/source-reviewed/published; awaiting user visual review.
  No tests/builds/typecheck/lint/boundary checks, Storybook plays, browser or
  native checks may run. Only source/Git/whitespace review; contracts stay UNRUN.
- Checkout: /workspace/scratch/848cb15164d7/Clutter-tasks; branch
  work/structured-ui-shell. Clean starting/fetched HEAD:
  74663279f71b67bff3e02716f43353db2a7d7de5. No concurrent changes found.
- Prior source 852262400 implemented Divider/space-3 audit and the former Quote
  frame-edge position; 74663279f recorded publication. User screenshot identifies
  the remaining content-edge misalignment, not acceptance of that prior position.
- Published source: 32f694686859d06aab48e92d904e725b7a77063f, tree
  04593a156cc76105b810cf65b15def9b88359005. Fetch/fast-forward readback
  matched reviewed HEAD/origin/tree with a clean worktree. This ledger-only
  publication record is the sole following change. No merge/release/native work.

## Cause and approved correction

- Editor.css places the rail at the start of its 24px leading slot, 3px from the
  block edge. Paragraph has the same 3px frame plus editor-block-text-inset 4px,
  so its text band begins at 7px. The centred 16px glyph in the 24px Task leading
  slot also has 4px inset. The last change therefore put Quote 4px too far left.
- Apply editor-block-text-inset as an inline-start margin to the existing rail
  pseudo-element: 3 + 4 = 7px. Keep the 24px slot, regular 15/24px text, 3px rail
  width (space-3), vertical 3px clearance, placeholder position and content origin.
  Do not move the whole slot or text; no new wrapper, token, prop or interaction.
- Read current CSS/schema, shared Checkbox/AppIcon/default sizing and its live
  renderTaskCheckbox adapter, actual Comparison/Quote stories and durable block
  geometry records. Use existing CSS layout/roles; no new PM/library behaviour.
- Update existing Quote geometry assertions and Comparison's actual Paragraph/
  checkbox-edge relation without running them. Supersede stale equal-clearance
  wording in architecture/development/START-HERE/Stage 3 UX.

## Retained work and boundaries

- Divider retains its native separator atom and 30px frame/1px rule, 7px insets,
  main-derived editor-divider-color (neutral-600 dark / neutral-300 light),
  shared object selection/continuation/deletion/history and centred handle.
- space-3 primitive and nine equivalent UI spacing/offset substitutions remain.
  Calibrated shadow recipes and derived frame padding retain their existing owners.
- Comparison has fourteen blocks and production top margins. Heading fonts
  24/20/16px and before gaps 24/20/16px, heading exit 8px and default gap 4px stay.
- Body Shift+Enter and single-line title/table contracts remain intact. Inline
  task body stays hidden; story progress/scheduling remains controlled sample data.
- Cmd+A time-input runtime report, native traffic-light motion qualification,
  typed-@ picker, Code/embed and refined media/table catalogue remain separate.
  Relationship-specific gaps remain unapproved. See [plan](docs/foundation/rebuild/stage3-implementation-plan.md)
  and [checkpoint](docs/foundation/START-HERE.md) for broader work.

## Verification/publication

- User screenshot and source arithmetic establish the cause. No automated,
  browser or native reproduction/qualification is claimed.
- Implemented: only the rail pseudo-element receives editor-block-text-inset as
  its inline-start margin. Updated existing assertions for 7px left/3px vertical
  clearance and actual Paragraph/checkbox edges in Comparison; all are UNRUN.
  Durable docs supersede the prior equal-clearance instruction.
- Source diff/geometry arithmetic and token/cascade review complete;
  git diff --check passed. No editable DOM, text position, Checkbox, Core or
  interaction changes; existing scoped assertions are authored UNRUN.
- Publication: git diff --cached --check passed. Remote/staged tree matched;
  comparison confirmed exactly eight reviewed files and one commit ahead/none
  behind. Non-forced expected-head update succeeded with [skip ci]; fetched
  readback confirmed exact source SHA/tree and clean status.
  Next is user visual review of
  Quote/Multiline and Blocks/Comparison, not another block implementation.
