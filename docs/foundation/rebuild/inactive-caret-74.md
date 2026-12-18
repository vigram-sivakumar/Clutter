# Stable inactive body caret74

17 November2026. Records builds 74 and 75 following the build 73 trace.
The user passed the build 75 first-click retest. No-caret bulk deletion is preserved.

## Trace finding and correction

74 analyzes the actual73 native trace:156 events,12,002ms,dropped0. The report
is usable; no recollection needed. Save/sync repeatedly left/re-entered block mode
and transparent/normal caret colour BEFORE the first post-delete click at5025ms.
One focus/selection restoration at5026ms; normal caret state by5027ms, no subsequent
JS focus/selection writes through12002ms. This does NOT establish a post-click JS
reset loop or measure native caret paint.72 remains native FAIL.

74 removes the live transparent caret from empty/no-caret body mode: editor becomes
noneditable but keeps keyboard focus/tabindex. Public key handlers still own commands;
selected nonempty body blocks keep normal copy behavior. Text click restores editable
TextSelection. Existing Y guard uses an internal AllSelection-derived presentation
shield, preserving body mode/editability through remote restores and preventing its
own selection dispatches re-entering protection. Saved BodyBlockSelection model,
Core/history/save and object67 semantics unchanged. Redundant already-focused focus
call and transparent caret CSS removed. No blink animation, timers, native OS branch,
private binding mutation, dependency change or second semantic owner.

Build 74 failed the Mac retest. After deleting all body blocks, the first click
left the caret without its normal blink. Clicking outside and back restored it.
Build 75 restores the editable text selection before focusing the editor. If the
inactive editor already held focus, it releases and reacquires focus once during
that click. The user subsequently reported PASS on the requested build 75
first-click retest. This is scoped native confirmation of that transition.

## Completion review

One shared PM selection adapter and public Y guard; no React editable-DOM mirror,
new focus wrapper, separate clipboard implementation, schema or persistence change.
The transient shield is internal, synchronous and never saved; accepted content is
still authoritative through one Core/SpaceService. Empty body keyboard routing uses
existing public handleKeyDown handlers because PM skips edit handlers when noneditable.
Superseded transparent-caret rule and guard roundtrips are removed. First-click native
paint was not established by these source tests; the build 75 user observation
above supplies the scoped native result.

New regressions exercise actual mounted EditorViews, save/reconcile and real MCP
write/CLI read, including every intermediate guarded transaction remaining inactive.
Keyboard selection, copy excluding title, Delete/Escape and context Undo/Redo pass.
Existing pointer regression verifies visible editable text state before mouse-up,
unchanged CLI/MCP accepted head on click, then immediate typing. Wider results recorded
in evidence/inactive-caret-74.json relative to foundation root.

Validation74: full225 tests PASS (0 failures), including2 new regressions and real
CLI/MCP processes.12 prior focused selection/object cases PASS. Strict Core/runtime
TypeScript and57-source boundary audit PASS. Native build/blink NOT inferred.

## Build 75 verification

Ten editor checks and the production select-all/delete/undo/save/reopen check passed.
The pointer regression covers entry from focused and unfocused inactive states and
from a focused block selection. Existing CLI/MCP clients see the same accepted
document after focus returns. TypeScript and the 57-source boundary audit passed.
The existing editor selection adapter owns the transition. Core, save, history and
platform boundaries remain as designed. The build 75 user retest passed as recorded above.
