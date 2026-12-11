# Work in progress — structural integrity regression recovery

Branch: `testing/quote-structural-boundaries`. Starting main: `5ecb4894b55794f7e6457db19084a69a6fe52875`. Failed acceptance candidate: `ab05394130e5fa55552ac5d953674e86003a2b41` (local SHA not printed in supplied log; attribution provisional until confirmed). Actual Git HEAD is authoritative. Updated 2026-12-11 IST.

Owner supplied `clutter-regression.txt` from local macOS Terminal and authorised corrective work. Restore the ledger after failed acceptance; no promotion, release or unrelated feature. Original decisions and complete archived implementation ledger are linked from [structural boundary acceptance record](docs/editor/structural-block-boundaries.md#final-batch-source-review-and-acceptance-candidate-2026-12-11). Maintain the accepted structural gap, Markdown-only persistence, root history and terminal writing destination contracts. Do not indiscriminately remove the EOF policy or change expected output to whatever the implementation produces.

## Actual verification evidence

Owner log: `npm run verify:portable`, Vitest 4.1.12, local macOS, 341.76 s. 15/15 preliminary Node checks passed; architecture command advanced to Vitest. Vitest 20,260 passed, 116 failed, 20,376 total; 1,039 passed files, 22 failed, 1,061 total. Exit code 1 at test:run; later portable stages not established. Native/advisory/real-app evidence still pending. Uploaded log contains ANSI formatting and repeated expected negative-test stderr; use actual FAIL sections and final summary, not every logged Error. No new execution by agent, no independent reviewer. Keep the original uploaded log with owner; do not add its local user paths to Git.

| Failing test file | Failures |
| --- | ---: |
| indentedCode.standardMarkdown.test.tsx | 5 |
| embedCompletion.fullStack.test.ts | 1 |
| clutterQuoteEditing.fullStack.test.ts | 2 |
| markdownShortcuts.test.tsx | 1 |
| embedLivePreview.test.ts | 1 |
| FencedCodeActionsMenu.integration.test.tsx | 5 |
| markdownContinuationLines.fullStack.test.ts | 2 |
| preferClutterQuoteSyntax.fullStack.test.ts | 2 |
| PdfViewer.test.tsx | 2 |
| blockOwnershipArchitecture.test.ts | 1 |
| MarkdownEditor.test.tsx | 3 |
| clutterQuoteDecorations.test.ts | 1 |
| tableSelection.test.ts | 6 |
| logicalBlockSequence.test.ts | 1 |
| pasteHandlerOwnership.test.ts | 1 |
| tableWidgetWidthArchitecture.test.ts | 1 |
| scrollViewportBounds.test.ts | 1 |
| markdownEnterKeymap.test.ts | 3 |
| tableHistoryAndCreation.test.ts | 1 |
| MarkdownEditor.paste.fullStack.test.tsx | 16 |
| semanticBlockLiveWiring.test.ts | 19 |
| tableLiveWiring.test.ts | 41 |

## Correction checkpoints

- [x] Recover failed candidate and main; inspect log summary, actual FAIL sections, source and changed-file inventory. Prior main already contains `TERMINAL_WRITING_LINE_KINDS` with exactly Embed, Image, Table and FencedCode; terminalEditableLine.ts is unchanged in this branch. The native admission's changed preflight uses declared root capability instead of hard-coded Table/FencedCode, equivalent for those production roots. Most extra EOF newline failures may be inherited stale assertions or existing behavioural defects; neither attribution nor a policy rollback is justified without tracing each actual producer and prior approved terminal contract. Prior main was explicitly promoted without combined regression. Table history/selection failures must be investigated independently of newline-only comparisons.
- [x] First concrete branch regression: `preferClutterQuoteSyntax.fullStack.test.ts` expected standard continuation after `> one\n`, but got independent native quote with a gap. Old-source exit-line planner treats any fill after a quote as independent; inserting the first explicit marker creates a separator before the preferred-syntax space handler can identify an existing continuation. Correct at the existing exit-line planner: require compact gap, explicit quote prefix, complete active parse proving the same root kind and unchanged prior owner bytes extending through the filled line. Unmarked lazy prose still gets protected separation. No second keymap/filter. Add planner cases for both complete markers and first standard marker; existing actual typing test remains unchanged. Source-reviewed, execution pending.
- [x] Repair obsolete architecture guard string for the existing single boundary removal producer: event is now conditional between semantic atomic and ordinary deletion. Retain one event occurrence and exact conditional assertion; preserve shared sequence-validation count. Source-reviewed, execution pending.
- [ ] Trace EOF contract/producers and existing expectations against baseline, including table history and selection exact range proof, paste and fenced editing. Separate approved EOF source expectation migration from actual source/history/geometry failures. Do not change terminal eligibility merely to satisfy old snapshots. Investigate logical sequence intentional blank failure against desired member identity and old baseline planner; contextual leading code gaps legitimately hide/remove reserved blanks, but verify old keymap/presentation guarantees separately. 
- [ ] Investigate remaining quote exits/paste/embed expectations against approved separator semantics; preserve nested exit level and real caret. Distinguish inherited unrelated PDF/image/scroll/reorder guard issues with pinned baseline evidence; scope any correction at its real owner, not a workaround.
- [ ] Address all required failures and any type/build errors, preserving test integrity; complete final diff and docs reconciliation, remove this temporary ledger in a normal commit, then re-run exact candidate full acceptance. No intermediate full regression. Focused diagnostic checks where available; local execution unavailable in repository connector. Do not claim any authored correction is verified. No merge until final gate and owner approval.

Next action: inspect the original terminal writing-line decision and direct explicit table/paste/history producers on baseline and candidate; establish the first shared failing invariant and correct it without altering approved EOF UX. Use actual tests and their history, not failure counts as proof of causation. If local baseline execution becomes necessary, ask only for the smallest focused comparison rather than another full regression.

## Owner-approved retirement of the proprietary quote syntax (2026-12-11)

Owner explicitly authorised removing the double-quote-space syntax and stated there are no notes to migrate. No data conversion or compatibility path is required. Standard `>` is the single target. Source discovery: shared ingest grammar defines ClutterQuote using private Lezer stack/depth internals; createEditorView registers closeBracketsQuoteMarker input handler; custom Enter/Delete commands and shared marker/prefix helpers feed quote editing, embeds, hard breaks, selection, compact rendering and settings. toStandardMarkdown is unused outside its own tests. Search main plus candidate changed files; exact candidate inspected for owners. Removing only the toggle would leave duplicated grammar and commands, so retirement proceeds as a bounded sequence of coherent checkpoints, not a permanent compatibility mode. No changes to Vault persistence, public facades, session history, table semantics or other syntax. Preserve standard quote rendering/geometry, explicit continuation, nested exit, separator preservation, copy/paste, move/delete/undo, ordinary quotation marks and code literals. Prior proprietary-specific contracts are superseded only for that syntax; all standard contracts remain.

- [x] Remove preference and automatic marker rewrite, Settings UI/reset wiring and preference-only tests. Migrate real-stack standard creation/continuation/paste/nested tests to standardQuoteCreation.fullStack.test.ts. Temporarily retain custom literal-mark handler and grammar so this checkpoint remains internally coherent; next checkpoint removes both. Existing quote creation tests in custom suite still apply temporarily. No runtime verification.
- [x] Remove shared custom grammar, node/capability, input and editing branches, conversion helper, remaining custom-only tests, standardise all relevant fixtures and simplify embed policy; check standard quote nested exit failures and ordinary quote typing (use existing CM6 behaviour unless explicit product contract requires otherwise). Retain tests for common responsibilities and extend standard coverage; record retired failures separately from unresolved ones. Reconcile current docs, not historical evidence. Continue original regression correction only after retirement is complete.

- [x] Source retirement checkpoint: delete custom grammar/parser tests, unused converter/tests, custom marker input override, custom continuation and deletion branches; remove ClutterQuote from static capabilities, compact/read-only rendering, presentation and guide; simplify quote prefix scanning to count/end and media gap policy to the standard branch. Carry relevant standard quote coverage into standardQuoteEditing, standardQuoteDecorations, standard renderer tests and remaining shared fixtures. Standard full-stack one-press/nested exit suite retained. Keep standard continuation proof from correction checkpoint 1. The old literal single-quote-key override was specific to the retired syntax; ordinary quotes now follow existing CM6 closeBrackets behaviour. No migration. Permanent owner-approved decision appended and linked; historical evidence retained. No executed tests or independent review.
- [ ] Post-retirement source review: check candidate-only references, residual fixture strings and docs, actual test coverage and standard nested/exit history behaviour. Check pairing/ordinary prose after the override removal; no unsupported claim that prior failures pass. Reconcile one-element parametrisations where useful and inspect original failure log against retained tests. Continue EOF/table regression recovery. Final gate remains pending; no promotion.

### Post-retirement review checkpoint

Pinned `3cd53eefd2273adb0a6a439a0f8043208de290de`. Rechecked branch diff and main-indexed search hits against candidate; inspected remaining quote-prefix, render, grammar, indentation and clipboard consumers. Found an overlooked shared ingest dependency: `tagParser` configures markdownGrammarExtensions, and ADR-053 requires invalidation when parser changes may affect derived output. Bump PARSER_VERSION 10→11 (existing cache invalidation only; no note rewrite/migration), update exact-version assertion and golden corpus version header. Corpus inspected: no proprietary quote sample, ordinary standard quote retained, so no predicted sample output delta; header-only edit is source-reviewed, not regenerated or runtime-proven. Execute golden suite as part of final gate and investigate any real output delta. Preserve all snapshot body data. Added ordinary double-quote pair/type-over and quote creation before existing text tests via real input handlers. Correct migrated character-walk fixture to remain inside a quote: hidden root structural gap is not an editable character destination; existing boundary-protection and caret tests retained. No architecture expansion. No runtime or independent review. The original log was located again in conversation files; no new execution. Remaining work: candidate-wide reference/fixture audit (GitHub search indexes main only), then original EOF/table history failure investigation. No claims of resolved regression counts.
