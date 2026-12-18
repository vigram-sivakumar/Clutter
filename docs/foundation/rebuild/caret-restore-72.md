# Caret re-entry72

17 November2026.71 requested select-all/body/title check works. User reports slow/
faded/odd initial caret blinking after bulk delete then clicking editor. This is not
an intended delay. No-caret bulk-delete mode is preserved; the assistant's alternate
proposal to show caret automatically was not implemented.

## Source correction

71 resumed text only in handleClick after mouse-up, and required a depth1 hit. Root
boundaries (for example below an empty paragraph) were rejected until later browser
selection normalization. Public hit testing on mouse-down now resolves normal text
positions/boundaries, focuses first then publishes one visible pointer selection.
Default PM/browser dragging and multi-click handling continue. Same helper provides
handleClick fallback; no competing click/cursor implementation. Direct object/nested
modes are not intercepted; clicking body whitespace cannot select the title. No new
paragraph is silently created on background click.

The existing Y before/after selection guard previously ran for selection-only view
updates too, because the binding opens Y transactions while syncing selection. Scope
its protection to potentially document-changing replica operations: local doc-changing
transactions, accepted remote applies, context Undo/Redo. Pure mode/focus updates
never need a temporary AllSelection shield. Actual document changes retain stable-ID
node/body selection protection; no extra manager, private binding patch or Y fork.

This addresses source transition timing. Native event trace/paint was not captured
in Linux. The native retest below failed. No
production delay, forced cursor colour, synthetic blinking CSS or OS-specific path.

## Subsequent result

Build 72 did not resolve the native first-click blink. The diagnostic trace is
recorded in [build 73](caret-capture-73.md), and the later accepted transition
in [the build 74/75 record](inactive-caret-74.md).

## Verification and mandatory completion review

220 full Linux tests PASS;12 focused selection/object tests PASS. Strict Core/runtime
TS and57-source boundaries PASS. New tests capture selection-only dispatches with no
AllSelection roundtrip; after bulk deletion a public boundary hit on mouse-down yields
exactly one visible TextSelection before mouse-up, removes hidden-mode classes,
repeats without oscillation and types immediately. Real CLI/MCP reads confirm clicks
leave accepted document head unchanged. Existing actual-change Undo/Redo, remote
selection protection, object and production UI regressions remain passing.

Hit coordinates are controlled through the public test API; jsdom does not paint
native blinking/colour. One shared resume helper replaces
late-only click logic; createViewSelectionGuard replaces old unscoped guard function,
no leftover alias or second history/selection owner. No CSS/schema/Core/runtime/native/
UI component/dependency/lock change; formatting and delete policy unchanged.

## Failed native retest 72

User still observes2–3 rapid blinks before normal cadence. Clarification: ONLY first
click after deletion of ALL body blocks. This was a failed native correction,
followed by the trace and accepted build 75 correction linked above.
