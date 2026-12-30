# Work in progress — Image actions and consistent heading exit gap

## Scope/status — 30 December 2026

- Latest explicit user decisions: image pixel radius 2px (not derived zero),
  group radius 6px, small Buttons with 14px icons. Group sits 12px from block
  top/right, accounting for 6px block padding plus 6px inside the image.
  Existing group 2px padding derives concentric 4px button corners.
- Additional user decision: retain editor-heading-gap-after but change its value
  from space-8 to space-4. Normal following blocks now have the same 4px gap;
  H1/H2/H3 entry gaps remain 24/20/16px.
- Retain default 4px block radius, 6px padding all around, full available block
  width and aspect ratio, refresh/download/trash, ghost-danger Delete and hover/
  focus reveal. Component/catalogue callbacks only; no live file operations.
- Branch work/structured-ui-shell; checkout
  /workspace/scratch/848cb15164d7/Clutter-tasks. Clean starting baseline
  845ddcbed07442da7aa625fa56c4b4c1651aeaeb. Phase: implemented, source-reviewed and published; user visual review pending.
- No tests/builds/lint/typecheck/boundary/Storybook plays/browser/native checks,
  per standing instruction. Source/Git/whitespace review only; contracts UNRUN.

## Owners/impact

- Read current ImageBlockActions and renderer usage, Button/ButtonGroup JSX/CSS
  and live callers, AppIcon/defaults/registry, image NodeView/CSS and the current
  Image/Heading/Comparison stories/docs. Reuse existing props/variables; no shared component changes.
- Image and selected-pixel overlay consume space-2 radius. Controls use space-12
  insets. Group instance radius-sm=6px; existing child rule gives 4px. Buttons
  size=small use height-sm=24px, isIconOnly/aspect-ratio:1/zero padding. AppIcon
  receives size=14 while preserving the shared stroke. Group height is 28px.
- Block padding/width/default radius and all other blocks unchanged. No new
  dependency, token, DOM/schema/storage/history/Core/CLI/MCP or action wiring.
- Image geometry assertions now describe 2px image/overlay, 12px block inset,
  6px image inset, 6px group/4px child corners, 24px boxes and 14px glyphs.
  Authored UNRUN. Durable docs retire earlier zero-image/XS/12px/4px-group claims.

## Evidence/next

- Source review passed: scoped image paint/props/stories/docs only; no new
  semantic owner, dependency or reverse package import. Heading change retains
  the same token/selector and changes only its value/expectations. `git diff --check` passed.
  Fetched branch still matches baseline; executable/visual checks remain UNRUN.
- Heading spacing source reviewed: existing after-heading CSS still consumes
  its dedicated retained token, now space-4. Consecutive headings retain their
  own 24/20/16px entry gaps. Heading/Comparison spacing expectations and durable
  docs updated; no extra margin rule or token deletion. Contracts remain UNRUN.
- Previous geometry source 8b6c6de2e3b30e7ba63a93601c33b1d0ce6cc4cc/handoff
  845ddcbed07442da7aa625fa56c4b4c1651aeaeb is the baseline, not acceptance of
  this correction. Existing deferred resize/copy/crop/caption/live-action work
  stays outside this slice.
- Published source 0558d8a29b9ebece03d98d32c1f1cc43d053a9b8 ([skip ci]);
  tree 8cac7cc14a81b0b8993ed626bc80c1d3bed4def4. Expected-head nonforced
  publication succeeded; fetch/local fast-forward confirmed exact SHA/tree,
  matching remote and clean checkout. This follow-up changes only the ledger.
- Next: user review of Editor/Image and Heading/Blocks spacing. Live action
  wiring stays separate; all tests/builds/visual checks remain UNRUN.
