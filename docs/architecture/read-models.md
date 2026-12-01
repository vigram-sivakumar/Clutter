# Read models and provenance

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not use this draft to resolve a disagreement by changing runtime behaviour.

## Current read eligibility and action provenance

[EffectivePageState.ts](../../apps/app/src/core/application/page/EffectivePageState.ts) subscribes directly to Vault, Workspace, committed fields and registry. Actual DocumentSession object identity controls subscription membership; Workspace describes open-view/draft membership, not whether a session exists. Disposal is observed through registry removal; stale session callbacks are ignored. notify invalidates the disposable live tag projection and increments snapshot version before notifying subscribers. EffectivePage is reconstructed, not stored as a second domain object.

| Read | Eligibility and source |
| --- | --- |
| getBodySnapshot(pageId) | Live non-disposed registry revision first, else durable PageSource; draft requires known descriptor and revision; independent of ordinary list visibility |
| getBodyAnalysis(snapshot) | Weak identity memo keyed by immutable source; reuse equivalent saved analysis; otherwise lazy per-kind existing analyzer/mapper; aliases remain durable metadata |
| isBodySnapshotCurrent(snapshot) | Text must agree and source identity must be exact or proven unchanged durable-to-initial-open bridge |
| getTasks() | Open-view replacements; exclude archive/template live contributions, including explicit empty overrides; remaining durable tasks retain saved snapshots; append live tasks; managed Inbox remains eligible |
| getOpenTagUses() | All eligible current registry sessions, including retained non-view sessions for conservative mutation safety; recognized inline names plus frontmatter or draft descriptor tags |
| tags/getTagByName/getPagesByTag | Disposable per-notification overlay of durable index and eligible open contributions; managed Inbox removed from presentation, not underlying safety index |
| getTagChildren(name) | Note + exact body snapshot + independent frontmatter membership + grouped source line contexts; inline matches before metadata-only matches |
| getIncomingReferences(pageId) | Persisted non-archived/non-Inbox target; eligible persisted open-view sources replace changed contributions, excluding archived/templates; target fragment changes can alter incoming matches; durable graph remains maintenance/safety authority |

The durable and committed sources are not interchangeable. A task occurrence supplies snapshot, sourcePageId, rawText and offsets; TaskOperations.locateLine re-extracts recognized tasks from the original immutable source and matches exact original bounds. At actual transform input it accepts position only with exact source identity or proven initial-open bridge and equal text. Otherwise raw recognized text must be unique in both revisions; absent/ambiguous/stale matches refuse. A non-task line with identical characters is not a candidate. Reveal consumers must likewise verify exact snapshot and editor coordinate mapping, not reuse a stale highlight.

[MembershipSelector.ts](../../apps/app/src/core/application/membership/MembershipSelector.ts) distinguishes type classification (note/daily-note), durable path visibility and archive membership from view sorting. A Daily Note draft can have null parent before materialisation. isVisiblePage uses the durable filename for saved notes, not an unsaved display title, and excludes the managed Inbox. Archive membership is physical hierarchy; only direct Archive entries are individually restorable. getAssetLibrary filters getAllAssets to local Assets-zone resources; the wider disposable catalog remains available for resolution, subject to visibility and feature flags. See [Tags](../product/tags.md), [Collections](../product/collections.md) and [ADR-079](../adr/079-assets-library-catalog-contract.md).

[SearchService.ts](../../apps/app/src/core/application/search/SearchService.ts) uses sliced ranking jobs over candidate snapshots and existing WeakMap caches, no persisted index. startSearch returns undefined for empty query; search is the synchronous wrapper; startWarmup is optional preparation, never a prerequisite. The actual hit retains its candidate association; stale source/metadata must not be mixed into result ranges. Exact scoring, candidate types, result eligibility and source-offset mapping still require detailed crosswalk.

Located regression sources: [EffectivePageState](../../apps/app/src/core/application/page/EffectivePageState.test.ts), [MembershipSelector](../../apps/app/src/core/application/membership/MembershipSelector.test.ts), [SearchService](../../apps/app/src/core/application/search/SearchService.test.ts), [TaskOperations](../../apps/app/src/core/application/task/TaskOperations.test.ts). No tests executed. This crosswalk does not replace the full ADR-081 and frozen specification clauses.


## Responsibilities and owners

Vault is the authoritative durable in-memory domain representation. Derived tags, tasks, graph data and parsed caches are reconstructable from canonical source; incremental updates do not confer ownership or durability. EffectivePageState is the application read projection that reconciles live committed session/field inputs and eligible durable inputs. MembershipSelector determines inclusion and classification, not persistence or mutation. Search scans its approved read inputs and never writes. UI does not invent a second membership or occurrence source.

The binding decisions are [ADR-003](../adr/003-vault-authoritative-model.md), [ADR-004](../adr/004-lazy-projections.md), [ADR-020](../adr/020-effective-page-state-projection.md), [ADR-023](../adr/023-membership-selector-layer.md), [ADR-053](../adr/053-persistent-parsed-note-cache.md), [ADR-061](../adr/061-search-is-a-read-only-in-memory-scan-in-the-application-layer.md), [ADR-080](../adr/080-rebuildable-indexes-and-session-lifecycle.md) and [ADR-081](../adr/081-coherent-committed-page-reads.md). ADR-080 changes the old full-rebuild assumption; reconstruction remains the invariant.

## Source-verified interface surface

[EffectivePageState](../../apps/app/src/core/application/page/EffectivePageState.ts) exports `BodySnapshot = Readonly<{ pageId: string; source: DocumentRevision | PageSource; markdown: string }>` and `SourcedTask = Readonly<TaskOccurrence & { snapshot: BodySnapshot }>`. It exposes `getBodySnapshot`, `isBodySnapshotCurrent`, `getBodyAnalysis`, `getTasks`, `getOpenTagUses`, `getIncomingReferences`, tag catalogue/child queries and effective page getters. Exact source identity—not merely matching text or offsets—is required for occurrence operations. [TaskOperations](../../apps/app/src/core/application/task/TaskOperations.ts) consumes sourced occurrences through the existing PageOperations mutation broker. Validate provenance at the actual mutation or reveal boundary, not only the initial click.

[Vault](../../apps/app/src/core/vault/models/Vault.ts) maintains disposable source contributions and task count; its source contribution updates and full rebuild remain separate operations. [MembershipSelector](../../apps/app/src/core/application/membership/MembershipSelector.ts) consumes Vault/VaultQuery/EffectivePageState and remains distinct from the effective-state reconciliation owner.

## Boundaries and lifecycle

Open committed revisions replace eligible durable contributions for that source; explicitly empty contributions must not leak stale durable matches. Closing or disposing a session removes its live contribution; lifecycle notifications and committed-field observation are shared inputs, not per-feature subscriptions. No persistent task ID, second parser, new store, or forced save is authorised by ADR-081. Navigation and source reveals must refuse stale or ambiguous identities rather than locate an apparently similar occurrence. Indexes are not the write authority.

## Before cutover

Complete section 3 and 6 extraction from the [frozen specification](frozen-specification.md), including exact API types and eligibility for drafts, archived content, tags, tasks, search, references, title/description and folder collections. Reconcile cache schema and invalidation, membership exclusions, source identity and exact consumer tests. The compact presentation plan belongs to the editor/product presentation contract, not the data model. Preserve verified M1/M2 acceptance provenance from the [ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md); no new tests have run during drafting.

Historical [tag architecture research](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/tag-architecture-research.md) must be read under the later EffectivePageState/catalogue, coherent committed read and rebuildable index decisions. Its proposed storage/cache choices and dated performance estimates are not acceptance evidence.
