# Editor and workspace implementation records

Use the [current checkpoint](../START-HERE.md) and branch ledger for current
status. The [editor decisions](stage3-ux.md) own approved interactions. The
[implementation plan](stage3-implementation-plan.md) identifies remaining work.

The reports here document the implementation and checks at their named
milestones. Their test counts describe those source revisions.

| Topic | Record |
| --- | --- |
| Title and body | [Title/body](title-body-60.md) |
| Slash insertion and policy | [Block insertion](block-insertion-61.md), [insertion policy](insertion-policy-65.md) |
| Lists and indentation | [Lists](lists-64.md), [text controls](text-controls-66.md) |
| Objects and block selection | [Selected objects](object-selection-67.md), [body selection](body-selection-71.md) |
| Formatting and toolbar focus | [Formatting](formatting-69.md), [focus](toolbar-focus-70.md) |
| Caret investigation and correction | [Re-entry](caret-restore-72.md), [capture](caret-capture-73.md), [follow-up](inactive-caret-74.md) |
| Inline tasks | [Task placement](inline-task-placement.md) |
| Images and tables | [Images](image-insertion.md), [tables](table-insertion.md) |
| CLI and MCP | [Client acceptance](client-acceptance-68.md), [interface comparison and verification](cli-mcp-interface-research.md) |
| Space storage | [Local database layout and cloud implications](space-storage-research.md) |
| View lifecycle and native termination | [Lifecycle](view-lifecycle-review.md) |

## Deferred integration

Authorized AI desktop clients discovering the active window, pane, note and
selection remains future work. Saved-note CLI/MCP access is implemented.
Active-view discovery, selection access, OS accessibility adapters and
vendor-specific app-picker support need a separate integration slice through
the shared Core and access rules.
