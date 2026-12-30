# Work in progress — Compact editor block geometry

Branch-local handover under [AGENTS.md](AGENTS.md) and the
[ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover).

## Objective/status — 30 December 2026

- Approved: try and push 28px minimum blocks, equal 4px outer padding, 20px
  unpadded slots, 15px/20px body text, 20px visible editor Checkbox, 8px leading
  gap and 4px radius. Centre every marker except the left-aligned Quote rail.
  Full stops need not align. Numbered columns share a run width and grow for
  999+/1000+ without crossing the normal Paragraph left boundary.
- Branch work/structured-ui-shell; checkout /workspace/scratch/848cb15164d7/Clutter-tasks.
  Starting/latest fetched HEAD 4815459f557efaca4f254512d8668539277f71b9;
  no concurrent changes found. Implementation published as
  cccbb82ae3def1ca5aaf77a898755d7b504a1a1d
  (tree 19a7c3577e0c0fbe5660a9aa8e709afe0a8b9567).
- Superseded: fixed 24px/6px-end inset, padded marker, 7px outer inset and
  28px leading-reservation drafts. Durable docs now describe the final trial.
- Phase: implemented, source-reviewed and pushed; user visual acceptance pending.
  No tests/builds/typecheck/lint/boundary/Storybook plays/browser/native checks
  may run. Executable contracts are authored/updated but UNRUN.

## Owners, impact and source evidence

| Boundary | Owner/change | Evidence/limits |
| --- | --- | --- |
| Geometry | UI tokens + production Editor.css; no marker/content inset; explicit leading gap | Source cascade reviewed; app and stories import App.css -> Editor.css; visual acceptance pending |
| Checkbox | Existing Checkbox adds large size (20px glyph, existing 20px target); task adapter selects it | Read Checkbox/AppIcon/SVG/CSS, adapter and live editor-workspace caller; default callers unchanged; Large story authored UNRUN |
| Ordered columns | Pure list-markers PM plugin extracted from existing counter, used by normal replicas and bounded read-only previews | Installed public Decoration.node/DecorationSet APIs inspected; existing grouping/reset semantics retained; source only |
| Sizing | Actual label + hidden common reference overlap in native CSS Grid, centred with tabular numerals | 20px minimum, no font measuring/observer/wrapper/saved width/second counter; 1–22 and real 1–1001 stories; geometry contracts UNRUN |
| Editing/storage | Existing text-block interactions, schema, Core/session/history path | No new schema attrs, writes, Core/CLI/MCP commands or history policy; authored grouping/reset/preview/conversion/undo/save assertions UNRUN |

- Frame 4 + 20 + 4 = 28px. Paragraph/Quote/Checkbox SVG start at 4px.
  List/Task/Quote text starts at 4 + 20 + 8 = 32px for minimum slots;
  ordered members grow together. Trailing slots now also have 20px minimum,
  so existing xs controls fit the compact row; trailing clearance stays 72px.
  Headings retain 24/32, 20/28, 16/24 typography and grow naturally.
- Existing block/heading gaps, 3px Quote rail, 4px bullet, selection paint,
  14-block Comparison, inline Task body hiding, table/title/Shift+Enter rules
  and bounded 40-block read-only previews are preserved.
- Root/foundation instructions and relevant architecture/development/START-HERE/
  Stage 3 UX read. Superseded numbering code removed from editing owner.

## Verification/publication

- Source/Git review only; no executable checks or builds run. Working and staged
  git diff --check passed. Connector tree matched the local staged tree; compare
  showed exactly 24 reviewed files, one commit ahead/zero behind. Non-forced
  expected-head update succeeded. Fetch/fast-forward readback confirmed exact
  source SHA/tree and a clean worktree. Authored contracts remain UNRUN; runtime
  correctness/acceptance is not claimed. No merge/release/native work authorised.
- Next: review Editor/Blocks/Comparison, Editor/List/NumberedLong and
  NumberedThousands in Storybook when the user chooses. No automated/native
  checks are authorised. This handoff-only follow-up records publication evidence
  and does not change source. All commits use [skip ci].

## Retained separate work

Code and labelled Divider remain deferred. Cmd+A time-input report, traffic-light
motion qualification, typed-@ picker, refined media/table catalogue and list-
relationship-specific gaps remain outside this task. See the existing
[plan](docs/foundation/rebuild/stage3-implementation-plan.md) and
[checkpoint](docs/foundation/START-HERE.md).
