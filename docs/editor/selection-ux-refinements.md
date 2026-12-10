# Selection UX refinements

Branch: `testing/selection-ux-refinements`  
Base: `defcbedf9562d81e34a313b97e4ef934fd464755` (`main`)

## Approved UX

- After deleting selected root blocks, never leave the root caret inside a surviving atomic block.
- If the last root block is an image, wiki embed (PDF, note, asset, invalid target), closed fenced code or table, ensure a real editable Markdown line follows it. Reuse an existing trailing line rather than accumulating new ones.
- The line is ordinary editable source, not an artificial widget or CSS spacer. A table's interior structural separator is not an editable line.
- Preserve the selected/unselected source partition, one native undo event, and intentional code/cell editing.

## Stage 1 — semantic deletion (implemented; validation pending)

The two deletion planners in `semanticBlockOperations.ts` now use `semanticDeletionLanding.ts` before constructing the ordinary filtered root transaction. Backspace, Delete and selected Cut already delegate to the same planner. The policy previews the proposed changes with the existing parser and canonical source partition, appends one newline only if a closed terminal atom lacks a trailing editable line, checks the exact surviving block boundaries, and resolves the nearest safe root text edge. Even deliberately revealed atomic source is not a post-delete landing target. The final filtered transaction must retain the expected sequence, leave semantic mode, and admit a valid collapsed caret.

A retained unclosed fence is not silently closed or modified: a newline at EOF may belong to its code. Prefer a safe ordinary root edge elsewhere; if none exists, refuse this deletion rather than corrupt the unselected code. Empty documents use CM6's implicit line without adding source.

Production-wiring test cases cover disjoint selection leaving standalone media, a closed fence or table, multiple survivors, Delete/Backspace/Cut, existing EOF blanks, plain text, unclosed fences, and exact one-event undo/redo. Two table-deletion expected outputs now include the required trailing line. The tests have been authored but **not executed** in this session. Full regression is deferred until merge to main by user request.

## Remaining stages — global trailing-line invariant

1. Extract the source-only EOF planning portion into the canonical block-ownership layer for reuse. Audit insertion/completion, rich/native/asset paste, duplicate and move, direct table/embed/fence removal, native text deletion, and boundary blank removal. Their exact source/selection validators must explicitly account for the generated EOF line rather than accepting arbitrary extra bytes. Do not add a blanket transaction filter that bypasses these validators.
2. Define terminal blank movement and deletion semantics: moving a final atom below its sole required blank must not generate an unlimited sequence of new interior blanks. Removing the only trailing editable line must preserve the invariant, while extra intentional blanks remain editable/selectable.
3. Preserve source fidelity for existing files, external sync, initial load, read-only/nested views, and history replay; establish the exact policy for when legacy atom-at-EOF documents acquire their line. Undo must restore the original source and redo the repaired source; never mutate history in a second transaction.
4. Run focused typecheck and relevant tests when execution is available. Inspect actual image/PDF/note/invalid widget projections, key/cut input, folds, host admission refusal, occurrence relocation, ordinary text entry, and table structural separators. Full regression only after merging to main.

Do not mark the editor-wide invariant complete until those owners and contracts have been migrated and validated.

## Stage 2 — root selection and caret lifecycle audit (started, not validated)

User-reported on the Stage 1 candidate:

- S2-01: Insert an embed, edit its target to become invalid, then Undo. A caret can remain inside the rendered embed. Confirm target resolution failure versus temporarily invalid Markdown syntax separately; both must obey the visibility/intent contract.
- S2-02: In the supplied loading-PDF screenshot, the selection tint and visible outer card frame do not coincide. Selection must follow the complete visible block surface, including radius and overhang, throughout loading, successful rendering, failure, resize, alignment, collapse and remount. Screenshot establishes the mismatch, not which CSS rule or measurement caused it.
- S2-03: Select several semantic blocks, delete them and Undo. The restored range sometimes has ordinary native text paint rather than individual block paint. Restore exact prior block membership, direction, main range and semantic intent; native text selections must remain native. The screenshot shows a continuous text range; collect actual mode/selection/proof at replay before attributing the cause.

### Source findings

| Area | Existing owner and observed gap | Status |
| --- | --- | --- |
| Normal caret admission | `semanticBlockMode.safeTextPosition` checks folds, table, structural whitespace and renderer concealment, but only its callers use it. Stage 1 landing adds stricter root-atom exclusion for deletion; it is not a universal rule. | Confirmed source gap |
| Replay | CM6 history bypasses transaction filters. `semanticBlockHistory` reconciles a missing semantic record only when replay began in semantic mode. Ordinary source-edit history can therefore restore a concealed caret without repair. | Confirmed source gap; reproduce S2-01 |
| Semantic history | `semanticSelectionLifecycle` exits on replay; `semanticBlockHistory` re-admits exact proof in a view listener, using the latest selection-owning transaction. `semanticHistoryIntent` discards both proof coordinates on nonempty rebase. A missing/invalid proof, failed re-admission, later selection owner, or absent installed extension must be distinguished rather than inferred from a rectangle. | Investigate S2-03; do not promote text just because it spans whole blocks |
| Session restoration | `createEditorView` creates a fresh state with an EOF caret or cached native selection, before ordinary filters. Audit admission of cached semantic intent and concealed EOF positions without rewriting stored Markdown merely on open. | Confirmed bypass path |
| Media projection | `blockRangeSelection.concealedMediaSources` delegates to renderer policies; `embedLivePreview` and `imageLivePreview` consult reveal/pending state. `imageUiState` has separate completion-history effects and source editing lifetime. Do not infer visibility from parse kind or resolution alone. | Audit final projection and actual editing provenance |
| External sync/fold | `semanticSelectionReconciliation` primarily reconciles active semantic membership; its focus repair is conditional. Ordinary native caret visibility can also change without explicit movement. | Confirmed coverage gap |
| Selection paint | `semanticBlockPaint` suppresses native layer only when semantic intent is valid. Text/fences use CM6 measured markers; media/tables generally paint their own overlays using source range attributes and CSS. `semanticBlockGeometry` is shared with sweep; its layout bounds are not necessarily the visible card surface. | Audit both intent and geometry independently |
| PDF/card geometry | `semanticBlockPaint.css` extends resting PDF surface using a pseudo-element, while `blockRangeSelection.css` independently computes selected overlay insets/radii and has direct-child selector conditions. `MarkdownEditor.css` separately applies elevation to the PDF container. PDF loading changes intrinsic page height. Check computed selector match, clipping, actual painted bounds, shadow rings, default/custom width and asynchronous resize before deciding repair. | Candidate causes, not confirmed root cause |
| Focus / nested editing | Existing root, table cell, embed exact-object fallback and overlay focus owners must remain distinct. Do not make caret correction steal a nested focus or interfere with composition. | Pending cross-owner audit |

### Migration order and acceptance

1. Add focused reproductions and inspect the actual admitted transaction, native selection, semantic intent, history proof, presentation effects and root focus for S2-01/S2-03; test real createEditorView wiring in addition to state-only tests. Inspect PDF and other widget computed bounds and selectors in native app/browser for S2-02.
2. Define one root selection admission policy using the existing source partition and renderer projection APIs. Distinguish native text, explicit revealed source, intentional fence text editing, semantic block ranges, nested table cell ownership and neutral parking when no safe root destination exists. Reuse existing caret/navigation/reconciliation owners instead of introducing another selection store.
3. Apply admission to normal transactions, filter-bypassing replay, initial/session restoration, sync, fold and visibility transitions. Preserve native history, validate semantic proof against actual restored source; avoid extra document writes and extra undo steps. Do not change restored legacy Markdown merely to repair history; when no safe caret exists choose an explicit neutral/selection policy rather than hidden typing.
4. Migrate terminal editable-line planning across source mutation owners as listed above; distinguish structural whitespace and required trailing line from intentional user blanks. Preserve unclosed fence bytes.
5. Consolidate visible card geometry/selection halo ownership so the same live bounds and radius govern resting frame and selection tint, without changing CM6 measured layout or stacking a second tint. Cover PDF loading/loaded/error, images, note/invalid cards, tables, fenced code, custom alignment/width, resize, nested and folded projections, viewport and theme changes. Add browser/native visual checks in addition to jsdom contracts.
6. Verify repeated undo/redo, single and disjoint selections, plain text selection, Cut/Delete/Backspace, paste, external sync, reopen, focus transitions, IME, read-only and nested editors. Keep full regression deferred to main after approval.

No Stage 2 runtime reproduction or implementation is claimed yet. Repository source has been reviewed; screenshots are user-reported observations. Local execution is unavailable in the current connector-only session, so actual geometry and history traces require an executable checkout.

## Stage 3A/4A — history admission candidate (implemented; execution pending)

- Extracted canonical replay proof into `semanticHistoryIntent.ts`: both native history inversion and selection admission use the same exact source-membership comparison.
- The existing semantic lifecycle reducer now admits a replay's semantic intent directly if the native selection exactly matches the recorded selection and its source proof still validates. This avoids the unconditional semantic-mode exit before view listeners observe an otherwise valid replay. Legacy boolean effects and native whole-looking selections are not proof. If CM6 restores different native ranges, the existing history listener still performs source-proven fallback admission.
- Ordinary source-edit undo/redo with no semantic record now checks the final renderer concealment policy for a collapsed media caret, instead of requiring semantic mode to have been active before replay. Existing nearest-safe-text/neutral focus repair is used; no document or extra history mutation. Deliberately revealed/pending source remains editable.
- Added production-wiring test candidates for disjoint reverse selection admitted before view listeners, repeated replay, concealed versus intentionally revealed media source after editing, and native text selection not being promoted to semantic mode.
- These are architectural source changes, not confirmation of the reported runtime bug's exact cause. The connector-only session cannot execute CM6 or native application tests. In particular, verify native history selection equality, proof availability on real replay, state-field ordering and table/grid focus interactions before treating this stage as validated. If native history does not reproduce the recorded range, the existing fallback remains necessary.
- Pending: general root admission on non-history transactions, external sync, fold/projection transitions and session restore; global EOF-line migration; selection geometry. For S2-02, first inspect whether the root's semantic-paint attribute is actually active when the overlay mismatch occurs; the native overlay has different insets. Do not change CSS solely on the screenshot without distinguishing selection-intent loss from a visual geometry defect.

No full regression run or merge to main.

## Stage 3B — ordinary root caret admission (implemented candidate; execution pending)

- Introduced `rootCaretAdmission.ts` in the existing editable-root selection extension, not a new selection field or source model. Its obstruction query uses renderer-owned concealment and strictly hidden fold interiors; native fold boundaries, revealed media and pending-first-leave source remain editable.
- Observe the final admitted state after ordinary transactions, authoritative sync, effects-only concealment/refresh, focus acquisition and composition completion. The repair is selection-only, non-history, non-scrolling, and checks the filtered result. Deferred work checks that the view and state are still current and that root text focus is still owned by that editor; newer semantic selection and nested/overlay focus win.
- Session restore keeps its original cached selection until the root actually receives focus, so repair does not falsely mark an untouched default EOF position as an established editing session. Legacy atom-only notes with no safe destination are neutrally unfocused, not silently rewritten. The global trailing-line invariant will address the source-level availability of a landing line.
- Ordinary undo/redo reuses the same repair helper; explicit table bookmark replay retains its owner. Existing semantic proof replay, exact-object selection, whole-table arm, read-only/nested editors and intentional source editing retain their ownership.
- Added seven focused live-wiring test candidates: native caret repair, reveal/conceal transition, external source sync, restored EOF focus, legacy atom-only parking, queued repair versus newer semantic selection, and fold-boundary distinction. They have not been executed.
- Deliberate scope limits: this stage handles one collapsed native root caret; ordinary nonempty/multi-range selection admission, all table/grid and structural separator paths, unproven source-editing provenance after external changes, and terminal-line mutation ownership still need their respective audit/migration. Repair observes admitted state and defers until synchronous owners finish; native runtime timing, focus races and IME behaviour must be validated before claiming a universal invariant.

Next: consolidate final selection admission and terminal-line source mutation contracts with existing table and block sequence owners, then audit visible selection geometry. Confirm actual PDF selection mode and bounds in the native app. No full regression or merge to main; local runtime/typecheck still unavailable in this connector-only session.

## Stage 5A — terminal editable line in semantic source operations (implemented candidate; execution pending)

- Extracted the source-only planner into `blockOwnership/terminalEditableLine.ts`. It previews the proposed change through canonical source ownership, adds one newline only when a terminal root atom lacks an editable trailing line, and proves that existing parsed members keep their boundaries. A closed fence, table, standalone image or embed participates; an unfinished fence is never silently closed or extended. Existing trailing whitespace and intentional extra blanks are preserved.
- Semantic deletion, duplication, movement (both the physical and logical/table-aware paths), and admitted adjacent blank removal now reuse the planner. The generated line is part of the same change set/history event, not a second write or an implicitly selected member. The existing final filtered sequence validators explicitly account for the generated blank.
- The sole trailing editable line is still real Markdown and selectable, but cannot be deleted/cut by itself while its terminal atom remains. Backspace from that line selects the preceding atomic block without deleting the required line or adding a document history entry. Backspace/Delete from a leading blank may relocate the available line to the end; intentional extra blanks may still be removed. Explicit Enter on an embed retains the existing intentional fresh-line contract.
- Prevent a repeated downward move across the sole terminal editable line (or a move of that line above the terminal atom) from generating unlimited interior blanks. This is a refused move, not a silently dropped blank or a hidden pseudo-block.
- Updated affected boundary, table and relocation test expectations, and added parameterised tests for idempotence, duplication and movement, sole-line protection, whitespace and unclosed fences. The new and changed tests have not been executed.

Scope still pending: normal text and native line movement, insert/completion, root paste/asset insert, targeted widget/table deletion and other direct mutation owners; remaining multi-range/native caret and table interaction admission; selection overlay geometry. Avoid installing a blanket source filter until these exact-source validators have been migrated. Existing files, external sync and history replay must not be silently rewritten; undo restores pre-operation source even when a legacy terminal atom had no trailing line.

Validation blocker unchanged: repository connector allows source edits and commits but no local TypeScript or application test execution. Verify all modified suites and source ownership assertions on the executable checkout; full regression remains deferred until merge to main. No merge performed.
