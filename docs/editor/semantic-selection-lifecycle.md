# Semantic selection lifecycle — editor-wide programme

## Objective and invariant

A block selection is an interaction intent attached to CodeMirror's native selection, not a parallel range store. Whole-block selections must survive non-editing controls and validated in-place mutations. Canonical logical source ownership, structural separators and fold safety remain the authority. Do not retain intent by guessing from a mapped range, suppress all blur indiscriminately, bypass filters, or create a second undo system.

## Lifecycle contract (Phase 1)

The central reducer in `semanticSelectionLifecycle.ts` distinguishes inactive, explicit entry, preservation, remapping, conservative reconciliation and exit. The existing setSemanticBlockMode effect remains the transport so history and existing producers keep their identity. Canonical validation is required for every active result. Effect-only updates and passive, identical nonempty range reassertions preserve intent. Explicit pointer/caret selection still exits; a blank block cannot be inferred from a zero-width native range. Unclaimed input/deletion is refused by the existing guard; legacy non-input mutations retain conservative invalidation until migrated. The reducer never grants permission to mutate source.

## Action inventory (source review, not runtime acceptance)

| Producer | Desired lifecycle | Current gap |
| --- | --- | --- |
| Table structural/model commands | Remap exact selected members, history | Existing owned mutation path; verify command variants |
| Image resize | Remap selected image, history | Existing owned mutation path; verify native paint and rejection |
| Image options (Fit/Fill/alignment) | Remap | Direct presentation dispatch in MarkdownEditor.tsx |
| PDF resize/alignment | Remap | Direct presentation dispatch |
| Fence language and asynchronous formatting | Remap | Direct dispatch, require exact live source/revision |
| Task completion | Remap selected owner or preserve disjoint selection | Untagged task marker mutation |
| Formatting/indentation | Explicit policy, reject unsafe replacement | Ordinary input guard; distinguish text from block operation |
| Note/embed conversion | Reconcile changed block identity | Direct source mutation |
| Remove media/fence | Reconcile surviving selected blocks | Legacy deletion policy; unify structural separators |
| Copy/download/open menus | Preserve while control owns interaction | Root blur currently exits unconditionally |
| Explicit edit source/cell/caret/Escape | Exit | Preserve existing ownership handoff |
| Outside click/page switch | Exit | Preserve safe exit; avoid accidental hidden caret |
| Folding/unfolding | Reconcile visible canonical members | Fold intersection can invalidate entire range |
| External Markdown sync/async assets | Reconcile using proven source identity | Legacy mutation or clipboard admission; avoid stale effects |
| Clipboard | Preserve existing paste/cut policy | Audit multi-range and async ownership |
| Undo/redo/session restore | Restore exact intent or exit safely | Multiple legacy restoration paths; history replay bypasses filters |
| Scroll, hover, selection paint, reference reveal | Preserve | Effect-only operations; audit selection/focus side effects |

## Phases

1. Central reducer and conservative admission policy — implemented in source; tests added, not executed.
2. Consolidate owned mutation admission — implemented in source; tests added, not executed. See Phase 2 checkpoint below.
3. Migrate image/PDF/note/fenced-code actions — 3A and 3B implemented in source; tests added, not executed.
4. Migrate task and other inline/formatting/indent operations — implemented with conservative same-kind policy; tests not executed.
5. Focus/overlay ownership — implemented in source; native focus/portal verification pending.
6. Fold and external-sync reconciliation — implemented for authoritative host sync and effects-only folding; tests not executed.
7. History — unified final-state inversion and source-proven replay implemented; conservative rebase policy; tests not executed.
8. Final source audit — first hardening checkpoint implemented; full regression/native checks deferred by owner instruction.

No tests/build/typecheck run during these checkpoints. The remaining phases are not implemented. Do not claim release readiness on source inspection alone.

## Phase 2 checkpoint

`ownedBlockTransaction.ts` is the shared producer entry for a validated in-place edit while semantic selection is active. Exact source snapshot, atomic or whole canonical scope, explicit selected-only or preserve-other-selection policy, optional model-specific round-trip expectation, isolated history and final filtered document/selection verification. A rejected command never falls back to a raw write. The existing validator checks every raw unit, separator role and canonical mapped selection. Owned intent is processed before clipboard/creation fallback. Table commands retain selected-only policy and model round-trip validation; image resize uses preserve-other-selection for an independently targeted canonical image, and restores preview dimensions on refusal if its document revision remains unchanged. Mixed/nested image occurrences while semantic selection is active are conservatively refused. Fenced code and text producers can now supply exact canonical snapshots; they are not migrated in this phase. Removal, block conversion, fold and external reconciliation require separate contracts; do not force them into same-kind in-place admission. No tests/build/typecheck run.

## Phase 3A checkpoint — in-place media and fence actions

Shared `commitInPlaceBlockEdit` and `commitMediaPresentation` adapters now serve image resize, PDF resize, image Fit/Fill and alignment, PDF alignment, and fenced-code language/body changes. Active semantic selection must pass owned admission; inactive commands retain existing untagged source behavior. Exact live widget/node provenance prevents stale menu writes; async formatting requires the same editor and immutable document revision. PDF resize restores rejected unchanged-revision widths and resumes fitting in a single cleanup path. Effect-only unchanged presentations do not create a document history entry. Focus transfers remain Phase 5, so menu preservation is not yet guaranteed end-to-end. Phase 3B still needs note-to-link conversion, media/fence removal, and surviving-member reconciliation; those change block identity or membership and must not be treated as same-kind edits. Tests added but not executed.

## Phase 3B checkpoint — targeted removal and conversion

`targetedBlockRemoval.ts` reuses the existing logical sequence planner for an exact canonical Image/Embed/FencedCode/Table menu target while semantic mode is active. Preserve all surviving selected units (including deliberate blank lines), rebuild contiguous runs, preserve direction where possible and choose the nearest surviving main member when the original head was deleted. When the last selected source disappears, leave semantic mode and use a safe text edge or neutral atom-only focus convention. Structural table separators are replanned; unchanged logical placements/source bytes and final selection/history are validated. Media and fence removal never fall back to legacy deletion after active-mode refusal. Nonsemantic menu cleanup retains the previous policy. Table removal also participates in active-mode targeted deletion. Note embed conversion uses the existing owned mutation validator with one explicit, narrowly checked Embed-to-WikiLink Paragraph transition; all other kind changes remain refused. Mixed/nested occurrences while active remain conservatively refused. Fold-protected edits and ambiguous parser partitions are refused. Overlay focus ownership and native visual checks remain pending. Tests/build/typecheck not executed.

## Phase 4 checkpoint — task and inline text commands

Owned mutation provenance now accepts a batch of distinct validated canonical targets, preserving all existing single-target callers and remapping selection once. Task toggles revalidate the exact marker and immutable revision, preserve selection on selected or independent root list owners (including nested tasks within a canonical ListItem), and request immediate save only after host admission. Semantic bold/italic/inline-code shortcuts operate independently on eligible single-line paragraph blocks, preserve whole-block selection, validate resulting syntax, and skip nonparagraph, mixed-media and unsupported multiline blocks. Ordinary native text formatting is unchanged. Semantic indentation uses the existing whitespace and list-normalization planners; admits only selected Paragraph/ListItem edits that preserve canonical kinds/membership, refuses reparenting or edits outside selection, and skips structural blanks/atomic blocks. This is intentionally conservative, not a new list nesting contract. Token navigation/edit-caret actions retain existing explicit navigation/exit semantics; focus/portal ownership remains Phase 5. Tests added, not executed. List reparenting and broader formatting support are not part of this same-kind admission contract.

## Phase 5 checkpoint — focus ownership

`overlayFocusScope.ts` registers a portal to its actual opt-in DOM scope at open time before menu autofocus, inherits the registered parent scope for nested overlays, and accepts a return-focus origin for coordinate-anchored menus. Unrelated overlays do not qualify. `semanticFocusOwnership.ts` owns semantic pointer/focus exit and parked control focus, including editor-owned portal surfaces/backdrops. It retains the same canonical selection during temporary focus transfer, restores root content focus without scroll when the last owned overlay closes and no newer focus owner exists, and exits on unrelated focus/outside click. Existing marquee/background and root gestures retain their own admission. Root table outside-click selection collapse no longer competes during semantic mode; explicit cell transfer exits even zero-width selected blanks, and root focus repair does not reinterpret a selected blank. Root blur autosave remains independent. External centred lightboxes/dialogs without an editor anchor or explicit return-focus scope remain genuine external ownership transfers. No tests/build/typecheck executed; mounted focus, nested menu, outside click and native WebKit focus/selection behaviour need verification.

## Phase 6 checkpoint — fold and external revision reconciliation

`semanticSelectionReconciliation.ts` recognizes only authoritative host body synchronization (the existing external-sync annotation moved to `externalMarkdownSync.ts`) and effects-only fold/unfold commands. It maps old members through the actual composed changes, checks exact canonical kind, byte equality, mapped endpoints, and fold visibility; reconstructs the surviving ranges without selecting inserted/newly visible units. Retains range direction and nearest surviving main member, or exits to a visible text edge when none remain. No extra history, source edits or scroll request. A fully hidden/atom-only result parks focus if there is no safe caret. Sync remains authoritative even when parse or identity is unavailable; no fallback to legacy creation recognition. Snapshot diff ambiguity from overlapping common prefix/suffix is recorded explicitly and touched members are dropped conservatively (no durable IDs or move inference). A selected blank requires unchanged boundary evidence. Read-only selectable roots use the same reconciliation before the mutation guard, and live mode reconfiguration retains the shared state field. Effects combining explicit caret placement with folding remain explicit exits; arbitrary async document writes still require their own producer admission. Existing clipboard asset and formatter revision checks remain separate. Fold-hidden blocks are not reselected automatically on unfold. No tests/build/typecheck executed; native focus and fold geometry, parser completeness and history rebasing remain verification gates.

## Phase 7 checkpoint — one semantic history owner

`semanticHistoryIntent.ts` owns the paired effect transport; existing producer assertions retain the same identity and shape. `semanticBlockHistory.ts` isolates every undoable document change involving canonical selection and records the actual final admitted before/after ranges with exact member kind, source bytes and coordinates. Native history inversion swaps the recorded sides on replay, not the later live caret. Replay validates all members and fold visibility and re-admits without a new history event, forced focus or scroll. Removed the bare boolean inversion and independent table creation address replay. The table's sticky semantic creation marker excludes grid fallback; canonical embed completion replay cannot independently arm the legacy object selection. Noncanonical object/grid ownership is otherwise unchanged. Nonempty history rebases discard semantic coordinates and proofs rather than guess both historical coordinate spaces; Phase 8C retains an ownership-only invalidation marker. Native document undo/redo remains available. Session cache continues carrying native opaque history for exact matching documents; active semantic ranges are cached as ordinary exit carets because page switching is a genuine selection exit. No independent history stack or persistent IDs. No tests/build/typecheck executed; native history grouping, rebasing, fold-protected replay and session restoration remain acceptance gates.

## Phase 8A — cross-owner source hardening

Source audit of the selection reducer, owned transaction and batch validators, targeted removals, folding/sync, menu focus, media resize, history inversion, table controller and structural partition. Fixed shared safe caret predicate to exclude folded/invalid positions, shared nearest safe edge for reconciliation and invalid history replay, disjoint main-range reveal, independent validated table structural edits while unrelated blocks remain selected, host sync bypass of editor-side ordered-list renumbering, passive nested editor portal scope, and cell selection host existence before ownership transfer. Table command policy deliberately broadened from selected-only to preserve-other-selection, with exact canonical target/source still required. No new source store or history stack. Remaining audit items: native history behavior after mapping dropped effects (especially collapsed/zero-width selections), editor update-listener ordering, media drag cancellation and revision rollback, full filter ordering against actual installed CM6, and integrated type/build/regression checks. No tests/build/typecheck executed; no release-readiness claim.

## Phase 8B — shared media resize lifetime

`mediaResizeGesture.ts` owns one active pointer gesture per document, matching pointer IDs, live widget/source revision admission, listener/capture/cursor cleanup, and final commit-or-rollback. Only a matching pointerup after movement can persist. Explicit design change: pointercancel, lost capture, Escape, window blur, supersession, widget reuse/destruction, read-only transition and document revision invalidation cancel rather than commit. Native-image and embed renderers install the same deduplicated lifetime plugin before their decoration owners. Widget reuse cancels before authoritative layout reapplication; PDF destruction resumes suppression without rendering a destroyed document. Pixel-width observer cancels on column-width change before applying persisted width. Image rollback restores dimensions/default-width flag; PDF additionally restores touched page/canvas inline styles synchronously before the existing settle-render. No changes to pointer delta/geometry, semantic paint CSS, serializer or selection mutation owner. Tests added/updated for interruption, pointer identity and stale writes; no tests/build/typecheck executed. Native WebKit pointer-capture and actual visual rollback remain verification gates.


## Phase 8C — history rebase ownership checkpoint

Source review of the semantic lifecycle, history inversion, mode extension ordering and table controller confirms that the previous nonempty effect mapping dropped the entire semantic history record. Retain only side-specific invalidation flags, never stale coordinates or source proofs. Inversion swaps the flags along with the sides; a replay targeting invalidated intent exits to the existing safe text-edge policy, and the table controller still recognises root ownership through the existing transition effect. Ordinary nonsemantic sides retain their native history selection. Added effect mapping and mounted rebase assertions; no regression, build or typecheck run. Remaining audit: batched update-listener precedence, final filter ordering against installed CM6 and native focus behaviour. This checkpoint does not complete Phase 8C.
