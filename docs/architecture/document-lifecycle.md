# Document lifecycle and committed edits

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not use this draft to resolve a disagreement by changing runtime behaviour.

## Contract summary

**Owners:** `DocumentRegistry` and `DocumentSession` own open body identity/revisions; `SaveCoordinator` owns save lifecycle and timers; `PageOperations` brokers mutations and owns committed field channels. `DocumentEditing` is not an independent persistence service. A meaningful draft promotion uses the existing facade and Gate; an unopened body mutation follows the broker's durable transform path. A guarded installed-body publication is an acknowledgement, not a second save or edit entrypoint.

See [persistence](persistence.md), [read models](read-models.md) and [durability](durability.md).

## Reconciliation before cutover

Source at the pinned revision: [SaveCoordinator](../../apps/app/src/core/engine/SaveCoordinator.ts) defines a 2,000 ms autosave debounce, 30,000 ms ceiling and retry delays of 2,000, 4,000, 8,000, 16,000 and 30,000 ms. Separate save-channel and installed-edit acknowledgement APIs exist. [EffectivePageState](../../apps/app/src/core/application/page/EffectivePageState.ts) observes session lifecycle and committed fields. `DocumentRegistry.subscribe` is implemented; the old pending-Phase-11 comment in the preserved API is stale. Exact registry/session method signatures, draft promotion, field channels and close/drain rules require reconciliation with sections 6/11 and ADR-017/037/059/080/081/082/084. Editor undo/redo is owned by CodeMirror history; do not describe a future revision-log implementation as current behaviour.

## Current registry, session and save API

[DocumentRegistry.ts](../../apps/app/src/core/engine/DocumentRegistry.ts) has subscribe(listener), open(id,initialContent), get(id), getAll(), close(id), isOpen(id), clear(), size. Existing session identity wins and initialContent is ignored on repeat open. Close/clear marks sessions Disposed before removing membership and notifying; absence alone must not leave stale timers/callbacks acting on a live session. Registry has no Page/Vault or Workspace dependency, may hold draft IDs.

[DocumentSession.ts](../../apps/app/src/core/engine/DocumentSession.ts) owns currentRevision/savedRevision, lifecycle state, revisionNumber/id/isDirty and disk fingerprint. commit(DocumentTransaction) returns exact current immutable revision on equal Markdown, otherwise advances and notifies; Disposed remains inert. beginSave enters Saving; markSaved(revision) advances saved revision and returns Clean lifecycle, but a newer committed revision may still be dirty. Clean state alone is not proof all work saved. markSaveFailed preserves current revision and enters SaveError; markDisposed terminal. publishInstalled(transaction,fingerprint) is the ADR-084 guarded publication path: advance exact installed body if changed, assign saved base and Clean together before notifying. It is not an ordinary speculative edit.

[SaveCoordinator.ts](../../apps/app/src/core/engine/SaveCoordinator.ts) owns per-key debounce and ceiling timers (default 2s/30s), optional overrides, retry scheduling (2/4/8/16/30s), and in-flight revision/channel matching. New edit resets debounce, does not restart ceiling or replenish retry budget; cancels pending retry but retains attempts. Successful matching save resets retries; cancel debounce/ceiling only when caught up, else existing PageOperations requestSave loop drives latest revision. Evaluate executes only dirty Clean/SaveError; suppress Saving, Disposed, Conflict, Loading. beginSave captures actual revision; completeSave/failSave guard exact tracked object; stale completions/failures ignored. Separate channel keys/value comparison for scalar fields; completeChannelSave/failChannelSave report currentness to field owner. Field edit state is not a body revision. acknowledgeInstalledEdit resets old retry/timers before session publication, avoids clearing an independently active save, and never starts second ordinary save.

This is a source-verified API/cadence correction to section 9, not a new lifecycle state machine. PageOperations remains mutation broker, Gate owns durable acknowledgement and exact base, native writer outcome controls uncertainty. Full title/description channel, draft materialization/close, recovery and save-failure matrices still require source/test mapping. No tests executed.

## Autosave channel policy and failure boundaries

The research chain ([strategy](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-strategy-analysis.md), [ownership](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-ownership.md), [execution](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-execution-model.md), [validation](../archive/legacy/autosave-validation-review.md), [roadmap](../archive/legacy/autosave-implementation-roadmap.md)) describes the original body-autosave design. The [title/body consistency investigation](../archive/legacy/title-body-persistence-consistency-investigation.md) and its [engine-versus-policy correction](../archive/legacy/title-autosave-engine-vs-policy-investigation.md) reject a single OR-ed dirty flag/timer for multiple fields. Preserve that correction: reuse scheduling mechanism, not body identity or cadence.

| Channel | Commit and policy owner | Default debounce / ceiling | Persistence |
| --- | --- | --- | --- |
| Page body | DocumentSession, brokered by PageOperations | 2 s / 30 s | Existing save or draft create |
| Page title | PageOperations scalar FieldEditState | 4 s / 60 s | Existing rename |
| Page description | PageOperations scalar FieldEditState | 2 s / 30 s | Existing updateMetadata, empty becomes null |
| Folder name | FolderOperations scalar FieldEditState | 4 s / 60 s | Existing folder rename/move |
| Folder description | FolderOperations scalar FieldEditState | 2 s / 30 s | Existing updateMetadata |

[FieldEditState.ts](../../apps/app/src/core/engine/FieldEditState.ts) holds current and saved scalar values, shared DocumentState vocabulary and equality-derived dirty state; no Page/Vault dependency, body revision or independently stored history. Disposed is terminal; commit is memory-only and unchanged value is no-op. A scalar save completion can be Clean yet dirty because a newer value exists. Do not refactor DocumentSession to compose this helper solely for syntactic DRY; their distinct revision/observer semantics are intentional.

[PageOperations.ts](../../apps/app/src/core/application/page/PageOperations.ts) requestSave(pageId), requestTitleSave(pageId), requestDescriptionSave(pageId) all return Promise<void> (old freeze statement's void requestSave is obsolete). Same-channel concurrent requests join the existing promise. Body request loop guards actual registry session identity, joins already-started direct attempts outside admission, re-evaluates latest revision after settlement and does not immediately retry a failed attempt in SaveError. Matching save completion followed by newer dirty content can loop; a new save request while Saving is not a parallel writer. The existing heading-reference reconciliation runs after ordinary body save. Different channels may schedule independently but the same Gate governs physical ordering. An already-disposed/stale revision never becomes a new session on completion.

A preflight rejection before beginSave and an asynchronous Gate rejection after beginSave are distinct failure routes (historical T11a/T11b); preserve existing classification and avoid duplicate failure transition. Retain actual unsaved content and bounded retry policy. NameTakenError in title save is a rejected choice, not a successful rename or general failed disk save; current channel returns to idle with saved value unchanged, the title editor reports validation/revert policy. Metadata-only update works on dequeued Page; body is never carried over from a stale scalar snapshot. [FolderOperations.ts](../../apps/app/src/core/application/folder/FolderOperations.ts) uses the same channel mechanism with its own name/description ownership.

Navigation and close flush through existing facades, not direct SaveCoordinator UI calls. PageOperations.flushAll(timeoutMs) snapshots dirty-or-Saving body/title/description channels, joins their independent requests with allSettled and bounds the wait; FolderOperations has its own flush. Application coordinates actual shutdown (default SHUTDOWN_FLUSH_TIMEOUT_MS = 5000), and native/recovery protection is separate from that wait. Do not describe 5 seconds as a guaranteed total close duration or cancellation of an already-admitted physical write. See [composition root](composition-root.md).

The original roadmap's missing Disposed wiring, commit-only verb, coalescing and timer milestones are historical plans; the current named methods exist. The earlier validation conclusion about SelfWriteRegistry is historical after ADR-083 retirement, not present Sync policy. Multi-window/collaboration/AI-specific cadence proposals remain outside accepted current scope. Preserve the full T1–T13 (T11a/b) transition/trigger matrix, actual failure paths and regression evidence during final clause migration; this summary does not establish every transition has been revalidated.

## Existing specification extraction

The following preserves the full original section 9 of the [frozen specification](../architecture-specification.md), including its historical wording and examples, with decision links adjusted for this location. It is a temporary review working block, not a second permanent specification. Reconcile every API, amendment and cross-reference before retiring the old section.

### Responsibilities
Own the live edit buffer, revision tracking, and save-lifecycle state for pages currently open in an editor — kept as `PageOperations`'s internal collaborator, not a peer application-layer service.

### Public API (internal to `application/` — not exported outside it)

```ts
- class DocumentRegistry {
    open(id: string, initialContent: string): DocumentSession;
    get(pageId: string): DocumentSession | undefined;
    getAll(): readonly DocumentSession[];
    close(pageId: string): void;
    clear(): void;
    subscribe(listener: () => void): () => void; // ADR-080 accepted; implementation pending Phase 11 gate
  }

- class DocumentSession {
    commit(transaction: DocumentTransaction): DocumentRevision;
    publishInstalled(transaction: DocumentTransaction, fingerprint: string | undefined): void;
    beginSave(): void;
    markSaved(revision: DocumentRevision): void;
    markSaveFailed(): void;
    subscribe(listener: () => void): Unsubscribe;
    get id(): string;
    get currentRevision(): DocumentRevision;
    get isDirty(): boolean;
  }
```

[ADR-018](../adr/018-document-editing-identity-decoupling.md): `open`'s first parameter and `DocumentSession`'s own identity are a bare `id`, not a `Page` — `DocumentEditing` has no reference to `Page` or `Vault` anywhere. This was already this section's literal text; the shipped code had drifted from it (`open(page: Page)`) until ADR-018 corrected the code to match, rather than the reverse. `currentRevision`/`isDirty` are likewise a correction toward already-shipped code (`DocumentSession.ts`), added to this listing by [ADR-031](../adr/031-app-initiated-body-mutation-routing.md) because that ADR's dispatch rule depends on both being part of `DocumentEditing`'s stated public contract, not merely present in the implementation.

[ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `DocumentSession` is the exclusive owner of a page's current content for as long as a session is open for it. `commit(transaction)` is the canonical target for **every** app-initiated body mutation while a session is open — not only editor keystrokes — but it is never called directly for this purpose: `PageOperations.mutateBody()` (§6) reaches it exclusively through `PageOperations.commitEdit()`, the same method a keystroke-originated edit already uses, because `commitEdit()` is what also arms `SaveCoordinator`'s autosave timer — a bare `session.commit()` call would leave a non-editor-originated mutation committed but with no scheduled persistence. `DocumentEditing` itself remains unaware of any of this — `commit()` has no notion of "editor-originated" versus not, since a commit is a commit regardless of what produced the `DocumentTransaction` — this preserves ADR-018's identity-free boundary exactly, pushing all session-vs-`Vault` routing logic, and the choice of `commitEdit()` over `commit()`, up into `PageOperations`.

[ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md) B2 publication refinement: for content already installed on disk (guarded maintenance, Sync's eligible clean-session adoption, and explicit disk-version adoption), `publishInstalled` publishes the current and saved revision, Clean state and corresponding disk fingerprint together before notifying observers. Reuse the ordinary revision construction/no-op rule; disposed sessions remain inert. This is an in-memory acknowledgement only, never an edit or persistence entrypoint. A reentrant edit or save observing the published revision starts from that settled base; the earlier acknowledgement must not clear its newer lifecycle/timers. Ordinary commits and ordinary save completions retain their existing contracts.

### Internal collaborators
`- DocumentRevision`, `- DocumentTransaction`, `- DocumentState`, `- SaveCoordinator`.

### Lifecycle
A `DocumentSession` is created on `PageOperations.open()` (seeded from the Vault's current content), `openDraft()`, or `openAtPath()` (both seeded empty — [ADR-017](../adr/017-draft-page-lifecycle.md); the id is real and stable from creation, whether or not a `Vault` page exists yet), and destroyed on `PageOperations.close()`. It is not persisted — closing and reopening a page creates a fresh session.

### Invariants
- `SaveCoordinator` guards against stale completions: if save #1 is still in flight when save #2 begins, save #1's eventual completion must not overwrite save #2's in-progress state.
- A `DocumentSession` never writes to disk itself — it only tracks state and hands a committed transaction to `PageOperations.save()`, which is what talks to the Gate.

### Concurrency model
One `SaveCoordinator` entry per page id, tracking the currently in-flight save's identity so a late-arriving completion for a superseded save is discarded rather than corrupting state.

### Ownership
Owns in-memory edit state only. Must never own persisted state (that's `Vault`) or the actual write (that's the Gate).

### Extension points
This is the seam a future richer editor (structured blocks, concurrent cursors, undo/redo) extends — `DocumentTransaction` is deliberately already shaped as a discrete, replayable unit for that reason. No redesign needed to grow into that; it's sized for today and shaped for tomorrow. [ADR-031](../adr/031-app-initiated-body-mutation-routing.md) is the first concrete case of this seam being used by something other than the editor itself — task mutation, and every future body-mutating feature, propose a `DocumentTransaction` against an `id` exactly the way a keystroke does, with no change to `DocumentEditing` required.

### Testing strategy
State-machine tests: verify every legal transition (Loading→Clean→Saving→Clean, Saving→SaveError, stale-completion rejection) and that illegal transitions are impossible to construct.

### Example
```ts
const session = documentRegistry.open(pageId, page.source.markdown);
const revision = session.commit(new DocumentTransaction(newMarkdown));
session.beginSave();
// ... PageOperations.save() enqueues the write via the Gate, then:
session.markSaved(revision);
```


## Structural edit protection

The owner-approved [ADR-083 structural edit amendment](../adr/083-overlapping-path-operation-admission.md#structural-edit-protection-amendment--accepted-by-owner-2026-11-29) supersedes early session disposal in ADR-017/024/072. Gate structuralTargets returns exact pageIds/folderIds/resourceIds (root folder plus descendants for a folder). After final admitted resolution, withStructuralEditHold handles archive/archive-folder/delete/delete-folder only. A required-archive delete that was preceded by restore bypasses proof and abandons without blocking survivors. Otherwise compare complete expected/current sets; changed membership refuses before domain mutation. The optional assertReady is synchronous; archive supplies current committed channel cleanliness checks, delete normally supplies identity proof without a flush. Low-level fixtures may omit proof; do not treat that as permission for application bypass.

The Gate adds actual affected ids to structuralEditHolds, notifies subscribers, performs physical mutation/install and removes holds in finally, notifying again. isStructuralEditBlocked and subscribeStructuralEdits are the existing observation boundary. Facade commit refusal and PageHost's existing read-only/editor transaction rejection must use a live check, not only delayed React rendering. No new modal or editor state. Normal Move/Rename are not edit holds. No waiting for an enqueued save while holding structural scope.

Archive requires latest committed edits to be durable, not merely the revision sampled during preflush. A newer clean revision is allowed; dirty/Saving/SaveError refuses. Delete differs: it may discard remaining edits only after successful Trash/Vault removal; failed or abandoned operations preserve surviving sessions, timers, field state and tabs. Never-persisted draft deletion still goes through ordered Gate abandonment, then closes draft. External deletion retains existing Sync/recovery behavior. Do not claim native focus/selection behavior is newly verified; applicable packaged checks remain acceptance requirements.

The source and decision crosswalk covers the protection owner, proof shape, admission ordering, and facade lifecycle, not exhaustive commit/reveal/IME consumer coverage. Current read-only presentation and editor-refusal suites must be checked in the final consumer audit.

## Historical autosave transition disposition

The [original execution matrix](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-execution-model.md#L103-L123) is the historical T1–T13 source, including distinct T11a/T11b. The following routes every row to current owner and identifies changed assumptions; it does not add a new state machine or claim native input-trigger acceptance.

| ID | Current contract and amendment |
| --- | --- |
| T1 | commitEdit(pageId, markdown, options) is the existing memory-only facade. Missing session returns; live editable checks precede commit (including archived/structural refusal). No raw DOM payload is a background save request. |
| T2 | DocumentSession returns identical revision for unchanged Markdown. New revision notifies; PageOperations schedules save and emits unsaved. Lifecycle and dirty equality are distinct. |
| T3 | SaveCoordinator arms debounce and non-resetting ceiling; trigger calls payload-free requestSave, reading current revision. |
| T4 | Blur is an existing background save trigger through the facade, not a second writer; exact current editor consumer/native focus coverage remains required. |
| T5 | Navigation uses existing outgoing-page flush and recovery scheduling; Workspace is not the writer. Do not block activation on a speculative second save. |
| T6 | flushAll snapshots dirty/Saving body/title/description channels, joins requests within deadline; Application separately drains admitted work, folder fields, recovery and durability. No cancellation of an already-invoked native write. |
| T7 | Direct payload save API exists; ordinary save requires exact open session and either persisted page or registered draft. It tracks pending completion before beginSave notification. Do not infer that a specific shipped keyboard command calls it without checking the consumer. |
| T8 | Programmatic direct save is not a sessionless arbitrary writer or plugin feature. Existing create/mutateBody APIs are separate sanctioned paths; guarded body mutations follow ADR-084, not speculative edit then requestSave. |
| T9 | saveOnce asserts editable, validates actual session and persisted/draft status, commits requested revision, begins tracked save, normalizes durable Markdown where configured, enqueues save or existing draft materialization. Gate samples base at dequeue. |
| T10 | Matching completion acknowledges revision; stale completion cannot acknowledge a replacement session. requestSave loop joins direct attempts, re-evaluates current dirty revision, reconciles heading maintenance; the loop is facade-owned, not SaveCoordinator issuing a new Gate write. |
| T11a | A missing session at request entry is a no-op (not a SaveError for a nonexistent session). Actual pre-begin validation rejection for an existing session uses rejectSaveRequest if not already SaveError; no redundant transition or automatic retry. |
| T11b | Gate abandonment marks matching save failed; thrown asynchronous save failure marks failure and is classified by requestSave. Current retryable dirty failure schedules bounded backoff; the old no-automatic-retry clause is superseded. Preserve typed uncertainty/external-change/permanent refusal policy. |
| T12 | Subsequent request or scheduled retry samples latest committed revision. Existing pending attempt is joined, not replayed; failed joined attempt in SaveError is not immediately retried. Success resets retry budget; new edit cancels pending retry without replenishing it. |
| T13 | Registry close/clear marks Disposed before removal. PageOperations close cancels body and scalar timers and clears draft/field state; Application bulk shutdown coordinates flush/drain before disposal. Archive/delete ordering is separately amended by ADR-083. |

requestSave returns a shared Promise<void>, not a guarantee that every resolution is durable; callers needing proof must inspect the actual state/outcome (archive assertReady, recovery, shutdown). SaveCoordinator.evaluate and pending-body-save joins govern execution; clean/not dirty, absent session or suppressed lifecycle produce no new write. Ordinary save's durable normalization leaves its committed revision/history intact. Guarded maintenance publication has distinct acknowledged-installed semantics. Located [request-save tests](../../apps/app/src/core/application/page/PageOperations.requestSave.test.ts) include exact shared promise, five-trigger one-write scenario, concurrent edit restart, direct-attempt join, archived preflight, failed Gate, stale completion and draft promotion. Adjacent [commit](../../apps/app/src/core/application/page/PageOperations.commitEdit.test.ts), [timers](../../apps/app/src/core/application/page/PageOperations.timers.test.ts), [flush](../../apps/app/src/core/application/page/PageOperations.flushAll.test.ts), [session](../../apps/app/src/core/engine/DocumentSession.test.ts) and [registry](../../apps/app/src/core/engine/DocumentRegistry.test.ts) suites are located, not run. No change to product shortcuts, timer policy or runtime.

## Autosave research disposition

The [strategy](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-strategy-analysis.md), [ownership](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-ownership.md) and [execution](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-execution-model.md) records are retained as complete historical evidence. Their eight ownership decisions and T1–T13 including T11a/b are routed above: facades own save policy, DocumentSession/FieldEditState own committed state, SaveCoordinator owns timing and request evaluation, the Gate owns physical writes and Application coordinates shutdown. No second autosave service, UI timer owner, competing persistence path or payload-bearing background trigger. Earlier blur-only contentEditable assumptions, void requestSave, unwired disposal, retry exclusions and self-write-suppression descriptions are superseded by later accepted implementations. The original competitor analysis and timing proposals are historical, not a current product comparison. Preserve the exact matrices and diagrams for rationale; no new regression evidence or feature approval follows from archiving them.
