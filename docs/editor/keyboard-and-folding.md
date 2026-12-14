# Keyboard, indentation and folding

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Ordinary text navigation

Owner-approved UX 64 supersession (2026-12-14): Cmd/Ctrl-click replaces document selection just like a plain click; no independent block toggle or added native cursor. Ordinary editable text uses the native caret, rendered objects keep their ordinary atomic click, and Shift-click/drag/keyboard extension remain. Internal native ranges, reference editing, and table/collection interactions keep their separate contracts.

Owner-approved 2026-12-14: document line/block reordering is retired, including Alt/Option+Up/Down and the former semantic Mod+Shift+Up/Down mutation bindings. The shared default keymap uses CM6 line-boundary commands for Alt/Option+Up/Down instead. Preserve native navigation, selection and history, existing folds, embed collapse, table-cell/grid interaction, indentation and clipboard integrity; do not introduce a replacement reorder command. See the [binding contract](markdown-structure-and-integrity.md#61-logical-selection-and-structural-command-scope--owner-approved-amendment). Exact native delivery remains subject to final verification.

## Indentation and list structure

Owner-approved UX 49 (2026-12-14): root Mod-Alt-backslash automatic reindent is retired. Tab/Shift+Tab retain explicit structural admission; native Enter/Backspace, paste normalization, actual grammar-derived whitespace and numbering repair, and the bounded table-cell transport remain independent. See the binding structure contract §3.

The binding [Markdown structure and integrity contract](markdown-structure-and-integrity.md) is the current owner for whitespace, Tab/Shift+Tab, transition admission, gap reconciliation and final transaction validation. The four-space unit, growth ceiling and existing list renumbering are retained; older unrestricted per-line conversion rules are superseded. Its migration/status section distinguishes implemented source from approved target and open decisions.

The shared `markdownIndentation.ts` owns four-column tab stops; `markdownIndentContext.ts` computes explicit column-based proposals and `markdownIndentKeymap.ts` admits them through `markdownIndentAdmission.ts`; `orderedListTabNormalization.ts` owns membership-based renumbering. `listItemDescendantRange.ts` remains the structural descendant range helper, not a folding mechanism. Read the unified contract before changing any of these owners.

## Enter, Shift-Enter and Backspace

The current [markdownEnterKeymap.ts](../../apps/app/src/features/markdown/editor/codemirror/enter/markdownEnterKeymap.ts) registers a shared high-precedence Markdown command chain. Ordinary list continuation text defers to generic commands where applicable. Owner-approved 2026-12-03: Shift-Enter in editable document text now follows ordinary Enter (including list/task continuation, quote exit, fenced code and the generic newline fallback), and no longer inserts backslash hard breaks. During IME composition it makes no document edit and does not fall through to CodeMirror's default newline binding if the key reaches the keymap. The redundant document line-break shortcut guide row is retired. The later 14 December owner-approved [structure contract](markdown-structure-and-integrity.md) retires custom document hard-break continuation, deletion, concealment, spacing and pending state. Native Markdown parsing and literal source remain; existing text uses ordinary editing. Selected rendered embeds retain their existing protected no-op for Shift-Enter; table-cell navigation and visual breaks remain independent. The [Enter parity tests](../../apps/app/src/features/markdown/editor/codemirror/enter/markdownSoftLineBreak.test.ts) cover this contract; the retirement candidate requires execution before acceptance.

Backspace first handles literal same-line marker chains, bullet separator, and exact full-list-item selection, then the Markdown-aware marker deletion rule; generic CM6 deletion remains the fallback. A continuation line or a task's own checkbox/content can decline Markdown-aware deletion so the ordinary character/indentation command handles it. Do not restore the old custom task-wide Backspace. Preserve new-task unchecked state and ordered renumbering in the applicable Enter/selection paths. The exact matrix remains in the [List Item ODR](list-item-contract.md) and [continuation tests](../../apps/app/src/features/markdown/editor/codemirror/enter/markdownContinuationLines.fullStack.test.ts).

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

### 14 December 2026 — structural editing consolidation

The approved Tab admission, production normalisation-intent correction and explicit quote-dedent amendments are consolidated in the [Markdown structure and integrity contract](markdown-structure-and-integrity.md). Their implementation history remains in commits a7396c2, b5440ae and f9ebf2b and the structural boundary ledger. No runtime acceptance is implied.
