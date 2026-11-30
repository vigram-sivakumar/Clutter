# Read models and provenance

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not use this draft to resolve a disagreement by changing runtime behaviour.

## Responsibilities and owners

Vault is the authoritative durable in-memory domain representation. Derived tags, tasks, graph data and parsed caches are reconstructable from canonical source; incremental updates do not confer ownership or durability. EffectivePageState is the application read projection that reconciles live committed session/field inputs and eligible durable inputs. MembershipSelector determines inclusion and classification, not persistence or mutation. Search scans its approved read inputs and never writes. UI does not invent a second membership or occurrence source.

The binding decisions are [ADR-003](../adr/003-vault-authoritative-model.md), [ADR-004](../adr/004-lazy-projections.md), [ADR-020](../adr/020-effective-page-state-projection.md), [ADR-023](../adr/023-membership-selector-layer.md), [ADR-053](../adr/053-persistent-parsed-note-cache.md), [ADR-061](../adr/061-search-is-a-read-only-in-memory-scan-in-the-application-layer.md), [ADR-080](../adr/080-rebuildable-indexes-and-session-lifecycle.md) and [ADR-081](../adr/081-coherent-committed-page-reads.md). ADR-080 changes the old full-rebuild assumption; reconstruction remains the invariant.

## Source-verified interface surface

[EffectivePageState](../../apps/app/src/core/application/page/EffectivePageState.ts) exports `BodySnapshot = Readonly<{ pageId: string; source: DocumentRevision | PageSource; markdown: string }>` and `SourcedTask = Readonly<TaskOccurrence & { snapshot: BodySnapshot }>`. It exposes `getBodySnapshot`, `isBodySnapshotCurrent`, `getBodyAnalysis`, `getTasks`, `getOpenTagUses`, `getIncomingReferences`, tag catalogue/child queries and effective page getters. Exact source identity—not merely matching text or offsets—is required for occurrence operations. [TaskOperations](../../apps/app/src/core/application/task/TaskOperations.ts) consumes sourced occurrences through the existing PageOperations mutation broker. Validate provenance at the actual mutation or reveal boundary, not only the initial click.

[Vault](../../apps/app/src/core/vault/models/Vault.ts) maintains disposable source contributions and task count; its source contribution updates and full rebuild remain separate operations. [MembershipSelector](../../apps/app/src/core/application/membership/MembershipSelector.ts) consumes Vault/VaultQuery/EffectivePageState and remains distinct from the effective-state reconciliation owner.

## Boundaries and lifecycle

Open committed revisions replace eligible durable contributions for that source; explicitly empty contributions must not leak stale durable matches. Closing or disposing a session removes its live contribution; lifecycle notifications and committed-field observation are shared inputs, not per-feature subscriptions. No persistent task ID, second parser, new store, or forced save is authorised by ADR-081. Navigation and source reveals must refuse stale or ambiguous identities rather than locate an apparently similar occurrence. Indexes are not the write authority.

## Before cutover

Complete section 3 and 6 extraction from the [frozen specification](../architecture-specification.md), including exact API types and eligibility for drafts, archived content, tags, tasks, search, references, title/description and folder collections. Reconcile cache schema and invalidation, membership exclusions, source identity and exact consumer tests. The compact presentation plan belongs to the editor/product presentation contract, not the data model. Preserve verified M1/M2 acceptance provenance from the [ledger](../architecture-simplification-progress.md); no new tests have run during drafting.
