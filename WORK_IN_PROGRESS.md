# Work in progress — Image geometry refinement

## Scope/status — 30 December 2026

- Final user decision: default 4px block radius, 6px padding on all four sides,
  concentric image pixel radius max(0,4-6)=0px. Full available block width;
  image fills padded content box, preserving aspect ratio. Group is 6px from
  top/right with 4px radius. XS Buttons (20px square), 12px icons; shared group
  2px padding derives concentric 2px child radii. Replace uses refresh; Delete
  remains ghost-danger. Hover/focus reveal retained. No resize/More/copy.
- Branch work/structured-ui-shell; checkout
  /workspace/scratch/848cb15164d7/Clutter-tasks. Clean/fetched starting baseline
  fe9473f167c25fbf9425d049899634c712586f82. No concurrent changes found.
  Phase: implemented, source-reviewed and published; user visual review pending.
- Component/catalogue scope only: callbacks report preview requests, no new
  Core/media operations. Crop/caption/rotation/larger preview remain deferred.
- No tests/builds/lint/typecheck/boundary/Storybook plays/browser/native checks,
  per standing instruction. Source/Git/whitespace review only; contracts UNRUN.

## Owners/impact

- Read current image CSS/NodeView and action renderer/component caller, shared
  ButtonGroup/Button sources/styles/class helper and live TaskPeriod caller,
  AppIcon/defaults/registry/refresh asset, Image/Comparison stories and existing
  media/block architecture. Existing owners and dependencies are unchanged.
- Replace fit-content cap with full available-width figure and 100% image within
  6px padding. Keep height:auto/indent clearance. Default block radius stays 4px;
  image/selected-pixel overlay derive max(0, editor-block-radius minus space-6).
  Overlay inset avoids double tinting the frame padding.
- Group instance consumes radius-xs; existing ButtonGroup child rule handles
  concentric corners. No shared Button/ButtonGroup CSS changes or copied styles.
  XS height-xs=20px, aspect-ratio:1 and zero padding define square boxes. Icons
  consume AppIcon SMALL_ICON_SIZE=12. Actual rendered geometry is UNRUN.
- Actions move via existing space-6 tokens to block-start/inline-end; refresh
  comes from AppIcon registry. No new tokens, interactions, deps, persisted attrs,
  schema/history/storage/Core/CLI/MCP changes. Resolver/retry and renderer
  lifecycle unchanged. Other blocks and straight/PenDrawn dividers unchanged.
- Image/Comparison contracts updated for full width, 6px padding, block/image/
  group/child radii 4/0/4/2, top/right inset, XS boxes and 12px refresh glyph.
  Authored UNRUN. Durable docs replace superseded sizes/placement/radius claims.

## Evidence/next

- Final source review passed: only existing paint roles/action props/story/docs
  changed; no duplicate implementation or ownership/boundary change.
  `git diff --check` passed on this nine-file worktree. Fetched head matches the
  baseline. No tests/builds or runtime/visual qualification run.
- Prior image source 0fa75f0d8dff6cd6da85070bd837e494df2b8792 and handoff
  fe9473f167c25fbf9425d049899634c712586f82 are the base, not acceptance of this
  revised geometry. Intermediate 6px block/concentric-zero-group proposal is
  superseded by the final explicit 4/0/4/2 decision above.
- Published source 8b6c6de2e3b30e7ba63a93601c33b1d0ce6cc4cc ([skip ci]);
  tree 38b22f48e2f81979d670ec980fe82e6500929e37. Expected-head nonforced
  publication succeeded. Fetch/local fast-forward confirmed exact SHA/tree,
  matching remote and clean worktree. This follow-up changes only the ledger.
- Next: user visual review in Editor/Image and Editor/Blocks/Comparison. Live
  action wiring remains separate; all tests/builds/visual checks remain UNRUN.
