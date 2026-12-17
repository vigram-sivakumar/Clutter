# Clutter Structured continuation

## Mandatory branch handover

Use library-provided behavior wherever available. Before implementing an interaction,
inspect the installed library's public APIs/plugins and defaults. Do not build a
custom replacement or fallback. If the required behavior is unavailable, or conflicts
with an approved behavior, stop and ask the user. The implementation rulebook owns
the [library integration rule](docs/foundation/AGENTS.md#library-provided-behavior).

Before substantial work, create or reconcile the root `WORK_IN_PROGRESS.md`
on the authorized task branch. Maintain it automatically at each decision,
finding, checkpoint, blocker or verification change. Read it when resuming and
check its claims against Git, source, approved decisions and evidence. Follow
the complete [task ledger lifecycle](docs/foundation/AGENTS.md#task-ledger-and-ai-handover)
in the implementation rulebook, including its status distinctions, commit and
read-only rules. This temporary ledger is not a second decision authority.
Do not merge it into main; delete it by a normal commit after transferring
lasting facts, verify the exact candidate and obtain the user's merge approval.

Read docs/foundation/START-HERE.md, docs/foundation/rebuild/stage3-ux.md,
docs/architecture.md and docs/development.md.
Confirmed product behavior is in docs/foundation/product-contracts.md and
docs/foundation/table-interaction-contract.md. docs/foundation/AGENTS.md owns working rules.
The user authorized complete removal of old architecture, not a compatibility project.
Do not resurrect the retired CM6/full-or-compact Markdown/vault/persistence pipeline.

Stage3 execution order and acceptance: docs/foundation/rebuild/stage3-implementation-plan.md.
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
that click. This is a targeted focus workaround. The native blink is pending retest.

MANDATORY ON EVERY CHANGE: follow the completion review in docs/foundation/AGENTS.md.
This includes the integration-evidence requirements: required framework styles/assets
must reach the emitted app, and native presentation claims need native evidence.
Remove superseded paths; check for duplicate owners/implementations and boundary
violations; verify UI/CLI/MCP share the accepted Core/persistence path. Record relevant
real CLI/MCP checks and distinguish automated evidence from actual Mac observations.
Do not declare completion without this review, even for a small correction.

Build 75 caret retest passed on macOS. Build 76 uses shared block selection for
multiline title paste. See the current checkpoint and stage3 UX rules.
