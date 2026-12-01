# Architecture

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not use this draft to resolve a disagreement by changing runtime behaviour.

## Ownership and data flow

Canonical note content is Markdown on disk. Vault owns the durable in-memory domain representation; an open DocumentSession owns the committed live body. EffectivePageState reconciles eligible committed and durable inputs for presentation. UI requests operations from existing facades; facades own policy; the Persistence Gate owns durable mutation and installation; Sync owns external reconciliation. Platform implements filesystem and native mechanics. Application is the composition root and supplies shared collaborators, not a second implementation of their policy.

```mermaid
flowchart TD
  UI[UI and editor] --> Facades[Application facades]
  Facades --> Session[Document session]
  Facades --> Gate[Persistence Gate]
  Session --> Read[Effective page state]
  Gate --> Platform[Platform filesystem]
  Platform --> Disk[Markdown and resources]
  Disk --> Sync[Sync reconciliation]
  Gate --> Vault[Vault durable model]
  Sync --> Vault
  Vault --> Read
  Read --> UI
```

This is a responsibility diagram, not an assertion that every arrow represents a direct import or a single synchronous call. Read the owning contract for actual dependency and concurrency direction. Gate and Sync use one shared in-process scope admission owner; separate processes reconcile through filesystem observations and conditional writes, not shared memory.

## First review drafts

- [Persistence](persistence.md): writes, identity tails and shared path admission.
- [Synchronisation](sync.md): external observation, identity reconciliation, confirmed relocations.
- [Document lifecycle](document-lifecycle.md): live revisions, sessions, save scheduling and publication.
- [Read models](read-models.md): derived indexes, committed read provenance, membership.
- [Durability](durability.md): committed, durable and reconciled guarantees; crash recovery.

## Additional core review drafts

- [Platform and native filesystem](platform.md)
- [Vault ingest and canonical parsing](ingest.md)
- [Vault domain model](domain-model.md)
- [Application facades](application.md)
- [Resource lifecycle](resource-lifecycle.md)
- [Navigation and intent routing](navigation.md)
- [Spaces and Workspace](spaces-and-workspace.md)
- [Composition root](composition-root.md)
- [UI and feature boundaries](ui-features.md)
- [Cross-subsystem sequences and amendments](sequences.md)

## Still governed by existing specification

Platform, ingest, domain model, facade APIs, resource lifecycle, navigation, workspace, composition root and UI/feature contracts remain in the [frozen specification](../architecture-specification.md). Consult the [architecture rules](../../ARCHITECTURE_RULES.md) and [decision records](../adr/README.md). All 18 original top-level section bodies are verified as preserved in the temporary extraction destinations; see the [exact section preservation map](../engineering/documentation-migration.md#frozen-architecture-specification--exact-section-preservation). Current source crosswalks are explicitly separate from these historical working blocks. The preparation ledger identifies discrepancies; exact API, source, decision and test reconciliation remains open.

The [full durability guarantee record](durability-contract.md) retains the original applicable guarantees and exclusions, with later amendments identified in [durability](durability.md).
