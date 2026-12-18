# Slash block insertion

The slash query and React menu use the shared editor insertion executor.
The current choices and placement policy live in
`packages/editor/src/block-definitions.mjs`. See
[insertion policy](insertion-policy-65.md) and the
[approved interactions](stage3-ux.md#4-slash-menu-and-block-insertion).

Slash query handling retains the current range and refuses stale callbacks.
URL slashes and slashes in link text keep their ordinary text behavior.
Arrow keys navigate the choices. Enter or a pointer choice applies the
selected action through the existing editor dispatcher and context history.

Text conversion consumes the command and preserves remaining inline content,
block identity, indentation and mapped selection. Object insertion uses its
registered policy. A separator converts an empty source or inserts after a
filled source's descendants, then becomes selected. Enter continues in a
normal paragraph. The old separator patch 62/63 rules are superseded by
[selected objects](object-selection-67.md).

The existing Core validates the resulting accepted root. React owns the
menu, and ProseMirror owns the editable document. No second title/body or
history store is introduced.

## Recorded verification

The build 61 report and [machine-readable evidence](../evidence/block-insertion-61.json)
cover the original slash-insertion scope. The
[separator 62](../evidence/separator-62.json) and
[separator 63](../evidence/separator-63.json) results apply only to those
superseded policies. They are retained as historical evidence.
Use the [current checkpoint](../START-HERE.md) for implemented scope and
outstanding native checks.
