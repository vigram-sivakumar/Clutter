# Vault domain model

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Vault owns installed durable in-memory entities and derived indexes. Page, Folder and resource identities are distinct from UI/session state. Paths, metadata and source derive from accepted file representation; a draft or open committed revision is not a new durable Page merely because it exists in memory. Derived contributions and caches can be reconstructed, not authoritative. See [read models](read-models.md) for live/durable reconciliation and [resource lifecycle](resource-lifecycle.md) for mutation boundaries.

## Reconciliation before cutover

[Vault](../../apps/app/src/core/vault/models/Vault.ts) maintains task contributions and counts, with incremental source updates and full rebuilding paths; [VaultQuery](../../apps/app/src/core/vault/queries/VaultQuery.ts) exposes durable-only queries. Page-list UI must use EffectivePageState and MembershipSelector as applicable, not bypass committed-read policy. ADR-080/081 amend older full-rebuild assumptions. The preserved asset-catalog section distinguishes broad discovery from intentional library membership (ADR-039/079). Reconcile exact model and event types, resource classification, archive/reserved paths, and index invalidation against the current source and tests. Do not promote read convenience into a second owner.

## Existing specification extraction

The following preserves the original section of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

## 3. Vault Domain Model

### Responsibilities
Be the single in-memory source of truth for what pages, folders, and supported non-Markdown resources exist and what is known about them.

### Public API

```ts
+ class Vault {
    getPage(id: string): Page | undefined;
    getPageByPath(path: string): Page | undefined;
    getFolder(id: string): Folder | undefined;
    getReservedFolder(kind: ReservedFolderKind): Folder;
    pages(): Iterable<Page>;
    folders(): Iterable<Folder>;
    // ADR-080: internal raw membership, fresh arrays in canonical insertion order;
    // VaultQuery remains the owner of sorting and callers retain visibility rules.
    pagesInParent(parentId: string | null): Page[];
    foldersInParent(parentId: string | null): Folder[];
    resourcesInParent(parentId: string | null): VaultResource[];
    tags(): Iterable<Tag>;
    tasks(): Iterable<TaskOccurrence>;
    knowledgeGraph(): KnowledgeGraph;   // lazy — builds on first call after invalidation, see §3a
    embeds(): Iterable<Embed>;         // lazy, same pattern
    subscribe(listener: () => void): Unsubscribe;

    // read-only resource lookup/iteration — see §3b. No mutation methods
    // exist yet: resources are populated once, at construction, from the
    // initial scan.
    getResource(id: string): VaultResource | undefined;
    getResourceByPath(path: string): VaultResource | undefined;
    resources(): Iterable<VaultResource>;
    get resourceCount(): number;

    // mutation methods — callable only from vault/persistence/ and vault/sync/, enforced by lint boundary
    addPage(page: Page): void;
    replacePage(page: Page): void;
    removePage(id: string): void;
    updatePagePath(id: string, newPath: string): void;
    moveFolder(id: string, newParentId: string): void;
  }

+ class VaultQuery {
    constructor(vault: Vault);
    getRootFolders(): Folder[];
    getChildFolders(parentId: string): Folder[];
    getChildPages(parentId: string): Page[];
    getFavoriteFolders(): Folder[];
    getFavoritePages(): Page[];
    getArchivedPages(): Page[];
    getVisibleRootFolders(): Folder[];
  }
```

### Internal collaborators
`- VaultProjectionBuilder`, `- TagBuilder`, `- TaskBuilder`, `- EmbedBuilder`, `- KnowledgeGraphBuilder`, `- LinkResolver`, `- PageIndex`.

### Lifecycle
Constructed once, at startup, by `VaultBuilder` from the initial scan. Lives for the app's entire session. Never reconstructed — every mutation is in-place plus a `notify()`, not a rebuild-from-scratch of the `Vault` object itself (only its *projections* rebuild).

### Invariants
- No duplicate ids among pages, and none among folders (checked at construction and on every `addPage`). Resources are checked for duplicate ids at construction the same way.
- `pagesByPath`/`foldersByPath` are always consistent with `pagesById`/`foldersById` — every mutation method updates both maps atomically (synchronously, no partial-update window observable to any reader).
- `Vault` performs zero filesystem I/O — verified by the absence of any `VaultFileSystem` reference in its constructor or method signatures.
- Live projections must be correct at every relevant mutation boundary. [ADR-080](../adr/080-rebuildable-indexes-and-session-lifecycle.md) permits rebuildable source-derived incremental contributions or full rebuilds, with fresh-source oracle tests and workload evidence. The existing TagIndex is incremental and retains its session-order presentation casing; tasks currently rebuild fully pending Phase 11 measurements. Parent membership indexes may be lazily derived from the canonical entity maps, storing ids and resolving current entities. Preserve canonical ordering, archive/template rules and the task count contract, including startup input semantics. No second authority or persisted index.

### 3a. Lazy projection invariant
- `knowledgeGraph()`/`embeds()` are invalidated (not rebuilt) on every mutation, and rebuilt only on the next call to either getter. Two consecutive calls with no intervening mutation return the same cached object (referential stability, so React consumers relying on the eventual backlinks UI don't over-render).

### 3b. VaultResource
A `VaultResource` represents a supported non-Markdown file discovered in the vault. Current kinds: `image`, `pdf`. It is a sibling of `Page`, deliberately not a `Page` variant — it carries no frontmatter, no Markdown source, and no analysis, and is never passed through Markdown document loading (`DocumentLoader`).

Shape:
```ts
type VaultResourceKind = 'image' | 'pdf';

interface VaultResource {
  id: string;
  kind: VaultResourceKind;
  name: string;
  path: string;
  parentId: string | null;
  // ADR-038: file facts read once by Ingest/Sync via VaultFileSystem.stat; absent if unavailable
  metadata?: { size: number; createdAt: string | null; modifiedAt: string | null };
}
```

Identity is always path-derived (there is no frontmatter to carry a persisted id, unlike `Page`/`Folder`). Built once per scan by `ResourceBuilder`, alongside `PageBuilder`/`FolderBuilder`, and registered on `Vault` at construction — read-only today, with no `addResource`/`removeResource`/move mutation methods, since nothing yet needs to change a resource after the initial scan.

### 3c. Asset catalog
The **asset catalog** is not `Vault.resources()`: it models assets Clutter knows about or uses ([ADR-039](../adr/039-asset-catalog.md)), derived on demand by `AssetCatalogBuilder` (pure; no additional `Vault` state, no persistence) and exposed through `MembershipSelector`. [ADR-079](../adr/079-assets-library-catalog-contract.md) distinguishes the broad catalog from the intentional Assets library displayed in the UI.

- `MembershipSelector.getAllAssets(): Asset[]` returns the derived catalog from visible resources and visible page/folder references, subject to the existing remote-assets catalog feature flag. The catalog is available to existing consumers and reference-related workflows; it is not the membership rule of the Assets page.
- `MembershipSelector.getAssetLibrary(): Asset[]` filters that catalog to local assets whose resource path belongs to the Assets move zone (`moveZoneOfPath(vault.root, asset.resource.path) === 'assets'`). `PageHost.assetsOfPage` further selects the direct assets for the top-level library or the current Assets subfolder. The Assets UI displays those entries and its direct folders, not remote references or indexed media outside the library.
- `Application.importPastedAsset(name: string, mimeType: string, bytes: Uint8Array, destinationFolderPath?: string): Promise<string>` stores note media in `Attachments/` by default and returns its vault-relative embed reference; explicit Assets-library imports supply the `Assets/` destination or a library subfolder. Attachments remain indexed and resolvable but do not appear in the Assets library. Existing import, Sync, visibility and ownership contracts are unchanged.
```ts
type Asset = LocalAsset | RemoteAsset;            // source: 'local' (a VaultResource) | 'remote' (a URL)
interface AssetBase { id: string; kind: 'image' | 'pdf'; name: string; mimeType?: string; references: AssetReference[] }
interface AssetReference { usage: 'embed' | 'cover' | 'attachment'; referrer: { kind: 'page' | 'folder'; id: string } }
```
Source and usage are independent — there is no "cover asset" type. An asset's identity is its canonical reference (resource id, or `remote:` + URL), so many uses of one file or URL are one asset with many references. References come from `analysis.embeds`, standard Markdown images (`ImageReferenceExtractor`, over the page body) and page/folder covers; only uses from visible, non-archived pages and folders count. `attachment` is reserved vocabulary — nothing produces it yet.

### Concurrency model
Single-threaded JS, mutated synchronously by exactly two callers (Persistence Gate, Sync) — both of which serialize their own calls per-page/per-path before they ever reach `Vault`. `Vault` itself assumes it is never called reentrantly for the same page from two different mutation calls; this assumption is enforced upstream, not inside `Vault`.

### Ownership
Owns all page/folder state and derived projections. Must never own: business rules about *when* a mutation should happen (that's `PageOperations`), disk writes (Persistence Gate/Sync), or navigation state (`Workspace`).

### Extension points
ADR-081 live reference presentation extends the existing derived KnowledgeGraph, not a new Vault projection. The durable graph's resolved edges and incomingEdges remain unchanged for rewrite/safety; incomingCandidates(pageId: string): readonly GraphEdge[] lazily exposes page-identity candidates including unresolved target fragments, and the graph retains its existing builder's immutable PageIndex for source replacement resolution. PageIndex.sourceOrder(pageId: string): number preserves durable source order. EffectivePageState owns the disposable current-source overlay, not Vault.

A new live projection (e.g., a future "recently edited" list) is a new `- *Builder` invoked from `VaultProjectionBuilder`, plus a new getter on `Vault` — following the same shape as `tags()`/`tasks()`. A new *lazy* projection follows the `knowledgeGraph()` pattern instead.

### Testing strategy
Invariant tests (duplicate-id rejection, path/id map consistency after every mutation type) are the highest-value tests in the whole codebase and should be exhaustive. Projection tests verify notification-time consistency and fresh-source oracle parity for live projections and invalidate-then-rebuild-on-access for lazy ones, including the ADR-080 TagIndex presentation-order qualification.

### Example
```ts
vault.subscribe(() => rerender());
const notes = new VaultQuery(vault).getChildPages(folder.id);
```

