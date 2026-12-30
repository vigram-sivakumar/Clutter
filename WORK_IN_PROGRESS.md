# Work in progress — Straight divider default

## Scope/status — 30 December 2026

- User asked to keep the pen-drawn option but restore the normal divider for now.
  Restore the previous straight 1px line; preserve the original 2px rounded pen
  asset and a usable PenDrawn Storybook example/control.
- Branch work/structured-ui-shell; checkout
  /workspace/scratch/848cb15164d7/Clutter-tasks. Clean/fetched baseline
  5ee4448597fdc484ee0dbc3768ccf0947e88a9cd; no concurrent changes.
  Phase: implemented, source-reviewed and published; user visual review pending.
- No tests/builds/lint/typecheck/boundary/Storybook plays/browser/native checks,
  per standing user instruction. Source/Git/whitespace review only.

## Owners/impact

- Read existing divider tokens, Editor.css body/drag consumers, PageDivider
  source/CSS and live catalogue EditorStage/Divider usages; inspected the prior
  straight-rule source in Git. Follow existing separator/object interaction owners.
- editor-divider-mask defaults to none; editor-divider-stroke-height uses space-1.
  Production body, read-only previews, Comparison and drag paint use these roles.
  PenDrawn opts into the retained hr-handdrawn-mask and space-8 band via story
  token overrides; a penDrawn control combines it with existing fixture states.
- Existing 28px frame, 2px vertical/6px inline padding, selection, margins,
  theme colour and all other block geometry/behaviour unchanged. No new DOM in
  product, schema/NodeView, dependencies, Core/CLI/MCP/storage/history changes.
  Header PageDivider unchanged. Geometry story assertions updated but UNRUN.
- Durable architecture/development/checkpoint/UX docs reconciled with the
  straight default and optional pen paint. Brush draft remains retired.

## Evidence/next

- Prior pen source: b5b974805c5a0fcfcd1ba5769bde8e7c401d674a; retained as option,
  superseded as the default. No visual acceptance or runtime qualification claimed.
- Source/diff review confirms only paint roles and catalogue/docs changed;
  `git diff --check` passed on the eight-file worktree. Executable checks UNRUN.
- Published source ddc626baf4ff4d1585caf5dbd4c034a4dff4fc6f ([skip ci]);
  tree 20885b7920f10c0d30b6f40f197dc3dbf41f7c20. Expected-head nonforced
  publication succeeded. Fetch/local fast-forward confirmed exact SHA/tree,
  matching remote and a clean worktree. This follow-up changes only the ledger.
- Next: user Storybook review of straight Playground/Comparison and retained
  PenDrawn option. No tests/builds/visual checks run. Other editor work remains
  outside this slice under the existing implementation plan.
