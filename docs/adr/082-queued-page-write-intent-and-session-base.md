# ADR-082 — Queued page write intent and session base acknowledgement

**Status: Proposed — requires owner acceptance before runtime/API changes.** 2026-11-29. Evidence pinned to `6c4baa0ccd90975705f82fdaf7fc06e50eb1a1e2`, on testing/architecture-phase-11-indexing. M2 C1, R27/R28/R35/R38, ADR-031/036/041/063/081. Does not reopen Gate ownership or change Markdown storage.

## Context

Gate runOperation('save') reads the dequeued Page, merges a precomputed metadata patch, then chooses operation.transform(current.source.markdown, current.source) or captured operation.content. PageOperations.updateMetadata and saveFrontmatterState capture durable body and canonical-key/raw-property patches before enqueue; saveFrontmatterState also decides no-op from that earlier metadata. FolderOperations.syncTemplateMarkers computes preserved lines and directly enqueues the captured body; PageOperations.syncTemplateMarker already has the page-owned counterpart. Source inspection establishes a stale-write interleaving, not measured data loss: body save A queued, metadata save B captures old body, A installs, B overwrites it; two property edits capture the same preserved lines, later patch drops the earlier change. An identity body transform cannot solve the stale property patch. PageOperations.enqueueGate also captures a session fingerprint and inStepWithVault before queue execution; its acknowledgement is in an awaiting continuation outside the Gate's internal tail. Subsequent work can start with an old base or incorrectly advance a session base that was no longer in step at execution. Existing ADR-081 body transform receives PageSource, not current metadata or a synchronous queue acknowledgement. Reproducing these interleavings is part of implementation, not claimed here. Current build/runtime of M2c has not been independently confirmed in this turn.

## Proposed decision

Extend the existing save kind, not a second persistence operation or service. Preserve existing literal content and transform modes for actual body writes; preserve their optional metadata patch where intentionally combined. Add a mutually exclusive metadata-only branch (same kind) with no captured content, body transform, or precomputed patch:

```ts
type MetadataSaveIntent = {
  readonly kind: 'save';
  readonly content?: never;
  readonly transform?: never;
  readonly metadata?: never;
  readonly metadataTransform: (current: Page) => Partial<PageMetadata> | null;
  readonly expectedDiskFingerprint?: never;
};
```

Existing body-write save variants retain content: string, transform?: (markdown: string, source: PageSource) => string, metadata?: Partial<PageMetadata>, expectedDiskFingerprint?: string and metadataTransform?: never. All callbacks synchronous; Gate supplies the actual dequeued Page before metadata patching. Metadata intent must serialize current.source.markdown unchanged; null is a no-write success returning the existing saved result with current Page, not a new result kind and not a disk acknowledgement. No force-save of the live dirty body, no session commit or editor history change. Property frontmatter changes, order, key spelling canonicalisation and no-op selection are calculated from that same current Page; retain validation/refusal and exact unaffected lines. Facade performs existing initial checks; recheck archived admission at execution for operations that forbid archived edits (allowArchived maintenance behaviour unchanged). Existing draft-only paths unchanged.

For body saves issued by an open session and metadata writes that may affect its base, add an optional nonpersisted save context (on both branches), owned and constructed by PageOperations:

```ts
type SaveSessionContext = {
  readonly getBase: () => { readonly fingerprint: string | undefined } | null;
  readonly acknowledge: (fingerprint: string | undefined) => void;
};
```

Field name: sessionContext?: SaveSessionContext. getBase returns null when that exact captured session is no longer registered/current; never resolve a replacement session by id as if it were the original. Gate samples it at dequeue before any awaited write, retains sampled base plus pre-write current.sourceFingerprint, and calls acknowledge synchronously after actual successful Vault installation, within its queue tail before the next operation runs. Callback is assignment-only and checks the same captured session is still registered/not disposed and has not independently changed its base since sampling (PageOperations supplies that implementation; no Engine imports in Gate). Metadata-only writes use dequeued durable fingerprint for the existing atomic guard, and acknowledge only if session base was in step with that exact pre-write durable fingerprint at execution. If dirty session has diverged from durable Vault, metadata-only writes may update current durable metadata but cannot bless its old body against new disk bytes. Body writes tied to a session use its sampled base (fixed expectedDiskFingerprint remains supported for explicit non-session callers); refuse stale/replaced session and external conflict rather than substituting newer Vault fingerprint for an old base. Reject ambiguous simultaneous explicit and contextual base on body writes. No acknowledgement for no-op, abandoned, refused or uncertain-not-proven write. Committed durability-unconfirmed remains installed/acknowledged per ADR-063 with recovery protection unchanged. Preserve body normalization, captured committed revision and SaveCoordinator completion rules. Remove redundant outer session fingerprint advancement for these save operations. Other structural operations retain their existing contract pending M2 admission/recovery review, with no opportunistic rebasing.

Move template-marker maintenance into one PageOperations method syncTemplateMarker(pageId: string): Promise<void> (existing private method becomes available as the page-owned capability), evaluate template membership from dequeued Page.parentId and current Vault folder policy inside the metadata transform. FolderOperations invokes it through an explicitly injected callback from Application, using the existing composition pattern for page reference rewrites/flush, and no longer computes or writes descendant page frontmatter. Keep folder crossing-zone eligibility, skip archived/missing notes, attempt every eligible descendant and preserve failure reporting. Verify all production/test metadata-only save producers on the pinned branch before coding; migrate them together, including property edits, standard fields, description channel, tag/custom frontmatter paths and template markers. Any intentional mixed body+metadata save must be distinguished and preserved.

## Alternatives considered

- Replace captured body with identity transform only: fixes R28 body overwrite but leaves precomputed raw lines, key spellings, order and no-op decisions stale.
- Serialize all UI field edits in a new application queue: duplicates Gate ownership and can still race Sync/Gate operations.
- Read the latest session body for every metadata write: forces dirty body persistence outside its committed-revision/save lifecycle.
- Use current Vault fingerprint unconditionally for body saves: would let a stale dirty session overwrite an externally changed file.
- Acknowledge after awaiting enqueue in PageOperations: does not establish ordering relative to the Gate's next tail.
- Separate metadata save kind: unnecessary second operation shape when one existing save pipeline can represent explicit intent.

## Consequences and validation

Narrow frozen save contract extension in spec §5 and PageOperations §6 / FolderOperations §7 integration. Gate remains sole per-id queue, no new lock, write path, parser or state owner; callbacks carry ephemeral intent and session proof only. Durable and Reconciled stages affected, Committed history and draft promotion unchanged. Existing guard/provider uncertainty/recovery contracts preserved. M2 structural admission and Sync/write race limits remain separate explicit work.

Required deterministic interleavings: queued body then metadata and reverse; two distinct metadata/custom property edits and same-field last ordered intent; property no-op and refusal against dequeued state; preservation of body, unowned frontmatter/order/key spellings and dirty live revision; body and description channels sharing successive actual installed bases; dirty session diverged after Sync (metadata does not advance body base, body refuses); fixed expected fingerprint still refuses changed disk; failed/abandoned/uncertain write and replacement session do not acknowledge; individual and folder template move use same owner with latest body/properties and no marker no-op write; archive permission checks at execution; unrelated page concurrency. Test normalisation and existing atomic/recovery/autosave tests, full production build and full app regression at coherent M2 gate plus required native checks. Record exact evidence. No runtime changes until accepted, no promotion to main/release. Previous M2c full regression evidence remains to be confirmed, not inferred from "proceed".
