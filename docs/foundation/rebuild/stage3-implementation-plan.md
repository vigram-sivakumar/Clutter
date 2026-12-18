# Editor and surrounding UI implementation plan

Use the [editor UX decisions](stage3-ux.md) for approved behavior, the
[current checkpoint](../START-HERE.md) for implementation status, and the
root branch ledger for the active task and exact next action.

## Implemented foundation

The shared title/body editor, text blocks and formatting, block selection,
handles and reordering, inline tasks/page conversion, image insertion, and
preset tables are implemented. Core, CLI, and MCP share the accepted command
and persistence path. Scoped results and pending native observations are
recorded in the [verification record](../NATIVE-TEST-PROGRESS.md).

The first surrounding UI slice includes system themes, startup feedback,
native window chrome preparation, and sample Notes, Daily Notes, Tasks and
Tags sidebars. The sidebar resource menus share the action catalog and
resource profiles. Navigation and editor sessions retain their existing owners.

## Continuing the UI

| Slice | Required outcome |
| --- | --- |
| Page and topbar | Compose the shared page design around the retained editor host, with stable pane and editing context identities |
| Sidebar command wiring | Replace sample data and operations incrementally through Core and the existing window navigation path |
| Shared menus | Reuse the resource catalog, profiles, builder and handlers across sidebar, page and collection |
| Editor chrome and styling | Integrate shared controls and tokens with slash, toolbar, task, image and table presentation |
| Collections and properties | Implement the agreed resource views and property rules through the shared domain and query paths |
| Remaining navigation | Add the approved tab, pane, window and session-restoration UI |

Agree new UX decisions before implementing the corresponding slice. Preserve
already approved behavior and scoped native passes. Task collection routing,
search, history, interchange, and generic embeds retain their own planned scope.

## Integration and acceptance

React owns the surrounding UI. ProseMirror owns the editable document DOM.
Use the existing surface registry, editing contexts, ordered history, and
Core save/protection path when changing layout or controls. Verify emitted
styles and assets, retained views, Undo/Redo, and relevant real peer-client
behavior. Native focus, caret, selection, layout and OS gestures require
scoped observation on the target runtime.

Installed format, identity, security, durability, scale and distribution,
plus Windows/browser qualification, remain separate release work.
