# Work in progress — Pen-drawn divider correction

## Scope/status — 30 December 2026

- User rejected the tapered brush-like divider and clarified: normal pen line,
  rounded ends, thicker than 1px, original pattern rather than reproducing the
  supplied Superlist artwork. Replace only the paint and push for Storybook review.
- Implement one original open SVG path: constant 2px stroke, round caps/joins,
  small initial gesture and gentle drift; fill=none, non-scaling-stroke. Retire
  the closed filled silhouette and scale transform from the brush draft.
- Branch work/structured-ui-shell; /workspace/scratch/848cb15164d7/Clutter-tasks.
  Clean starting/fetched HEAD 9f5c43ae8339ecf9bbe15a832d1b1980bdefc374.
  No concurrent changes found. Phase: implemented, source-reviewed and published; user visual review pending.
- User retained current block geometry; no changes to the 28px frame, 24px slots/
  line band, 2px vertical/6px horizontal padding, marker/Checkbox/Quote geometry.
  No tests/builds/lint/typecheck/boundary/Storybook plays/browser/native checks.
  Source/Git/whitespace checks only; all executable contracts stay UNRUN.

## Owners and impact

- Read current mask tokens, PageDivider CSS, Editor.css body/drag consumers,
  native separator schema, retained object owner/catalogue callers and the
  architecture/foundation rules. Existing standard/WebKit mask pattern stays.
- One token asset supplies body, read-only previews and drag ghost. No new
  dependency, DOM wrapper, NodeView, schema attr, Core/CLI/MCP/storage/history
  change. Existing selection, hit frame, margins, theme colour and keyboard stay.
- Existing 8px paint band remains. PenDrawn replaces the superseded HandDrawn
  story name; Narrow and Blocks/Comparison show the same production paint.
  Durable docs retire brush/taper claims. Header PageDivider variants untouched.
- Stroke thickness/caps are specified in the SVG; appearance is not runtime-
  qualified. No exact copying or tracing of the supplied reference.

## Evidence/next

- Source review confirms one open stroke asset, existing production consumers,
  unchanged geometry/semantics and no new dependencies or parallel owner.
  `git diff --check` passed on this seven-file worktree; fetched branch still
  matches baseline 9f5c43ae8339ecf9bbe15a832d1b1980bdefc374.
- Published source commit b5b974805c5a0fcfcd1ba5769bde8e7c401d674a
  ([skip ci]); tree 6be1c105f12c917341a51d0b8bce6bb5a0817af0. Expected-head
  nonforced update succeeded; fetch/local fast-forward confirmed exact HEAD/tree
  and matching remote with a clean worktree. Whitespace review passed.
- This follow-up changes only the handoff ledger. Next: user visual review in
  Editor/Divider/PenDrawn and Narrow or Blocks/Comparison. Tests/builds/visual
  checks remain UNRUN; acceptance pending.
- Prior source a5ad27f801b6416d5a0511f1f464df33a3074344 and handoff 9f5c43ae8
  describe the rejected brush draft, not acceptance of the new pen drawing.
- Code/labelled Divider and other catalogue/native/time-input work remain
  separate under the existing implementation plan.
