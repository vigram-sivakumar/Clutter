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
