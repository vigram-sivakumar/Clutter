# Synchronisation and external reconciliation

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not use this draft to resolve a disagreement by changing runtime behaviour.

## Current reconciliation API and proof boundary

[VaultSyncService.ts](../../apps/app/src/core/vault/sync/VaultSyncService.ts) exposes dispose(), hasPendingOperations(), whenIdle(), reconcileKnownPath(absolutePath, admitted?) and reconcileKnownRelocation(id, from, to, admitted?). The optional AdmittedScope is the existing actual lease, not a permission to create a nested one. A disposed Space rejects known-path requests; disposed relocation recovery returns without work.

Known-path ingress reuses the same interpretation as watcher reconciliation. If a newly created file lies beneath an unknown directory, it reconciles the topmost unknown ancestor; the managed Task Inbox is the exact internal-file exception. Scope selection is re-evaluated after admission, folder metadata markers map to the folder scope, and the actual identity path is included for queued known-page/folder events. Already-admitted ingress bypasses a waiting watcher lane to avoid self-deadlock. Partial Gate relocation uses the acknowledged identity/endpoints and reconciles both, not a fresh rename request.

### Identity and absence

- A paired watcher move remains a hint. Reconcile kinds, tracked ownership and identity evidence. Identity discovery requires the real scan footprint; a root-wide observation may expand admission to root. Reuse an existing complete scan or one observation's cached listings/identity reads only inside that observation. Do not keep a durable relocation index.
- Existing-root read/list failures propagate; they are not proof that an old file or identity disappeared. If no eligible unique destination is found (or a proven candidate's move is refused), the old page is removed only if still tracked at the vanished path. Reconcile an untracked refused destination separately. The managed Task Inbox is not eligible for relocation-by-id. A genuine same-id copy with original still present must not become a move.
- Current implementation has separate folder relocation discovery, including persisted .folder.md identity. Do not extend a note's identity proof to arbitrary markerless folders or resources. Resource reference automation remains limited by ADR-084's identity evidence.
- Metadata repairs operate through existing shared helpers and conditional writes; a refused stale repair schedules bounded per-path reconciliation (three within 30 seconds). Do not overwrite a newer file or spin forever.

### Confirmed external relocation facts

ConfirmedRelocation contains kind ('page' or 'folder'), id, oldPath, newPath. The watcher-origin observation captures pre-move baseline/expected destination and checks installed current identity, unchanged archive/status eligibility, positively confirmed old-path absence and destination persisted identity. Recheck installed state after endpoint reads. Failed or uncertain proof emits no fact; an installed fact may survive a partial unrelated failure. Scope and identity operation release precede delivery to the Application's existing reference owner; register follow-up before idle waiters resume. Known-path ingress and Gate recovery do not create duplicate external intents. Application independently guards exact source/dependency evidence at the actual mutation boundary. No shared cross-process lease, IPC event bus or exactly-once claim.

Located evidence: [Sync tests](../../apps/app/src/core/vault/sync/VaultSyncService.test.ts), [cross-instance moves](../../apps/app/src/core/vault/sync/VaultSyncService.crossInstanceMove.test.ts), [archive in flight](../../apps/app/src/core/vault/sync/VaultSyncService.archiveInFlight.test.ts), [stale repair](../../apps/app/src/core/vault/sync/VaultSyncService.staleRepair.test.ts), [folder move](../../apps/app/src/core/vault/sync/VaultSyncService.folderMove.test.ts). Source inspection only; the complete event/scan/repair matrix and independent process evidence remain to be reconciled.


## Contract summary

**Owner:** `VaultSyncService`. Reconcile observed filesystem state into Vault; do not originate independent Markdown body mutations. Watcher events are hints. Identity, endpoint and complete admitted observation determine what can be installed. Known-path reconciliation is not a second app persistence facade. Confirmed relocations are facts handed off after admission and identity-tail release; the application reference owner performs guarded reference maintenance through the existing Gate.

See [persistence](persistence.md) for the shared scope owner and [read models](read-models.md) for projections of installed state. Relevant decisions: [ADR-043](../adr/043-sync-never-trusts-a-paired-rename-destination.md), [ADR-071](../adr/071-cross-instance-note-moves-relocate-by-page-id.md), [ADR-083](../adr/083-overlapping-path-operation-admission.md), [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md).

## Reconciliation before cutover

Source at the pinned revision: [VaultSyncService](../../apps/app/src/core/vault/sync/VaultSyncService.ts) exports `ConfirmedRelocation`, `dispose`, `hasPendingOperations`, `whenIdle`, `reconcileKnownRelocation` and `reconcileKnownPath`, the latter two with optional admitted scopes. The original API example does not list all lifecycle and admitted reconciliation entrypoints. Review retirement of old self-write suppression and the exact uncertainty-versus-absence rules, scope expansion and release ordering against the final M2 ledger. Do not infer a missing identity from incomplete or unreadable observations, or treat an independent process as sharing a lease. The original statement that removal follows a refused move must be reconciled with later evidence requirements before cutover.

## Existing specification extraction

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [4. Sync](frozen-specification.md#4-sync)

## Observation, convergence and relocation evidence matrix

[VaultSyncCoordinator](../../apps/app/src/core/vault/sync/VaultSyncCoordinator.ts) serializes per page-id, folder-id or fallback path key; rejection does not poison the next operation; settled entries are removed. The shared scope owner additionally excludes overlapping physical footprints. afterRelease is synchronous registration, not a callback to await. VaultSyncService re-resolves current identity path and affected scopes, including folder markers, before domain work. A known-path request propagates failure to its caller; watcher dispatch is observation, not a command to rename/delete. Already-admitted known ingress or recovery uses the actual held scope and no nested lane that waits on itself.

| Observation | Required interpretation |
| --- | --- |
| created / changed / deleted | Re-read actual path/kind/content; add, refresh or remove through the existing interpreter. Coalesced directory changes must converge without relying on event naming. |
| paired moved | Treat both paths as hints; verify identity/kind/ownership and actual endpoints; if refused reconcile both, not trust destination. |
| vanished tracked page | Managed Task Inbox excluded from relocation discovery; other pages seek one eligible untracked persisted-id candidate with root scope; if no accepted move, remove only still-tracked vanished identity, and reconcile untracked refused destination. |
| observed duplicate id | Original still present is not relocation; use existing duplicate/parent reconciliation policy; ambiguous/unreadable evidence cannot establish a confirmed rewrite receipt. |
| observed folder relocation | Marker identity and actual descendant paths, not guessed translation. Markerless folders may converge in the model without proving reference rewrite identity. |
| identical page observation | Same defined fingerprint and same creation/modification times: no replace/notification. Changed times may rebuild; changed bytes may converge clean session. |
| clean vs dirty open editor | Clean session adopts installed body and fingerprint atomically through publishInstalled; dirty session keeps original content and base, no guessed merge. |
| archive/template/tag metadata | Use existing metadata owners and conditional repair, not a new body writer; stale repair uses bounded reconciliation then watcher. |
| known ingress / Gate partial recovery | Same disk interpreter; no external rewrite receipt merely because app requested reconciliation. |

[confirmFileMissing](../../apps/app/src/core/vault/sync/confirmFileMissing.ts) proves absence only if parent exists and a successful listing lacks the NFC-normalized case-folded name. Missing/unreadable parent, false/uncertain existence answer or listing error is not proof. confirmPathOrAncestorMissing may prove a missing containing directory by ascending within known Space; existing endpoint or missing root is not positive absence. Admit actual ancestor listing footprint. These strict proof rules are used for destructive record cleanup and relocation receipts; do not incorrectly characterize every permissive model-observation branch as providing the same proof.

### External reference receipt proof (ADR-084)

The source has two different uniqueness boundaries: model relocation discovery indexes untracked candidate pages; strict receipt proof indexes all persisted public identities including tracked paths and distinguishes page from folder-marker identity. Complete actual root observation with lazy shared identity reads is required for the latter; a permissive parsed scan or root-loss result is not enough. Cache listing/identity reads only per observation, never persistent index.

captureRelocationBaseline ignores equal and case-insensitive-equal endpoints, internal paths and paths outside the Space; case-only receipts are explicitly unsupported at this revision. Require root scope before model transition. Capture source/descendant old paths, unique expected actual destination and status only when positive old path/ancestor absence is established. Capture application source baseline before first proven transition. After the operation, finishRelocationObservation independently checks installed path equals expected path, status and archive membership unchanged, confirms old absence again, reads persisted destination page/marker id and rechecks installed model. Unverified descendants produce no fact; independently proven installed facts can survive later unrelated failure. Release admitted scope and coordinator operation before delivering facts; register follow-up synchronously before idle waiters. Disposed observers do not deliver. No known ingress/Gate recovery duplicate receipt.

Resource identity remains path-derived without stable native identity proof. Matching bytes, timestamps, a paired event or a proven containing-folder marker cannot establish identity of arbitrary binary descendants. External asset WikiLinks, embeds, Markdown images, note/folder covers and avatar remain unchanged; no case-only, markerless/ambiguous, across-Space or closed-Space inferred rewrite. Preserve intentional asset-move policy separately. This is the recorded ADR-084 C limitation, not feature parity for every rename.

Located evidence: [coordinator](../../apps/app/src/core/vault/sync/VaultSyncCoordinator.test.ts), [cross-instance move](../../apps/app/src/core/vault/sync/VaultSyncService.crossInstanceMove.test.ts), [folder moves](../../apps/app/src/core/vault/sync/VaultSyncService.folderMove.test.ts), [archive metadata](../../apps/app/src/core/vault/sync/VaultSyncService.folderArchiveMetadata.test.ts), [archive in flight](../../apps/app/src/core/vault/sync/VaultSyncService.archiveInFlight.test.ts), [stale repair](../../apps/app/src/core/vault/sync/VaultSyncService.staleRepair.test.ts), [tag metadata](../../apps/app/src/core/vault/sync/VaultSyncService.tagMetadata.test.ts), [template marker](../../apps/app/src/core/vault/sync/VaultSyncService.templateMarker.test.ts). These sources were located, not executed. Full scan/repair consumer and native event acceptance still required.
