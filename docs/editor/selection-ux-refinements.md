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
