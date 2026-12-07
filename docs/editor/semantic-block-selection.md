# Semantic block selection — implementation ledger

Status: isolated, unverified feature candidate. Base: 0f19d685f8b28fc021f29ebec2e3a3592d8702a8. Owner request 2026-12-07: implement semantic selection end to end, without drag-to-reorder or a handle; batch work without intermediate approval or regression execution. The preceding CSS candidate was fast-forwarded to main at the owner's explicit direction before completed CI/native acceptance, an exception to the existing promotion gate, not evidence that it passed. Do not silently extend that exception to future promotion.

## Pre-implementation scope

Post-migration UI/Features only (frozen specification §12; DocumentEditing §9 remains unchanged). No new subsystem API, facade, persistence operation, Markdown format, block identifiers, second editable document or history. Architecture rules 1, 2, 5–8, 11–12 and 14 and the UI, dependency, ownership and behavioural preservation checklist apply. Selection and any edits must use the root CM6 state and dispatch admission; no filesystem or Vault access. Existing grammar, ordered-list normalization, embed boundary normalization, table interaction/clipboard and read-only guards remain unchanged. No concurrency/write-surface expansion.

See [CM6 research §§6, 12–15](cm6-capability-research.md), [editor decision log](../decisions/editor-decision-log.md), [crosswalk](../decisions/editor-log-crosswalk.md), [table contract](table-selection-and-clipboard.md), [embed atomicity](../decisions/embed-block-boundaries.md), [workflow §7](../engineering/implementation-workflow.md). The research is not itself a replacement for those binding records.

## Behavioural preservation matrix (before runtime editing)

| Contract/owner | Preserved behaviour and prohibited states | Candidate assertion / evidence required |
| --- | --- | --- |
| Root CM6 / shared Markdown grammar | One source; parser semantics, soft wraps, ordinary text gestures, triple click, history and admission unchanged. No stale/partial parse guessing or source mutation from selection. | Real grammar state tests, forward/reverse ranges, Unicode, empty and incomplete parse, selection-only transactions. |
| List / quote / fold owners | Parent and descendant cannot become overlapping mutation targets. Nested list subtree stays with its root item; quote remains one outer construct. Collapsed heading may hide unrelated source: reject any range intersecting a fold until an explicit folded-block command policy is established. | Nested and continued items, ordered normalization, fold guards; exact Markdown and reversals. |
| Table root snap and cell controller | Main root range may cover a whole table at exact boundaries, never a caret inside. Cell/axis/clipboard ownership, filter order and one nested active cell unchanged. | Table-only and mixed forward/reverse range cases; disjoint root ranges blocked pending multi-range sanitizer design. |
| Embed object selection and block boundaries | No visible caret inside rendered objects, no implicit source editing or nested note/asset deletion. | Keep standalone embed source as one outer unit, require existing owner integration for commands/exit. |
| Geometry / paint | Root measured paint only; use existing selection colour and radius. No margins on managed lines, no duplicate widget tint, no layout change, no drag handle. | Actual WKWebView and light/dark, folded/virtualised and scroll cases. |
| Keyboard, completion, menus, IME | Ordinary shortcuts and text/IME behavior preserved; completion, cell and embed Escape ownership retained. | Root-only activation, cancellation, no competition with existing Escape or Mod-D owners; actual native focus/clipboard. |
| Clipboard and source mutation | Existing clipboard routing, one root transaction and undo history, exact source boundaries, no joining adjacent rendered embeds or unsafe partial selection. | Existing owner integration and command validation before exposing destructive operations. |

## Initial candidate policy

The initial source-range resolver is deliberately read-only and independent of DOM. It consumes the current CM6 Markdown tree only when complete, identifies outer constructs and top-level list items, preserves physical line indentation and trailing horizontal whitespace when the node occupies its own lines, keeps separators outside individual units, and does not infer a unit for blank gaps. A range from one unit to another includes intervening source and preserves direction. Reject ambiguous same-line overlapping ranges and incomplete/unknown syntax; reject folded intervals rather than targeting hidden source. No persisted block IDs.

The initial source-only candidate has since been wired into the editable root editor; the production wiring is on this isolated testing branch only. Exact pinned package declarations remain unavailable in this environment, and there is no local repository checkout or macOS WKWebView. No regression tests will be invoked during this batch. Source review and new portable tests are not an execution pass.

## Original integration gates (historical; see status below)

- Native mouse selection style or a bounded dedicated lane (no visible handle), exact keyboard entry/exit and focus/cancellation.
- Measured semantic paint preserving widget ownership and native text drawing.
- Existing root clipboard and validated structural mutation commands; full native edit admission, undo and redo.
- Disjoint selection requires a canonical multi-range policy compatible with table and embed guards. Do not simply enable CM6 multiple selections for structural edits.
- Verify all applicable portable/editor/native gates before claiming completion. Drag-to-reorder and its handle are explicitly excluded.

## 2026-12-07 — editable root and atomic widget migration

Owner-approved scope: all standalone note/image/PDF/invalid embeds, standalone Markdown images, tables, and fenced code participate in shared document-level selection. Clicking the unused area of these blocks selects the block rather than a root caret. Clicking actual code text remains native editing; empty prose/list areas keep their existing caret semantics. Existing image/PDF/note open/expand, resize, menus, explicit source editing, table cell/row/column/range/clipboard and native table scrolling remain separate. No visible handle or drag-to-reorder. The existing semantic selection lane remains available for ordinary source blocks.

Implementation evidence (not verification):
- `677cd48`: root extension wiring, parser-derived contiguous/disjoint native ranges, keyboard/drag selection, measured paint, copy/cut/Markdown paste, guarded delete/duplicate/move, history and tests.
- `aabc1b3`–`59f8355`: exact atomic-source admission, common embed widget selection and modifier entry points, adjacent table arming, existing embed insertion/blank-line removal/history effects translated into the native range in the same transaction. Enter and media navigation preserve the established editable-line contract.
- `84dfb60`: table frame and creation selection routed to document scope; table grid selection remains owned by the controller. Projection reads every native range, not just the primary range.
- `229122b`: bounded empty-area hit testing via rendered media geometry and actual code text rectangles. Preserve code editing, controls, nested roots and scrollbars.
- `1279e65`: clear native selection on exit; if no safe editable line exists, unfocus the parked source position rather than insert a line merely to dismiss selection. Preserve existing table creation fallback when root resolution cannot be proven.
- `19fb5bf`: new production-wiring tests for exact embed insertion, source-only removal, explicit table selection, mixed inline image rejection, disjoint atomic selection, table two-step deletion, atomic blank-line deletion/Enter and newly pasted table selection.

| Contract | Candidate disposition | Outstanding evidence |
| --- | --- | --- |
| Embed atomicity and insertion | Canonical standalone root ranges use shared mode; legacy selection field clears on successful handoff. Existing insertion producers still supply occurrence effects, not a new parser. | Real autocomplete stages/undo/redo, asset import and multi-embed paste, empty-line deletion both directions, adjacent media navigation, caret absence, source reveal and menu actions. |
| Table root versus grid ownership | Frame click, adjacent arm and table insertion use root selection when the exact unit resolves. Grid Cmd+A, axis/cell editing, safe root snapping and table commands stay separate. | Table-only/terminal source, whitespace and scrollbar hit boundaries, creation/undo/redo, root focus versus grid focus, legacy test expectation migration. |
| Fenced code and geometry | Empty card pixels select; text and editable blank-line entry remain native. Folded units are rejected by the existing fold guard. | WKWebView actual rectangles, wrapping, scroll, empty code lines, control clicks, selection layer order, light/dark. |
| Ordinary editing / read-only / nested | No new whitespace click rules for prose/list/quote, no nested read-only editor mutation, source guards remain. | Native double/triple click, IME, completion focus, nested note controls and source admission. |
| Shared mutations and clipboard | Root selection operations edit source only; grid and media menu owners retain their own validated paths. | Mixed and disjoint operations, history and external revisions; rich HTML/async asset paste while already in semantic mode still restricted. |

**Retirement status:** migration of canonical standalone root objects is implemented, but legacy embed-object/table-arm definitions and fallback paths are intentionally retained. A nested standalone object whose parser owner is a larger list/quote, mixed inline media, a folded or incomplete parse, and isolated consumers without the root extension may not be safely representable by the current outer-block resolver. Do not widen such a selection to its parent or remove the fallback blindly. Full retirement requires resolving those cases, reconciling all existing tests that assert legacy state/paint or old table frame behavior with the exact approved UX changes, and verifying all affected runtime contracts. No existing test was deleted or weakened. This remains a candidate, not full migration acceptance.

**Execution:** no local checkout, pinned-package compile or native WebKit verification was available. No regression suites were manually started, per owner batching instruction. No new main promotion. No zero-regression claim. All required checks remain outstanding before acceptance.

## 2026-12-07 — page-wide empty-space selection correction

Owner manual report at `e8d4461`: clicking outside the editor and dragging did nothing. Source inspection identified a concrete routing defect: the old 12px lane was the only drag entry point; the real page body's inert gutters are outside CM6 and `Page.handleBodyMouseDown` routes them directly to `MarkdownEditor.focusAtPoint` (caret placement or bottom-line creation). The separate media/fenced-code surface handler selected on click but did not start a drag. No native reproduction was possible in this environment.

Owner clarification: drag from any empty page area, as in Notion, selecting editor blocks only. This supersedes the artificial lane approach. Post-migration UI/Features scope, no new subsystem/facade/API, no grammar, source persistence, or DocumentEditing changes. Preserve root CM6 transaction admission, read-only isolation, title/property/control interactions, native text selection and double/triple click, grid/cell interaction, scrollbar behavior, bottom-line click behavior, and one document/history owner. No reorder or handle. Implement using the existing selection gesture plugin, not a second pointer engine.

- `6d06c40`: capture eligible blank root/page targets before the page's caret route; distinguish click from drag with the 5px threshold; select actual root units intersected by the vertical sweep, forward/reverse and from either margin or below/above the document. The vertical sweep is a document-block interaction, not a two-dimensional lasso or title selection. Page-wide inert background is admitted only for a unique editable root; unrelated controls, other editors, actual text and widget-owned interactive content remain outside the gesture.
- `c160061`, `7b78c50`, `4efadd9`: share the established point-focus fallback for a click without a drag; remove the artificial lane markup/style. Clicking unused atomic/fenced block space selects the object; an ordinary click on prose whitespace continues to position a caret.
- `38fbe56`, `ad294ba`: respect native scrollbars, complete the incremental parse only at eligible gesture entry, keep a document-relative anchor while edge scrolling, and suppress selection-driven scrolling during the sweep.
- `0ee2457`: update the superseded lane-wiring assertion and add real state/transaction gesture tests with mocked layout for both margins, reverse direction, below-document start/no intersection, control exclusion and zero history/document mutation.

Verification remains deferred: native WKWebView actual page geometry, gesture dispatch, visual paint, wrap/scroll behavior and compilation have not been run. Existing legacy atomic fallback retirement remains outstanding. No regression suite was manually initiated; no merge to main.

## 2026-12-07 — marquee feedback

Owner confirms the page-wide drag selects blocks, but no marquee is visible. The page-wide gesture intentionally shipped with selection paint only; it never created a drag rectangle. This change is presentation-only, post-migration UI/Features (frozen specification §12, workflow §7). Keep the single existing gesture owner, vertical source sweep, CM6 selection/dispatch, ordinary text and click behavior, widget controls, document/history, page scope and edge scrolling unchanged. No reorder, handle, new subsystem or theme tokens.

The existing gesture owns a transient fixed-position marquee in the document body from the drag threshold until release/cancellation. It uses the collection marquee's existing accent border and translucent selected-accent fill, below overlay stacking, with pointer-events disabled. Its rectangle follows the pointer and original document-relative anchor and is clipped to the visible page; it is visual feedback, not a second hit-testing or selection owner. A stationary click creates no marquee. Abort, window blur, editor destruction and document/mode invalidation remove it. Portable wiring assertions cover drag geometry, click threshold, release, cancellation and persistence of actual selected blocks; real WKWebView paint/scroll and compilation remain unverified. No regression suite manually initiated and no main promotion.

## 2026-12-07 — mixed media selection discontinuity

Owner screenshots at `93c1311` show individually rounded task/prose blocks until the sweep reaches the final task followed by circular and note embeds; the whole selection then appears as a continuous native range and includes the following rendered objects. Source review identified an explicit whole-selection native paint fallback in `canPaintSemanticBlocks` whenever a selected non-media unit contains a Table/Embed/Image descendant. CommonMark lazy continuation can also place a physically unindented standalone embed inside the preceding ListItem's parse subtree, although its visual owner is independent. Exact document source and native reproduction were not available, so the latter is a source-supported explanation rather than confirmed parse evidence from that note.

Post-migration UI/Features only, frozen spec §12 and existing list/standalone media ownership rules; no grammar, document/history/persistence, caret guard, widget interaction or marquee changes. The existing canonical source resolver now separates standalone media in the unowned trailing portion of a list item using `lineOwnsListIndent` and `isStandaloneEmbed`. Genuinely owned nested/indented content stays together; the existing source-coverage and mutation validation remain in force. No global native-paint fallback remains during valid semantic mode: the semantic painter excludes rendered widgets' measured vertical bands in containing units and leaves their tint to the widget owner. Ordinary text selection still uses native paint.

- `bad2ee7`: detached standalone media in lazy list tails.
- `85bf2eb`: consistent semantic painting across media-containing selections.
- `1c9c675`, `ff43dba`: portable range/production-wiring assertions for the final-task boundary, genuine nested media, mixed selection paint and ordinary pointer selection.

Compilation, portable execution and actual WKWebView geometry/painting remain unverified. No regression suite manually initiated or main promotion. Verify the exact reported note, plus nested media, reverse sweep, source-only deletion and native ordinary selection before acceptance.

## 2026-12-07 — progressive Select All and code caret correction

Owner-approved progressive selection supersedes the previous native root document-wide first Select All and grid-wide cell Select All. Follow-up clarification: first press in prose selects the current physical source line (including all its soft-wrapped visual rows), not the entire editor. Next press selects all semantic editor blocks directly. An empty line skips its text stage. Already-complete or multi-line/multi-range ordinary selections expand without shrinking. Existing semantic selection expands to all blocks; repeated all-block selection is idempotent. A live non-empty table cell selects its own text, then the whole table source via the root owner, then all root blocks. Empty or fully selected cells skip the text stage; a selected cell/range/axis starts with the table block. Fenced code selects only CodeText (existing resolver), then the fence block, then all root blocks; empty code skips its text stage. Existing fold guards remain fail-closed.

Owner also reports code clicks incorrectly selecting the entire fence. The page-wide handler classified unused glyph space in the code line as an atomic click, even within the editable code column. Reuse the live code-line padding/geometry to distinguish the code editing column from outer/header/footer chrome. A code token hit remains native; a click in unused editable code-column space places the caret, including short/empty lines. Drag from eligible unused space still uses the existing marquee. Outside the editable column, eligible block-area clicks continue selecting the fence. No second input owner, keypress counters, grammar, table grid mutation, history, clipboard, document or persistence changes. Post-migration UI/Features only, frozen spec §12 and workflow §7; retain all root transaction admission, nested editor ownership, overlay/IME and fold protections.

Previous candidate commits `07f4873`, `aaa6ddd`, `72c04dc` introduced progressive selection; the current correction narrows the first root scope and repairs code caret routing. Tests for changed Select All expectations and code hit geometry are part of this isolated batch. Compilation, execution and WKWebView keyboard/pointer verification remain outstanding; no regression suite manually started or main promotion.
