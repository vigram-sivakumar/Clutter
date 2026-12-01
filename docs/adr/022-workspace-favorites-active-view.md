# ADR-022: Workspace/Favorites as Active-View Variants, Not Folders

**Status:** Accepted (design frozen; implementation may proceed against this contract)

## Context

Two new navigation destinations are needed: clicking the sidebar's "Workspace" section header should show root-level folders+notes as a collection page; clicking "Favorites" should show the favorited folders+notes as a collection page. `docs/archive/legacy/architecture-evolution-roadmap.md` §3 already names the gap this falls into ("Workspace Active-View Model") and states this exact kind of change requires a spec §10 amendment before implementation. This ADR is that amendment, scoped narrowly to the two views actually needed now.

Investigation established:

- `Workspace.activeFolderId`/`activePageId` (spec §10) are mutually exclusive by invariant, and every consumer of `activeFolderId` (`FolderOperations.open`, `PageHost.tsx`, `toCollectionPageModel`) assumes a real, path-backed `Vault` `Folder` — `vault.getFolder(id)` is called and throws if not found.
- Root has no backing `Folder`: `ReservedFolderId` lists only clutter/daily-notes/archive/inbox/templates. Root content only exists today via `VaultQuery.getRootFolders()`/`getRootPages()` (`parentId === null` filters), consumed only by the sidebar's `FolderTree`.
- Favorites has no single-folder backing at all — `getFavoriteFolders()`/`getFavoritePages()` is a cross-cutting aggregate (any folder/page anywhere with `metadata.favorite`), not one folder's children.

## Decision

### Why Workspace/Favorites are views, not folders

Both are aggregations defined by a *query*, not a location in the folder tree. Workspace-root is "every folder/page with `parentId === null`" — already exactly `VaultQuery.getRootFolders()`/`getRootPages()`. Favorites is "every folder/page with `metadata.favorite === true`" — already exactly `getFavoriteFolders()`/`getFavoritePages()`. Neither corresponds to a single node with an `id`/`path`/`parentId` a Vault write path could create, rename, move, or archive — the defining property of every real `Folder`. Modeling them as folders would require inventing a `Folder` not backed by anything on disk, breaking every consumer that currently assumes `vault.getFolder(id)` resolving means "this is a real, addressable location."

### Why not sentinel folder ids

Rejected: passing a fabricated, non-existent id (`'__root__'`, `'__favorites__'`) through `activeFolderId` would require every current consumer of that field — `FolderOperations.open`'s existence check, `PageHost.tsx`'s `vault.getFolder` lookup, `toCollectionPageModel`'s `Folder`-shaped parameter — to grow a special case for "this id doesn't really exist, treat it differently." That's a second implementation hiding inside the first: the field's type (`string | null`, meaning a real Vault folder id) would silently start meaning two different things depending on the value, with no static signal at any call site. It also collides with the existing invariant that `activeFolderId === null` already means "nothing folder-shaped is active" — reusing `null`, or any sentinel, to mean something as specific as "show root" makes the field's meaning implicit and undocumented instead of typed.

### How they fit the existing active-view model

Adopt the tagged union the roadmap already specifies (§3, "Workspace Active-View Model"), scoped to exactly the two variants needed now:

```ts
type ActiveView =
  | { type: 'page'; id: string }
  | { type: 'folder'; id: string }
  | { type: 'filtered-view'; view: FilteredViewKind };

type FilteredViewKind = 'workspace' | 'favorites';
```

`Workspace` replaces its two separate optional fields (`activePageId`/`activeFolderId`) with one `activeView: ActiveView | null`, preserving the existing invariant in a stronger form — exactly one of "a page," "a folder," or "a filtered view" is active at a time, expressed by the type system instead of by convention across two nullable fields. Existing `activePageId`/`activeFolderId` getters remain as derived accessors over `activeView` (e.g. `activeView?.type === 'page' ? activeView.id : null`), so no existing call site (`PageHost`, `FolderTree`, sidebar selection checks) needs to change. `openPage(id)`/`openFolder(id)` remain the entry points UI already uses; both set `activeView` under the hood. A new `openFilteredView(view: FilteredViewKind)` is the third entry point, called only by `NavigationRouter.openWorkspace()`/`openFavorites()` — `ADR-005` already named these as the intended real implementations, currently absent/stubbed.

`PageHost` gains one new branch, parallel to its existing `activeFolderId` branch: when `activeView.type === 'filtered-view'`, build a `CollectionPageModel` from `VaultQuery.getRootFolders()`/`getRootPages()` (workspace) or `getFavoriteFolders()`/`getFavoritePages()` (favorites) — the same query methods the sidebar's `FolderTree`/`FavoriteList` already call, via `buildEntryPresentation` (already shared, `core/presentation`) — rather than from a single folder's children. `toCollectionPageModel`'s `folder: Folder` parameter is loosened to also accept the filtered-view case, producing the same `CollectionPageModel` shape either way; nothing downstream of it (`CollectionBody`) changes.

`getSystemLocationPresentation`'s registry gains the label/icon source for these two views' page titles and section headers (`'workspace'`/`'favorites'` entries), consistent with how reserved folders already get their titles from that same registry rather than a hardcoded string.

## Alternatives Considered

- **A parallel `activeSystemView` field alongside the existing two.** Rejected: it would be a second navigation concept living beside the first rather than extending it, reintroducing the two-different-mechanisms fragmentation `ARCHITECTURE_RULES.md` rule 1 warns against.
- **Sentinel folder ids.** Rejected above.
- **A full `ActiveView` union with every eventually-planned variant (all-tasks, all-tags, etc.) built now.** Rejected: `docs/engineering/implementation-workflow.md` rule 13 ("never build unconsumed speculative machinery") — only `'workspace'`/`'favorites'` have a shipped consumer today. `FilteredViewKind` is written as an extensible union specifically so adding `'all-tasks'` later is a one-line addition, not a redesign, but it isn't added until it has a real caller.

## Consequences

- `Workspace`'s public shape changes (spec §10 amendment): `activePageId`/`activeFolderId` become derived read-only accessors over a single `activeView` field; `openFilteredView` is a new entry point. No existing caller of `activePageId`/`activeFolderId`/`openPage`/`openFolder` needs to change.
- `NavigationRouter.openWorkspace()`/`openFavorites()` become real (per ADR-005's original naming intent) — the first of the still-stubbed view-level intents to ship.
- `PageHost`/`toCollectionPageModel` gain one shared branch/parameter case for filtered views; no second `CollectionPageModel`-building implementation is introduced — sidebar and page continue reading the same `VaultQuery`/`buildEntryPresentation` composition already established.
- `openAllNotes`/`openAllTasks`/`openSomedayTasks`/`openCompletedTasks`/`openAllTags` remain explicitly out of scope — `FilteredViewKind` is positioned to absorb them later without another spec amendment, but none is added speculatively here.

## Why This Approach Is Preferred

It resolves the actual gap (`Workspace` has no room for a view that isn't a real folder or page) by finishing the exact tagged-union shape the roadmap already committed to, rather than inventing an alternative shape or a second mechanism alongside the existing one. Workspace and Favorites become ordinary variants of one active-view concept instead of a special case, which is what lets every downstream consumer (`PageHost`, selection-state checks, future views) keep treating "what's currently shown" as one piece of state instead of two-plus-an-exception.

## Amendment (ADR-023 implementation, Phase 2): Workspace-folder membership excludes reserved folders

This ADR's "How they fit the existing active-view model" section described the Workspace page's folder list as coming from `VaultQuery.getRootFolders()`/`getRootPages()`, "the same query methods the sidebar's `FolderTree`/`FavoriteList` already call." That description was inaccurate as implemented: `FolderTree`'s root-level folder list has always called `VaultQuery.getVisibleRootFolders()` — a filtered method excluding `RESERVED_FOLDER_NAMES` — not the unfiltered `getRootFolders()` this ADR described the Workspace page as sharing with it. [ADR-023](./023-membership-selector-layer.md)'s implementation surfaced this as a live conformance gap: the sidebar and the Workspace page disagreed about whether Archive/Inbox/Templates/Daily Notes belong in Workspace, with no single implementation deciding the question either way.

**Resolution:** filtered wins. Workspace-folder membership excludes every reserved/system folder — matching `docs/vault/initialize/ReservedResources.ts`'s documented intent ("reserved folders... are not generic user content and should not surface in generic folder navigation") and today's actual, unchanged sidebar behavior. The Workspace collection page is corrected to match, not the reverse. This ADR's own rationale for treating Workspace as a query-defined view rather than a folder (§"Why Workspace/Favorites are views, not folders") is unaffected — only *which* query defines it changes, from unfiltered `getRootFolders()` to `MembershipSelector.getWorkspaceFolders()` (ADR-023 §4), which both the sidebar's `FolderTree` and `toCollectionPageModel`'s Workspace branch now call as their one shared implementation.

This was a documentation/implementation correction made in the course of implementing an already-accepted ADR (023), not a new design decision requiring its own alternatives analysis — the choice between "filtered" and "unfiltered" was made deliberately (see ADR-023's amended Context section) rather than defaulted to either side silently.

## Amendment 2: Workspace-root Collection page title uses the vault's own folder name, not the generic 'workspace' label

**Context:** This ADR's "How they fit the existing active-view model" section had `getSystemLocationPresentation`'s registry supply the page title/icon for both Workspace and Favorites uniformly (line 42 above: *"getSystemLocationPresentation's registry gains the label/icon source for these two views' page titles and section headers"*). Separately, and without amending this ADR at the time, the sidebar's own root-folders section header (`Sidebar.Notes.tsx`) was given an explicit, documented exception: it shows `getVaultDisplayName(vault.root)` — the vault's real physical folder name — instead of the generic label, on the grounds that "this section literally represents the vault root's own folder." That left the sidebar and the Workspace Collection page disagreeing about how to title the same root-level view: one showed the vault's real name, the other showed the literal string "Workspace."

**Resolution:** the sidebar's exception was correct and under-scoped, not wrong. Workspace-root is the one `FilteredViewKind` variant that *is* a location — exactly the vault root (`parentId === null`, per this ADR's own "Why Workspace/Favorites are views, not folders" section) — unlike Favorites, which is a cross-cutting query with no single folder identity to name itself after. `toCollectionPageModel`'s `'workspace'` branch (`apps/app/src/features/collection/page/toCollectionPageModel.ts`) now titles itself from `getVaultDisplayName(vault.root)`, the same helper and the same rationale the sidebar already used, so the two surfaces can no longer drift on what the vault root is called. `getSystemLocationPresentation('workspace')` is unchanged and still supplies the icon for this view, plus the label for every other consumer (tabs, breadcrumbs, shortcuts) — this amendment narrows only the Workspace Collection page's *title* string, not the registry entry itself. Favorites, Tags, and every other system-location title/icon source are unaffected.

**Alternatives considered:** changing the `'workspace'` entry in `getSystemLocationPresentation`'s registry itself to return the vault name. Rejected — that function is a shared, closed lookup table consumed by tabs, breadcrumbs, and shortcuts (`Sidebar.tsx`, `PageHost.tsx`, `notesShortcuts.config.ts`) that have no access to (or need for) the vault's physical name and are correctly untouched by this change; folding vault-name resolution into that registry would leak a Collection-page-specific/sidebar-specific concern into every one of those call sites instead of keeping it scoped to the two views that actually represent the root.
