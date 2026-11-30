# Durability and recovery

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not use this draft to resolve a disagreement by changing runtime behaviour.

The existing [durability model](../durability-model.md) defines three distinct stages. This draft preserves their conceptual boundary while identifying historical statements that need correction before retirement.

| Stage | Guarantee | Does not guarantee |
|---|---|---|
| Committed | Authoritative live revision or committed field value in memory | Survival of crash or power loss; successful later persistence |
| Durable | Native write outcome and installation interpreted under the Gate and atomic writer contract | Multi-file atomicity; guaranteed physical survival; successful recovery from every failure |
| Reconciled | Domain observation and installation of filesystem changes by Sync | Cross-process shared memory, immediate convergence or a distributed transaction |

## Write outcomes

[ADR-063](../adr/063-atomic-vault-saves.md) makes atomic text saves the in-force desktop saving system. Distinguish not committed, committed with confirmed or unconfirmed durability, and uncertain outcomes. A not-committed save stays dirty; installed bytes with unconfirmed durability retain recovery protection and use flush-only confirmation; uncertainty requires inspection before another write. No in-place text-write fallback, guessed success or blind retry. [ADR-069](../adr/069-volume-type-is-read-without-a-disk-space-api.md) amends the volume-type probe, not the supported-volume safety check. [ADR-082](../adr/082-queued-page-write-intent-and-session-base.md) and [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md) establish dequeue-time base/intent and guarded publication constraints. See [persistence](persistence.md) and [sync](sync.md).

## Recovery journal

The recovery journal is an app-data safety net, not a vault writer, version history or autosave substitute. [RecoveryJournal](../../apps/app/src/core/recovery/RecoveryJournal.ts) defines the 1,000 ms debounce and bounded snapshot cadence. [TauriRecoveryStorage](../../apps/app/src/core/recovery/TauriRecoveryStorage.ts) routes write/remove through constrained native recovery commands; [RecoveryOperations](../../apps/app/src/core/application/recovery/RecoveryOperations.ts) classifies recoverable, conflict, missing-note and draft outcomes. Recovery is offered, not automatically applied to overwrite the user's file. Only a completed readable snapshot protects edits; later edits and power-loss survival are not guaranteed. Preserve conflict handling and the recovery-cleanup conditions in the original model and ADR-062/063.

## Reconciliation before cutover

The original model's statement that undo/redo does not exist is stale when applied to the editor: CodeMirror owns user history, not a persistent document revision log. The old description of title commits as DocumentSession transactions needs reconciliation with PageOperations-owned title/description channels. ADR-062 is marked Proposed despite implemented recovery mechanisms and later owner-reported native evidence; do not silently promote its approval status. Preserve exact supported-volume, atomic outcomes, cleanup, recovery timing, archive/Trash, and out-of-scope guarantees. No new guarantee is created by this draft. Read the full original model and [architecture acceptance ledger](../architecture-simplification-progress.md) before cutover.
