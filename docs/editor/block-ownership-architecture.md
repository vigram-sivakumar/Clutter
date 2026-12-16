# Document block ownership — architecture ledger

**Owner-approved 2026-12-16 — ordered numbering migration:** [Structure §3](markdown-structure-and-integrity.md#3-indentation--dedentation) supersedes literal-start, membership-only and tail-shift arithmetic. The existing root numbering owner and its explicit bounded planners must share the same final-parsed-group 1..N rule, without a new parser, durable model, history or selection owner. Retain actual occurrence placement, ancestor and final ownership proofs; numbering of a retained sibling must not expand a pasted selection. The coordinated runtime migration has been source-reviewed on the testing branch; verification and acceptance remain pending.

**Historical checkpoint note — 2026-12-15T19:27:05+05:30:** prior custom emoji-list ownership requirements are superseded by [the retirement decision](markdown-structure-and-integrity.md). Native list ownership remains binding.

**Owner-approved amendment (2026-12-14):** [structure contract §6.1](markdown-structure-and-integrity.md#61-logical-selection-and-structural-command-scope--owner-approved-amendment) retires Cmd/Ctrl-click independent block toggles and native pointer-added cursor gestures. Historical descriptions of that input route are superseded; preserve internal source-proven range projection and replay, not an alternative multi-selection UI.

**Supersession (owner-approved 2026-12-14):** the [binding structure contract §6.1](markdown-structure-and-integrity.md#61-logical-selection-and-structural-command-scope--owner-approved-amendment) retires document line/block reordering. Any movement-specific work, examples or obligations below are historical evidence only. Preserve unrelated caret navigation, source/gap normalisation, fold protection, occurrence identity, deletion/duplication, clipboard and table-axis reordering.

**Later decision (2026-12-14):** This record preserves historical source and acceptance evidence. The [current Markdown structure and integrity contract](markdown-structure-and-integrity.md) supersedes its document hard-break compatibility, concealment, pending state, special spacing and editing rules; native parsing, literal source and independent table-cell transport remain. Do not revive the retired files or historical regression expectations.

2026-12-09. Baseline 42cd89f5f1a63e43c8c75b9c82a9e564b4147136, branch testing/clipboard-architecture.
Step 1: source audit complete. Step 2: proposed contract documented. No implementation yet.

## Evidence and scope

Local screenshots show an ordered item absorbing unindented prose and multiple ordinary text lines sharing a single rounded block selection. Exact Markdown from screenshots is unavailable; no runtime reproduction was performed. The source explains the symptoms.

- semanticBlockRanges.ts:32–145 expands parser nodes to physical lines. Paragraphs are retained as one unit except standalone media; ListItem computes indentation only for detached media and retains the entire node if no media is found (line 86). semanticBlockRanges.test.ts:23 explicitly expects parser-paragraph grouping.
- blockSeparatorDecoration.ts builds measured widgets at physical-line boundaries. blockSeparatorDecoration.test.ts:49 explicitly expects 12px even within a parser paragraph.
- separatorScope.ts:429 implements its own structural/visual grouping, hard breaks, headings, rules and atomic scopes. semanticBlockPaint.ts paints the canonical selected range; it is not the cause.
- listLineOwnership.ts requires indentation reaching the marker content column. listItemDescendantRange.ts uses indentation deeper than the marker and stops on first dedent; semanticBlockRanges scans to the last owned line. These are different contracts.
- pasteContext.ts uses syntax ancestry, including lazy ListItem continuations; its quote mapping names Blockquote but not ClutterQuote. This is an adjacent audit finding, not a confirmed runtime failure.
- hardBreakMarkerDecoration.ts distinguishes parsed HardBreak from caret-dependent pending Shift+Enter. A source ownership cache must not depend on transient caret state.

## Native platform

Lockfile: @codemirror/state 6.7.1; view 6.43.9; commands 6.11.0; language 6.12.4; @lezer/markdown 1.7.2. See https://codemirror.net/docs/ref/ and https://codemirror.net/docs/guide/ ; CommonMark https://spec.commonmark.org/current/.
CM6 owns Text, lineAt/line, EditorSelection, ChangeSet, transaction filters, effects, history, syntax-tree integration, geometry and native clipboard. selectLine and selectParentSyntax are insufficient individually; atomicRanges is cursor/deletion policy, not a complete block model. Native line movement is not structural movement. Lezer's lazy continuation and paragraph grouping are valid Markdown. No new parser, document model, persistent block IDs, DOM-derived ownership or separate history.

## Consumer inventory and migration impact

All paths relative to apps/app/src/features/markdown/editor/codemirror. Direct selected-file source inspection and preceding baseline reads, not a compiled/transitive whole-repository proof.

| Consumer | Current authority | Migration |
| --- | --- | --- |
| semanticBlockSelection/semanticBlockRanges.ts | Parser units, standalone-media exceptions, completeness/cache | Evolve existing canonical resolver; no parallel implementation. |
| semanticBlockSelection/semanticBlockMode.ts | Native selection + intent, fold admission, navigation, safe exit | Retain; validate revised ranges. |
| semanticBlockSelection/semanticBlockSelection.ts | Pointer promotion, keyboard, transaction filters | Retain native text paths; preserve ordering and admission. |
| semanticBlockSelection/semanticBlockOperations.ts | Range-based delete/duplicate/move, before/after identity | Revalidate all operations and unchanged neighbours. |
| semanticBlockSelection/semanticPasteSelection.ts | Complete inserted ranges from final changes | Reuse resolver; do not select old prose or partial blocks. |
| semanticBlockSelection/semanticBlockHistory.ts | Native history inverted effects and replay | Keep history and exact selection checks. |
| semanticBlockSelection/semanticBlockPaint.ts | Native measured geometry, canonical units | No new painting logic. |
| semanticBlockSelection/semanticBlockMouseSelection.ts | Canonical ranges + hit geometry | Preserve pointer/marquee and wrap semantics. |
| highlight/blockSeparatorDecoration.ts | Measured physical-line and inline-media widgets | Keep geometry; shared boundary facts only. |
| highlight/separatorScope.ts | Hard-break, grouping, heading and rule precedence | Keep visual heights; spacing does not define selection. |
| highlight/blockSpacingParticipants.ts | Actual standalone vs same-line media presentation | Never widen mixed inline source. |
| highlight/hardBreakMarkerDecoration.ts | Parsed hard breaks and caret-dependent pending break | Separate stable facts from pending presentation. |
| list/listLineOwnership.ts | Marker content-column threshold | Reuse evidence; reconcile descendant threshold. |
| list/listItemDescendantRange.ts | Deeper indentation scan with parsed upper bound | Reconcile first-dedent and blank bridging. |
| indent/markdownIndentContext.ts | Physical indentation context, column helpers | Reuse; include tabs and marker widths. |
| enter/markdownEnterKeymap.ts | Enter, Shift+Enter, list descendants, deletion | Preserve contextual editing; inspect affected calls. |
| list/orderedListStructuralNormalization.ts | Renumbering filter | Retain marker identity exception and normalization. |
| paste/pasteContext.ts | Raw parser ancestry | Reconcile true context, both quote forms and boundary bias. |
| paste/externalPaste.ts, clipboardMarkdown.ts | Native clipboard filters and normalization | Keep representation separate; same typed/pasted source gives same ownership. |
| paste/rootPasteTransaction.ts | Filtered insertion, semantic replacement and separators | Preserve unchanged-neighbour checks and Markdown-valid separators. |
| table-engine/tableCreatePaste.ts, tableSelectionHistory.ts | Table creation and separate grid intent | Whole root table vs cell/range ownership unchanged. |
| table/tableRootSelectionSnap.ts | Final table endpoint filter | Preserve ordering. |
| embed/embedBlockBoundaries.ts | Standalone classification and insertion normalization | Reuse predicate; preserve mixed inline/nested media. |
| blockRangeSelection.ts | Widget range tint and concealed source queries | Presentation bridge only. |
| caretNavigation.ts | Native caret skipping widgets/folds | Distinct from semantic block navigation. |
| tripleClickLineSelection.ts | Native physical-line text selection | Keep distinct from semantic selection. |
| fold/foldSemantics.ts | Native fold eligibility for headings/code | Fold range not a block boundary. |
| fold/foldAwareMoveLineKeymap.ts | Text movement preserving folds and embed collapse | Preserve separate text command and state remapping. |
| editorBottomClick.ts | Safe caret and trailing empty line | Preserve; no new empty lines from selection. |
| buildEditorExtensions.ts | Extension mounting and ordering | Structural normalization before semantic admission, final table snap afterwards. |

Adjacent tree inventory requiring targeted inspection during migration: quote line/marker decorations, list line decoration, markdownIndentKeymap, emptyLeadingLineDeletion, tableBoundaryNavigation, foldAwareArrowKeymap, task editing, format shortcuts, passive/readonly/nested editor paths, and reference/reveal consumers. Do not mechanically migrate every syntax-tree reader: syntax parsing, caret navigation, fold visibility, semantic ownership and visual spacing are distinct responsibilities.

## Step 2 — proposed ownership contract

One derived source partition, evolving semanticBlockRanges rather than adding competing state. Read immutable CM6 Text and published Lezer syntax; return ordered, nonoverlapping source ranges and shared boundary facts. Ownership is stable for a given source and complete grammar; fold protection and current selection are downstream admission checks. No DOM/layout measurement in ownership. Cache against source and syntax tree, not focus. Unknown/incomplete parse must fail closed for destructive operations.

| Source case | Proposed unit |
| --- | --- |
| Ordinary physical text line | One block; consecutive lines separate even when Lezer has one Paragraph. |
| Soft visual wrap | Same physical line, same unit. |
| Parsed hard break (backslash or two spaces) | Join the continued physical lines in same paragraph. |
| Pending Shift+Enter empty line | Keep current caret-dependent marker and spacing; do not make stable ownership caret-dependent. |
| Empty/whitespace-only source line | Separator/editable space, not a destructive block by default; preserve existing blank-line caret semantics. |
| List marker and genuine indented descendants | One top-level item unit, including nested structure and owned internal gaps. |
| Lazy unindented prose after list | Separate ordinary units; no inherited list paste context. |
| Quote | Preserve current genuine quote grouping; detached prose is not automatically owned. |
| Table, fenced/indented code | Whole atomic structure; do not split internal lines. |
| Heading including Setext underline | Whole parsed heading; fold extent is separate. |
| Horizontal rule, link reference, HTML block | Preserve recognized whole source units; ambiguous structure fails closed. |
| Standalone embed/image | Existing exact atomic ownership; mixed inline media remains within owning text. |
| Inline syntax crossing proposed boundary | Conservatively retain joined source where splitting would cut a parsed inline construct; never create unbalanced formatting. |
| Unsupported/partial tree or protected fold | No unsafe widening or mutation. |

The source partition must cover every non-whitespace byte exactly once. Ordinary separators remain source and existing operations must preserve their intended ownership, especially adjacent edits and Markdown interoperability. Do not infer grouping from 6px/12px/0px spacing: presentation may have internal spacing. Do not insert extra newlines merely to make the selection look right. Keep parsed syntax intact. Existing list continuation indentation thresholds differ; choose a canonical contract after comparing real marker, tab, nested, quote and lazy-continuation fixtures. Cross-line emphasis/link/code and hard-break semantics take priority over arbitrary line splitting. Quote grouping and whitespace-only units are conservative defaults, not explicitly approved new UX changes.

### Examples and required fixtures

- Three ordinary consecutive lines => three units; long wrapped line => one.
- First line + explicit hard break + second line => one; following ordinary line => another.
- Ordered marker + two unindented lines => item plus two prose units.
- Parent with nested item and properly indented continuation => parent unit; following detached text => independent unit.
- Multi-digit markers, task markers, emoji lists, tabs, mixed quote syntax, blank bridges, list dedents.
- Multiple tables, mixed text, fenced code, standalone media, malformed syntax, inline formatting across lines.
- Selection direction, disjoint ranges, drag/marquee, select-all, Escape, Enter, cut/copy/paste, duplicate, move, delete, undo/redo after deselection, fold/collapse preservation, passive preview and nested cell parity.
- Pasting into middle of existing prose remains native text; complete new units and semantic replacements selected; partial parse and fold guards remain.
- Validate exact source, canonical ownership, accepted transaction, neighbour identity and visual paint separately.

## Migration sequence

1. Source audit — complete.
2. Proposed contract — documented here; no production change.
3. Consolidate stable boundary facts and evolve canonical resolver, with focused fixtures. Keep old consumers until their migration; no new parallel production owner.
4. Migrate semantic operations, selection, clipboard context and relevant editing consumers; verify transaction ordering and all source-preservation contracts.
5. Reconcile spacing/rendering by consuming shared facts, preserving existing visual tokens and native measured geometry; keep pending caret UI separate.
6. Remove superseded predicates/adapters only after callers migrate; add ownership guards and document remaining intentional specialised owners.
7. User local typecheck, regression and manual acceptance. No regression run by assistant, no main merge.

Known constraints: source-only audit, no local runtime measurements; exact screenshot source unavailable; adjacent consumers need targeted review. Do not claim implementation or exhaustive coverage. No production code altered by this checkpoint.


## Step 3A — canonical physical-line partition (2026-12-09)

Evolve semanticBlockRanges in place. sourceLineBoundaries is a source-only boundary-fact helper (not a second partition or selection owner): traverses parsed text/task containers, records parsed hard breaks and protects any multiline child construct; standalone media keep their exact physical line. The resolver emits one unit per ordinary physical line, joins explicit hard breaks and protected cross-line syntax, leaves blanks outside units, and retains whole atomic and quote/heading units. For ListItem reuse listLineOwnership through lastOwnedListLine and split detached trailing prose even with no media, extending the owned prefix when parsed syntax spans its boundary. Historical rule: if detached text is followed by genuine owned descendants, conservatively retain that ambiguous prefix; the 2026-12-15 retirement below supersedes the later-prose-only extension. Existing tab/marker content-column policy unchanged. Existing cache, coverage/fold checks and native selection unchanged. Added fixtures for reported ordinary/list cases, wrapping, hard breaks, spanning inline syntax, nested lists, quote/heading/code. Prior paragraph-grouping fixture updated deliberately.

Checkpoint only: list editing's separate descendant threshold, spacing hard-break/group rules, paste-context ancestry, pending-break presentation and downstream operation/normalizer invariants still require reconciliation in Step 3B/4/5. In particular source boundary changes are visible immediately to existing semantic consumers; do not claim all operations or clipboard admission verified. No runtime, typecheck, regression, CSS, grammar or main merge. Source-only changes and tests written, not run.


## Step 3B — shared list endpoints and parsed hard-break evidence (2026-12-09)

The canonical resolver and list-descendant editing adapter now consume ownedListEndLine from sourceLineBoundaries. Retire the independent descendant indentation/dedent scan; use parsed marker content-column threshold, parsed upper bound, blank bridging and protected spanning syntax. Native CM6 countColumn handles tabs at Markdown's four-column stops. Historical rule: for ambiguous lazy text before a later genuinely owned descendant, retain the full prefix (same conservative Step 3A selection policy); the 2026-12-15 retirement below supersedes the later-prose-only extension. Need downstream Enter/delete/indent admission review before declaring behaviour verified. Both list consumers retain marker-line checks; quote-prefixed indentation remains a specialised unresolved case. Add parity fixtures for partial indentation, wide marker, tab, protected inline construct and ambiguous prefix.

Extract parsedHardBreak as stable syntax evidence used by source boundary traversal, backslash presentation and spacing. Pending Shift+Enter still belongs to caret-dependent presentation; cache/ownership does not read it. Preserve existing spacing same-paragraph constraint and token values, defer full grouping/spacing reconciliation to Step 5. No new state field or parser. Tests written not executed. Step 3 source consolidation checkpoint complete for ordinary and list units; quote grouping and other consumer migrations remain intentionally pending. No compile/regression/native testing or main merge.


## Step 4A — paste admission and block-operation reconciliation (2026-12-09)

Paste context now consults the protected list endpoint rather than blindly inheriting parser ListItem ancestry; both quote grammars use the shared quote predicate. At a nonempty physical line start, resolve towards that line, not the previous source edge. Table creation's raw root-node veto previously contradicted this context. A semantic-enabled root can now admit a validated whole-block replacement or a caret/range inside one canonical Paragraph even when Lezer's top-level list node spans it. Isolated table-engine callers retain the old grammar-only guard. Final full-document table validation and semantic replacement neighbour protection remain in place. Add context and table-planning fixtures. Semantic movement now validates that the final native selection covers exactly the intended moved units, not merely some valid semantic range. Neighbour validation indexes source starts once instead of repeatedly scanning all units. Existing duplicate/delete source-separator policy intentionally unchanged; test compact prose and detached-list edits, and paste history replay of compact lines. No new command, parser or selection state. No compilation, regression or live execution.

Remaining Step 4B: inspect downstream Enter/Backspace/indent behaviour and history edge cases, including normalizer-induced range changes, fold/collapse preservation and ambiguous nested prefixes; verify list marker/quote context at all targets. Existing native caret and Tab semantics are not changed in this checkpoint. Do not infer that all operations are verified from authored fixtures. Step 5 visual grouping remains pending. No main merge.


## Step 4B — shared semantic history and editing command admission (2026-12-09)

Rename paste-specific selection history effect to semanticSelectionTransition and use it for duplicate, move, delete/cut and semantic Enter (where a document edit occurs), capturing final selection after normalizers in the semantic transaction filter. Replacement paste that falls back to native caret also records the prior selection. Native history remains sole owner; inverse effect swaps the paired exact ranges, and replay re-admits only the recorded canonical selection. A rebased/dropped transition no longer leaves an independent true-mode inversion behind. Existing legacy table creation history remains separate until explicitly retired. Route Alt-Up/Down in active semantic mode through the same operation planner as existing semantic move shortcuts; ordinary caret movement is untouched. The native exact-list deletion adapter uses the exact parsed item's shared endpoint and cannot classify detached prose between siblings as separator whitespace. Resolve descendant marker at context.markerFrom rather than ambiguous physical line indentation. Existing Enter/Backspace continuation routing already deliberately declines native list markup for non-marker continuation lines; Tab remains source-line indentation and semantic mutations remain guarded. No new state model or parser. Fixtures authored for exact history replay and whole-fence movement.

Protected folds remain a hard rejection for semantic movement/selection (no fold expansion). Existing ordinary fold-aware movement remains native/unchanged. A separate unresolved risk: semantic move uses replacement edits that can reset occurrence-local image/embed collapse state; ordinary fold-aware movement already captures/restores that state. Must reconcile occurrence relocation before Step 4 closure rather than assume preserved. Also inspect selected list runs across detached prose, history mapping and keyboard precedence in runtime. No compilation, regression or runtime tests executed; no main merge.


## Step 4C — occurrence-local movement state (2026-12-09)

Extract the ordinary fold-aware move's capture/relocate pattern into image/occurrenceRelocation.ts, consumed by both ordinary and semantic movement. Use actual parsed occurrence ranges (including when a live entry has a zero-width stored end), not path/name matching or DOM. ImageUiState remains the sole UI owner. A shared paired relocation effect carries exact before/after source ranges and existing state; the image state field validates both parsed occurrences and byte-identical source, reseats the entry and skips pessimistic broken marking only for the validated relocated Image. Register native invertedEffects with that existing field to swap addresses on undo/redo. Nonempty history rebase drops the exact effect rather than guessing. If a structural normalizer drops or invalidates a relocation address, the planner declines the move rather than silently losing state. Ordinary fold handling and semantic protected-fold refusal remain unchanged. Untracked occurrences retain existing native mapping/default behaviour. Duplicate intentionally creates a new occurrence rather than inheriting transient state. Added fixtures for ordinary move history and independent identical embed occurrences across semantic move/undo/redo. No separate history or state field.

Step 4 source migration checkpoint complete, subject to local verification. Known limits: state snapshots reflect the original move, not later collapse toggles; rebased history may lose ephemeral state; moves that change occurrence offsets through normalization may be safely refused; folds still cannot be crossed in semantic mode. Compile, regression and runtime checks not run. Next Step 5: reconcile spacing and rendering with shared ownership. No main merge.


## Step 5A — spacing consumes shared source ownership (2026-12-09)

Existing measured CM6 separator widgets and native block paint remain. No CSS, geometry, tokens, grammar or document mutations. Replace separatorScope's independent deeper-than-container-indent list body test with the shared protected endpoint of the actual parsed item belonging to the queried list ancestor. Marker flow, loose-list blank bridging, dedent, quote presentation and heading/rule precedence remain separate presentation decisions; the old quote-only indentation rule is intentional. Ordinary prose boundaries within one canonical protected multiline text unit now emit no separator, matching the selected unit; ordinary Enter-separated lines retain 12px. Same-line media remains presentation-specific and is not admitted by the prose join. Pending hard break remains caret-dependent presentation; parsed hard-break ownership also recognizes Task containers. Cache list endpoints by immutable doc/published syntax tree for repeated spacing queries, and use binary lookup for ordered disjoint canonical units. No forced full parse from spacing; if complete ownership is unavailable, retain existing syntax-derived presentation until publication triggers rebuild. Add source/spacing parity fixtures for multiline emphasis/code, partial list indentation and genuine continuation.

Step 5A source checkpoint only. Further review Step 5B: nested quote/list presentation, emoji-list family policy, Setext interior spacing (explicit existing 12px test), legacy mixed media, protected multi-line content under nested lists, separator painting/hit-test and partial-parse performance. Existing Setext and quote grouping preserved intentionally, not redesigned. No compilation, regression or runtime tests run; main untouched.


## Step 5B — remaining presentation boundaries (2026-12-09)

EmojiList was recognized by the grammar, marker/indent commands and canonical partition but missing from separatorScope's visual list family. Include it in that existing family; enabled emoji markers now get the same tight 6px list spacing and detached prose gets ordinary spacing. This is an intentional visual consistency decision; disabled grammar remains ordinary prose. Share semanticBlockBounds between root marquee hit testing and highlight paint, extracting the existing measured CM6 line/sub-block calculation. Nonempty atomic replacement owns its geometry; zero-width spacer widgets do not own source. Preserve existing root widget tint, no new overlay or CSS. Cache completed unsupported canonical partitions as null against the published tree/source to avoid repeated full-document scans during separator rebuild; partial parses still decline without forced parsing.

Reviewed existing nested quote/list tests, quote presentation activation/depth, Setext spacing, same-line media participation, inert separator click and structural sweep contracts. Deliberately retain existing quote grouping and quote-specific visual indentation (including lazy quoted text), Setext 12px internal spacing, inline image/read-only legacy media-specific visual spacing, genuine list gutter indentation, existing separator hit handlers, native blank-line behaviour and fold guards. A conservative protected list prefix may contain unindented prose without hanging indent: source safety and visual indentation are distinct facts, not a second selectable partition. No change to those presentation policies. Add emoji preference and composite CM6 geometry fixtures. Step 5 source migration checkpoint complete; native layout, wrap, scroll, paint and performance unverified. Step 6 will audit remaining duplicate definitions/obsolete adapters and architecture guards, including prior history and occurrence relocation. No compile, regression or runtime test run; main untouched.


## Step 6A — user-approved empty source blocks (2026-12-09)

Supersedes Step 2's whitespace-only exclusion. Unowned physical whitespace lines become BlankLine units, including actual trailing lines when source contains a newline. An entirely empty document's implicit line is not a source unit. Empty lines inside structural units remain owned by that unit. Zero-width native ranges are valid only at exact BlankLine addresses; semantic intent distinguishes them from ordinary caret positions. Shared measured geometry uses the actual blank line rather than probing the previous line; paint admits zero-width visible blocks and suppresses the insertion caret during semantic intent. Click on a real unowned blank line selects it; measured separator widgets remain inert. Delete whole selected physical units with one adjacent newline; duplicate with one newline rather than automatically manufacturing an extra blank block. Movement retains validated source swaps. Structural duplicates that require a blank separator may now decline pending separator-aware planning. Clipboard selection detects internal zero-width inserted units conservatively; full blank-only/disjoint clipboard serialization and cut, whitespace edge admission, trailing blank history, existing selection/navigation test migration, structural duplicate separators and paste normalization remain outstanding. This is an intermediate checkpoint, NOT release-ready. No compilation or regression run. Step 6 cleanup paused until empty block contract is fully reconciled. No main merge.


## Step 6B.1 — blank clipboard and structural duplication (2026-12-09)

Reuse write-first selectedTextCut with an optional canonical transaction planner so semantic cut includes zero-width BlankLine units; ordinary text and nested cell callers retain their original path. The native clipboard output filter serializes selected source ranges, including zero-width disjoint members; blank-only selections use one newline per selected line. No second event writer, MIME flavor or selection state. Rich/URI semantic replacements preserve their supplied edge whitespace and rely on existing source boundaries plus structural validation. Plain-text paste remains native; exact linewise transport and blank-only roundtrip need native verification. Paste provenance includes whitespace-only changes; unselected zero-width addresses map consistently. Duplication first attempts one newline, then a validated structural-gap fallback; the delimiter is counted as an actual BlankLine but not selected as part of the copy. Unsafe merges remain refused. Empty-document implicit-line exception is explicit in deletion validation. Production checkpoint only: affected fixture migration, edge-case review, architecture cleanup and local verification remain pending. No compilation or regression run, no main merge.


## Step 6B.2 — targeted contract fixtures (2026-12-09)

Updated source-level operation/navigation, mixed-paste, selection and marquee expectations for first-class blank blocks. Added explicit native-copy/write-first-cut, clipboard failure and structural table duplication fixtures. These are authored expectations, not evidence of passing tests. Further audit of native paste linewise/edge provenance, old fixtures outside these files, geometry mock assumptions, and obsolete owner adapters is required before Step 6 can close. No tests, typecheck or main merge.


## Step 6C.1 — source-layer ownership extraction (2026-12-09)

Move the canonical partition and binary index lookup into blockOwnership/sourceBlockPartition.ts; semanticBlockRanges now contains only selection admission, fold and atomic-source checks, and re-exports the same source API for existing callers. Spacing imports the source partition directly. Extract parsed list-marker facts into blockOwnership/listMarkerSource.ts and standalone media predicate into standaloneMediaSource.ts; listMarkerDecoration and embedBlockBoundaries retain compatibility re-exports for existing consumers, not duplicate implementations. Source ownership no longer depends on either rendering or embed insertion normalization. Add architecture fixtures guarding source/selection separation, shared geometry and endpoint consumers. This is a behavior-preserving source move; no CSS, parser, native state or history change. The legacy adapters for noncanonical inline/nested widgets and isolated table consumers remain intentionally retained; do not retire their independent valid targets by blanket deletion. Remaining clipboard edge provenance/fixture review continues in Step 6C.2. No compile or regression run; main untouched.


## Step 6C.2 — blank-line paste provenance and exact range admission (2026-12-09)

Replace the offset-minus-one blank test with explicit inserted newline evidence. Internal and leading blank lines with inserted following newline are eligible; mapped surviving zero-width blanks are not claimed at the insertion edge. Mixed content's trailing whitespace is conservatively treated as a structural margin unless explicit semantic EOF replacement supplies a new terminal blank. Whitespace-only insertions retain complete inserted lines. Deduplicate the result by canonical member identity and preserve source ordering. Exact selection admission uses the shared binary block index rather than scanning each range three times. Add pure transaction fixtures for blank-only insertion beside an existing blank, leading/internal blanks, trailing margin, partial prose and semantic blank replacement. Existing CM6 copy and paste ownership remains intact. No new clipboard protocol; plain text cannot distinguish an externally supplied trailing blank from a writer-added separator in every case. Native linewise transport and all regression contracts remain unverified.

Step 6 source-layer cleanup and targeted ownership fixtures are now recorded. Compatibility exports intentionally remain, and valid noncanonical widget targets keep their specialized adapters. Step 7 local typecheck/regression and manual verification are required before main merge. No tests or typecheck executed here; no main merge.


## Step 7 local feedback — inline cell grammar and bottom clearance (2026-12-09)

User reported hidden block markers in cells and marquee refusal from markdown__bottom-spacer. Cell projections formerly disabled only HTMLBlock while active cells used full root grammar. Extract shared inline grammar; both cell CM6 language and sharedTableCellParser use tableCellMarkdownGrammar, with native block parsers removed and custom block extensions omitted. Root retains existing block extensions. Inline formatting, tags, links, dates and parsed attribute-free BR retain existing paths. Table document validation continues using sharedMarkdownParser. No per-marker rendering override or new parser implementation. Replace two PageHost spacer elements with an explicit Page bodyBottomClearance prop and padding on page__body (30vh plus the original final flex gap). Clearance remains after References, outside CM6 geometry. The existing marquee owner already admits the body surface and delays click until mouseup; no new event listener. Collection pages retain existing layout. Authored projection/active-cell and padding-origin marquee fixtures. Native WebKit layout, scroll clearance and regression/typecheck remain to be verified locally. Main untouched.


## Shared page scroll clearance (2026-12-09)

User approved 30vh + 128px for all Page surfaces. Move clearance to the single vertical scroller .page__content in Page.css using calc(30vh + var(--space-128)). Remove temporary bodyBottomClearance prop/modifier and the collection spacers from notes/folders, archive, assets and task wrappers. Collection bodies now use auto height and flex: 1 0 auto instead of inherited height:100%, so rows/cards contribute intrinsic height and the shared padding follows the actual final content. Empty states retain flex growth. The root semantic gesture already admits the bare page surface; its click fallback now also admits the region after the body, not headers or properties. Collection marquee admits bare shared scroll padding after its own body, without expanding the item-query scope; header and scrollbar protections remain. Added/updated source-level gesture and task structure fixtures. Real WebKit scroll extent, empty/short collection alignment, table/list overflow and caret scroll are still local verification items. No tests/typecheck executed, main untouched.

### 2026-12-15 — retire conservative detached-prose extension

Owner confirms the reported numbered-item/following flush-left paragraph/indented paragraph are separate from the list item. Retire lastOwnedListLine's last-indented-line scan and use the existing cached ownedListEndLine plus sourceLineBoundaries to stop ordinary text ownership at the first detached prose. Do not cut protected multiline syntax or flatten a later genuinely parsed structural child; that distinct structural case retains the original contiguous protection. All consumers use the same endpoint, including list rendering, actual continuation parent queries, source selection, deletion, paste and spacing. Nested scope projection releases an inner detached suffix into the existing outer text units where genuinely outer-owned. No source changes, synthetic separators, inferred paragraph parentage or new state. See binding markdown-structure-and-integrity §3. Runtime verification pending.

### 2026-12-16 — canonical genuine-container indentation

The previous list-line retirement was too broad for genuine caret-addressed subtrees. Reuse the existing scope/common-delta planner for complete genuine list marker carets and semantic parents, as for whole quotes; nonempty native text ranges retain addressed-line intent, and protected ambiguous extents do not carry detached prose. The final existing admission checks stationary prose against actual list-parent transitions: a prior explicitly addressed prose line can close the canonical ownership break and acquire already-indented stationary members with the same old/new list parent, without rewriting their bytes. This local proof evidence is not a parent tree or persistent state. Parent-to-paragraph membership is derived solely from actual Markdown list ownership; paragraph-to-paragraph hierarchy does not exist. See binding Markdown structure §3. Native/runtime verification remains pending.

### 2026-12-16 — stable structural identity for text merge destinations

The shared boundary merge resolver formerly used a terminal Paragraph/Task child as the structural identity and bypassed that check for an empty list marker. The owner-approved correction separates the actual grammar owner (list item, quote, heading or paragraph) from its existing populated text anchor. The same owner identity is proved in every merge, including genuine empty destinations; the former emptyMarker bypass is retired. A terminal empty quote marker is editable only when the actual parsed quote owns it and the final exact source/grammar admits the text; no synthetic space, special Backspace keymap or separator. Existing separator handling, internal quote joins and protected child/task admission are unchanged. Open ATX destinations with a real literal separator use the same principle. See binding structure §4. Runtime verification pending.

### 2026-12-16 — uniform divider separator and raw-source join

All five divider identities use the same leading separator declaration and no trailing separator; a preceding quote/table's existing trailing requirement wins. Retire beforeSource, the contiguous-dash spelling predicate in separator policy, and the nested-sibling spelling-normalisation parameter. Use the same gap reconciliation in physical, sequence, paste, and measured presentation owners. The active parser still recognises existing Setext source; direct line-local third-dash completion at an actual independent Setext scope uses the existing type-transition and exact source proof to admit the divider. A collapsed Backspace on the engaged divider source start reuses planStructuralBoundaryMerge and mergeEndpoint as incoming literal content only, not a merge destination or rendered outside-object handler. Clear-line reconciliation now uses the combined affected adjacent gap and the proved old reserved identities, so clearing prose between two separator-requiring neighbours does not accumulate blanks. See binding structure §§4–5. No parser fork, CSS, new editor state, keymap, table engine or history owner. Runtime verification pending.

### 2026-12-16 — shared terminal writing destination for dividers

The existing terminalWritingLine declaration is independent of atomic and separator capabilities. All divider grammar identities opt in; sourceBoundaryRoles retains the actual editable EOF line without exposing it as a semantic selection stop. planTerminalEditableLine remains the single source planner. Post-deletion landing rejects divider source (including nested scope) while the existing intentional engaged-divider boundary-blank command can retain its raw caret. nativeTerminalLineAdmission reuses the same preview/newline and admits a safe EOF caret for an exact selected suffix deletion after a proved unchanged whole terminal owner; raw source edits preserve their own selection. No new parser, block selection state, hidden trailing separator, or keyboard handler. Runtime verification pending.
