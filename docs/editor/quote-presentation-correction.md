# Quote presentation correction — unverified candidate

Base: `ac9f9d2444c80d2b519c3f2ab6b75b15087a7b0d`. Scope: editor presentation only, no release or main promotion.

Owner report: a quote must not visually activate on a lone `>` or `"` before the separator space; the empty/first-character caret and text origins jump before subsequent characters settle. The 20px visual marker slot and 8px gap stay fixed. Earlier attempted quote changes are not separately identifiable in the published base; no speculative revert of accepted typography, code, embed or other work.

## Evidence and scope

- `d8e377d0` introduced native grammar; its space requirement is unchanged from `29dbe9db` to this base. Keep source, parse semantics and the Prefer Clutter quote syntax setting intact.
- CommonMark's bare `>` is parsed as a quote. Presentation now distinguishes an isolated, marker-only opener from a legitimate empty separator inside an established quote. Compact nonempty standard quotes, lazy continuation, native strict continuation and nested markers retain their existing syntax and presentation.
- `41063104` corrected parser-only invalidation for list markers. Quote marker/line consumers lacked the same invalidation. Share the predicate with list consumers; the existing block separator state field also observes the published tree. Quote bar, marker, content and separator scope share one eligibility check.
- The existing source-backed list caret anchor is extracted without replacing marker text. Quote markers reuse it only when a marker ends at the line's end; the following content node replaces that boundary naturally. No CSS overrides, new keymaps, parser fork, document mutations, selection filters, or independent geometry owner.

## Behavioural preservation review

| Contract | Preserved / intended delta | Evidence required |
| --- | --- | --- |
| Grammar, source, preferences, history | Native space requirement and standard CommonMark semantics unchanged; only bare opener presentation changes | Existing grammar and editing tests; real keystroke sequence, ordinary quotation and code negatives, undo/redo |
| Marker, line, spacing | Same source-backed marker span and 20+8 geometry; one quote bar and existing per-line engagement, depth, join and lazy continuation | Existing decoration and spacing tests, added parser-only transition in both directions, empty/first/subsequent character DOM states |
| Caret, selection, wrapping | Reuse existing zero-content anchor for an empty source-backed marker; no source or selection mutation | Existing list anchor and navigation tests, native caret/selection rect and wrap checks |
| Other owners | No persistence, table engine, fenced-code, embed, task, completion, theme or CSS changes | Full app and architecture checks, relevant native regression |

Source reviewed against AGENTS.md and the editor decision/DOM contracts. Candidate is not verified: no local repository/Node dependency installation or native Tauri/WebKit session available to the agent. No red/green execution, type check, full suite or pixel measurement performed. The exact reported first-letter jump and its original regression commit remain unconfirmed; the shared lifecycle and caret-boundary discrepancies are source-supported, not yet native-proven causes. Follow workflow §7 before promotion. Native reproduction at the reported revision and the exact candidate must assert all four keystroke stages and both directions, not merely the final text.
