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

## Note milestone — proposed delivery plan, 19 December 2026

The user requested a source-reviewed plan following folder implementation,
with its existing Core/CLI/MCP/UI ownership. The
[creation entry points](stage3-ux.md#note-creation-and-nested-folders--19-december-2026)
are approved; the technical plan below is proposed. Resolve remaining UX
decisions one capability at a time before implementation. This milestone
extends the existing Structured page model, not a new note service or editor.
Inbox and Trash views, full Tasks and Daily Notes UI, interactive CLI browser,
interchange and search remain separate scope unless explicitly agreed.

### Note placement/lifecycle implementation — 20 December 2026

The continuation implements the approved folder-row Note creation and metadata,
placement, direct Note Move/Trash/Restore/purge, and contained-note safety for
folder operations. Core and SQLite retain identity/history/tasks/media; the
installed owner coordinates live windows and the shared UI uses the existing
picker, banner, confirmation and resource action catalogue. Schema21 separates
history provenance/current ownership. See [architecture](../../architecture.md#note-placement-and-lifecycle)
and [usage](../../development.md) for the current contract.
The tables below retain the earlier planning baseline, not current gap claims.

Copy link semantics, Inbox/Trash collection views, Daily Notes, retained-version
UI and note pointer dragging remain separate work. Existing folder dragging
preserves mixed note siblings; Note Move uses the shared explicit picker.
Native presentation and installed/pinned-runtime qualification remain separate
from the current Linux automated evidence in WORK_IN_PROGRESS.md.

### Current reusable foundation and gaps

Review baseline: work/structured-ui-shell at 6ebfd4e0.

| Capability | Folder reference | Note foundation and gap |
| --- | --- | --- |
| Create/read/edit | Shared folder.create/list/update; guarded combined edit and receipts | page.create/list/read/update and editor.apply exist; human CLI list/read only, no named page MCP tools; preserve the empty structured title and editor lifecycle. |
| Dates | Folder createdAt/updatedAt and resource.opened | page_metadata already records creation/accepted edits; actual note opening records independent activity. Reuse resource.metadata.list and resource.opened; preserve unknown historical dates. |
| Icon/image/description/favorite | Persisted combined metadata, scoped icon reads, immutable media | Saved page icon, description and favorite missing. Existing sample UI is not a store. Existing saved properties and Unsplash cover remain in their current owner. |
| Placement and Move | Guarded folder.move, shared Move picker and positional order | Page membership/move absent. Typed sorting exists but actual sibling validation excludes unfiled pages; extend it to persisted membership. |
| Trash/restore/purge | Shared status, own UTC trash time, inherited status, guarded Undo and permanent deletion | Page lifecycle missing. Contained notes and owned tasks must participate in folder operations, including inactive and historical data. |
| History | Numeric metadata revision and replay receipts, not product version history | Existing content head, sequence, roots and historical read. P-17 retained-version list/compare/pin/export/restore remain to implement. |

Actual owners: the [Core catalogue](../../../packages/core/src/contracts.ts)
and [Core client](../../../packages/core/src/client.ts) serve all clients.
[ProfileSpaces](../../../packages/core/src/profile-spaces.ts) admits folder
and profile operations; [SpaceService/PageOperations](../../../packages/core/src/core.ts)
admits page/editor operations. Both use existing ports and one
[SQLite profile](../../../packages/desktop-runtime/src/sqlite-store.ts).
The [owner](../../../packages/desktop-runtime/src/host/owner.mjs) dispatches
requests; [human CLI](../../../packages/desktop-runtime/src/cli.mjs) and
[named/generic MCP](../../../packages/desktop-runtime/src/stdio.ts) are
transport/presentation adapters, not independent writers. MCP schemas come
from the catalogue. The UI uses the same Core through
[WindowWorkspace](../../../packages/ui/src/window-workspace.mjs);
ProseMirror/Yjs and EditorSession retain canonical title/body and context
history. Do not make a separate note-name field. Note titles and folder names
may repeat; IDs define identity. No new top-level package or legacy Markdown controller.

### Proposed delivery sequence

| Slice | Required work and completion boundary |
| --- | --- |
| 1. Core and peer-client parity | Complete human CLI and named MCP conveniences for existing page create/read/list/edit, including shared date projection. Validate through actual existing Core/SQLite, read/write grants, expectedHead, durable replay and reopen. Preserve current UI create, empty title and editor focus. No new placement yet. |
| 2. Persistent Note metadata | Agree version/date semantics and ownership; wire icon, description and favorite through shared validated commands and stored projections. Reuse the existing icon picker, avatar/image validation and immutable media reference mechanism, including scoped read and cleanup. iconImage is a derived display URL, not another persisted image field. Retain cover/properties and context history. |
| 3. Placement and movement | Agree the shared location, revision, access and transaction design. Implement persisted Note membership, atomic create plus destination, same-Space reparenting, cross-Space transfer, mixed sibling sorting/manual order, shared Move picker/drag, sidebar rows and the approved creation affordances. Enable folder-row + only after dependent folder operations are safe for actual contained notes. |
| 4. Lifecycle | Implement Active → Trash → Restore or Permanently delete, including direct Note and inherited folder status, independently trashed descendants, all owned tasks and applicable reminders, pending/protected editing contexts, version/media retention and irreversible purge. Reuse shared menus and guarded contextual Undo, with dedicated destructive confirmation UX agreed before wiring. Expose through CLI/MCP; no new Archive/Unarchive API. Finalise dependent data-plane behavior with slice 3 before releasing note membership. |
| 5. Retained versions | Implement version inspection/list/compare/pin/export/guarded restore via existing root/revision/commit path, with all peer clients and agreed UI. Restore is a new revision; respect owned-task identity, assets and context rebase/protection. No second history manager. |

One capability at a time: implement, source-review, verify and record
acceptance before advancing. Slices 3 and 4 can be developed/tested
incrementally; they are not independent release gates. Existing folder move,
Trash, restore and purge must handle contained notes before exposing
membership. A temporary unsafe partial release or disabling accepted folder
features is not part of this plan.

### Safety and design dependencies

- Preserve stable page and task IDs and creation dates. Null placement means
  conceptual Inbox, distinct from the top-level Folders tree. No synthetic
  folder or duplicate task location. Folder destinations must be active,
  within the target Space and Notes area; validate at the transaction boundary.
- ProfileSpaces and SpaceService currently have distinct admission queues;
  the host tracks in-flight requests and drains them for Space deletion.
  This is a source-level coordination dependency, not evidence of a reproduced
  race in the current unfiled model. Before enabling folder membership, agree
  coordination of operations affecting both owners/Spaces, including in-flight
  editor saves, media ingress and replay, retained context grants and protected
  drafts. Recheck location/status and relevant guards at commit. One database
  transaction alone cannot protect asynchronous preparation.
- Existing folder transfer is not sufficient for note transfer. Roots,
  revisions, commits (possibly changing several pages), heads, recovery,
  asset grants and context identities are Space-scoped, and sequences are
  Space-wide. Design atomic transfer preserving history/version identity,
  references, media reachability, tasks, operation receipts and activity;
  no duplicate live page or silent loss of dirty work. Protect against stale
  requests or media journals resurrecting permanently deleted data.
- Keep expectedHead for concurrent document edits. A resource metadata
  revision for placement/favorite/lifecycle is proposed; decide its exact
  guard and scope before schema work, including both relevant guards where
  an operation affects content. Do not confuse these concurrency tokens
  with browsable versions. No-op, reorder and opening do not fabricate
  document edits; align metadata and Last edited semantics with the agreed
  folder behavior. Version list should select actual accepted changed page
  revisions, not every Space-wide commit or recovery/media receipt.
- Derive effective Trash from own lifecycle and containing ancestors.
  Preserve independent child Trash, placement, history and media on reversible
  removal. [Approved Trash UX](stage3-ux.md#open-notes-in-trash--20-december-2026):
  keep already-open notes in their current views, showing saved content in read
  mode with a Trash page banner. Do not use the cross-Space navigation fallback
  for Trash. Core must enforce effective status for writes through all clients;
  editor read mode alone is not an access guard. Preserve pending work through
  the existing settlement/protection path. The shared PageBanner is now available;
  the Note completion increment uses its Restore action. Permanent deletion
  uses shared explicit confirmation with Cancel default and current revision/head
  guards; no unique-title assumption or folder-name confirmation is applied.
  Reuse the current durable cleanup mechanism and account for all current,
  historical, pinned, protected and prepared-media references.
- Preserve current approved editor/session/navigation semantics and review
  imported Markdown main components, dependencies, styles and tests against
  the mandatory architecture rules. Reuse shared menus/controls and existing
  libraries' public APIs rather than copying legacy persistence or handlers.

### Required acceptance evidence for each slice

| Boundary | Required checks |
| --- | --- |
| Core and storage | Validation, scoped access/read-only, exact retries, stale guards, no-op semantics, atomic rollback, durable reopen and no resurrection; extend existing tests. |
| Shared resource operations | Mixed subtree/sibling identity and ordering, all move/Trash/restore/purge paths, independent child status, unchanged creation history, owned-task and shared-media retention/cleanup. |
| Editor and views | Retained and dirty multiwindow contexts; saves/media in flight, failure and recovery protection, stale grants, no lost work or obsolete focus; for reversible Trash, retained view identities, readable content and disabled edits for direct/inherited Trash, restoration respecting independent Trash; version restore rebase and history. Trash UI verification waits for banner components. |
| Clients | UI, human CLI and named MCP for the same catalogue, actual Core-backed peer interleavings and installed owner/headless checks, with raw command path retained. |
| Presentation and architecture | Built application/CSS/icons, shared menu labels and focus, scoped native observation, typechecks, package boundaries and final source/diff review for duplicate or retired owners. |

Use the branch ledger for exact evidence and unresolved work per slice. Keep
native observation distinct from automated and build evidence. The earlier
folder lifecycle and date verification remains at its recorded scope; no Note
implementation or new test pass is established by this plan.

## Integration and acceptance

React owns the surrounding UI. ProseMirror owns the editable document DOM.
Use the existing surface registry, editing contexts, ordered history, and
Core save/protection path when changing layout or controls. Verify emitted
styles and assets, retained views, Undo/Redo, and relevant real peer-client
behavior. Native focus, caret, selection, layout and OS gestures require
scoped observation on the target runtime.

Installed format, identity, security, durability, scale and distribution,
plus Windows/browser qualification, remain separate release work.
