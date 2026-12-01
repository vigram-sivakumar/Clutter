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


## Durability vocabulary — corrected guarantees and exclusions

Use Committed/Durable/Reconciled in every persistence, editing or Sync decision, identifying which stage changes and which guarantee is affected. The [original durability model](../durability-model.md) is retained; the following corrects stale portions of that model rather than introducing new guarantees.

**Committed:** body keystrokes and ordinary app body transforms through PageOperations.commitEdit create immutable DocumentSession revisions without waiting for persistence. Title/description are facade-owned committed scalar channels, not DocumentSession revisions. Refused archived/structural edits do not commit. Draft and uncommitted input must be distinguished from installed durable entities. Commitment alone does not prove storage access, disk space, successful later write, crash survival or recovery. Existing CM6 undo/redo is user editing history (including table history and template effects); the old claim that undo/redo does not exist is superseded by the editor decisions. There is still no retained saved-content version history.

**Durable:** native writer outcome and Gate installation are separate from absolute physical survival. Ordinary supported local APFS, not a claim about every filesystem/cloud-managed location. No in-place desktop fallback. Not committed stays dirty; committed with unconfirmed durability is installed/marked saved while recovery protection stays and flush-only confirmation runs; uncertain remains protected/dirty and is inspected before another write. Native per-path locks do not coordinate arbitrary external writers; final check-to-rename race remains, and admission is in-process only. No general merge, multi-file atomicity, corruption detection or automatic remote copy. User permanent delete uses native Trash, with no hard-delete fallback; OS recovery is not Clutter-managed version history. Preserve historical sandbox qualification until applicable exact native evidence is reconciled.

**Reconciled:** actual current endpoint observations, including known-path requests and watcher hints/echoes, reach the shared admitted Sync parse/install path. Identical bytes and file times can be no-op; uncertain absence does not prove deletion. Reconciliation is eventual local in-memory consistency under successful observations, not extra durable protection, a cloud-sync or conflict-merge engine. An external failure that never writes bytes is not recoverable through Sync. Legacy SelfWriteRegistry references in original model are historical after ADR-083.

## Recovery snapshot boundary

[RecoveryJournal.ts](../../apps/app/src/core/recovery/RecoveryJournal.ts) observes existing RecoverySource recoverableState, unsavedPageIds and subscribeUnsaved. Default debounce 1 s, maximum wait 2 s plus write time, failed snapshot retry 5 s, maximum three retries. start, recheck, flush, discover, adopt, removeEntry, protectAll and snapshotNow are existing journal operations; preserve exact per-session ownership, successful snapshot proof and native storage failure handling. A completed readable snapshot is a separate app-data safety net, not a new vault write path or source of truth.

[RecoveryRecord.ts](../../apps/app/src/core/recovery/RecoveryRecord.ts) version 1 format clutter-recovery carries vaultKey, pageId, kind page/draft, capturedAt/optional sequence, label, nullable pagePath, optional body snapshot (Markdown/revision via nullable field), nullable title/description, base and nullable draft descriptor. Parser validates records; session-tagged filename separates application sessions. Do not write or apply unvalidated recovery contents as canonical notes. Startup discovery classifies records against disk; user explicitly chooses recovery, conflicts/missing source recover as new note rather than overwrite. Unconfirmed committed durability retains recovery until confirmation. Failed/unfinished snapshots and newer edits are not guaranteed recoverable; no guaranteed power-loss protection.

Actual record validation, classification/adoption/removal, native recovery storage, and ADR-063 uncertainty/flush-only outcome handling remain to be mapped clause-by-clause to tests. The current journal constants and record shape have been checked; no recovery simulation or native verification was run. ADR-062 remains Proposed in original header despite subsequent implemented behavior/evidence.

## Exact native outcome and retry policy

[AtomicWriteContract](../../apps/app/src/core/vault/atomicWrite/AtomicWriteContract.ts) defines separate request refusals, write outcomes, inspection and confirmation results. Request refusal codes are invalidVaultRoot, invalidPath, outOfScope, unauthorizedWindow; an unexpected protocol response is not a proven disk outcome. Native committed carries replaced (existing/created), durability, confirmedByInspection, metadataNotes and leftovers. NotCommitted carries reason, detail and leftovers. Uncertain carries detail and recoveryPaths. Do not collapse these to a Boolean or treat leftovers as permission for generic cleanup.

| Actual outcome | Caller boundary |
| --- | --- |
| committed / confirmed | Write succeeds; native strongest flush requests succeeded, not universal power-loss proof. |
| committed / unconfirmed | Write succeeds; register exact path/content attempt with durability tracker; recovery remains protected; confirm by flush only, never rewrite just to close the gap. |
| notCommitted | Throw AtomicNotCommittedError; this operation did not modify destination. Keep unsaved work; retry only according to typed policy and actual intent. |
| uncertain | Record pending doubt per path; inspect immediately and before later write; do not blind retry or delete recovery paths. |
| inspection refused, failed or throws | Retain uncertainty; AtomicUncertainError; next request must inspect first. |
| inspected holdsAttempted | Recognize visible installation; track unconfirmed durability; do not claim confirmed flush. |
| inspected holdsPrevious | Pure policy permits retry with original intent; replace/upsert with observed previous bytes becomes conditional. |
| inspected holdsOther | Normally conflict; exception when listed operation-owned temp still holds attempted bytes, proving its rename did not occur. Retry decision does not authorize overwrite of arbitrary newer content. |
| inspected missing | Create/upsert can remain their original intent; replace/replaceIfContent becomes targetMissing and must not recreate. |

Important implementation distinction: [AtomicWriteFileSystem](../../apps/app/src/core/vault/atomicWrite/AtomicWriteFileSystem.ts) currently invokes inspection with previous:null, uses [decideAfterUncertain](../../apps/app/src/core/vault/atomicWrite/uncertainWritePolicy.ts) to classify the earlier attempt, and does not automatically execute its returned retry request. An immediately proven noncommit becomes io (or targetMissing for replace of missing file); a later caller's own stated intent is passed to the writer only after prior doubt is settled. A conflict clears the doubt but refuses that attempt; it is not a new permission to overwrite. Preserve upper-level actual conditional base checks. The pure helper's previous-content branch is not evidence that the current wrapper samples previous bytes. This qualifies older ADR wording; no behavior change or approval to broaden retry.

The provider has per-path request tails, rejection does not poison subsequent work, and the seal is checked at submission, after queue wait, after readiness, and immediately before native write after doubt inspection. Do not report an already-invoked write as failed merely because later lifecycle sealing occurred. Missing explicit write intent rejects. Reads, moves, Trash, binary operations remain inner provider responsibilities.

### Typed retry and presentation

The actual permanent NotCommittedReason set is readOnlyTarget, unsupportedSymlink, notARegularFile, invalidTarget, outOfScope, unsupportedOperation, unsupportedFilesystem, staleExpected, targetMissing, destinationExists. The other current reasons (insufficientSpace, permissionDenied, targetChanged, metadataPreservationFailed, destinationAppeared, io) are not in this set. This is typed retry eligibility, not a promise that retry will help or that a create may become replace. Preserve separate destination allocation policy. [atomicWriteErrors](../../apps/app/src/core/vault/atomicWrite/atomicWriteErrors.ts) classifies staleExpected and AtomicExternalChangeError as changed-on-disk, AtomicUncertainError as unverified, unsupportedFilesystem/unsupportedOperation as unsupported-location, other failures as failed. Atomic uncertainty and external-change failures bypass automatic save retry. isWriteConflict is the narrower staleExpected/destinationExists read-modify-write predicate; do not treat every write refusal as mergeable.

### Flush-only lifecycle

[DurabilityTracker](../../apps/app/src/core/vault/atomicWrite/DurabilityTracker.ts) creates a distinct attempt id even for identical bytes (A→B→A). It requests confirmDurability(path, exactContent) with 2/4/8/16/30-second backoff; confirmed retires only that attempt. Superseded/missing also retire that attempt without asserting other content is durable. Unconfirmed/refused/failed/throw consumes the bounded confirmation budget, then the pending entry remains. settleOnce performs one confirmation attempt for outstanding entries without scheduling another; dispose cancels timers. The live tracker is path-keyed and its pendingPaths/hasPending observation protects recovery; [DurabilityLedger](../../apps/app/src/core/vault/atomicWrite/durabilityLedger.ts) models attempt-specific protection, not one content-only bit. No newer revision is blessed by an older confirmation. Gaps are fileFsyncOnly, directoryFsyncOnly, fileSyncFailed, directorySyncFailed. Confirming is not saving again.

Located evidence: [atomic error policy](../../apps/app/src/core/vault/atomicWrite/atomicWriteErrors.test.ts), [provider](../../apps/app/src/core/vault/atomicWrite/AtomicWriteFileSystem.test.ts), [tracker](../../apps/app/src/core/vault/atomicWrite/DurabilityTracker.test.ts), [recovery invariants](../../apps/app/src/core/vault/atomicWrite/recoveryInvariants.test.ts), [page atomic save](../../apps/app/src/core/application/page/PageOperations.atomicSave.test.ts), [simulated writer](../../apps/app/src/core/vault/atomicWrite/InMemoryAtomicVaultWriter.test.ts). Located sources, not new test results. Remaining recovery-record adoption/classification and actual native outcome fault-injection acceptance must be kept distinct.
