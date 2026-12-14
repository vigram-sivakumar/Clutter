# Keyboard, indentation and folding

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Indentation and list structure

The old [keyboard ODR v2](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/canonical-keyboard-odr-v2.md) adopted three spaces and list-only indentation during its investigation. The later [List Item ODR](list-item-contract.md) §22 and pinned [markdownIndentContext.ts](../../apps/app/src/features/markdown/editor/codemirror/indent/markdownIndentContext.ts) establish four spaces. The constant INDENT_STEP_SPACES and its derived INDENT_UNIT_STRING are the source of the editor indentation unit; createEditorView uses the derived string for CM6. CSS metrics are presentation, not the semantic indentation model.

[markdownIndentKeymap.ts](../../apps/app/src/features/markdown/editor/codemirror/indent/markdownIndentKeymap.ts) calculates edits per physical document line, deduplicated across selected ranges, irrespective of visual wrapping. Leading spaces/tabs are rewritten as literal spaces. Growth by Tab is capped at five levels (20 spaces); a line already beyond the cap does not shrink when Tab is pressed. Shift-Tab subtracts up to one unit with a zero floor, including lines imported beyond the growth limit. The keymap consumes the operation even if nothing changes.

**Current qualification of the old uniform-indentation rule (owner-approved 14 December 2026):** the existing grammar-backed safety pass is extended as `admitStructuralIndentation`. It reparses proposed Tab edits together and removes unsafe edits, retaining the original first-item and wide-marker list policies. Non-list content must preserve its actual nested parser identity; paragraphs require an earlier text flow or already-open container. Fence delimiter roles are protected. Existing code and blank-line indentation remain available; Shift-Tab and the standard Markdown grammar are unchanged. The earlier no-tree-lookup rule describes whitespace arithmetic only, not the full command.

Ordered-list normalisation examines the provisional tree after the admitted whitespace edits and plans digit rewrites when membership changes. Whitespace and numbering are dispatched together, with one selection mapping and undo step. This is not a second persisted nesting model. [listItemDescendantRange.ts](../../apps/app/src/features/markdown/editor/codemirror/list/listItemDescendantRange.ts) owns the structural descendant boundary shared by editing/renumbering; it survived fold retirement and must not be deleted as obsolete folding code.

## Enter, Shift-Enter and Backspace

The current [markdownEnterKeymap.ts](../../apps/app/src/features/markdown/editor/codemirror/enter/markdownEnterKeymap.ts) registers a shared high-precedence Markdown command chain. Ordinary list continuation text defers to generic commands where applicable; explicit hard-break continuations have narrower handling. Owner-approved 2026-12-03: Shift-Enter in editable document text now follows ordinary Enter (including list/task continuation, quote exit, fenced code and the generic newline fallback), and no longer inserts backslash hard breaks. During IME composition it makes no document edit and does not fall through to CodeMirror's default newline binding if the key reaches the keymap. The redundant document line-break shortcut guide row is retired. Existing backslash and two-space Markdown hard breaks retain their rendering, source, spacing and editing contracts, including explicit source edits and imported content. Selected rendered embeds retain their existing protected no-op for Shift-Enter; table-cell navigation and visual breaks remain independent. This is confirmed by the pinned [markdownSoftLineBreak.test.ts](../../apps/app/src/features/markdown/editor/codemirror/enter/markdownSoftLineBreak.test.ts), not a proposal to change the product.

Backspace first handles a hard-break boundary, literal same-line marker chains, bullet separator, and exact full-list-item selection, then the Markdown-aware marker deletion rule; generic CM6 deletion remains the fallback. A continuation line or a task's own checkbox/content can decline Markdown-aware deletion so the ordinary character/indentation command handles it. Do not restore the old custom task-wide Backspace. Preserve new-task unchecked state and ordered renumbering in the applicable Enter/selection paths. The exact matrix remains in the [List Item ODR](list-item-contract.md) and [continuation tests](../../apps/app/src/features/markdown/editor/codemirror/enter/markdownContinuationLines.fullStack.test.ts).

[editorDefaultKeymap.ts](../../apps/app/src/features/markdown/editor/codemirror/editorDefaultKeymap.ts) removes Mod-[ and Mod-] from the CM6 default keymap, because application Go back/forward own them. A no-op handler would still intercept the event. Table cells have separate intentional navigation and visual line-break handling; see [tables](tables.md).

## Application-level navigation boundary

The owner-approved [keyboard interaction contract](../design-system/keyboard-interaction.md#current-implementation-and-adoption-contract) establishes one sequential application-level stop for the actual document root, not its blocks or widgets. F6/Shift+F6 transfers focus between layout regions without modifying selection or Markdown. Preserve CodeMirror indentation, table-specific keys, Tab-focus mode and existing atomic block behaviour. The shared contract owns the application navigation policy; this editor guide retains the editing-specific contracts below.

## Rendered embed keyboard contract

The [permanent embed atomicity invariant](../decisions/embed-block-boundaries.md#permanent-embed-atomicity-invariant) is binding: a rendered standalone embed is an atomic object, not a text caret destination. The canonical decision specifies directional boundary deletion, empty-line removal with object selection, explicit source editing, navigation and required regression coverage. Preserve these rules alongside ordinary text/list/table keyboard contracts; a change to whitespace handling must not silently weaken object selection.

## Fold ownership

The owner-approved 28 November UX replaces the earlier list/paragraph fold design. [foldSemantics.ts](../../apps/app/src/features/markdown/editor/codemirror/fold/foldSemantics.ts) is the positive allowlist for document folds: heading opening lines (ATX H1–H6, Setext H1/H2) and fenced-code opening lines. CM6 owns the fold state and effects. Generic paragraph, list, task, quote and table folds are not exposed. Saved folds are restored only if their exact range matches a currently eligible fold; malformed, stale and retired ranges must not hide content. Whole note-embed collapse is a separate widget mechanism, not a document fold; no inner embed fold controls.

See [ADR-033](../adr/033-fold-state-persistence.md) and [list/fold acceptance ledger](../archive/legacy/list-soft-break-progress.md). [Fold keymap](../../apps/app/src/features/markdown/editor/codemirror/fold/foldSemanticsKeymap.test.ts), [indentation](../../apps/app/src/features/markdown/editor/codemirror/indent/markdownIndentKeymap.test.ts), and continuation tests cover important boundaries; full editor/native acceptance is governed by [rulebook §7](../engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents).

## Reconciliation still required

The old keyboard ODRs, List Item ODR and editor decision log contain finer caret/selection/marker/quote rules and historical alternatives. Their complete clause-level migration and every key/test matrix are not covered by this draft. Preserve later source-confirmed guards, distinguish evidence from approval, and do not infer correctness solely from code. No new runtime tests were executed.

## Historical keyboard investigations

The [Backspace indentation investigation](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/backspace-indentation-investigation.md) is evidence only: it observed literal source whitespace, historical permanent concealment and CM6 generic two-space indentation fallback using the full extension stack. Its old per-width results do not override the later four-space List Item ODR or current parser-backed keymap. The investigation distinguished executed observations from source inference and third-party documentation; VS Code precise keystrokes and Obsidian were not verified. The [legacy keyboard recovery](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/legacy-editor-keyboard-behavior-recovery.md) describes an archived node-tree outliner, not a Markdown source editor. Its graph reparenting, selection, history and trailing-node rules are not current contracts. Retain the original matrices and evidence classes; do not import old architecture or infer present acceptance.

## Historical keyboard ODRs and invariant matrix

The [v1 proposal](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/canonical-keyboard-odr-v1.md) was expressly superseded by [v2](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/canonical-keyboard-odr-v2.md). V2's adopted three-space list-only rule was subsequently amended by the List Item ODR; the four-space, physical-line command and parser-backed admission/renumbering rules above govern current indentation. Do not revive the historical implementation freeze or assume a uniform arithmetic step always yields valid list nesting. The original [frozen baseline matrix](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/keyboard-odr-test-matrix.md) preserves ENTER-E1 (same-level continuation at content end), E2 (split into a same-level sibling) and E3 (empty-item exit/progressive dedent), marker/content Backspace boundaries, chained indentation-to-Backspace-to-Enter cases and right-hand construct lookahead. Apply these within the later explicit list/quote/table/continuation contracts; do not treat an early universal statement as overriding later approved exceptions. Keep the original operation, caret-position, indentation-amount, construct-family and structural-context taxonomy and required assertions in the immutable matrix and v2 §2/§8. A chained sequence must consume the previous result, not independent fixtures. Historical observations about generic CM6 deletion, three-space amounts, intra-marker corruption and unresolved renumbering are not current acceptance evidence. The relocated List Item contract and editor decision log remain binding according to their amendments; no new test result or product decision is inferred.

## Caret ODR decision disposition

The [original caret ODR](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/keyboard-caret-behavior-odr-v1.md) §16 records nine resolved product decisions, distinct from the investigation. Preserve these with their later amendments:

1. No extra engagement gesture or boundary-discoverability intervention.
2. No custom semantic-token arrow-hop model for WikiLink/Tag/Date; retain native CM6 commands subject to current construct-specific atomic/widget boundaries.
3. Bare URL text remains visible; distinguish later accepted link styling and delimited-autolink handling from concealment.
4. False widening of WikiLink engagement inside a link label was deferred in this investigation; apply the later structural visibility and flush-ancestor contract, not a combination-specific repair.
5. Ordinary Enter in inline formatting does not require a special Highlight/WikiLink combination rule. The recorded retest after the WikiLink fix is historical evidence.
6. The original native Tab/Shift-Tab decision was amended by the later explicit List Item ODR and current shared indentation keymap above.
7. Forward Delete at WikiLink boundaries requires no additional bespoke key handler under this decision; preserve later accepted native/atomic ownership.
8. Backspace at WikiLink boundaries likewise remains native subject to later explicit boundary contracts.
9. Adjacent deletion landing at node.to and engaging the link was an observation, not an instruction to fix it.

The original three open product questions (case matching, folder targets, empty local alias) are separately routed in the ODR register and semantic-token contract. Preserve the six original verification gaps in §17: actual drag across a widget; exact Enter result for each inline construct; real IME; nested Tag/Date widening; precise horizontal-rule boundary geometry; and actual WikiLink non-character-key deletion/navigation. These are dated gaps, not assertions that current code is defective or that subsequent tests never closed them. The original synthetic-key limitation precludes claiming native execution from source inspection. Consult subsequent accepted evidence before closure; do not invent a new implementation task or mark native verification passed by relocation.

## List Item ODR section disposition — review checkpoint

The [original List Item ODR](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/list-item-architecture-odr.md) remains binding according to later amendments; the full decision record is now preserved at [List Item contract](list-item-contract.md), with later amendments explicitly taking precedence. The following routes cover all original top-level numbered sections and the trailing gaps, not a claim that every nested clause has been migrated.

| Original section | Candidate owner / disposition |
| --- | --- |
| 0 | Current extension wiring; historical enabled/commit claims need current source verification. |
| 1 | Parser/source ownership; actual ListItem/ListMark ranges, same-line collapse versus physical nesting. Earlier indented-code removal is superseded. |
| 2–5 | DOM geometry and list marker representation, caret association, selection gap; preserve exact accepted limitations and rejected alternatives. |
| 6–8 | Keyboard contract; Enter, same-line-first marker policy, marker/content and empty-item deletion, ordered versus bullet distinctions. |
| 9–11 | Shared per-line indentation, keyboard and chained operation matrices; later amendments in §§18–22 and current admission guards govern. |
| 12–13 | Shared versus kind-specific rules; ordered-marker representation, numbering and continuation. Earlier task status is historical. |
| 14 | Parser nesting and numbering investigation; original recommendations not automatic authority. |
| 15 | Enter renumber guard for digit-width growth and shrink; preserve structural protection and selective refusal. |
| 16–17 | Membership-based normalization and structural hazard investigations; later source-confirmed admission guards qualify historical gaps. |
| 18 | Logical-level approach explicitly reverted in §18.16; no revival by migration. |
| 19–20 | Ordered empty-item and full-item selection deletion renumbering; preserve original exact boundaries and tests. |
| 21 | Ordered Tab/Shift-Tab numbering normalization implemented after earlier pending entries. |
| 22 | Four-space canonical indentation source; later growth ceiling and safety guard in current keyboard owner. |
| Open questions / tracked gaps | Preserve original dated limitations and amendments; compare subsequent implementation/evidence before marking closed. |

This section is a routing register, not a replacement for the original matrices. No new implementation or acceptance is inferred.

### 14 December 2026 — structural Tab admission (owner-approved)

Supersedes the remaining uniform Tab conversion expectation from the 3 November indented-code decision, not standard Markdown parsing. A paragraph must have a preceding text flow or parsed container to indent into. Standalone heading, quote, divider, media and table source must not lose identity; fence delimiter roles remain intact, code content and editable blanks remain indentable. Valid nesting is allowed, including headings/quotes inside list items. Preserve list-specific wide-marker intermediate steps, source-local edits, four-space unit, ceiling, ordered renumbering, single history and Shift-Tab (including intentional dedent out of code). Refused edits are consumed without a transaction; reparse after refusing an invalid edit so safe selected lines can still move. Direct typing/paste/import and native generic indentation outside this Tab command retain standard parser semantics. Existing semantic selection and table-cell owners retain their restrictions. Source review only; native and portable verification pending.

**Production pipeline correction, 14 December 2026:** the shared structural type-transition planner consumes existing `input.indent` intent through root admission and disables only speculative indented-code conversion for that event. This keeps adjacent prose indentation as two physical lines without a new separator or code styling. Direct source conversion, dedent, actual type transitions and existing structural gap rules remain intact. Full-editor tests cover the reported inline-code-token prose, repeated Tab/Shift-Tab, caret, history, parser and rendering. Native verification pending.

**Explicit quote dedent:** root type-transition reconciliation distinguishes a proven joined quote from an independent quote exit. It must not insert an internal separator; it can release only previously structural blanks when the same grammar proves a merged owner. Preserve editable blanks and source-edit conversion. See [structural boundaries](structural-block-boundaries.md).
