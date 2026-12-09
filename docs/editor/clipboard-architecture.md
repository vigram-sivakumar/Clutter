# Clipboard architecture — global investigation and implementation ledger

Opened 2026-12-09. Branch `testing/clipboard-architecture`. Baseline `85e537597964264981ca8587738f53e2e363e565`, fast-forwarded to main at user direction without regression execution. This is an in-progress candidate, not acceptance evidence.

## Scope

Application-wide copy, cut, paste, clipboard buttons, menus, input fields, Markdown roots, nested editors, read-only projections, files and media. The multiline table bugs are a reproduction corpus, not the subsystem boundary. Preserve native editing and system menu behaviour; do not install an application-wide keyboard interceptor. No new persistent document representation. Do not change source semantics or silently discard unsupported data. No full regression or merge of this branch without approval.

## Evidence from the user

Obsidian repeated BR tags render correctly after the previous fixes. Notion cell selection produces tab-separated content with unquoted multiline fields; block selection produces pipe Markdown with physical newlines inside a row. Cell selection alone worked, block selection alone failed, and combined paste showed the TSV portion as text and the Markdown table repaired. Actual clipboard MIME variants and target selection state are not captured. The exact cause of the standalone discrepancy remains unproven.

## Source audit at baseline

| Surface | Existing owner | Finding / action |
| --- | --- | --- |
| Editor root | pasteRouting / pasteClassification | One event owner already guarded by architecture policy; retain. Entire payload is assigned one strategy. |
| Native text and semantic blocks | externalPasteNormalization, semanticBlockSelection | Input/output filters also apply to drag; lastInternalClipboardText is a process-local text-equality heuristic, not authenticated MIME provenance. |
| Table cells and ranges | tableProjection capture / tableCellEditor / tableClipboard | Disjoint target ownership is valid; duplicated scalar/grid decode and whole-payload detection. |
| HTML | htmlToMarkdown, assetPaste | Inert DOM parsing; standalone grids and rich document paths need common normalization. HTML can outrank usable plain Markdown, including non-table HTML wrappers. |
| Plain text and Markdown | externalPaste, tableMarkdownImport | Import repair only in text filter, skipped when HTML/asset path chosen; compaction must not destroy literals, structured boundaries or internal source. |
| TSV | tableClipboard | Root detector requires tabs on every physical line; quoted and unquoted multiline fields and mixed payloads differ. |
| Assets | assetPaste | Asynchronous import with lifecycle checks. Current changed-document fallback inserts at current caret; audit target ownership before changing policy. |
| Code, URLs, page links, paths | FencedCodeCopyButtonWidget, copyTextToClipboard, copyWithFeedback, URL paste choice | Separate direct code copy and generic text writer; success feedback must follow successful write. URL choice triggered by paste transaction; retain. |
| Raster copy | copyImageToClipboard | PNG conversion, ClipboardItem promise initiated during user gesture for WebKit; preserve. |
| Single-line editable fields | EditableText.tsx | Native plain text with explicit newline-to-space policy; titles must not import rich blocks. Native inputs and read-only/disabled fields retain their own policy. |
| Native macOS menu | src-tauri/src/app_menu.rs | Native Edit menu owns standard commands, custom copy-page-link emits frontend event; no competing global key binding. |
| Ownership policy | pasteHandlerOwnership.test.ts, audit-architecture-policy.mjs | Root and table projection only editor paste registrations. Extend invariants rather than add handlers. |

GitHub default-branch search for clipboardData, navigator.clipboard, recordInternalClipboardText, onPaste, writeText and clipboardInputFilter informed this inventory. Search index is not an exhaustive call graph; remaining call sites and native menu/field integration require reconciliation.

## CM6 contract

Pinned @codemirror/view 6.43.9 in package-lock.json. Public references:
- https://codemirror.net/docs/ref/#view.EditorView.domEventHandlers — event handlers ordered by precedence; returning true prevents built-in handling.
- https://codemirror.net/docs/ref/#view.EditorView.clipboardInputFilter — text transformation for paste/drop.
- https://codemirror.net/docs/ref/#view.EditorView.clipboardOutputFilter — text transformation for copy/drag.
- https://codemirror.net/examples/change/ — transaction changes refer to start-document positions.
- https://codemirror.net/docs/guide/ — separate update/measure phases and view lifetime.

Native text selection, copy, cut and default paste remain CM6 responsibilities wherever possible. Filters have text/state only, not DataTransfer MIME. Use event adapter for structured clipboard data; preserve read-only, composing, selection ownership, userEvent and existing transaction filters. No global Cmd+C/V overrides. Verify installed source implementation and native WebKit event parity in subsequent phase.

## Target architecture

Platform boundary (synchronous event capture / user-gesture clipboard write)
→ representations and source provenance (MIME + immutable snapshot)
→ pure format decoders (internal source, text/Markdown, HTML, TSV/CSV candidates, URI, file references)
→ ordered normalized content plan (text, source block, table, asset, unsupported)
→ target policy (document, active cell, selected range, literal code, single-line field, read-only)
→ existing validated transaction/asset/native adapter
→ one outcome and feedback.

Alternative MIME flavors describe the same copy, not independent content. Choose the richest faithful representation; never concatenate alternatives or lose surrounding content. Mixed payloads within one representation need segment recognition, preserving order, blank cells, multiline cells and literal code. Use evidence-based admission, no app-name switches or guessed CSV/TSV structure. Unsupported RTF/custom formats require capability audit and safe fallback; do not imply universal decoding. HTML is untrusted and inert; no arbitrary HTML insertion or remote downloads. Internal MIME is untrusted too; validate schema/version, size and scope. Plain-text equality fallback cannot establish origin. Copy should have one serialization policy per selected content type, multi-format outputs where safe, and preserve Markdown round-trip. Do not force all target surfaces through rich Markdown.

## Checkpoints

- [x] Baseline main fast-forward and new branch.
- [x] Source inventory and CM6 public API review.
- [x] Phase 1 candidate: shared immutable clipboard snapshot, root and table capture consumers; fenced-code button delegates text write to common helper. No routing or normalization changes in this phase.
- [ ] Capture actual clipboard variants via opt-in local diagnostics (types, lengths, structure only by default; no clipboard monitoring or persistent raw payload logs). Characterize native copy/cut/paste, drag, context and menu entry.
- [ ] Pure ordered decode/normalize plan; table/HTML/text/TSV mixed content and Markdown recovery; code/literal boundaries, safe limits and explicit ambiguity policy.
- [ ] Target admission and validated transaction integration; no fallthrough after committed custom action.
- [ ] Global output/provenance contract; native text, semantic selection, grid, code, image, path/link and fields; exact internal fidelity.
- [ ] Async lifetime, selection revision, file import, rejection and feedback audit.
- [ ] Retire superseded decoders, heuristics and adapters only after call-site parity. Extend ownership guard and documentation.
- [ ] Local regression, native WebKit/manual matrix and performance review; user approval before main.

## Acceptance matrix

For each input form (plain text, Markdown, HTML, HTML tables, quoted/unquoted TSV, mixed text/tables, URI, file/image/PDF, internal selection, empty/unsupported/malformed): test root caret, text selection, semantic blocks, selected cell/range, active cell, code, list/quote, single-line fields and read-only where applicable. Copy/cut must preserve exact source and undo semantics, internal/exported grid shape, blank lines, special characters and formatting. Keyboard/menu/context actions must agree. Tests must verify transaction count, no duplicated insertion, source and selection, not only DOM output. Record real MIME evidence and expected outcomes before claiming native success.

## Current verification

Remote commit only; no automated tests or native app run. Phase 1 deliberately preserves old classification behavior, including known Notion failures. Remaining scope is substantial; this ledger is the checkpoint, not a completion claim.


## Phase 2 — diagnostic checkpoint (2026-12-09)

Implemented an opt-in development-only metadata trace at the existing root classifier/router, CM6 text input/output filters, table projection clipboard owner, single-line EditableText adapter and shared asynchronous text writer. No extra DOM event listeners, keyboard bindings, platform clipboard reads, persistent payload storage or telemetry. It records lengths, bounded tab/pipe/blank line shape, recognised MIME names, aggregate HTML table markers, file category counts, selected strategy, context, table admission, and native fallback. It does not record text/HTML values, URI values, file names, file bytes or arbitrary custom MIME names. Image write and native form controls still require separate verification; a native filter invocation can also represent drag/drop, not necessarily clipboard copy/paste. Root asynchronous completion is not inferred from event consumption.

### Capture procedure (development app only)

1. Pull this branch and launch the local development app. Open Web Inspector's Console.
2. Execute `sessionStorage.setItem('clutter:clipboard-diagnostics', '1')` (no reload required).
3. Clear the console; paste the selected Notion cells, the selected table block, and the combined text separately at a fresh root caret. Also test ordinary rich text, code, link and a selected cell. Repeat from native Edit-menu Paste if useful.
4. Filter the console for `[clipboard]`; expand/copy the diagnostic objects or save the console output. Inspect and redact any unrelated console messages before sharing. Do not share raw clipboard contents unless intentionally choosing a harmless synthetic fixture.
5. Disable with `sessionStorage.removeItem('clutter:clipboard-diagnostics')`. Reload is not needed. This feature should be removed after evidence reconciliation.

Diagnostic implementation complete; actual platform evidence pending. Existing normalization and routing semantics intentionally unchanged. No regression execution. Next: ordered representation decoder and bounded structural recognition, informed by these traces; continue with synthetic fixtures in parallel rather than making the global architecture dependent on one exporter.


## Phase 3A — ordered plain-text structural recognition (2026-12-09)

Move grid validation, canonical external cell encoding and quoted TSV parsing into a shared pure decoder. Root whole-grid admission and mixed document normalisation now use the same bounded segment reader. It admits rectangular TSV runs at explicit block boundaries, supports quoted multiline records, and conservatively recovers unquoted multiline records only after two equal-width records establish the width and a blank-containing continuation closes the exact row. Reparse canonical table candidates with the shared grammar and compare the model. Incomplete or ambiguous text remains native text; no CSV guessing. Preserve the previous complete ragged TSV compatibility. Keep independent pipe-table separators in both HTML and plain-text normalization (previous text-mode compaction merged them). Exact standalone pipe Markdown outranks HTML wrappers that have no actual table, while real HTML tables and file priority are unchanged. The existing native CM6 input filter performs mixed text normalization and existing table transaction path accepts standalone grids. Restricted targets do not convert TSV segments to blocks.

Synthetic regression fixtures cover the supplied selected-cell and table-block examples separately and together, quoted records, surrounding prose, ambiguity, fenced code, and HTML wrapper priority. No new handlers, no persistent model, no regression execution. The unquoted repair is deliberately conservative and bounded, not a general inference of arbitrary malformed TSV. This is only the plain-text slice of the global normalisation programme: remaining work includes an ordered HTML representation decoder, unified source provenance and alternate MIME arbitration, richer target policies, global copy/cut output, asset lifecycle, and actual WebKit evidence. 


Phase 3A follow-up: shared TSV parser now incrementally consumes physical lines (no growing-record reparse) and both root and cell/range adapters first consult the same bounded recovery. Legacy selected-cell permissive TSV fallback is retained pending target-policy review. Standalone pipe-source preference is limited to a present non-table HTML wrapper without obvious independent link, asset, list or code structure; other MIME arbitration still requires actual platform evidence. This is source-reviewed, not executed.


## Phase 3B — shared HTML representation (2026-12-09)

The old HTML import parsed once for standalone table detection, again for rich detection, and again inside the asset strategy. Cell scalar fallback could do another parse. Introduce one ephemeral ClipboardHtml representation: metadata, lazy standalone-grid view and lazy ordered Markdown/image pieces share a detached DOM. Root and cell event adapters pass it to their consumers; the chosen rich strategy receives decoded pieces, not raw HTML. No new event owner. Shared HTML table shape/encoding/serialization replaces the parallel grid and document table conversions, validates the result with the shared Markdown parser, rejects standalone merged grids, and leaves unsupported mixed/layout tables to block conversion rather than collapsing spans. Preserve deferred image behavior and existing file priority. Real HTML structure, rather than raw tag regexes, informs arbitration. Include standalone code and BR as rich markers, preserve literal inline-code backticks via a correctly sized delimiter, and avoid collapsing whitespace inside already-converted cell code. Existing supported headings, lists, tasks, quotes, links, code, images and document ordering stay on the same converter.

Tests cover one parse per representation in root and cell fallback, shared table serialization, merged-cell fallback, code delimiters and BR recognition; not executed. HTML CSS-derived formatting, full HTML image/asset lifetime, list/quote multiline semantics, HTML-only plain text without semantic markers, unsupported media, copy representations and native MIME evidence remain outstanding; not a universal rich-format decoder. Current canEmbed gating and native/default paste contracts intentionally retained for the target-policy phase. No merge to main.


## Phase 3C — shared representation arbitration (2026-12-09)

Extract event-scoped ClipboardRepresentations from the table feature. It owns internal-grid schema validation, lazy HTML projections, standalone TSV and compatibility cell TSV decoding, exact standalone Markdown recognition, and scalar selection. Root and cell owners both consume the same immutable capture and candidate set. Compatibility readGrid/readScalarCell APIs delegate; the old duplicated table import code is removed. The pure document representation policy now chooses one strategy and an explicit reason, separately from editor state capture and dispatch. Existing file/preview precedence and fail-closed malformed-grid behavior remain intentional for now. Rich HTML with independent structure outranks its flattened TSV alternative (including non-table structure), while plain HTML wrappers still allow the text grid. HTML-only plain paragraphs now use the existing rich insertion adapter rather than being discarded. Native ordinary text and literal contexts remain on the default path. Diagnostics report the chosen reason.

Regression fixtures cover alternate representations, one HTML parse, HTML-only paragraphs, malformed internal data, and native literal fallback. No automated execution or native MIME evidence. Explicit text/markdown, CSV, RTF, custom platform formats and authentication of internal provenance are not implemented here; URI-only native behavior remains unchanged. Cell permissive TSV fallback and root canEmbed coupling are retained pending target policy review. File + rich HTML ordering and duplicate preview assets remain unresolved. Next: explicit target admission, including no-asset rich content, selection semantics, field/code boundaries and rejection feedback. No merge to main.


## Phase 4A — target admission and transaction refusal (2026-12-09)

Shared policy now describes the document selection scope and cell editing/selection mode. The router no longer makes a second semantic-selection strategy decision. Custom file/rich insertion is refused for semantic selections and multiple ranges; multi-range grid creation is refused; native text retains its existing selection semantics. Existing single semantic table creation remains under validated table admission. Text-only HTML conversion is independent of asset import capability; image-bearing rich HTML still requires an importer. Root asset strategy accepts absent importer only for pure Markdown. No additional writer/handler. Root table refusal reports a blocked selection and consumes the event. Cell admission distinguishes one-cell text at an active caret from selected-cell replacement and multi-cell grid expansion; read-only mutation is refused and a null table transaction no longer closes or moves the active selection. Strict TSV admission is shared by cell and root targets, with explicit allowance for all-leading-empty-column grids in cell mode. Removed permissive mixed-prose-to-grid fallback; ambiguous tabbed text remains scalar. The single-line EditableText field uses a shared literal text policy preserving its existing newline-to-space semantics. Standard native form controls still retain native clipboard behavior.

Regression cases added for root/cell/field policy, multi-range refusal, no-importer rich text with undo, empty-column grids and ambiguity. Source-only implementation; no tests executed. Existing code/list/quote file handling intentionally retained until asset lifecycle review; semantic rich replacement remains blocked until a validated selection-aware plan is designed. Native title/property surfaces and actual MIME behavior still require manual verification. No merge.


## Phase 4B — selection-aware root paste transactions (2026-12-09)

Separate synchronous rich Markdown insertion from file/image resolution. Both use a shared root paste transaction planner: source boundaries, existing embed normalization, occurrence provenance, one filtered input.paste history event and explicit host-dispatch acceptance. Scratch parse for embed effects is never dispatched. Semantic single-range rich Markdown replacement now goes through the same existing preservesUnselectedBlocks admission as native paste, adding only missing separators outside the selected source. Fold protection, disjoint custom replacement refusal, and semantic image/file refusal remain. Native text paste is unchanged. Declined custom actions are consumed and reported through the existing optional selection-blocked callback, never retried as native text. Grid dispatch checks host admission before closing a live editor or publishing a selection; root table creation returns refusal if the host did not accept its transaction. Shared helper checks stale start state and exact admitted document; no alternative writer or history.

Tests added for selected rich replacement/undo, blocked image-bearing semantic paste, stale/host-denied transactions and history-intent refusal. Existing asset caret fallback and file priority are deliberately unchanged until the lifecycle phase; stored-but-not-inserted accounting on admission refusal remains outstanding. This is source-only work, no regression execution or real WebKit validation. Existing optional feedback depends on app wiring; no new toast copy introduced. Next: copy/cut representation and provenance review, then asynchronous asset lifetime and final admission/legacy reconciliation. No merge.


## Phase 5A — shared output evidence and versioned grid copy (2026-12-09)

Move session-local equality evidence out of the Markdown feature into shared clipboardProvenance. Distinguish source, grid and ordinary text; retain at most one bounded string, never persist it. CM6 output filters continue native copy/cut/drag serialization and record source evidence. Fenced-code copy passes source intent to the common asynchronous text writer, which records only after success; ordinary text buttons record plain intent and successful image writes clear text evidence. Root arbitration preserves known source-only tabbed text rather than reinterpreting it as a spreadsheet; real alternative flavors and grid exports keep their existing priority. This heuristic is not proof of origin, can be stale, and does not cover native fields or OS clipboard changes. Native CM6 filters also run for drag and before platform acceptance. Explicit event provenance and native menu parity require a separate review before retiring it.

Internal table copy emits v1 (same MIME), preserves raw cell source, and accepts legacy unversioned payloads for compatibility. Bound custom MIME length before JSON parsing; reject unknown versions and nonrectangular v1 grids. Plain TSV remains the primary interoperable flavor; optional HTML/custom writes may be rejected without losing plain text. A thrown primary write prevents table cut deletion. The browser may silently omit data; no claim of platform read-back confirmation. Existing native cut and source formatting ownership remain unchanged. Tests added for shared evidence, successful/failed writers, alternate priority, version compatibility and partial MIME write rejection. No regression or native execution. Further work: native event-level source provenance, exact copy/cut behaviour under host rejection and active-cell copy semantics, then asset lifecycle and legacy retirement. No merge to main.


## Phase 5B — selected cut safety and cell text output (2026-12-09)

Reviewed current upstream CM6 input.ts (https://github.com/codemirror/view/blob/main/src/input.ts) and public clipboardOutputFilter/domEventHandlers/domEventObservers contracts (https://codemirror.net/docs/ref/). Upstream native cut dispatches deletion before attempting DataTransfer.setData; the output filter transforms copy and drag before the write and cannot attach custom MIME. Native linewise copy/cut also maintains private linewise-paste state. The installed-version source and native WebKit behavior have not been executed or verified; public upstream source is evidence of the design risk, not proof of a platform failure.

Introduce one narrow shared selected-text cut adapter for editable root and active-cell selections. It verifies focus, editor ownership and DOM selection scope, constructs the existing filtered delete.cut transaction, writes primary text first and only then dispatches if the editor revision still matches. No new key bindings or history. Failed primary writes and rejected plans preserve source; host-refused deletion after a write is a safe copy. Grid writes now use the same event writer with optional MIME alternatives, and grid clear reports actual host acceptance rather than unconditional success. Active-cell copy/cut exports real physical newlines and logical pipes, while selected grid copy keeps the existing raw-source multi-format contract. Source-only same-session text is treated as scalar at cell targets, without overriding actual grid formats. Native copy and drag are observed for diagnostic operation context, not intercepted. Native no-selection linewise copy/cut, unavailable clipboard API fallbacks for copy, read-only/passive copy and native fields are unchanged. Existing semantic cut preflight remains authoritative.

Decision: do not replace all native CM6 copy/cut/paste to attach source MIME. Native output filters cannot prove origin, and overriding copy risks breaking private linewise paste semantics. The bounded equality fallback remains explicitly non-authenticating; native copy/drag can still update it before platform success. Selected cut uses direct event evidence of setData returning, not OS acknowledgement. A previous identical linewise copy can still influence CM6's private native paste behavior after an app-owned cut; native empty-caret cut still uses the upstream deletion order. These limitations require a native integration decision, not a broad global event interceptor. No regression or WebKit execution. Added selected-cut admission, grid write refusal, real line-break copy and scalar-source fixtures. Next checkpoint: asynchronous asset lifetime and final cross-surface verification. No merge.


## Phase 6A — asynchronous asset target lifetime (2026-12-09)

Replace the previous current-caret fallback with a conservative original-target lease. One CM6 view plugin tracks document edits, selection changes, semantic mode and editability transitions, not unrelated rendering updates. Capture before awaiting bytes/storage; refuse insertion if revision or view lifetime no longer matches. Lock/unlock or caret round trips do not revive stale targets. PageHost's keyed page remount remains authoritative for identity; a host incorrectly reusing a view for a different page with identical source and selection is not covered by revision alone. Complete the admitted storage batch even if the insertion target changes. Stored assets remain in Assets, reported once by unique stored count with closed/readOnly/targetChanged/rejected reason; import failures are separate. Two overlapping pastes may both store files but only the first accepted completion inserts; later completion is refused. This conservative policy is a deliberate change, not a mapped-anchor or queue. Deduplicate exact bytes within MIME and length buckets per paste, preserving repeated references but not merging distinct types. No cross-paste deduplication. Existing file-over-HTML arbitration, code/list/quote and legacy root table handling remain unchanged. Added and updated lifecycle fixtures; no regression/native execution. Next: mixed HTML/file reconciliation, target feedback and resource admission. No merge.


## Phase 6B — mixed HTML and file representation reconciliation (2026-12-09)

The previous file-first rule explicitly discarded formatted HTML when any supported file was present; a full-stack fixture documented the loss. The shared representation policy now admits rich HTML plus supported file references as one mixed strategy when HTML is admissible. The plain-text alternate is not inserted again. The existing standalone internal/HTML/TSV grid priority, restricted HTML context rules, literal code file behavior and unsupported-file notices remain unchanged. Exact standalone Markdown with a non-structural wrapper still follows the prior file strategy when files are present. The router uses the same asynchronous lease and root transaction, including for pure Markdown pieces with attached files.

The asset resolver reconciles file occurrences against embedded data-image occurrences one-to-one using normalized MIME, byte length and exact byte equality. Keep HTML ordering and repeated HTML occurrences, append unmatched files in clipboard order, and reuse storage for identical bytes within the same paste. Read each alternate file once. No speculative matches by file name, URL, image count or position; remote links remain links, inaccessible image references are reported separately. Preserve both representations where equivalence cannot be established, even if the user may see a visual duplicate. Existing exact standalone table preview policy skips accompanying files with notice. Unmatched preview files for mixed documents cannot reliably be distinguished from independent attachments. Resource limits for very large HTML/data URLs/file batches and unsupported rich MIME handling remain pending. No global clipboard monitor, extra DOM handler, remote fetch or second transaction. Tests added/updated for formatting loss, exact matching, multiplicity, unmatched attachments, unsupported files, inaccessible sources and undo. No test execution or native payload evidence. No merge. Next: resource admission and legacy/ownership reconciliation, followed by local regression and manual clipboard matrix.


## Phase 6C — bounded resource admission and explicit refusal (2026-12-09)

Centralize clipboard-only budgets in shared clipboardLimits: 8,000,000 UTF-16 units plain text; 32,000,000 HTML; 4,000,000 internal grid; 65,536 URI list; 64 file occurrences; 64 MiB per file and 128 MiB aggregate; 100,000 detached HTML nodes and depth 128; existing 100,000 grid cells and 2,000-line/1,000,000-character speculative repair limits. These are proposed conservative product defaults, not CM6 or OS limits or measured performance targets. Reject over-budget event before format conversion, without truncating representations or silently choosing a potentially lossy alternative. Detached HTML tree validation is iterative and precedes recursive conversion (DOMParser still must allocate its initial tree). File metadata admission precedes byte reads; mixed asset reconciliation counts both representations before matching. Validate File arrayBuffer length against its metadata. No change to direct file import, existing notes, native single-line fields or system clipboard limits. Native text/drop normalization outside event admission preserves large input unchanged rather than running structural conversion. Bound TSV allocation while decoding records and bound pipe-row recovery with incremental delimiter counts. The initial platform capture necessarily reads strings before length checks. Limits are per event, not an application-wide concurrent memory budget.

Introduce optional onRejected(reason) feedback for resource-limit, invalid-grid and unsupported-format, preserving older callback compatibility. Unsupported-only RTF/CSV/Markdown/custom types receive an explicit notice; if usable plain/HTML data exists, retain the existing decoder. This does not add RTF, CSV or explicit Markdown MIME parsers; URI-list-only import remains unresolved. Existing unsupported-file notices and target restrictions stay. Avoid scanning/parsing oversized content solely for diagnostics. Added source-level tests for limits, file preflight, HTML depth, TSV allocation and alternate fallback; no test execution or native evidence. Next: reconcile legacy paths and ownership, review remaining MIME limitations, build local verification checklist. No merge.


## Phase 7A — retire obsolete decoder adapters (2026-12-09)

Reconciled default-branch search hits for readGrid/readClipboardGrid/readHtmlGrid/readScalarCell and recordInternalClipboardText against the candidate source. The previous event callers now use ClipboardRepresentations and the explicit target policies. Remove the old table reader wrappers, MIME alias and decoder re-exports; tableClipboard is now selected-grid extraction, export and command planning only. Existing unit tests address the actual representation/target APIs; remove the optional predecoded HTML argument (no production caller remains). Retire editor-local provenance alias; tests use shared evidence directly and clear it after each case. Extend the ownership guard to identify the two event capture adapters and forbid the retired table reader interfaces. Keep HTML converter convenience functions used by other converter tests, legacy v0 grid decoding, bounded session evidence, CM6 native clipboard filters and metadata-only diagnostics deliberately. Default-branch search is not an exhaustive candidate-branch call graph; no local build or regression run. Further static consistency audit and native verification still pending. No merge.


## Phase 7B — dependency direction, first checkpoint (2026-12-09)

Extract grid shape validation (clipboardGrid) from speculative TSV/Markdown decoding so HTML conversion and table output/command planning depend only on the common grid contract. Extract host dispatch acceptance (clipboardTransaction) from the root-only rich insertion planner; selected text cut, root insertion and table grid commands now use one acceptance boundary. Selected-cut dispatch rechecks editability through this common helper after the primary write; refusal remains a safe copy. Existing direct imports and the root admission test are migrated; no compatibility wrapper or new DOM event owner. Add ownership assertions protecting these dependency directions. Preserve the existing grid size rules, format policy, history annotations and native clipboard fallback.

This is a source-level checkpoint, not completed Phase 7B. Remaining: separate pure Markdown normalization from native CM6 wiring, decouple feedback from asset execution, reconcile redundant cell resource admission/decoder work, audit URI-list-only and unsupported MIME behavior and target refusal parity. Candidate tree and selected-file source inspection only; no compile, full regression or native clipboard execution. No merge to main.


### Phase 7B — pure Markdown boundary

Move pure text normalization and block detection to clipboardMarkdown. Native CM6 filters remain in externalPaste; decoder, rich and asset execution, and pure tests import the pure module directly. No re-export, parallel implementation or policy change. Ownership guard prohibits decoder dependencies on view and clipboard execution adapters. Source inspection only, no compile/regression/native execution.


### Phase 7B — feedback boundary

Move rejection feedback into clipboardFeedback; asset, root and table owners share a narrow callback contract. Asset resolution imports the representation plan type directly from policy. Existing optional callbacks and fallback behaviour retained, no new notices or handlers. Ownership guard protects the feedback dependency. Source-only, no execution.


### Phase 7B — admission and URI reconciliation

Cell resource admission now runs once in policy; diagnostics and file notices follow admission. Cell-first TSV decoding no longer performs document admission first. Invalid grid is an explicit cell policy outcome. HTML-only simple scalar is admitted. Add bounded URI-list fallback when higher-priority representations are absent: ignore comments and empty lines, preserve order, accept absolute HTTP/HTTPS/mailto only, refuse malformed/unsupported lists as a whole. Root uses existing single-selection root transaction planner, cell uses existing scalar transport. Plain text and richer alternatives retain priority, supported file strategy may use a URI-only caption. No URI file read, download or new handler. Multi-range URI root insertion is deliberately refused. Added policy fixtures; native integration, compile and regression remain unverified. No merge.


## Phase 8 — source-level architecture handoff (2026-12-09)

Phase 7B implementation checkpoints complete. Final inspected dependency direction: immutable event snapshot → lazy representation decoders and grid/Markdown contracts → target policy → existing CM6/root/table/asset transaction owners → shared feedback. Native text filters and cut adapters are isolated from pure decoding. Table grid command/transaction refusal now uses existing selection-blocked feedback, without losing the active selection. Reconcile stale full-stack expectations for multiline cell source, HTML-only text, skipped files and URI fallback; add URI history/no-op fixtures. Tests are written, not executed. No regression, compile, application launch or main merge per user direction.

Known limits before local acceptance: native CM6 linewise cut and clipboard fallback conventions remain; equality provenance is bounded and not authenticated; explicit CSV, RTF and Markdown-only MIME decoders are not implemented (usable alternatives take priority, unsupported-only is refused); URI-only supports HTTP(S)/mailto, not file or arbitrary schemes; ambiguous TSV and unsupported rich structures remain conservative; actual Notion/Obsidian MIME evidence and platform menu parity are outstanding; diagnostics intentionally remain until that evidence is collected. Resource budgets are unmeasured defaults. Source inspection is selected-file and candidate-diff based rather than a compiled whole-repository proof; no claim of zero remaining defects or full native parity. Run local typecheck, architecture guards, regression and manual acceptance matrix before removing diagnostics or fast-forwarding main. If a failure is identified, fix the owning boundary and update the ledger, not a one-off exporter exception.


## Adjacent finding — shared URL source recognition (2026-12-09)

User's Unicode clipboard fixture preserved https://example.com?q=a%20b&x=1 but only the host was visibly linked. The shared parser uses @lezer/markdown 1.7.2 (lockfile). Current upstream extension.ts (https://github.com/lezer-parser/markdown/blob/main/src/extension.ts) admits an optional slash-prefixed path, not an authority-adjacent query/fragment. The exact installed package was not executed or inspected; upstream source and the observed split are consistent. Existing parseWebUrl uses platform URL validation; it is not responsible for source range discovery. Add a narrow WebUrlSuffix inline grammar extension before native Autolink for http/https/www authority-adjacent query/fragment, reusing URL node, platform validation, shared punctuation boundary and native-style bracket handling. Leave native path/email/explicit-link parsing and scheme-less TLD policy intact. No clipboard change or renderer overlay. Add shared grammar, validator, and click-range fixtures; no regression/compile/native execution. Scope intentionally does not broaden to all possible host forms or replace upstream URL grammar. Reassess extension when upgrading Lezer.


## Local acceptance findings — table scroll ownership and transport paint (2026-12-09)

Large generated tables trap vertical wheel gestures according to user testing. Source audit found global universal overscroll-behavior: none and an independent table overflow-x:auto scrollport; page content is the vertical owner, root CM6 scroller is overflow:visible. Set table scrollport overscroll-behavior-y:auto and retain x:none. No synthetic wheel listener, scroll offset writes, table sizing or global containment changes. CSS ownership assertions added. Actual WKWebView scroll chaining and diagonal gestures require local verification; defer broader global containment changes until evidence identifies other affected scrollports. The two screenshot tables visibly retained rows, breaks and inline formatting, but exposed structural pipe escapes in plain text and code. Static table rendering and clipboard HTML previously tokenized raw storage without the active cell's existing logical pipe projection. Reuse projectTableCellSource's raw-to-logical offsets for display slices in ordinary text/code, including nested formatting. Raw parser ranges, semantic scanners, WikiLink aliases, source, cell transactions, and internal/TSV clipboard serialization remain unchanged. Noncanonical source is not rewritten. Add static/HTML projection fixtures for odd raw slash runs, multiline pipes and literal unrelated backslashes. Explicit link destinations/semantic token source semantics unchanged; this is not a general Markdown escape rewrite. No compile, regression or native execution; no main merge.


## Local acceptance — unified semantic root paste selection (2026-12-09)

User confirmed vertical scroll and pipe projection visually, requested pasted blocks behave like duplicate. Root semantic transaction filter now owns post-paste selection for native text, rich HTML, new tables and admitted asset insertion; it resolves complete canonical units from final transaction changes and sets actual EditorSelection + semantic mode in that transaction. Plain single-line prose retains caret unless replacing a semantic block; partial/merged insertion, ambiguous parse, protected folds or changed unselected source never widens selection. Table cell/range operations keep their existing bookmark and interaction. Root imported media now initializes presentation without emitting the old embed insertion selection; single-table automatic detection excludes paste in semantic roots, and generated table creation no longer emits a table bookmark when the semantic owner is installed. Isolated non-semantic table consumers keep their existing grid creation contract. Non-paste autocomplete, table creation commands, pointer and history contracts remain. Store exact before/after native selection intent in the shared semantic history owner, invert on undo/redo, discard intent on nonempty history rebase rather than guessing; CM6 remains sole history. Existing structural replacement guard preserved. Added mixed paste, inline and replacement fixtures and updated rich replacement expectation. No regression/compile/native run. Remaining local checks: selection focus and history replay (including dismissed highlight), large parse budget, normalizers and native menu paste; no main merge.
