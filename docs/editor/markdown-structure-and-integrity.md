# Markdown structure and integrity — authoritative contract

**Decision:** owner-approved 2026-12-14. **Implementation status:** migration required; source-reviewed baseline `f9ebf2b0ec0fa91db236cc07a8e83fbf7a1f838f` on `testing/asset-embed-refinements`. No execution or acceptance implied.

This is the single current contract for document whitespace, indentation, dedentation, source ownership, structural transitions and separator integrity. It consolidates the owner's approved 10–14 December amendments and the approved unified review. It supersedes contradictory clauses in the [list-item ODR](list-item-contract.md), [editor decision log](../decisions/editor-decision-log.md), [keyboard guide](keyboard-and-folding.md) and [structural boundary ledger](structural-block-boundaries.md) **only in this scope**. The original records remain evidence and retain unrelated binding clauses. Do not resolve a conflict by selecting an older passing test. Change this contract first with owner approval when changing product behaviour; migrate source, all affected callers and acceptance coverage together. Open design questions in §10 are not approved new behaviour.

## 1. Non-negotiable invariants

1. Markdown is the sole durable document source. The active shared Markdown grammar is the authority for parsed syntax; the canonical physical source partition derives Clutter's logical editing units from it. A grammar paragraph can contain multiple independently editable physical prose lines. Neither UI grouping nor an extra state model establishes source ownership.
2. Preserve standard CommonMark/GFM and supported Clutter syntax. Standard indented code is retained, standard `>` is the only quote syntax, and existing imported hard breaks remain supported. No new syntax, parser fork, synthetic source, hidden character, whitespace provenance database, or competing selection/history/document owner.
3. Editing intent determines allowed transitions. Indentation is not a formatting command to turn a paragraph, quote, heading or list item into code. Direct source edits can intentionally change parsed kind. A valid dedent may expose previously literal syntax.
4. Preserve source bytes and ownership outside admitted changes, justified numbering and necessary structural gap reconciliation. A failed or unproven operation must not partly corrupt a block, hide an editable line, move the caret to an invalid place, or fall through to a contradictory handler.
5. A provisional parse is evidence, not final admission. Validate the **complete composed transaction** after structural repairs, numbering, media isolation and selection constraints. Check grammar, source ownership, unchanged bytes, reserved gap roles and permitted selection. Commit one ordinary root CodeMirror transaction/history operation (ADR-034); no mutation merely for a visual selection or rendering update. Preserve intentional history grouping, isolated commands, exact undo/redo and existing specialised owner interfaces. Persistence remains through existing document/session and Gate routes.
6. Do not treat every valid Markdown parse as a valid editing outcome. Protect unrelated members even if the parser could absorb them. No automatic repair of ambiguous raw source simply because an alternative interpretation looks plausible.

## 2. Whitespace classification

| Class | Source and editing contract |
| --- | --- |
| Leading horizontal whitespace | Editable indentation in the relevant admitted context. Preserve unedited bytes; never silently rewrite a whole document. |
| Inline whitespace | Preserve, including syntax separators and protected inline spans. |
| Trailing horizontal whitespace | Preserve by default, including two-space hard-break syntax and list/task marker separators. No global trim or save-time cleanup. |
| Physical newline | Part of canonical source. A physical prose line is not the same thing as a wrapped visual row or necessarily a separate parser paragraph. |
| Editable blank | Available for typing, navigation, selection and deletion. Preserve all such lines outside an explicit admitted edit; no automatic collapse. |
| Structural separator | Existing physical blank reserved by the canonical directional policy. Not an extra editable paragraph or caret destination. At most one per qualifying gap. |
| Terminal writing line | Distinct from a structural separator. Preserve existing atomic and editable terminal contracts; the sole writing destination must not be concealed. |
| Code whitespace | Literal content, except the explicitly requested indentation operation and parser-defined code marker/indentation syntax. |
| Soft wrap | Presentation only; never a source newline, structural gap, or additional indentation target. |

Blank roles are derived from the current parse and neighbour policy; they do not record who typed a blank or why. During a transaction use the **previous revision's roles** to protect previously editable blanks and identify removable reserved blanks. Do not retrospectively delete an editable blank because the new parse now makes it look structural. When there is no structural evidence of its origin, preserve it. In a qualifying gap, the deterministic policy owns one edge blank; any extra lines remain editable. When an explicit transition requires a newly reserved blank, preserve the prior editable blanks and add only what is needed. Never create unnecessary leading/trailing lines.

## 3. Indentation / dedentation

Automatic reindent (Mod-Alt-backslash) retains the native language-driven calculation, not a second four-space command. Its proposed whitespace must pass the same structural admission and final-source proof; it does not carry the explicit code-exposure or wide-marker permissions of Tab/Shift+Tab. Automatic rewrites involving a changed tab-bearing prefix remain conservatively refused; this is not permission for bulk conversion.

The canonical unit remains `INDENT_STEP_SPACES = 4` in `markdownIndentContext.ts`; CM6's derived indent unit uses the same authority. The Tab growth ceiling remains five levels (20 spaces); already deeper imported content does not shrink on Tab. Shift+Tab normally removes up to one step, with a zero floor and no growth ceiling. The approved wide ordered-parent exception below can skip invalid intermediate levels in either direction. Operate on deduplicated physical source lines, not wrapped rows; preserve selection direction and main range. **Mixed-whitespace amendment — owner-approved 2026-12-14:** measure leading indentation in four-column Markdown tab stops, not source offsets. Explicit Tab/Shift+Tab edits only the targeted prefix to literal spaces representing its current column ± four, subject to the 20-column growth ceiling and zero floor. At or above the ceiling Tab is a no-op, preserving literal bytes. Odd columns remain odd unless the floor/ceiling applies. Preserve untouched whitespace, inline/marker separators and unedited literal code. Undo restores original bytes. Native Backspace/empty Enter keep native column alignment with the same four-column facet. Display widgets and wrap geometry share tab stops; no automatic rewrite on opening, saving or pasting. The existing wide-marker skip stays limited to aligned pure-space prefixes.

| Permission | Tab | Shift+Tab |
| --- | --- | --- |
| Ordinary content | Require real destination and preserved identity | Allow valid dedent/reparenting or explicitly permitted type transition |
| List/task/emoji markers | Preserve list family/item/task identity and valid nesting | Preserve marker/task identity and valid membership |
| Code body | Allow literal indentation | Allow literal dedent; indented code may reveal valid ordinary Markdown |
| Editable blank | Allow local indentation | Allow local dedent |
| Structural separator | Not a target | Not a target |
| Fence delimiter / protected atom | Do not invalidate its role | Do not invalidate its role |
| Invalid/no-op | Consume command; no source, history or selection change | Same |

An allowed destination is proved by the actual active grammar and logical source ownership, not merely a nonblank line above. A root standalone paragraph or list item without an admissible parent cannot grow into indented code. An adjacent prose continuation can indent if it remains prose in the existing text flow; this is not a new parent-child paragraph syntax. A blank-separated paragraph can indent under a real list container only when it remains valid prose within that container. Preserve heading level/type, quote markers, actual task occurrence, standalone media identity, fence opening/closing roles, and protected inline joins. Use the active parser configuration (including supported emoji-list preference), not a divergent scratch grammar.

Valid selected lines may move while refused lines stay in place **only** if the final combined result preserves all affected ownership. Do not independently modify hidden separators, partially consume protected source, or allow a rejected first line to corrupt selected descendants. Existing semantic selection's narrower permitted text/list owners, folds, atomic media, read-only and IME constraints remain authoritative. Do not expand rendered atomic selection into raw text indentation. Table Tab/Shift+Tab remains cell navigation; table cell source transport retains its own bounded editing contract.

Ordered-list numbering is reconciled only for actual membership changes, through the existing renumbering owner in the same transaction; no additional numbering rule in the whitespace command. **Wide ordered-marker amendment — owner-approved 2026-12-14:** retain four-space steps and the 20-space growth ceiling, but never commit a transient loss of a genuine list marker. If the normal step loses list identity, an explicit Tab/Shift+Tab may skip to the first valid subsequent level when the active grammar proves a wide ordered-parent content-column gap. No valid level means no-op. Preserve marker/task identity, unaffected source and descendants, membership-based numbering and one atomic history step. No inferred recovery of marker-like prose, automatic reindent permission or mixed-tab rewrite. Existing imported literal code remains governed by the explicit code contract. This supersedes the old temporary intermediate-state compatibility and its historical tests.

## 4. Permitted block transitions

| Source kind | Required behaviour |
| --- | --- |
| Paragraph | Preserve prose when indenting; dedent without unrelated ownership loss. No manufactured code or hidden gap. |
| H1–H6, Setext H1/H2 | Preserve identity and marker roles on indentation or dedentation of a recognised heading. Protect paired physical source. |
| Bullet/ordered/emoji list, task | Admit valid hierarchy and membership changes, preserving kind/marker/checkbox/metadata and unaffected descendants. |
| Quote | Preserve quote identity on Tab; valid dedent may restore/join explicitly marked quote content or change nesting. An independent exit must retain its boundary. |
| Divider | Preserve recognised divider identity; do not convert a genuine Setext heading or infer a divider from ambiguous source. |
| Standalone note/image/PDF embed, including unresolved embed | Preserve source identity and isolation. Rendered objects retain atomic selection; explicit source mode is distinct. |
| Fenced code | Protect both delimiter roles and full code ownership; indent/dedent body content as literal text. |
| Indented code | Literal indentation; dedent may expose a valid paragraph, quote, heading, list or other already supported grammar construct without unrelated loss. |
| Table | Existing validated table/cell operations; document text indentation must not damage the table. |
| Other recognised or unsupported source | Do not assume safety from the absence of a named special case; preserve proven ownership or refuse the structural command. Direct source editing remains available. |

No universal automatic merge of adjacent nodes with matching names. A join needs intent, compatible source ownership, preservation of protected spans, and proof of the exact resulting canonical owner. In particular a dedented explicit quote next to an existing quote can join the same owner; unmarked lazy prose after an independent quote is not equivalent. Keep existing approved Backspace compatible quote/paragraph merge and terminal-writing-line behaviour; forward Delete and unsupported pairs remain protected. No new merge behaviour is authorised by this contract.

## 5. Source separator policy

The following is the contract for **independent** content units; source spelling, context and actual canonical ownership matter. The stronger applicable existing directional requirement wins (preceding after requirement takes priority). An internal boundary in a proven shared owner is not an independent gap.

| Boundary | Required reserved blank |
| --- | --- |
| Ordinary prose → ordinary prose / valid continuation | No |
| List item → independent flush-left paragraph | One trailing list-exit separator; none inside genuine list membership or between list siblings |
| Prose → independent standard quote | No requirement from the quote's leading side |
| Independent quote → independent content (including another independent quote) | One trailing separator |
| Explicit continuation of the same quote | None inside the owner |
| Independent content → table; table → independent content | One, not two |
| Paragraph, Embed or Image → independent indented code | One contextual leading separator |
| Independent heading/fence → indented code | None solely for code; other applicable requirements remain |
| Paragraph, Embed or Image → proven contiguous-dash horizontal rule | One contextual leading separator where needed to preserve rule instead of Setext heading |
| Other divider spellings | Existing grammar/pairwise policy; no speculative dash interpretation |
| Standalone media | Preserve existing media-isolation rules; not a universal extra blank before/after every embed |
| Interior of table, fenced/indented code, or protected join | No independent structural separator |
| Document start / end | No arbitrary separator; retain existing terminal writing rules. At EOF reserve a quote gap only if a distinct writing line remains. |

**List exit amendment — owner-approved 2026-12-14.** A flush-left independent paragraph ends the preceding list's ownership. Where a compact lazy list prefix would absorb later independent indented prose, prove a real Markdown split before the exit using the mounted grammar and existing structural gap planner; the independent prose remains separate physical units. Do not split genuine nested list/task structures, hard breaks or spanning inline syntax. A single required gap is reserved at the list edge; additional blanks remain editable. Existing ambiguous plain prose may be repaired through the explicit incoming normalization path, not raw sync, read-only projection or history replay. Unsafe or structurally ambiguous cases remain unchanged. Explicit nesting and dedent must reconcile the same gap in both directions, preserving existing editable blanks and exact history. Do not use selection-only reclassification.

Preserve extra editable lines, literal whitespace and originally separate content. Remove a separator only when proven reserved in the old revision and obsolete in the admitted resulting structure. If an explicit compatible join is proved after removing a reserved gap, validate the merged owner, its complete member ranges and bytes, and its outgoing boundary. If the old gap was editable, keep it even if a visually adjacent join could otherwise be obtained. If the gap stays necessary for either neighbour, retain or reposition only its proven reserved member as required by the shared policy.

## 6. One logical structural transaction

Use existing owners rather than create a new engine or blanket filter:

1. The initiating command supplies editing intent, target scope, raw source changes and desired selection. Existing explicit source edits, keyboard, paste and semantic commands retain their distinct intent.
2. Resolve previous canonical ownership and whitespace roles, including touched/affected neighbours and protected joins, against the exact source revision.
3. Derive allowed provisional transitions using the same active grammar. Validate all affected content, not just a per-line node name.
4. Reconcile only affected structural boundaries through the existing gap planner. Apply compatible media isolation and required renumbering using existing owners. No later stage may infer a contradictory code conversion for an admitted Tab, reinsert a gap inside a proven merged owner, or silently consume a protected editable line.
5. Validate the exact final composed document and selection against the intended result. If validation fails or the parse is unavailable, refuse the unsafe edit or a proven safe subset; never publish an invalid intermediate source. Preserve read-only, IME, fold, atomic selection and table constraints.
6. Dispatch one root transaction with normal history; render and commit the resulting source through existing interfaces. Undo/redo replay the accepted source, not a fresh speculative normalisation. Initial/clean external revision normalisation uses the already approved clean-revision guards and narrow incoming repair policies; raw external sync, read-only projection and history replay remain distinct.

This is one **logical** admission contract, not a mandate for one giant file or additional universal transaction filter. Inventory actual filter order and explicit insertion/selection producers before consolidating. Prefer extending the existing responsible owners and retiring duplicated decisions. Keep direct-source type conversion, intentional formatting and approved narrow import repair possible; do not impose Tab restrictions on arbitrary valid Markdown input.

## 7. Visual spacing is independent

`separatorScope.ts` owns the shared measured visual heights; existing values are retained: normal 12px, tight 6px, compact 8px, none 0px, divider 24px, heading entries H1–H6 40/36/28/20/20/20px (contextual precedence unchanged). List/quote grouping, list dedent, explicit hard breaks, protected multiline prose, code/table interiors, heading exits and divider context follow that owner. Ordinary physical prose lines still use ordinary spacing even when the parser groups them. A source-only separator is projected via the existing measured separator mechanism; it is not another editable line or an extra paragraph. Soft wrapping creates no source separator. Separate quote bars must not bridge; internal marked continuation retains existing join painting. No CSS margin on CM6-managed lines/blocks, no source edit for paint, and no duplicate spacing engine.

## 8. Ownership and migration map

| Existing owner | Required disposition |
| --- | --- |
| Shared grammar / `markdownLanguage.ts` | Retain; ensure provisional validation uses actual active configuration. |
| `structuralBlockPolicy.ts` / `sourceBlockPartition.ts` / source line facts | Retain one canonical capability/ownership/role authority; distinguish parsed ownership and physical logical units. |
| `markdownIndentContext.ts` / `markdownIndentKeymap.ts` | Reuse arithmetic and commands; converge both directions on structural admission and protect hidden lines. |
| `blockInsertionBoundaries.ts` | Evolve existing transition/exit planning to prove resulting ownership, including legitimate joins, without independent per-key gap rules. |
| `structuralGapReconciliation.ts` | Retain single directional gap decision and physical projection. |
| `tableExitLineAdmission.ts` / `structuralNormalization.ts` | Review actual order and overlapping decisions; align intent and final validation, retire redundant paths if demonstrated. No new filter assumed. |
| `orderedListTabNormalization.ts` and existing renumbering owners | Retain validated membership-based numbering; review interactions with final ownership. |
| Enter/Backspace/Delete, formatting, paste, move/duplicate, semantic selection, table/media producers, incoming source | Audit and migrate affected live consumers; preserve explicit scope and specialised transport. |
| `separatorScope.ts`, `blockSeparatorDecoration.ts`, caret/selection and read-only projection | Consume canonical facts, maintain independent measured presentation and safe landing. |

Source self-review at baseline identified the following gaps, not a new verified failure count: Tab validates a scratch state but the root transaction can later be altered; Shift+Tab bypasses the Tab admission pass; blank-line candidates are not explicitly filtered by structural role in the indentation command; its scratch parse uses a default language configuration; whitespace arithmetic counts characters; repeated full provisional parses can scale poorly; the quote join patch is specific to literal code dedent, not general proof of all joins; historical conversion tests and comments have conflicted with later decisions. Actual runtime verification of the recent patches is outstanding.

## 9. Acceptance matrix and sequence

Use real production entrypoints, assert exact Markdown and the complete resulting canonical partition, source roles, protected bytes, actual parsed kind, visual classes/spacers where relevant, caret/selection direction, history and reversal. Include negative assertions (no extra separator, no unexpected code, no unintended marker/number changes). Do not weaken existing tests to match a defect.

| Family | Mandatory interacting cases |
| --- | --- |
| Whitespace | Leading/trailing/extra blanks; one reserved separator vs multiple editable blanks; literal tabs and mixed indentation; trailing hard-break syntax; source-only and visible EOF lines. |
| Indentation | First/adjacent/blank-separated prose; valid list container; all block kinds; multi-range/reversed/partial selection; untouched siblings/descendants; repeated Tab/Shift+Tab; limits; disabled emoji preference; fence delimiters/body; rendered atom versus explicit source; hidden gaps. |
| Dedent / transitions | Existing code to prose/heading/list/quote; explicit quote above/below/both neighbours; quote to independent prose; required table/Setext-divider gaps; formerly reserved versus editable blanks; multi-unit and ambiguous transitions. |
| Combined operations | Enter/Backspace/Delete then indentation and reversal; direct typing/paste vs Tab; move/duplicate/delete/cut across structural gaps; formatting; list renumbering including wide markers; semantic and ordinary selection; reopen and admitted external source; undo/redo exact source. |
| Presentation | Existing heading/divider/group spacing; quote bar continuity vs separate quotes; inline-code spans remain inline; no extra editable hidden rows or accidental code decoration. |
| Guards | Read-only, IME, folded source, incomplete parse, atomic media, table-cell navigation/history, no-op/no history, large selections and parse budget. |

Start by preserving the exact current baseline and gathering the regression evidence. Staged implementation: (A) inventory actual consumers, proof paths and legacy tests, reproduce representative counterexamples through the real editor; (B) converge indentation/dedent admission and protected roles, resolve open decisions; (C) consolidate transition and final-transaction validation using existing owners; (D) migrate all affected callers and retire redundant decisions, review complete diff and cross-block matrix; (E) exact-candidate portable/native verification and manual approval. Use focused diagnostics where useful; do not start repeated full gates mid-development. Final gate under [AGENTS](../../AGENTS.md) and [rulebook](../engineering/implementation-workflow.md): clean committed candidate with handover ledger retired, `npm run verify:portable`, `npm run verify:native` on macOS, applicable advisories, existing manual workflow and real native interaction checks. Record SHA and results; no promotion without separate approval.

## 10. Open decisions and limits

- Mixed-whitespace amendment implemented as a candidate; verify imported tab geometry, exact source and history, native alignment, protected code and remaining column consumers. Automatic reindent of changed tab prefixes remains deferred.
- **Native clipboard amendment — owner-approved 2026-12-14:** ordinary external text/Markdown paste preserves source, including editable blank runs, task spacing, literal escapes, imported list indentation and code, apart from platform newline normalization and necessary admitted structural boundaries at the destination. Supersedes the previous default compaction, list reindent and escaped-task recovery policy. Retain positively admitted table/TSV recovery, exact internal copy, cell transport, assets and rich HTML conversion. A literal code owner must not be consumed by document text-table recovery; document TSV must not mistake an all-indented mixed-prefix payload for a grid. Generated HTML remains a separate conversion responsibility; its legacy compaction and independent-block preservation are the next reconciliation checkpoint. No claim that all HTML output is now source preserving.
- Final admission design and performance budget: compare existing coordinator/filter composition and producer-side validation; avoid N repeated full parses for N selected lines. Establish measured behaviour and fail-safe response. Do not add a new persistent document model.
- No universal multiline task or document Shift+Enter creation; deferred by owner. Existing hard-break compatibility and table-cell native line transport stay intact.
- No automatic deletion of a previously editable blank based on an assumed historical origin. No redesign of persistence, media menus, raster/capture settings, table engine or unrelated presentation.

This contract is the approved target, not proof that every clause already holds. Document each implementation checkpoint and unresolved counterexample in the temporary handover ledger; preserve lasting decisions here, not in new parallel rules.
