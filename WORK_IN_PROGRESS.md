# Work in progress — Hand-drawn editor divider

## Objective/status — 30 December 2026

- User accepted the current block geometry; retire the later alignment proposals.
  Keep existing 28px minimum, 24px slots/line height, 2px vertical/6px horizontal
  padding and current Checkbox/list/Quote presentation. No further corrections.
- Authorised new scope: replace the body Divider's straight line with an original
  subtle hand-drawn stroke, show in Storybook and push. User then requested
  thicker paint; use roughly 2px ink with natural variation/taper. No tests/builds/runtime
  checks: source, Git and whitespace review only. All executable contracts UNRUN.
- Branch work/structured-ui-shell; checkout /workspace/scratch/848cb15164d7/Clutter-tasks.
  Clean starting/fetched HEAD e4d7fd46cf8f8be1be5ee912a4acd18610c1cc1c.
  No concurrent changes. Phase: implemented, source-reviewed and pushed; visual acceptance pending.

## Owners and impact

| Boundary | Owner/change | Verification scope |
| --- | --- | --- |
| Paint | Existing Editor.css hr pseudo-element; original SVG mask in tokens.css | Source only; native CSS masking follows existing PageDivider pattern |
| Semantics | Existing separator schema/native empty hr and objectInteractions | No schema, saved attrs, NodeView, dependency, Core/CLI/MCP/storage or history change |
| Consumers | Body editor, bounded read-only preview, compact drag ghost | Same theme role/mask paint; user visual review pending |
| Catalogue | Existing Editor/Divider + Blocks/Comparison; add HandDrawn/Narrow | Existing geometry/mask/pointer contracts updated, all UNRUN |

- Shape: one deterministic, nonrepeating, gently uneven tapered stroke, roughly 2px thick, in an
  8px paint band, stretched horizontally. Colour remains editor-divider-color;
  28px hit frame, 6px ends, shared gaps, selection and keyboard/drag owners stay.
- Read root/foundation rules and relevant architecture/development/START-HERE/
  Stage 3 UX; Divider schema, CSS, object owner and catalogue callers; PageDivider
  CSS/component and its existing mask tokens. Reuse standard CSS/public PM APIs.
  Header PageDivider variants are not changed. No runtime/browser checks allowed.

## Evidence/next

- Implemented CSS mask paint and shared drag-ghost presentation; updated durable
  docs and existing contracts. Reviewed source/cascade, public PM owners and
  package boundaries. git diff --check passed. No executable checks ran.
- Published source a5ad27f801b6416d5a0511f1f464df33a3074344,
  tree 8cd5954dee39717b87b738045cf7fce1da0d416b. Connector tree matched staged
  tree; compare confirmed nine reviewed files, one ahead/zero behind. Nonforced
  expected-head update succeeded. Fetch/fast-forward readback confirmed exact
  source SHA/tree and clean worktree. No tests/builds/runtime checks ran.
- Next: user reviews Editor/Divider/HandDrawn, Narrow and Blocks/Comparison in
  Storybook. Shape/thickness are source-reviewed, not visually qualified in the
  running app. This follow-up only records publication evidence, using [skip ci].
- Code and labelled Divider remain deferred; other retained catalogue/native/
  time-input/typed-@ work stays separate under the existing implementation plan.
