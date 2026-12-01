# Composition root and application lifecycle

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Application wires concrete services and shared collaborators, attaches them only when prerequisites exist and coordinates Space startup, quiescing, draining and sealing. Do not reintroduce policy duplicated in composition. The shared InFlightPaths instance serves Gate, Sync and admitted ingress. Application owns lifecycle admission and active-work tracking; existing facades own domain operations. See [platform](platform.md), [application](application.md), [persistence](persistence.md) and [spaces and workspace](spaces-and-workspace.md).

## Reconciliation before cutover

[Application](../../apps/app/src/core/application/Application.ts) constructs one InFlightPaths, EffectivePageState, TagOperations and MediaImports. `open(options: { startup?: StartupBehavior } = {})` accepts `last-opened-note` or `todays-note`; the original future-strategy wording is stale, but do not invent the proposed empty-workspace option. Source admission states are `open`, `quiescing`, `sealed`; preserve revalidation and refusal for queued work, root loss, registered continuations and final drain. Tag/Archive cleanup and media ownership were clarified in M5; reconcile the full accepted ledger and actual consumers before replacing the original wiring contract. Do not turn the composition root into a second facade.

## Current startup and shutdown boundaries

[Application.ts](../../apps/app/src/core/application/Application.ts) static bootstrap(rootPath, normalizeMarkdownForSave?, options?) returns Promise<Application>. Options parsedNoteCacheBackend and recoveryStorage can be null to disable, omitted selects native stores under Tauri and none in web. Native LocalVaultProvider versus disposable in-memory web provider is composition decision; raw providers do not suppress path-only watcher echoes. The existing normalization hook is injected, not a core-to-editor import; production table save policy preserves exact source. Internal attachVault completes wiring before open, no second pre-Vault Gate or UI-owned attach step.

open({startup?}={}) ensures desktop access, registers asset scope, starts watcher, restores eligible view or fallback, starts recovery journal/discovery, attaches workspace-session persistence after restoration and schedules existing tag cleanup. Distinguish the lower-level omitted startup option default last-opened-note from the UI preference default todays-note; the caller supplies preference. Restore/fallback error is logged; boot continues. Today's note fallback computes deterministic path at that moment, opens existing page or draft, no eager Daily Note directory/content scaffolding. Welcome provisioning is separate explicit lifecycle (ADR-067/070); not unconditional boot creation. Opening required reserved navigation locations can materialize infrastructure only through existing facades.

quiesceForRename({timeoutMs?,signal?}={}) refuses closed/lost/non-open Space as busy and missing seal capability as unsupported. Quiescing admits no new independent write-producing work; established continuations, Gate/Sync drains and current save state require their existing proofs. Sealed is terminal for writes, not a transient setting. Root loss may seal without safe flush destination. close() is idempotent, changes open to quiescing, removes root observation, cancels disposable cache work without waiting on it. When root exists and not sealed, flush page/folder channels first (including draft promotion), workspace session second, shared workspace-state writes, then bounded joint idle drain of Sync, active writes/cleanup and Gate. Re-sample because admitted follow-ups can be registered during drain. A lost/sealed Space skips flush; do not reconstruct missing root. Exact close teardown, timeout/cancellation, root verification and rename refusal/rollback matrix still requires inspection; the source excerpts establish these boundaries, not a new successful native verification.

## Existing specification extraction

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [11. Composition Root](frozen-specification.md#11-composition-root)
