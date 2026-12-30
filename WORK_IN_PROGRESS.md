# Work in progress — Image block presentation

## Scope/status — 30 December 2026

- Approved: existing image block, shared frame with zero padding, unchanged 4px
  image radius; normal ButtonGroup, small Buttons for Replace/Download/Delete,
  Delete ghost-danger, 12px top/left, reveal on hover. Keyboard focus also reveals.
  Latest user instruction abandons concentric radii; no group/button radius override.
  Resize, More/copy, crop/caption/rotation/preview deferred. Catalogue/components
  only; callbacks report requests, no new Core/media operations.
- Branch work/structured-ui-shell; checkout
  /workspace/scratch/848cb15164d7/Clutter-tasks. Clean fetched baseline
  4bb12d5f199eea13b5aa662428af188b20c0b53b. No concurrent changes found.
  Phase: implemented, source-reviewed and published; user visual review pending.
- No tests/builds/lint/typecheck/boundary/Storybook plays/browser/native checks,
  per standing instruction. Source/Git/whitespace review only; contracts UNRUN.

## Owners/impact and evidence

- Read image-block-view/schema/replica/read-only callers, object-interactions,
  Editor.css, block handles/drag, media architecture and implementation plan.
  Read ButtonGroup/Button/AppIcon sources/styles/class helper and live TaskPeriod/
  CollectionHeader usages, task renderer/NodeView pattern, EditorStage/preview/
  samples/Comparison. Reuse pinned PM NodeView stopEvent/update/destroy APIs.
- Existing atomic figure now carries editor-block; common margins/selection/
  indent/4px radius apply, padding is zero. Natural aspect/size capped to available
  indented width. Retired offset outline and local rem margins. Shared accent
  overlay stays above pixels; no selection algorithm or document schema change.
- Optional renderImageControls injection keeps React in UI; renderer owns only
  controls inside the non-editable PM target. Source/loading/retry preserved;
  readonly has no controls. stopEvent isolates buttons; teardown unmounts UI.
- ImageBlockActions in UI features/page uses standard ButtonGroup and small
  Buttons/AppIcon (uploadImage/download/trash). No copied button CSS/new tokens.
  24px buttons, 28px group, standard 10px/8px group/child radii. No radius override.
- Catalogue supplies only request-reporting callbacks. Image fixtures include
  normal/between/indented/unavailable plus read-only/selected/width controls and
  keyboard/geometry stories. Comparison has fifteen real body blocks. Existing
  sampleWide/brokenImage data URIs avoid network, new assets and fake replicas.
- Durable architecture/development/checkpoint/UX docs updated. New assertions are
  authored UNRUN; no visual/hover/axe/native acceptance or Core/CLI/MCP qualification
  claimed. No storage/media/history operations, new dependency or persisted attrs.

## Evidence/next

- Source review passed: one existing Image NodeView, one optional UI renderer,
  one shared ButtonGroup/Button composition; no duplicate image/media/history
  owner or reverse package import. `git diff --check` passed. No executable
  qualification run. Image radius/group/button rules match the final user choice.
- Published source 0fa75f0d8dff6cd6da85070bd837e494df2b8792 ([skip ci]);
  tree 7fe7ab45d1bb2d9f98e87cab8f359d135951dd95. Expected-head nonforced
  publication succeeded; fetch/local fast-forward confirmed exact SHA/tree,
  matching remote and clean checkout. This follow-up changes only the ledger.
- Next: user visual review in Editor/Image and Editor/Blocks/Comparison.
  Live media action wiring remains separate; tests/builds/visual checks UNRUN.
- Prior divider default checkpoint: ddc626baf4ff4d1585caf5dbd4c034a4dff4fc6f;
  normal straight line retained, optional PenDrawn unchanged. Other block geometry
  and deferred Code/table/native/time-input work remain outside this slice.
