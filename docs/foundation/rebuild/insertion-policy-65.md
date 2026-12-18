# Shared block insertion policy

The current policy is declared in `packages/editor/src/block-definitions.mjs`
and executed by `createInsertionTransaction` in `block-insertion.mjs`.
The build 65 filled-text insert-below rule was replaced by text conversion
in build 66. Selected-object behavior followed in build 67.

| Block type | Empty source | Filled source | Focus |
| --- | --- | --- | --- |
| Paragraph, heading or list row | Convert in place | Convert in place | Retain mapped text position in the converted block |
| Separator, image or task | Convert source | Insert after the explicit descendants | Select the object |
| Table preset | Convert source | Insert after the explicit descendants | Enter the table |

Image input also requires successful media preparation before insertion.
Task placement uses the shared Core operation. A block definition becomes
usable when its required schema, operation and view behavior are supplied.

## One policy and executor

- Definitions declare IDs, labels, query terms, node type, attributes and
  insertion policy. Per-workspace `insertionPolicies` overrides are validated
  and retained as immutable configuration.
- The common transaction builder supports direct insertion and an optional
  slash-trigger removal range.
- Shared block selectors define identity and descendant scope.
- The replica dispatcher groups the operation in the existing context history.
  Core retains accepted revision, ownership, save and protection authority.

Allowed empty/nonempty placement values are `convert`, `before`, and
`after`. Supported focus values are `inserted`, `selected`, `inside`,
and `retain`. The selected block type's implemented behavior constrains
which settings are meaningful.

## Recorded verification

[Build 65 evidence](../evidence/insertion-policy-65.json) records that
revision's conversion and insertion tests. Its old filled-source outcome
was superseded. [Text controls](text-controls-66.md) and
[selected objects](object-selection-67.md) document the later policies.
The [checkpoint](../START-HERE.md) owns current implementation status.
