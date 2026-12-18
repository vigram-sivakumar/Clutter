# Editor

ProseMirror/Yjs owns the schema, replica, editing context history and codecs.
The browser entry excludes Node/backend codecs. The backend entry composes
the same accepted page format into Core.

Schema 2 contains a title and body in one Y fragment and ordered history.
Body content includes paragraphs, headings, flat list rows, separators,
task references, immutable image references and tables. Shared inline
content and formatting are validated on JSON and raw Y input.

`block-definitions.mjs` declares slash choices and insertion policy.
`block-insertion.mjs` builds the transaction. `block-structure.mjs` owns
identity and descendant selectors. Text conversion preserves the block ID,
remaining content, indentation and mapped selection. Objects use their
registered selection and continuation behavior.

Selection, indentation, formatting, task, image and table adapters use the
existing editor dispatcher and Core path. React supplies the surrounding
controls and the renderer ports. See [architecture](../../docs/architecture.md)
and the [editor decisions](../../docs/foundation/rebuild/stage3-ux.md).
