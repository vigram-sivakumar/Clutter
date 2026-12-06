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

The source candidate is isolated from normal editor wiring until the pointer/key/paint/clipboard integration is established. Exact pinned package declarations remain unavailable in this environment, and there is no local repository checkout or macOS WKWebView. No regression tests will be invoked during this batch. Source review and new portable tests are not an execution pass.

## Remaining integration gates

- Native mouse selection style or a bounded dedicated lane (no visible handle), exact keyboard entry/exit and focus/cancellation.
- Measured semantic paint preserving widget ownership and native text drawing.
- Existing root clipboard and validated structural mutation commands; full native edit admission, undo and redo.
- Disjoint selection requires a canonical multi-range policy compatible with table and embed guards. Do not simply enable CM6 multiple selections for structural edits.
- Verify all applicable portable/editor/native gates before claiming completion. Drag-to-reorder and its handle are explicitly excluded.
