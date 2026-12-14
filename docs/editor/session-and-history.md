# Editor session, history and external synchronization

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

The editor adapts DocumentSession/PageOperations, not another authoritative document. [Editor decision log](../decisions/editor-decision-log.md) contains per-page history/scroll/focus decisions and 10 October sync/refusal/template corrections.

[useDocumentSession.ts](../../apps/app/src/app/hooks/useDocumentSession.ts) uses useSyncExternalStore, snapshot actual revisionNumber/state/savedRevision.number, not useState plus passive subscription. External changes synchronize while focused; minimal replacement and externalSync/addToHistory false preserve history ownership. Synchronous store bridge and layout-effect sync precede later input. Do not revive removed basedOn/mergeConcurrentEdit. Refused transactions are prevented by live canEdit before dispatch applies, never rolled back later. Structural edit and archive proof remains application-owned.

Template metadata undo uses history effects on actual entries rather than depth-indexed step log; preserve conditional effects and native history mapping. Per-page restoration/disposal respects identity, deletion and accepted cache policy. Historical automatic focus restoration superseded by note-open policy. Do not assume historical cache limits or persisted history remain current. See [document lifecycle](../architecture/document-lifecycle.md).

Initial decision-chain migration plus verified session adapter; actual editor dispatch, history cache, scroll/fold, template effects, focus, selection/clipboard, root/table history and full integration tests still require source crosswalk.


## Owner-approved navigation scroll amendment — 2026-12-14

Every distinct main-content navigation destination (note, daily note, folder, system collection, task view, tag, Back/Forward) begins at top/left. The shared Page scrollport owns one pre-paint reset keyed by actual Workspace destination identity, not persisted collection configuration or document revisions. No scroll snapshots, sampling, restoration or persistence; retire both old CM6 and ancestor scroll restore paths. Undo/redo and selection history, fold persistence and existing note-open focus policy remain independent. Explicit navigation to a task, heading, reference or asset retains the existing reveal owner and runs after the navigation reset. Same-destination edits, refreshes, sorting/layout, tabs within a collection, menus and overlays do not reset scroll; sidebar selection/reveal, drag scroll, editor caret clearance and viewer/picker local scrolling remain separate interactions. This supersedes only the scroll restoration clauses of the historical per-page session decision. Source candidate; native verification pending.

### Explicit editor scroll admission — owner-approved 2026-12-14

Arrow/keyboard navigation, caret-advancing edits, targeted destination reveals and deliberate drag autoscroll retain their existing owners. Root and nested page-owned caret requests share admission in caretReveal.ts using CM6's existing transaction scrollIntoView channel; pointer selection, focus, passive changes and superseded requests never acquire a reveal. Root admitted requests retain native clearance and nested admitted requests retain measured page/table geometry. Standalone editors retain native behaviour. Escape enters/exits selection or dismisses source/menus without reveal; Edit/Hide source is presentation, not navigation. Ordinary semantic pointer entry publishes the selected target before reacquiring CM6 focus; pointer menus do not generically restore an old root text caret, while existing scoped semantic focus and keyboard return remain. No scroll snapshot, restoration pass, timers, new document state or page-scroll owner. Native DOM selection and layout anchoring are distinct from CM6 scroll-handler admission; first-action reproduction remains necessary.

### Conditional page bottom fade — owner-approved 2026-12-14

Paint the existing shared page bottom mask only when the direct page scrollport has data-page-scrollable, as determined by usePageScrollClearance's existing 96px content-stop rule. Applies across shared Page consumers. The fade stays enabled throughout the scrollable state (not a scroll-position indicator). No change to trailing clearance, caret/drag insets, sidebar fade, note-embed mask or scroll ownership. Native visual verification pending.
