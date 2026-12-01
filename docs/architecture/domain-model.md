# Vault domain model

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Vault owns installed durable in-memory entities and derived indexes. Page, Folder and resource identities are distinct from UI/session state. Paths, metadata and source derive from accepted file representation; a draft or open committed revision is not a new durable Page merely because it exists in memory. Derived contributions and caches can be reconstructed, not authoritative. See [read models](read-models.md) for live/durable reconciliation and [resource lifecycle](resource-lifecycle.md) for mutation boundaries.

## Reconciliation before cutover

[Vault](../../apps/app/src/core/vault/models/Vault.ts) maintains task contributions and counts, with incremental source updates and full rebuilding paths; [VaultQuery](../../apps/app/src/core/vault/queries/VaultQuery.ts) exposes durable-only queries. Page-list UI must use EffectivePageState and MembershipSelector as applicable, not bypass committed-read policy. ADR-080/081 amend older full-rebuild assumptions. The preserved asset-catalog section distinguishes broad discovery from intentional library membership (ADR-039/079). Reconcile exact model and event types, resource classification, archive/reserved paths, and index invalidation against the current source and tests. Do not promote read convenience into a second owner.

## Existing specification extraction

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [3. Vault Domain Model](frozen-specification.md#3-vault-domain-model)
