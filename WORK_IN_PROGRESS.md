# Work in progress — Fixed marker geometry trial

## Scope/status — 30 December 2026

- User approved implementing the latest in-chat example: 28px minimum row,
  24px line/marker slots, 2px vertical and 6px horizontal outer padding,
  15px body text, 16px centred Checkbox glyph, 8px leading-content gap and
  4px radius. Numbers stay centred in a fixed 24px column; no column growth.
- Known accepted trial limitation: Checkbox SVG has 6px above/10px left;
  Quote rail has 2px above/6px left. This is not equal optical clearance.
  Text ink depends on font metrics. Large labels must not move text columns.
- Branch work/structured-ui-shell; checkout /workspace/scratch/848cb15164d7/Clutter-tasks.
  Clean fetched baseline 863c96f0a7795c9ab0bf964ec77b004500acb197.
  No concurrent changes. Prior compact 20px-line/20px-marker trial superseded.
- Phase: implemented, source-reviewed and published. Push authorised by standing instruction. No tests,
  builds, typecheck, lint, boundary checks, Storybook plays or runtime checks.
  Source/Git/whitespace review only; authored contracts remain UNRUN.

## Owners and impact

- Read root/foundation instructions, architecture and current development,
  START-HERE and Stage 3 UX contracts. Read actual tokens, Editor.css,
  Checkbox/AppIcon/SVG/CSS, task adapter and live editor-workspace caller,
  list-markers and replica/read-only callers, existing stories/contracts.
- Tokens/Editor.css own geometry, placeholder offsets and Divider insets.
  Task adapter selects default Checkbox size. No new wrapper or custom control.
- list-markers remains the sole derived-number projection for normal replicas
  and bounded read-only previews. Retire shared-reference sizing and hidden
  pseudo-element, preserving grouping/reset semantics. No saved attributes,
  Core/CLI/MCP/storage/history changes or library/dependency additions.
- Oversized numeric paint will use standard ellipsis within the fixed column;
  full derived labels remain in data-marker. Normal 1–22 and oversized 1–1001
  examples remain, with updated fixed-width assertions, all UNRUN.
- Retain block/heading gaps, H1–H3 typography, 3px Quote rail, 4px bullet,
  selection paint, 14-block Comparison, inline Task body hiding, table/title/
  Shift+Enter rules, 72px trailing gap and 40-block preview bound.

## Evidence/next

- Implementation, durable docs and existing contracts updated. Source review
  covered CSS cascade, PM decoration projection, live callers and removal of
  obsolete sizing. git diff --check passed. No executable checks ran.
- Published implementation 0117b021184057661e0a66efa992be113c595e85,
  tree 173740ececb1654e1b83838c36289257704b1a21. Connector tree matched staged
  tree; compare confirmed exactly 18 reviewed files and one commit ahead/zero
  behind. Nonforced expected-head update succeeded. Fetch/fast-forward readback
  confirmed exact source SHA/tree and a clean worktree. All executable checks
  remain UNRUN. Runtime/visual acceptance is pending.
- Next: user reviews Editor/Blocks/Comparison and Editor/List/NumberedLong.
  NumberedThousands demonstrates standard ellipsis for oversized labels.
  This follow-up changes only the handoff ledger; no further implementation.
- Separate work unchanged: Code/labelled Divider deferred; typed-@, media/table
  catalogue, time-input and traffic-light qualification remain outside scope.
