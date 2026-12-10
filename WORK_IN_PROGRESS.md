# Work in progress — Quote structural boundaries

Branch: `testing/quote-structural-boundaries`. Starting main: `5ecb4894b55794f7e6457db19084a69a6fe52875`. Actual Git HEAD is authoritative.
Updated: 2026-12-10 IST.
Owner authorised implementing the quote milestone after the architecture/governance promotion. No regression execution until quote implementation is complete. Main is the explicitly owner-promoted, unverified architecture baseline. No quote merge or release yet.

## Scope and accepted UX

Both root Markdown quote types (standard `>` and native ASCII `" `) require one source-only trailing separator between independent blocks, with no additional preceding separator imposed by the quote itself. Existing quoted content, nested prefixes, ordinary continuation, explicit marker removal, imported bytes, extra intentional blanks, single root transaction/history and existing table/atomic interactions must survive. Backspace at the beginning of the immediately following ordinary nonempty paragraph must not merge, select the quote or move the caret. Apply the same protective principle to the opposite directional boundary; distinguish a real editable blank from the reserved separator. At EOF retain a visible writing destination: reserve one blank only when another writing line remains, and do not force a new line on opening legacy source. An explicit exit with preceding quote content should provide the source separator and visible writing line. Nested inner-level exits retain their grammar-specific container prefixes. These edge refinements are design decisions within the approved common quote behaviour, not a general new atomic/terminal policy. Preserve table EOF policy unchanged.

See [prior quote audit](https://github.com/vigram-sivakumar/Clutter/blob/8af9ea1d61966a473e051b60324a71624b0be7d9/WORK_IN_PROGRESS.md), [accepted decision log](docs/decisions/editor-decision-log.md) and [structural boundaries](docs/editor/structural-block-boundaries.md). Other syntax (dividers, indented code, Setext, lists) remains investigation-only.

## Source discovery and approach

- `sourceBlockPartition.ts` owns canonical quote kinds, directional separator classification, blank-run roles, logical source selection and adjacency. Its policy currently names only Table. Extend this owner; reserve at most one blank. EOF role must be expressible in the same gap policy used by the sequence planner; never reuse atomicity as a proxy for editable quotes.
- `logicalBlockSequence.ts` and semantic move/delete/duplicate already use the policy. Preserve unchanged compact gaps and blank identity. Native line move currently claims nearby policy owners and refuses partial canonical units; ensure ordinary line moves wholly inside the same editable quote retain their original path.
- `semanticBlockSelection.ts` owns live Backspace/Delete boundary commands; its atomic-only search cannot protect editable quotes. Reuse the shared directional boundary query and validated blank-removal planner. No quote selection on ordinary caret deletion; table/media/fence selection stays unchanged.
- `blockInsertionBoundaries.ts` and `tableExitLineAdmission.ts` already perform old-source-based exit-line repair in one transaction; preserve exact owner/parse proof and all existing exclusions. EOF quote writing line must not be mistaken for an extra intentional blank on first typing, and clearing final prose must retain the appropriate source gap without stealing the editable destination.
- `markdownContinuationCommands.ts` owns standard/native quote prefix/exit commands; standard already emits two newlines for root exit, native drops one marker. Reuse existing command owner, reconcile root native exit with common boundary policy, retain inner-level semantics.
- `blockSeparatorDecoration.ts`, root caret admission, table-root selection snap and caret navigation already consume canonical roles. No separate hidden line decorator or CSS height hack. Quote bar CSS currently bridges any quote–separator–quote DOM; exclude structural separators from the bridge, preserving internal 6px spacing and independent normal 12px spacing.
- `pasteTableBoundaries.ts` already uses generic directional predicates but only repairs exact mapped untouched blanks; it does not infer intent from ambiguous imported Markdown. Verify scope and remaining paste cases rather than add speculative parser changes.
- Review source-backed fixtures for table directional matrix, standard/native full-stack exits, quote bar continuity, semantic move/duplicate, native move, read-only, undo/redo. Migrate only expectations explicitly superseded by quote-boundary policy; retain existing nested/internal/table assertions.

## Checkpoints

- [x] Pin main and recover approval/source discovery; create isolated task branch.
- [x] Record approved behavioural amendment and implement shared directional/EOF policy, shared boundary deletion, logical gap planning, root exit and measured presentation with coverage. Source reviewed; no tests executed.
- [ ] Audit ordinary typing/paste/selection/operations and affected consumers for remaining gaps, preserve unchanged behaviours.
- [ ] Final source review; record exact candidate and outstanding execution. Combined full regression deferred per owner, not passed. Remove temporary ledger only once durable decisions/evidence and next actions are retained; do not merge without owner instruction.

Verification: source review only. No runtime tests executed. No local macOS/WebKit execution available in this GitHub connector session. Implementation candidate prepared; read the exact commit diff. Audit remaining consumers, especially native quote marker creation/removal in existing text, paste into compact boundaries, source-only source selection, quote-to-quote transitions, all existing fixture expectations and native move. Do not infer complete behaviour or test success from this checkpoint.
