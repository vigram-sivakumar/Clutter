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

## Temporary native content-mark A/B experiment (not a fix)

Parent `81f0967acc91d9619e119b915fcc368f49993c7f`: owner supplied 18,651/18,651 tests across 983 files, 227.38 s. Native first-letter geometry failed even after startup recovery. Owner trace: for bare >, no quote class; after space converted to native syntax, padding 28px, indent -28px, marker x=0, width 20px, empty anchor x=28; after t, identical computed padding/indent and marker width but marker x=28, content x=56; after e, marker x=0, content x=28. The first letter replaces the empty anchor with a content span; the second changes text in the existing span. The list owner also removes the anchor on first content but does not create an equivalent dedicated content mark. This is a candidate trigger, not a proven cause. macOS 26.6.2, system WebKit 21624.5.1.11.3 per owner.

Only the dev-only opt-in `VITE_QUOTE_CONTENT_PROBE=1` suppresses the quote content mark. Default and production DOM contracts are unchanged; the opt-in deliberately deviates from the two-span contract solely for diagnosis, not a proposed amendment. Existing tests stay intact; added A/B assertion checks real marker, anchor lifecycle, document and selection in both arms. No changes to CSS, parser, list owners, keyboard, source, history, quote bar, or engagement. Use the same revision with flag 0 and 1, identical real input and the same Web Inspector trace; measure marker x and content start (bare text in probe arm, via Range or visual check). Test both standard and native syntax with the respective preference. If the first-character offset remains, the content span is not a necessary trigger in this configuration. If absent only with flag 1, the span is implicated, not necessarily the complete root cause. Restore flag 0 after diagnosis; do not promote this temporary probe. All new tests and native A/B execution are unverified; prior full regression does not certify this changed tree.
