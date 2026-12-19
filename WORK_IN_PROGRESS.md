# Shared Entry focus correction

Base: main06007769a; isolated testing worktree. User authorizes this shared
focus fix on main and requests a push without running main regression tests.

Owners: shared Entry CSS and shared interaction/inputModality. UI/Features
presentation only (frozen specification section12); no content operations,
Vault/Persistence Gate, editor, workspace or native API changes.

Root causes: unrestricted focus-within reveals actions after pointer exit;
every keydown, including Meta alone, enables keyboard styling on the focused row.
Use existing focus-visible and document modality, preserve sequential action
reachability/row focus/selected state/open-menu forceHover. Ignore modifier-only
mode changes, preserving normal Tab and shortcut handling. No new owner or
listener, package or specification amendment.

| Scope | Existing path | Evidence / limit |
| --- | --- | --- |
| Actions | Entry CSS | same shared-owner correction as Structured; preserve keyboard nesting and forceHover |
| Modifier keys | inputModality keydown | keep mode/focus, clear stale Tab provenance; updated coverage authored |
| Consumers | all shared Entry and modality consumers | source-reviewed; no sidebar-local override |
| Verification | source/diff review | main regressions explicitly not run at user request; native gestures not verified |

Tests: migrate Entry's focus selector assertions to scoped keyboard reveal; add
portable modifier/Tab behavior coverage at the actual shared input tracker.
No tests executed in this checkout. Linux and native paint evidence unclaimed.
Self-review performed; no independent review claimed. Latest user instruction
supersedes ordinary final regression execution for this requested publication.

Next: review exact source diff, commit candidate with this ledger, move permanent
status to testing guide, remove ledger by normal commit, fast-forward/push main.
