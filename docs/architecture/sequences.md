# Cross-subsystem sequences and specification amendments

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Sequence views explain how existing owners collaborate; they are not independent authority for APIs or policy. Startup, Save, Create, Draft promotion, Delete, Rename, Move, Archive and external change need to show the actual current owning contracts and admission boundaries. Task amendments describe managed Markdown source, list-only task collections and grouping. See [composition root](composition-root.md), [persistence](persistence.md), [application](application.md), [read models](read-models.md) and [sync](sync.md).

## Reconciliation before cutover

The preserved diagrams/prose reflect successive historical amendments and are not all current. Rebuild the final diagrams using verified startup options, lazy reserved resource materialization, exact conditional write/acknowledgement, draft rules, independent external observation and post-release reference maintenance. Preserve task Inbox recovery and date grouping amendments (ADR-074/076/077/078); move the current normative clauses into the appropriate subsystem/product owners after verification. The historical rationale about future CI enforcement is not evidence of configured CI or branch protection. Preserve original evidence in archive without copying historical predictions into the final contract.

## Current sequence correction index

These short sequences are ownership views over the source-checked contracts; the original exact diagrams are linked in the binding specification rather than repeated as a second current API.

| Sequence | Current contract owners and ordering |
| --- | --- |
| Startup | Application.bootstrap wires provider/scan/build/actual Gate and services; open starts watcher then restore or today's resolve/draft; recovery/session attach afterwards. See [composition root](composition-root.md). |
| Save | PageOperations commits/schedules; SaveCoordinator captures revision; Gate resolves current admitted path and dequeued base; Platform conditional native write; install and acknowledge exact revision/base; retain dirty newer edits. See [document lifecycle](document-lifecycle.md), [persistence](persistence.md), [durability](durability.md). |
| Metadata save | Existing scalar/property facade -> queued metadata transform over actual Page -> same Gate save, preserving latest body. No old captured body snapshot. |
| Create/draft | Existing PageOperations create or acquire single draft; first meaningful persistence uses existing create path and lazy reserved chain; registry id and durable identity reconciled. No startup scaffolding. See [application](application.md). |
| Delete | Existing aggregate policy, admitted dequeue-time archive proof; native Trash succeeds before domain removal. No hard-delete fallback. |
| Rename/move/archive | Facade flush/protect -> Gate complete path scope and proof -> physical mutation/install/reconciliation -> existing guarded reference follow-up where authorized; report partial failure separately. |
| External change | Watcher hint -> shared admission and current endpoint observation -> Sync install -> release -> confirmed relocation fact to existing Application reference owner; no duplicate ingress/recovery intent. See [sync](sync.md). |
| Task Inbox | Managed internal Markdown source; Tidy up receipts and exact guarded source/destination writes via existing broker; no second task store. See [tasks](../product/tasks.md). |

This table is not sufficient to retire original detailed sequences: exact calls, failure paths, state transitions and all embedded clauses need individual migration dispositions. Do not revive old unconditional startup creation, broad index rebuild, stale captured save, self-write suppression or old task tab routes.

## Existing specification extraction

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [Sequence Specifications](frozen-specification.md#sequence-specifications)
- [Why This Stays Coherent After 300 More Features and 1,000 More Commits](frozen-specification.md#why-this-stays-coherent-after-300-more-features-and-1000-more-commits)
- [Task Inbox amendment (ADR-074)](frozen-specification.md#task-inbox-amendment-adr-074)
- [Task collection date grouping (ADR-076)](frozen-specification.md#task-collection-date-grouping-adr-076)
- [List-only task collections amendment (ADR-076, 2026-11-15)](frozen-specification.md#list-only-task-collections-amendment-adr-076-2026-11-15)
