# Clutter — Architecture Specification (Frozen)

> **Relocated binding specification.** [Original context](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md) · [Exact archive](../archive/legacy/architecture-specification.md). All original numbered contracts, invariants, sequence specifications and accepted amendments remain in force subject to later accepted ADRs. The [architecture wiki](README.md) provides topical review drafts and source crosswalks, not a competing authority. Do not infer current API signatures solely from dated examples. The [historical target](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-target.md) and [closed simplification ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md) preserve rationale and acceptance evidence; neither reopens completed work. This relocation changes no architecture or implementation and does not authorize the final authority switch.

This is the specification implementers build against, derived from `docs/archive/legacy/architecture-target.md`. Where the target document explains *why* a subsystem exists and *what it should evolve into*, this document freezes *what its contract is* — public API shapes, lifecycle, invariants, and concurrency guarantees — so that Phase 1 of the migration can start without re-litigating design decisions mid-implementation.

Naming convention used throughout: `+` = public API (importable from outside the subsystem's own folder), `-` = internal collaborator (never imported from outside).

---

## 1. Platform

### Responsibilities
Provide OS-level file I/O and change notification, with zero knowledge of vaults, pages, or folders.

### Public API

```ts
+ interface VaultFileSystem {
    exists(path: string): Promise<boolean>;
    readFile(path: string): Promise<string>;
    writeFile(path: string, content: string): Promise<void>;
    deleteFile(path: string): Promise<void>;   // hard delete: internal cleanup and rollback only (ADR-072)
    // optional (ADR-072): move to the OS Trash; the Gate's only way to permanently delete for a user. Never deletes on failure.
    trashFile?(path: string): Promise<void>;
    moveFile(from: string, to: string): Promise<void>;
    createDirectory(path: string): Promise<void>;
    readDirectory(path: string): Promise<DirectoryEntry[]>;
    // optional, read-only (ADR-038): size / birthtime / mtime for resource metadata
    stat?(path: string): Promise<VaultFileStat>;
    // optional (ADR-039 amendment): raw bytes, for saving a remote asset into the vault
    writeBinaryFile?(path: string, bytes: Uint8Array): Promise<void>;
  }

+ interface VaultFileSystemWatcher {
    start(rootPath: string): Promise<void>;
    stop(): Promise<void>;
    subscribe(listener: (event: VaultFileChange) => void): Unsubscribe;
  }

+ type VaultFileChange =
    | { kind: 'created'; path: string }
    | { kind: 'changed'; path: string }
    | { kind: 'deleted'; path: string }
    | { kind: 'moved'; from: string; to: string };
```

### Internal collaborators
`- LocalFileSystem` (Tauri fs plugin adapter), `- LocalFileSystemWatcher` (Tauri event listener + `invoke('start_vault_watcher'|'stop_vault_watcher')`), the Rust module (`vault_watcher.rs`) behind the two invoked commands.

### Lifecycle
Constructed once by the Composition Root during `bootstrap()`. `start()` is called once the Vault exists (watcher events are meaningless before there's a model to reconcile into). `stop()` is called on `Application.close()`. No other lifecycle states.

### Invariants
- `VaultFileSystem` methods are the *only* way any TypeScript code touches disk. No subsystem outside Platform calls a Tauri fs API directly.
- ADR-083: watcher events are hints, including our own echoes. The live Application passes them to Sync; path-only self-write counters cannot prove the event's origin. Sync takes the shared path admission, reads the current file and skips a replacement only when its installed content identity and file times are unchanged. A missing/coalesced echo must not hide external bytes.

### Concurrency model
No concurrency control of its own — Platform is a pass-through to OS calls. Concurrency is the Persistence Gate's and Sync's problem, not Platform's. Rename-pairing inside `vault_watcher.rs` uses a bounded 300ms correlation window (this is a Platform-internal detail, not part of the public contract — callers only ever see the resolved `moved` event).

### Ownership
Platform owns the storage seam. It must never own path-shape assumptions beyond the interface's own `string` type — any splitting/joining of path segments happens in the `VaultPath` helper (§2, Vault Ingest), not here.

### Extension points
A second backend (cloud, git-backed, etc.) is a new pair of `VaultFileSystem`/`VaultFileSystemWatcher` implementations, wired at the Composition Root. No other subsystem's code changes.

### Testing strategy
`- InMemoryVaultFileSystem` and `- FakeVaultFileSystemWatcher` (already exist) are the canonical test doubles; every subsystem above Platform tests against these, never against `LocalFileSystem`. Platform's own tests exercise the Rust rename-pairing logic directly (already covered — `vault_watcher.rs`'s test module is the model to keep extending) and a thin TS-side test that `LocalFileSystemWatcher` correctly maps Tauri events to `VaultFileChange`.

### Example
```ts
const fs = new LocalFileSystem();
await fs.writeFile('/vault/Notes/Idea.md', '# Idea\n');
// The admitted Sync owner checks actual disk identity before treating an echo as a no-op.
```

---

## 2. Vault Ingest

### Responsibilities
Pure transformation: raw file bytes → typed, identity-resolved `Page`/`Folder` objects. No vault-wide state, no I/O ordering.

### Public API

```ts
+ class VaultScanner {
    scan(rootPath: string): Promise<VaultScanResult>;
  }

+ class PageBuilder {
    build(input: { parentId: string; page: ScannedPage }): Page;
  }

+ class PageRebuilder {
    rebuild(existing: Page, parsed: ParsedMarkdown): Page;
  }

+ class FrontmatterParser {
    parse(content: string): ParsedMarkdown;
  }

+ class FrontmatterSerializer {
    serializeDocument(page: Page): string;
  }

+ class IdentityResolver {
    resolvePage(scanned: ScannedPage): string;
    resolveFolder(scanned: ScannedDirectory): string;
  }

+ class VaultPath {
    // Pure value object — path-string semantics only. No filesystem,
    // Vault, id, Page/Folder, metadata, persistence, or business-rule
    // knowledge (see ADR-015). The one place outside platform/ that
    // performs path-string parsing (ARCHITECTURE_RULES.md rule 10).
    static filename(path: string): string;
    static parentDirectory(path: string): string;
    static isDescendantOf(path: string, ancestorPath: string): boolean;
    static caseInsensitiveKey(path: string): string; // same folding as equalsCaseInsensitive
  }

+ interface HeadingOccurrence {
    // Pure heading-semantics result — level, plain text, and source
    // offset. Deliberately richer than the durable-facing ScannedHeading/
    // Heading shapes (see ADR-032): parser-specific position data lives
    // only here, never in Page.analysis.headings.
    readonly level: number;
    readonly text: string;
    readonly from: number;   // @lezer/markdown's ATXHeadingN.from
  }

+ function extractHeadingOccurrences(markdown: string): readonly HeadingOccurrence[];
    // Grammar-based (bare @lezer/markdown parser — no Clutter grammar
    // extensions needed), restricted to ATXHeading1-6 nodes that are
    // direct children of Document (excludes blockquote/list-nested
    // pseudo-headings). ADR-032: the one shared implementation, called
    // by both the durable ingest path (HeadingExtractor) and, from
    // UI/Features, the live-render path (against EffectivePageState's
    // markdown) — never independently reimplemented by either.

+ function findFirstHeadingOccurrence<T extends { readonly text: string }>(
    occurrences: readonly T[],
    text: string,
  ): T | undefined;
    // Exact text match, first match in document order. ADR-032: the
    // one shared matching rule, extracted from PageIndex.findHeading's
    // existing behavior and reused by it unchanged, not reimplemented
    // by any live consumer.
```

### Internal collaborators
`- DocumentLoader`, `- ScannedPageFactory`, `- MarkdownAnalyzer`, `- FrontmatterAnalyzer`, the six `- *Extractor` classes (Tag/Task/Link/Embed/Heading/BlockReference), `- PageAnalysisMapper`.

### Lifecycle
Stateless. Every class is either constructed once at the Composition Root and reused, or constructed fresh per call with no cost (all are pure functions over their inputs — no instance state survives between calls). There is no "open/close" lifecycle here.

### Invariants
- `PageBuilder` and `PageRebuilder` both route through the same `PageAnalysisMapper` — there is exactly one mapping from extractor DTOs to domain occurrence types, never two.
- [ADR-057](../adr/057-filesystem-first-created-and-last-edited.md): Created / Last edited are the file's own birth / modification time, held as `Page.fileTimes` — separate from `PageMetadata` (which carries no date) and never read by `FrontmatterSerializer`. The scan reads them (`readPageFileTimes`, a wrapper of ADR-038's `readResourceMetadata`), Sync re-reads them on every page reconcile, and the Persistence Gate re-reads them after every successful write. `PageRebuilder.rebuild(page, parsed, fileTimes?)` takes the fresh value and never carries the previous one. `resolveEffectivePageDates` (`vault/models/effectivePageDates.ts`) is the only place a date is resolved: the file time as UTC ISO, else `null` — no frontmatter fallback, nothing fabricated.
- [ADR-058](../adr/058-properties-are-declared-by-frontmatter-keys.md): which properties a note lists is read from its frontmatter, not from configuration — a system property (`tags`/`aliases`/`created`/`modified`) when its key is an entry of the file (`frontmatterEntryOrder`; `created: true` / `modified: true` declare the date rows, `tags: []` still declares Tags), a custom property when its key exists; the entry order is the list order. `showProperties: false` (a preserved raw key, never a row) hides the whole section. `properties.visible` / `properties.show` no longer exist anywhere. Removing a system property deletes its key and value; `PageOperations` applies the matching value patch (`systemValuePatch`) in the same Gate `save`. This supersedes the `properties.visible` / `properties.show` text of the ADR-036 invariant above.
- Identity resolution is deterministic: same frontmatter `id` (or same path, if no `id`) always resolves to the same id, across both the initial scan and any later rebuild.
- [ADR-036](../adr/036-frontmatter-properties-aliases-and-custom-keys.md): `OWNED_FRONTMATTER_KEYS` (`ingest/frontmatter/ownedFrontmatterKeys.ts`) is the one canonical set of system frontmatter keys — parsed into `PageFrontmatter` and written by `FrontmatterSerializer`, `aliases` included. Every other key is preserved as raw lines (`PageMetadata.unownedFrontmatter`) and written back byte-identical; custom properties are derived from those lines on demand (`ingest/frontmatter/customFrontmatter.ts`), never stored as a second representation — a property's type is inferred from its value, and an empty number/date/url keeps its type as a `# type` comment on its key line (ADR-036 amendment). User-facing names of the system properties (Created / Last edited) are defined once in `core/properties/systemProperties.ts`, keyed by the canonical internal key (`modified` is shown as "Last edited"); no internal key or field is renamed, and anything persisted about a system property stores the key, never the label (which is exactly what `properties.visible` stores). The same set is the reserved-name set for renaming a custom property, compared case-insensitively. System keys are recognized by an exact, trimmed, case-insensitive comparison (`matchSystemKey`; the retired `type` key matches only exactly); a file's own differently-cased spelling (`PageMetadata.frontmatterKeySpellings`) is written back on every save until that property is edited through `PageOperations.updateMetadata()`, which then writes the canonical key (ADR-036 amendment).
- Ingest never calls `Vault` mutation methods and never calls `VaultFileSystem.writeFile`/`deleteFile`/`moveFile` — read-only with respect to disk (`readFile`/`readDirectory` only). The one named exception is `VaultBuilder`, whose sole job is assembling the one authoritative `Vault` instance at startup from Ingest's own outputs (built `Page`/`Folder` objects, extracted tags/tasks/etc.) — it constructs and returns a `Vault`, but never mutates one afterward and holds no reference beyond that single construction call. No other file in Ingest references a `Vault` instance at all.

### Concurrency model
None needed — every operation is a pure function of its input. Safe to call concurrently for different files; the caller (Persistence Gate or Sync) is responsible for not calling `rebuild` twice concurrently for the *same* page, which is exactly what their queues exist to prevent.

### Ownership
Owns: parsing/serialization format, identity resolution rules, extraction rules. Must never own: vault-wide indexes (that's `Vault`), write-ordering (that's the Persistence Gate/Sync).

### Extension points
A new extractor (e.g., a future "mentions" extractor) is a new file implementing the same extractor shape, registered in `MarkdownAnalyzer`'s fan-out list — no other Ingest file changes.

### Testing strategy
Every extractor is unit-tested against markdown fixtures in isolation. `PageBuilder`/`PageRebuilder` are tested for identity-resolution stability (same input → same id across builds) and for round-trip fidelity (`serializeDocument` → `parse` → equivalent `Page`).

### Example
```ts
const scan = await scanner.scan('/vault');
const page = pageBuilder.build({ parentId: folder.id, page: scan.pages[0] });
```

---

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

---

## 4. Sync

### Responsibilities
Reconcile filesystem changes made outside the app into the Vault.

### Public API

```ts
+ class VaultSyncService {
    constructor(vault: Vault, fileSystem: VaultFileSystem, watcher: VaultFileSystemWatcher, ...);
    // Amended by ADR-040: one public entry point for a path the *app* knows changed
    // (a file it wrote outside the Gate). Same reconciliation as a watcher event, same
    // per-path lane; resolves once the Vault reflects disk.
    reconcileKnownPath(absolutePath: string): Promise<void>;
  }
```

### Internal collaborators
`- VaultSyncCoordinator` (generic per-key async exclusion, no domain knowledge), `- ArchiveMetadataReconciler`, `- reconcileArchiveMetadata`, `- reconcileTemplateMetadata` (ADR-041), and the shared `- writeParseRebuildReplace` helper (new — see below).

### Lifecycle
Constructed once at the Composition Root, after the Vault exists. Subscribes to the watcher immediately; unsubscribes on `Application.close()`. Runs for the entire app session with no other state transitions.

### Invariants
- Every external event is serialized per-path through `VaultSyncCoordinator` before touching the `Vault` — two external events for the same path never race.
- Sync never initiates a write that the app itself didn't already make on disk — it only *reacts* (to a watcher event, or, per ADR-040, to the app saying "this exact path changed"), it never originates a change. (The exceptions — archive-metadata repair and, per [ADR-041](../adr/041-template-marker-reconciliation.md), template-marker repair (`kind: template` follows the reserved `Templates/` folder) — rewrite frontmatter to match an already-external move; they do not change the user's content or body.)
- [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md): confirmed external relocations may publish identity/old-path/actual-new-path facts to the composition-injected application reference-maintenance owner after the complete Sync scope and identity tail release. Sync never writes user body content itself. Only proven, installed, unambiguous within-Space relocations qualify; copies, deletes, uncertain identities, caller-triggered ingress and Gate partial recovery do not create an independent rewrite intent. Coalesced moves preserve actual final descendant paths. No persistent redirect index or new writer.
- A `moved` event is a hint, not truth (the OS pairs rename halves best-effort): per [ADR-043](../adr/043-sync-never-trusts-a-paired-rename-destination.md), Sync commits a move only to a same-kind, otherwise-untracked destination and otherwise reconciles both endpoints against disk.
- **Every instance watches the shared vault independently, and filesystem events are the only cross-instance channel** ([ADR-071](../adr/071-cross-instance-note-moves-relocate-by-page-id.md)). Each Clutter process has its own `Vault`, `InFlightPaths`, `DocumentRegistry` and `VaultSyncService`; one instance's change reaches another only as a watcher event, reconciled against disk like any external change. There is no IPC, window identity or shared registry.
- **A page's identity is its frontmatter `id`, and a move keeps the Vault entry.** The OS reports another instance's move as `moved`, or as `deleted`/`created` in either order (or mis-paired). When a tracked page's file is gone, Sync looks for an untracked `.md` file carrying the same `id` and applies it as a move (`Vault.updatePagePath`), so the `Page`, its id, the open tab and the `DocumentSession` (including unsaved edits) survive; a created file claiming the `id` of a tracked page whose old path no longer exists is adopted the same way. Only when no such file exists, or the move is refused (ADR-043's checks), is the page removed. A same-`id` file while the original still exists is a copy and gets a fresh id, as before. Relocation is attempted once and never recurses; a stale `created` for a path the page has since left goes through the same relocation before any removal, so a repeated move cannot remove the page.
- Sync's write step for metadata repair uses the same `- writeParseRebuildReplace` internal helper the Persistence Gate uses for its own writes (see §5) — one implementation of "write → parse → rebuild → replace," shared, even though the two triggers (external event vs. app-initiated) remain separate entry points with separate queues.

### Concurrency model
One `VaultSyncCoordinator` instance with identity/path lanes, plus the Composition Root-shared `InFlightPaths` admission collaborator used by the Gate and Sync ([ADR-083](../adr/083-overlapping-path-operation-admission.md)). Same-key events serialize; operations with disjoint filesystem scopes may overlap. Watcher and known-path reconciliation acquire the complete canonical scope before domain-affecting reads/repairs through Vault installation. Paired moves cover both endpoints, markers cover their folder, and subtree scans cover the scanned subtree. A discovered wider/relocated scope requires fresh admission and revalidation; nested helpers must not await their own lease. No events are dropped and no event type substitutes for disk truth.

### Ownership
Owns the external-change reconciliation policy. Must never own app-initiated writes — if a bug ever routes a `PageOperations` call through Sync's queue instead of the Persistence Gate's, that's an architecture violation, not a valid alternate path.

### Extension points
A future "conflict resolution" feature (e.g., prompting the user when an external edit collides with an unsaved app edit) is new logic inside `VaultSyncService`'s event handler — it doesn't need a new subsystem.

### Testing strategy
Concurrency tests: fire two rapid events for the same path, assert they process in order and the Vault ends in a consistent state. Reconciliation tests: move a page out of `Archive/` externally, assert frontmatter is repaired.

### Example
```ts
// Wired once, never called directly:
new VaultSyncService(vault, fileSystem, watcher, documentRegistry, frontmatterSerializer);
```

---

## 5. Persistence Gate

### Responsibilities
Be the only mechanism that writes a page/folder to disk and mutates the Vault on the app's behalf, with per-page serialization guaranteeing no two operations on the same page race.

### Public API

```ts
+ class PagePersistenceCoordinator {
    enqueue<T>(pageId: string, operation: PersistenceOperation): Promise<T>;
  }

+ type PersistenceOperation =
    | { kind: 'save'; content: string; transform?: (markdown: string, source: PageSource) => string; metadata?: Partial<PageMetadata>; expectedDiskFingerprint?: string; sessionContext?: SaveSessionContext; metadataTransform?: never }
    | { kind: 'save'; metadataTransform: (current: Page) => Partial<PageMetadata> | null; sessionContext?: SaveSessionContext; content?: never; transform?: never; metadata?: never; expectedDiskFingerprint?: never }
    | { kind: 'create'; path: string; content: string }
    | { kind: 'delete' }
    | { kind: 'move'; destinationFolderId: string }
    | { kind: 'rename'; title: string }
    | { kind: 'archive' }
    | { kind: 'restore'; conflict?: 'inbox' };
```

ADR-082: `SaveSessionContext = { readonly getBase: () => { readonly fingerprint: string | undefined } | null; readonly acknowledge: (fingerprint: string | undefined) => void }`. Both save branches run in the existing Gate tail. Metadata-only transforms calculate the patch (or null for a no-write success) from the dequeued Page and retain its exact durable body. PageOperations captures the exact session, samples its disk base at dequeue and acknowledges an installed base inside the tail before the next operation, only if the captured session remains current and its sampled base is unchanged. A diverged session's metadata write refuses, preserving ADR-063; body writes retain existing conditional/byte-identical success. No-op, failed, abandoned and stale-session operations do not acknowledge. FolderOperations delegates template-marker maintenance to PageOperations.syncTemplateMarker through Application's existing callback composition; no direct descendant page writes. Recheck metadata archive eligibility at dequeue.

### Internal collaborators
`- writeParseRebuildReplace` (shared with Sync), `- MoveService` (invoked internally when `kind` implies a path change: move/archive/restore), Vault Ingest's `FrontmatterSerializer`/`FrontmatterParser`/`PageRebuilder`, `Vault` mutation methods.

### Lifecycle
Constructed once at the Composition Root, after the Vault exists (it needs a `Vault` reference to mutate). Holds one queue per page id, created lazily on first `enqueue` for that id, garbage-collected implicitly once empty (no explicit cleanup needed — queues are plain promise chains, not persistent objects).

### Invariants
- **Every** disk write for a page — save, create, delete, move, rename, archive, restore — enqueues through this one class. No other file calls `fileSystem.writeFile`/`deleteFile`/`trashFile`/`moveFile` for page content.
- A user's permanent delete (`delete`, `delete-folder`, `delete-resource`) calls `trashFile` (ADR-072), through `trashThrough`, and only after it resolves removes the Vault entry, the resource's archive metadata and the derived caches. A rejection leaves all of them in place and propagates; nothing falls back to `deleteFile`. `deleteFile` remains for internal cleanup and rollback.
- Durable mutations enqueued for the same identity execute in enqueue order; mutations for different identities execute concurrently only when their filesystem scopes are disjoint. Overlapping path scopes are mutually exclusive with one another and with Sync reconciliation (ADR-083).
- Every operation that changes a page's path (move/archive/restore) delegates path computation and the actual `moveFile` call to `MoveService`, never inlines it.
- On any step failure (write fails, parse fails), the queue for that page rejects the current operation and continues processing subsequent ones — one failed save never wedges the queue.
- **`create-folder` accepts the registration Sync made first, and only that** ([ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md)). After its create-only `.folder.md` write, if the `Vault` already holds a folder at the exact path, the Gate returns it when the id is the same, and replaces it with the persisted identity just written when it is only the early registration of this create: a derived identity (id equal to its path, which the identity resolver documents as transitional), under the same parent, with nothing registered under it. The replacement (`removeFolder`, `addFolder`) happens in one synchronous turn. Every other occupant of the path (a folder with its own persisted id, a different parent, any content under it, a case-variant path) refuses the create as before. This mirrors Sync, which already skips a folder the Gate registered first.
- **`create` resolves the target id's existence at dequeue time, not before** ([ADR-017](../adr/017-draft-page-lifecycle.md) §4). Once a page's persistence can be deferred (a draft, see §6), a second `create` can be enqueued for an id an earlier queued operation already persisted — e.g. two rapid `save()` calls on the same still-unpersisted draft. If `vault.getPage(pageId)` already resolves when `create` actually runs, it is dispatched as a save against the existing page (via the same `writeParseRebuildReplace` helper `save` uses) instead of writing a second file and calling `Vault.addPage` a second time. This is the one dequeue-time guard `create` needed to match every other kind, which already had one.

- **`restore`'s metadata rewrite tolerates an already-applied correction.** The move and the rewrite are two steps, and Sync's archive-metadata repair (in this or another instance) can apply the same rewrite in between. `replaceFileGuarded` therefore treats a fingerprint mismatch as done, with no write, only when the file on disk is exactly the document about to be written. Any other difference still throws `AtomicExternalChangeError`, and the `replaceIf` conditional write is unchanged ([ADR-063](../adr/063-atomic-vault-saves.md)).

### Concurrency model
One `Promise`-chain queue per identity, plus the existing Composition Root-shared `InFlightPaths` as the sole in-process filesystem scope admission collaborator ([ADR-083](../adr/083-overlapping-path-operation-admission.md)). Atomically reserve the complete canonical, case-insensitive source/destination/target scope; equality and ancestor/descendant boundaries conflict, not string-prefix siblings. Conflicting waiters retain admission order while disjoint work may proceed. Re-resolve/revalidate current identity and actual paths after waiting, and reacquire the complete scope before mutating if it changes, including collision retries. Release in finally and clean settled entries. Reserved-folder ensures run before dependent admission. Structural queue tails cover physical mutation and Vault installation, not awaited application callbacks that enqueue other identities; the public promise still awaits the validated reference follow-up summary. Superseded relocation reports incomplete instead of rewriting to an obsolete destination. Archive preflush remains application-owned. The owner-approved ADR-083 structural edit proof checks exact current affected identities and clean body/title/description/name channels after final scope admission; the Gate holds those identities read-only until the physical operation settles. Refusal preserves sessions. Permanent delete disposes only after successful removal (or a never-persisted draft's ordered missing-id abandonment). Never wait on a conflicting save or callback while holding the structural scope. Native conditional writes/no-clobber, provider seal and independent cross-instance reconciliation remain in force. This is not multi-file atomicity or an external-process lock.
ADR-084: reference maintenance from confirmed external relocations uses the existing guarded application follow-up, after structural scope and identity tail release, with lifecycle tracking. Validate source content and target identity/location at admitted mutation, including external disk evidence; refuse stale or ambiguous mappings and report incomplete results. Conditional writes remain authoritative across processes; no exactly-once distributed guarantee. B3 integration captures the application reference-source baseline before the first proven identity transition of an admitted observation. After scope release, the coordinator's synchronous release notification hands off confirmed facts before its idle waiters resume. Application registers the continuation in its existing active-write drain; it can finish already admitted reconciliation during quiescing, but not after sealing or root loss. Normal close drains Sync, the registered continuations and Gate together before sealing (within its existing deadline). No callback waits on a Gate write while holding Sync admission or a lane. Unrepresentable targets remain unchanged and use the existing incomplete-reference summary. D2: confirmed external maintenance may adopt an already-installed result on a conditional provider only when the entire serialized intended document exactly matches the durable bytes, including metadata and any sampled live edits. Revalidate the relocation and lifecycle guard before adoption; do not retry the write, bless unrelated bytes, advance a divergent editor base or classify an uncertain write as success. This applies to stale source preflight and a conditional staleExpected refusal. Reuse the same admitted replacement/install pipeline. For discovery and receipt proof, share a complete actual directory observation and its identity reads within an admitted scope; a permissive parsed scan that can omit unreadable documents does not prove uniqueness. Fresh endpoint validation remains mandatory.

### Ownership
Owns *how* a write happens safely. Must never own *whether* a write should happen (that's `PageOperations`'s job — the Gate has no concept of "should this draft promote," it only knows "write this content").

### Extension points
A new operation kind (e.g., `duplicate`) is a new variant on `PersistenceOperation` plus a new `case` in the internal dispatcher — the queue mechanism itself doesn't change.

[ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `PageOperations.mutateBody()`'s no-open-session branch (§6) is an ordinary caller of this queue via the existing `'save'` kind — routing an app-initiated body mutation (task completion, formatting commands, bulk transforms, etc.) through the Gate when no `DocumentSession` is open requires no new `PersistenceOperation` kind and no change to this class.

### Testing strategy
This is the subsystem where concurrency tests matter most: enqueue a `save` and a `delete` for the same page back-to-back and assert they resolve in order with a consistent final Vault state; enqueue operations for two different pages with disjoint scopes and assert they don't block each other (explicit instrumentation). ADR-083 additionally requires deterministic overlap, revalidation, failure-release, nested callback, archive proof and Gate/Sync interleaving tests.

### Example
```ts
await coordinator.enqueue(pageId, { kind: 'save', content: newMarkdown });
await coordinator.enqueue(pageId, { kind: 'archive' });
```

---

## 6. Application Layer — `PageOperations`

### Responsibilities
Own the entire lifecycle of a page as a single capability surface: the one file every caller (UI, shortcuts, future plugin/automation/API surfaces) calls for anything page-related — including, since [ADR-017](../adr/017-draft-page-lifecycle.md), the earliest phase of that lifecycle: an unpersisted draft that exists only as a `DocumentSession`, before it has a real `Vault` page.

### Public API

```ts
+ class PageOperations {
    open(pageId: string): Promise<void>;
    openDraft(options: CreatePageOptions & { type?: PageType }): Promise<string>;   // returns new draft id; no Gate/Vault call
    openAtPath(path: string, options: { type: PageType; title?: string }): Promise<string>;
    ensureAtPath(path: string, options: { type: PageType; title?: string }): Promise<string>; // non-activating resolve-or-create — ADR-044
      // resolve-or-draft for a known target path (Daily Notes' "Today", a future Calendar date)
    getDraft(pageId: string): DraftInfo | undefined;   // { folderId, type, title? } — undefined for a real page or an unknown id
    close(pageId: string): void;
    create(options: CreatePageOptions): Promise<string>;   // eager, immediate-persist — returns new pageId
    createFromSource(source: ShippedPageSource): Promise<CreateFromSourceOutcome>;
      // ADR-067 — the one narrow, system-triggered verbatim create (first-run welcome content). Enqueues exactly one
      // Gate 'create' with source.content unchanged; the page's id is the frontmatter id in source.content.
    save(pageId: string, markdown: string): Promise<void>;
    archive(pageId: string): Promise<void>;
    restore(pageId: string, options?: { onConflict?: 'inbox' | 'replace' }): Promise<RestoreOutcome>;
      // ADR-042: a taken original path returns { status: 'conflict' } instead of rejecting
    delete(pageId: string): Promise<void>;
    move(pageId: string, destinationFolderId: string): Promise<void>;
    rename(pageId: string, title: string): Promise<void>;
    getSession(pageId: string): DocumentSession | undefined;
    getLiveTitle(pageId: string): string | undefined; // ADR-081: dirty committed title only
    getLiveDescription(pageId: string): string | null | undefined; // ADR-081: null is intentional clear, undefined no override
    subscribeCommittedFields(listener: () => void): () => void; // ADR-081: synchronous committed-field observation
    mutateBody(pageId: string, transform: (markdown: string, source: DocumentRevision | PageSource, openedFrom?: PageSource) => string, options?: EditOptions): Promise<void>;
    getOpenedFromSource(pageId: string): PageSource | undefined;
    updateMetadata(pageId: string, patch: Partial<EditablePageMetadata>): Promise<void>;
      // description, icon, cover*, favorite, tags, aliases — Gate 'save' + metadata patch; may promote a draft (ADR-017)
    renameCustomProperty(pageId: string, key: string, name: string): Promise<void>;
      // ADR-036 — renames one custom frontmatter key on this page only
    removeCustomPropertyItem(pageId: string, key: string, index: number, value: string): Promise<void>;
      // ADR-036 — removes one item from a list custom property on this page only
    setCustomPropertyList(pageId: string, key: string, value: readonly string[]): Promise<void>;
      // ADR-036 — replaces a list custom property's whole value; an empty list is `key: []`, never a removed property
    setCustomPropertyValue(pageId: string, key: string, type: CustomScalarType, value: CustomScalarValue | null): Promise<void>;
      // ADR-036 amendment — sets (or, with null, clears while keeping its type) one scalar custom property on this page only
    addCustomProperty(pageId: string, name: string, property: NewCustomProperty): Promise<void>;
      // ADR-036 amendment — appends one typed custom property (empty or with a value) to this page's frontmatter only, (an entry after the existing ones, before the `properties` block, which is written last)
    addSystemProperty(pageId: string, key: PageSystemPropertyKey): Promise<void>;
      // ADR-036 — lists a system key in properties.visible (and lifts an explicit hide); its entry is where it is in the file — one is appended, as an empty list, only when the file has none; the value is never touched
    reorderProperties(pageId: string, keys: readonly string[], movedKey?: string): Promise<void>;
      // ADR-036 amendment (property ordering) — moves the property's whole frontmatter entry (a nested mapping with its key line) to its new place in one save; the physical order of the entries is the Properties list's order, properties.visible is untouched; an order that changes nothing writes nothing
    removeSystemProperty(pageId: string, key: PageSystemPropertyKey): Promise<void>;
      // ADR-036 — unlists a system key only; the value is preserved; the last thing to show returns the note to the never-configured state
    setPropertiesSectionHidden(pageId: string, hidden: boolean): Promise<void>;
      // ADR-036 — hiding writes only `properties.show: false`; showing removes the override; `show: true` is never written
    deleteCustomProperty(pageId: string, key: string): Promise<void>;
      // ADR-036 — removes the custom property's frontmatter key and value in one save; system properties cannot be deleted
    deleteAllProperties(pageId: string): Promise<void>;
      // ADR-036 — deletes every custom property and the whole `properties:` block in one save; system values untouched
  }
```

[ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `mutateBody()` is the one canonical, sanctioned entry point for **every** app-initiated body mutation — task completion/reopening, formatting commands, template insertion, bulk transforms, AI-assisted edits, and any future capability with the same shape. Page-not-found and archived-page checks run first, before either branch below, mirroring `save()`'s own check ordering and message text exactly — archived status is a `Vault`-domain fact, checked regardless of whether a session happens to be open. For ordinary edits (subject to ADR-084's narrow guarded maintenance exception below), dispatch then proceeds on whether a `DocumentSession` is currently open for `pageId`: if `documentRegistry.get(pageId)` returns a session, `transform` is applied to `session.currentRevision.markdown` and the result is committed via **`this.commitEdit(pageId, result)`** — never `session.commit()` directly. `commitEdit()` both commits the transaction and arms the existing `SaveCoordinator` autosave timer; calling `session.commit()` directly would commit the mutation but schedule no persistence for it, silently stranding it until an unrelated trigger happened to save the session later. `Vault`/the Gate are not touched by this branch — persistence follows the session's own existing save lifecycle (autosave or explicit save) from that point on, exactly as a keystroke-originated `commitEdit()` call already does. If no session is open, `transform` is applied to `vault.getPage(pageId).source.markdown` and the result is enqueued through the Gate's existing `'save'` kind directly (`PageOperations.save()` itself cannot be reused here — it requires an open session) — the same pattern this replaces at its one current call site (`TaskOperations.mutate()`). No feature facade (`TaskOperations`, or any future body-mutating facade) may read `Vault`/`DocumentRegistry`/`DocumentSession` directly to perform a body mutation — all such mutations go through this method.
[ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md): PageOperations owns the shared per-source relocation reference rewrite executor for internal and confirmed external page/folder moves. Reuse existing parser, exact-target mapping, session text, mutateBody, save and incomplete-result reporting. Existing asset reference policy owns asset-specific metadata; unproven resource identities do not authorise rewrites. Retain archive/restore eligibility and Markdown grammar. ADR-084 B2: a guarded reference body transform enters the existing Gate save kind with its complete reference guard and admitted source/base proof. For an open source, sample the live revision at dequeue and publish only the acknowledged installed revision through the existing session/save owners. No speculative ordinary autosave or retry. Concurrent source revisions/session replacement or competing saves refuse publication without discarding user text or advancing its stale base; report incomplete. Ordinary edits remain on the existing commitEdit/autosave path. Heading and asset/remote-image maintenance use this same guarded body path, never another page's requestSave loop.

[ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md): `createFromSource()` (here and on `FolderOperations`, §7) is the one narrow, singular, system-triggered, fixed-target workflow `ARCHITECTURE_RULES.md` rule 1's amendment allows to enqueue directly through the Gate — it is not a general-purpose creator, and it is not a bypass of the Gate. Its input, `ShippedPageSource`, is an opaque branded value that only the welcome-content folder (`core/application/welcome-content/`) can mint (enforced by `ShippedSource.test.ts`); its outcome is:

```ts
type CreateFromSourceOutcome =
  | { status: 'created'; id: string }
  | { status: 'skipped'; reason: 'id-exists' | 'path-exists' | 'parent-unknown' };
```

`rename()` is implemented (post-delete-navigation/rename consistency milestone), backed by the Gate's `'rename'` kind — same-parent path change only, mirroring `FolderOperations.rename()`'s shape exactly (ADR-024's interim `'rename-folder'` kind). Destination resolution lives in `MoveService.resolveRenameDestination` (Persistence Gate layer), not `PagePathResolver` (application layer) — the Gate must never depend upward on the application layer (rule 7), and every other page-destination resolver it already uses (`resolveArchiveDestination`, `resolveRestoreDestination`, `resolveMoveDestination`) lives in `MoveService` for the same reason.

[ADR-081](../adr/081-coherent-committed-page-reads.md): PageOperations owns the existing title and description edit channels, not Vault or Workspace. EffectivePageState reconciles their dirty values with durable fields, subscribes to settled committed-field changes, and exposes `getSnapshot(): number` (stable until its next notification) alongside `subscribe(listener: () => void): () => void`. The projection remains disposable, does not mutate either owner and does not change persisted path identity. ADR-081 M1b read contract: `BodySnapshot = Readonly<{ pageId: string; source: DocumentRevision | PageSource; markdown: string }>`; `EffectivePageState.getBodySnapshot(pageId: string): BodySnapshot | undefined`; `getBodyAnalysis(snapshot: BodySnapshot): Omit<PageAnalysis, 'aliases'>`. The source object identifies one immutable body. Analysis is lazily memoised by that object, using existing saved analysis for equivalent body text where available; aliases remain durable metadata. `MarkdownAnalyzer.scan<K extends keyof ScannedPageAnalysis>(kind: K, content: string): ScannedPageAnalysis[K]` selects the same extractor used by `analyze`; no new recognition semantics. Tasks, search and subsequent tag/reference consumers use the snapshot/analysis pair; action validation remains at the existing mutation/reveal boundary. Search ranking retains the exact candidate associated with each confirmed hit; page result mapping rejects obsolete source/metadata rather than combining it with a newer candidate. Product eligibility follows the accepted ADR. ADR-081 tag action safety: `EffectivePageState.getOpenTagUses(): readonly OpenTagUse[]`, where `OpenTagUse = Readonly<{ pageId: string; isDraft: boolean; names: readonly string[] }>`; current registry sessions (including non-view sessions for conservative safety) contribute current recognized inline spellings plus applicable durable frontmatter/draft descriptor tags. This is a disposable per-call read, not an index. `TagOperations` receives that existing projection as a required collaborator. Duplicate preflight and cleanup use durable facts plus current use; saved-note batch discovery retains archived pages and durable occurrences. A batch requiring draft rewriting returns an explicit incomplete result (`TagBatchSkipReason` includes `'unpersisted-draft'`, with empty path because no file exists) without forcing promotion, and callers must not navigate as if completed. Revalidate draft participation after awaited saved rewrites before moving/deleting definitions. This does not change the ADR-017 promotion contract or the existing semantic mutation entrypoint. Broader operation admission/concurrent definition changes remain M2. ADR-081 live tag read: `EffectivePageState.tags(): readonly Tag[]`, `getTagByName(name: string): Tag | undefined`, existing `getPagesByTag(name: string): EffectivePage[]` and `hasDraftForTag(name: string): boolean`, plus `getTagChildren(name: string): readonly TagChild[]` (note, source snapshot, independent frontmatter membership and grouped line contexts). A disposable per-projection-version overlay of durable index contributions and eligible session replacements supplies membership and unique-note counts including visible drafts; empty contributions remove saved membership. Archived pages and the managed Task Inbox are excluded from presentation; templates retain existing tag eligibility. Durable definition and first spelling preserved while eligible; safety reads stay conservative. No persistent index or new parser. `EffectivePageState.isBodySnapshotCurrent(snapshot: BodySnapshot): boolean` validates exact source identity or a proven unchanged initial durable-to-session opening. Tag reveal requests carry originating body snapshot; exact revision or unchanged durable-to-open source and matching editor text are required before applying a positional reveal. Semantic whole-tag requests may recompute current ranges at activation. ADR-081 completion of positional navigation: SearchResult carries optional snapshot: BodySnapshot (required by the producer for page/draft results, absent for folders/assets). Heading activation reads a current BodySnapshot, not raw Markdown alone. PendingEditorReveal requires the originating snapshot for every application request; optional rangeSpace: 'editor' marks search's already-normalized coordinates, otherwise raw source coordinates. The existing PageHost reveal boundary maps raw CRLF offsets to editor coordinates and validates exact source/initial-open identity and normalized editor text, refusing stale or malformed requests. Editor-local reveal API and history ownership remain unchanged. ADR-081 display completion: current committed fields supply resolved link/embed titles, suggestion labels, cover picker names and archive feedback without changing durable target matching, alias/local-label precedence, filename-style fallback or daily-note identity. The existing editor's tag-only invalidation input is generalized to presentationRevision, supplied by the current EffectivePageState version to the root editor and reference previews. The same refreshInlinePresentation effect updates inline, WikiLink, embed and existing table projections and mounted read-only note embeds parent-first. No document edit or new editor owner; measure coarse invalidation performance in M4.

[ADR-081 action provenance amendment, accepted 2026-11-29]: the existing body transform receives the actual immutable current `DocumentRevision` in the session branch or the `PageSource` of the actual dequeued Page in the Gate branch. `PageOperations.getOpenedFromSource(pageId: string): PageSource | undefined` exposes only the proven initial durable source of a session opened by that facade, while that exact durable source still exists and the initial revision remains unchanged. A weak identity association in the existing opening owner, not a new registry or state authority, supports this compatibility bridge. No equality-only or revision-number equivalence. `SourcedTask = Readonly<TaskOccurrence & { snapshot: BodySnapshot }>` is an Application read DTO; `EffectivePageState.getTasks(): readonly SourcedTask[]` and existing reference task rows carry their originating snapshots, not additional durable fields. All selected-occurrence TaskOperations methods (`delete`, `duplicate`, `update`, `toggleComplete`, `setDueDate`, `removeDueDate`, `setDate`, `clearDate`, `updateMetadata`) take `SourcedTask` in place of `TaskOccurrence`, preserving other parameters and return contracts. The existing resolver validates recognized original range/raw text/source page via TaskExtractor; exact source (or proven bridge) permits position, otherwise only a uniquely recognized matching task in both original and current source may relocate. No raw-line fallback or stale positional shortcut. Sidebar task and durable reference reveals carry their originating snapshots through the shared guarded reveal pipeline; group/collection navigation policy, editor transaction ownership, create, Tidy up and `mutateBodyAndSave` are unchanged.

ADR-081 current references: `ReferenceSource = { readonly snapshot: BodySnapshot; readonly edges: readonly GraphEdge[] }`; `EffectivePageState.getIncomingReferences(pageId: string): readonly ReferenceSource[]` reconciles eligible persisted open-view source contributions against the durable graph, including explicit empty replacements, and validates page-resolved fragment candidates against current target body analysis. Retained non-view sessions retain durable source eligibility in line with the existing task projection; no draft backlink linkability. The existing LinkResolver and retained durable PageIndex resolve target identity; current fragment recognition reuses the existing analyzer/matcher. Disposable resolution memo keyed by graph and source object, never a new authority, no graph rebuild on typing. Reference row classification, excerpt, source ranges and task action provenance come from the same snapshot; daily-note due associations use the existing effective task dataset filtered to persisted sources, and labels use the existing current page display rule. Existing resolved graph and durable write/rewrite policy unchanged.

### Internal collaborators
`- PagePersistenceCoordinator` (all writes), `- DocumentSession`/`- DocumentRegistry`/`- SaveCoordinator` (editing lifecycle, §9), `- PagePathResolver`, `- PageCreator` (id generation + document construction, shared between eager `create()` and a draft's first-persist), a private `- drafts` map (id → `DraftInfo`, ADR-017's non-Vault descriptor) and `- draftIdByDeterministicPath` map (path → id, so a second "open Today" reuses the already-open draft instead of minting a second one), `Vault` (read-only queries), `Workspace` (post-operation state updates, e.g. closing a deleted page), a Composition-Root-injected `- openFallbackPage: () => void` callback (ADR-025) — the same constructor-injected-hook shape as `FolderOperations`'s `prepareNavigation`, invoked only when `delete()` leaves `Workspace` with no active page/folder, so `PageOperations` can ask for a fallback page without knowing what it is.

### Lifecycle
Constructed once at the Composition Root. No internal state of its own beyond its collaborators — `DocumentRegistry` holds the actual per-page session state, and `PageOperations`'s own `drafts` map holds the non-Vault descriptor a draft needs before it has one.

### Invariants
- Every method that changes disk state calls exactly one `PagePersistenceCoordinator.enqueue`.
- `openDraft()`/`openAtPath()` never call the Gate or mutate `Vault` — [ADR-017](../adr/017-draft-page-lifecycle.md)'s Governing Principle ("navigation must never create durable knowledge") applies to every entry point, not just these two.
- `save()`, `updateDraftTitle()`, and `updateMetadata()` can each promote a draft to a real page — any committed, persistent, user-owned change (body, title, or an editable metadata field) does, per [ADR-017](../adr/017-draft-page-lifecycle.md)'s amendment — all three check `vault.getPage(pageId)`/`this.drafts.has(pageId)` and dispatch through the same private helper (`persistDraft`, extended with an optional metadata patch) `create()` uses, never a duplicated "resolve path, enqueue create" implementation. Each check is an optimistic guess about which Gate call to make, not a correctness guarantee — see §5's `create` invariant for where correctness against a racing second draft-promotion actually lives. Daily Note drafts (`deterministicPath` set) participate via `save()`'s body trigger and, per [ADR-017](../adr/017-draft-page-lifecycle.md)'s second amendment (Cover Image milestone), `updateMetadata()`'s trigger too, on a genuine committed metadata change — only `updateDraftTitle()` remains excluded, since a Daily Note's title is derived from its date and is never user-committed.
- `delete()`/`close()` have no existence check of their own ([ADR-017](../adr/017-draft-page-lifecycle.md) §5/§7): `delete()` enqueues `{kind:'delete'}` unconditionally, relying on the Gate's own abandon-if-missing guard, so a delete for a draft that was never persisted resolves harmlessly instead of racing an in-flight, not-yet-executed `create` for the same id.
- `delete()` uses ADR-083 admitted edit protection; the facade closes the session only after successful deletion or missing-draft abandonment. A refused deletion preserves surviving sessions and committed edit state.
- No method here ever calls `VaultFileSystem` directly.
- [ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md): `createFromSource()` writes `source.content` exactly as given (no `PageCreator`), enqueues exactly one Gate `create`, and refuses — returning `skipped`, never throwing, never enqueuing — when the id (read from the content's frontmatter) already resolves in the `Vault`, the path already resolves in the `Vault`, or `parentId` is not a live, non-archived `Vault` folder. The reads and the `enqueue` call share one synchronous turn (Vault mutation is synchronous), and the write runs under a queue slot that is never a page id (`shippedSourceQueueKey`), so the Gate's existing-id branch (a `create` for an id the `Vault` holds is dispatched as a save, §5) can never be taken, whatever changes after the checks; the write itself is create-only, so a file that appeared at the path meanwhile refuses it and is left unchanged. It never opens a draft or `DocumentSession`, never touches `Workspace`, and is not reachable from a UI control.
- [ADR-036](../adr/036-frontmatter-properties-aliases-and-custom-keys.md): `renameCustomProperty()` changes only the renamed key's text in this page's preserved frontmatter — its value lines and every other line stay byte-identical, and no other page is read or written. It rejects, with no write, an empty name, a canonical system key in any letter case (`OWNED_FRONTMATTER_KEYS`), a name the frontmatter reader can't read back as a key, or another key on the same page **ignoring letter case** (`Priority` and `priority` cannot coexist; a property may change only its own case) — the same `validateCustomPropertyName` rule the Properties UI checks for feedback, and the one rule `addCustomProperty()` uses. Aliases are never unique-checked anywhere. `removeCustomPropertyItem()` likewise changes only that one list item's text (a block-list line, or the flow list rewritten from its remaining items as written), and writes nothing when the item at `index` no longer has `value`. `setCustomPropertyList()`, `setCustomPropertyValue()` and `addCustomProperty()` follow the same shape (ADR-036 amendment): only that property's own lines change (an added property is appended after every existing line), every other line is byte-identical, no other page is read or written, and all five custom-property methods share one private `saveCustomFrontmatter` — the archived/unknown-page guard, then one Gate `'save'` with a metadata patch. A value is written only if it reads back as the declared type; an emptied number, date or url keeps its type as a `# type` comment on the key line (`due: # date`), an emptied list is `key: []`, and an emptied text value is `key:`, so clearing a value never changes a property's type. Removing a list's last item empties the list; it does not remove the property. The Properties model (ADR-036, final amendment): a system property (`tags`, `aliases`, `created`, `modified`) is displayed when its canonical key is listed in `properties.visible` — system keys only, matched ignoring letter case, rendered in the one canonical order — and listing or unlisting it never touches its value; a custom property is displayed because its frontmatter key exists and has no visibility of its own; the section is hidden only by an explicit `properties.show: false` (`show: true` is never written). All of it is kept as preserved raw lines under the reserved raw key `properties` (not an owned key, so the flat parser is unchanged), read and written only by `propertyVisibility.ts`, and every write to the block ends in `normalizePropertiesConfig`, which migrates an older block (a legacy `show: true`, `visible: []`, or custom entries in `visible`). With nothing to show the note is in the never-configured state — no `properties:` block. The operations are `addSystemProperty()`, `removeSystemProperty()` (unlists only), `setPropertiesSectionHidden()`, `deleteCustomProperty()` and `deleteAllProperties()`, each one Gate save built from the pure functions in `propertyLines.ts`; removing or deleting the last thing to show resets the listing in the same save. A `url` value is stored as an absolute `http(s)` URL — the one form the reader infers as `url` — and the URL editor and the write share that rule (ADR-036, "one URL rule").
- [ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `mutateBody()` never writes to `Vault`/the Gate when a `DocumentSession` is open for `pageId` — a `DocumentSession`, while open, is the exclusive owner of that page's current content, and every app-initiated body mutation must resolve through it rather than around it.

### Concurrency model
`PageOperations` itself holds no locks — all serialization is delegated to the Persistence Gate. Calling `save(id, a)` and `move(id, b)` concurrently from the UI is safe *because* both end up enqueued on the same per-page queue, not because `PageOperations` does anything special. `mutateBody()`'s session branch inherits `DocumentSession.commit()`'s own concurrency guarantees (§9) rather than the Gate's — no new concurrency primitive is introduced.

### Ownership
Owns page-lifecycle business rules (draft promotion, validation, session cleanup on delete). Must never own write-ordering (Gate), parsing (Ingest), or vault-wide state (`Vault`). [ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `PageOperations` is also the sole owning broker for app-initiated body mutations — the decision of whether a given mutation targets the open `DocumentSession` or `Vault`/the Gate belongs here, in the same way every other "whether and how" decision for a page already does, and nowhere else (not `TaskOperations`, not any future body-mutating facade).

### Extension points
A new page-level capability (e.g., `duplicate`) is a new method here plus a new `PersistenceOperation` kind in the Gate — never a new standalone service file.

### Testing strategy
One test suite per method, plus integration tests that exercise a realistic sequence (create → save → archive → restore → delete) against the in-memory Platform double, asserting `Vault` state and `Workspace` state after each step.

### Example
```ts
const id = await pageOperations.create({ folderId, title: 'Untitled' });
await pageOperations.save(id, '# Hello');
await pageOperations.archive(id);

// ADR-017: navigation-triggered entry points open a draft instead —
// nothing exists in Vault or on disk until the first save.
const draftId = await pageOperations.openDraft({ folderId: null });
await pageOperations.save(draftId, '# My new note');   // first save persists it
```

---

## 6a. Application Layer — `WelcomeContentService`

### Responsibilities
Install the bundled welcome content into a completely empty Space opened from the Welcome Screen, and finish an interrupted install of it ([ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md)). It owns the workflow only — order, the per-Space ledger, resume, the outcome the failure toast is chosen from — and no capability: every page and folder write is made by `PageOperations.createFromSource` / `FolderOperations.createFromSource` / `FolderOperations.ensureReservedFolder`, each of which enqueues through the Gate. It enqueues nothing itself.

### Public API

```ts
+ class WelcomeContentService {
    install(): Promise<WelcomeInstallResult>;          // first-run install; starts only in an empty Vault with no ledger
    resumeIfNeeded(): Promise<WelcomeInstallResult | null>;   // null when the Space has no interrupted install
    verifyInstall(): Promise<WelcomeVerification | null>;     // null when there is no finished install to check
    markShown(): Promise<void>;                               // the Space is now visible: the ledger's `shown` becomes true
  }

type WelcomeInstallResult =
  | { status: 'installed' }
  | { status: 'skipped'; reason: 'not-empty' | 'already-started' }
  | { status: 'failed'; retry: 'scheduled' | 'none' | 'unknown' };

type WelcomeVerification =
  | { ok: true; checked: number }
  | { ok: false; checked: number; missing: readonly string[] };
```

### Internal collaborators
`PageOperations`, `FolderOperations`, `VaultSyncService.reconcileKnownPath` ([ADR-040](../adr/040-caller-triggered-reconciliation-for-app-created-files.md), for the image), `VaultFileSystem` (exclusive directory creation, the create-only image write and the ledger), the bundled manifest (`welcomeContentManifest.ts`, the one module that owns the glob), and the ledger (`WelcomeInstallLedger.ts`, the `welcomeInstall` key of `.clutter/workspace.json`, written through `mergeAndWriteWorkspaceStateFile`).

### Lifecycle
Constructed once by the Composition Root in `attachVault()`, after `PageOperations`, `FolderOperations` and `Sync`. Called by `AppShell` through `prepareWelcomeSpace` (`app/spaces`) **before** a Space chosen or created in the Welcome dialog is handed to the UI or remembered: the Application is open (the running Gate and Sync make the writes) but not shown, and the Welcome dialog stays up with Create disabled. The gate asks the service to install for every Welcome Screen open ([ADR-070](../adr/070-welcome-content-is-provisioned-by-the-welcome-screen-entry-point.md)): a completely empty Space is populated, a Space holding anything is left untouched, and a Space whose own ledger says an install ever started is never populated again. It resumes an interrupted install from that ledger, and opens the Space only when the install it made is complete and `verifyInstall` confirms every manifest entry (25 for the shipped content today). A failure closes the gate: the Application is discarded, the registry is put back, the dialog shows the reason and its Create/open is the retry. A Space opened outside the Welcome dialog (sidebar selector, startup restore, recovery, switching) never installs or resumes anything.

### Invariants
- Every write is create-only: the Gate's create-only `create`/`create-folder`, exclusive directory creation, the never-replacing binary write. No replace code path exists. Nothing is ever overwritten, and an entry whose destination exists ends there (a refusal classified by type — `AtomicNotCommittedError.reason === 'destinationExists'` or a facade `skipped` — never by message or an `exists()` check).
- An entry is started at most once. The ledger's `completed` counter and `inFlight` flag mean a resume never writes an entry that is finished. For a Space the user has seen (`shown` true or absent) it also never writes the entry that was in flight at an interruption: it cannot tell never-written from deleted-since, and resolves that toward not writing, so a file the user deleted is never recreated (at most one note can then be missing). For a Space that has never been shown (`shown: false`, which only the first-run gate leaves) nobody can have deleted anything, so that entry is attempted again with the same create-only write. `markShown` sets `shown` when the gate opens the Space.
- A resume never continues against different bundled content (`plan`, a digest of every path and byte, must match) and never exceeds three attempts in total, the first install included.
- A retry is reported as `scheduled` only after the ledger recording it was written; a failed ledger write is `unknown`.
- `verifyInstall` checks every manifest entry (directories exist, `Templates` is the Vault's reserved folder, marker folders and notes are in the Vault under their shipped ids, the image has exactly its shipped bytes). A failed check is recorded as an abandoned install and never hidden.
- A `create`/`create-folder` the Gate abandons after writing (the Vault refused the entry, usually because Sync registered the same path first) is reported as `WrittenButNotRegisteredError`, with the path, the kind and the Gate's own reason, distinct from a write that failed.
- Folder entries are created only after an exclusive directory create succeeded for that path, so a `.folder.md` is only ever written into a directory this install created. A marker's text is loaded **before** that directory exists, so nothing yields between the exclusive create and the Gate write that would let the OS watcher have Sync register the folder first. `Templates/` is made only by `ensureReservedFolder` ([ADR-030](../adr/030-lazy-reserved-resource-materialization.md)).

### Concurrency model
Sequential and awaited, one entry at a time; two calls to the service never overlap. Gate writes inherit the Gate's own per-slot serialization.

### Ownership
Owns the install workflow and its ledger. Must never own page or folder persistence (the Gate), the decision of whether a page or folder may be created (the facades), or the decision to start an install (`app/spaces`: only the Welcome Screen's open sequence).

### Testing strategy
Against the real Gate, `Vault` and Sync over the production write stack with the in-memory atomic writer (create-only enforced), installing the actual shipped files: byte-identical content and ids, every guarantee of the recovery contract, every crash point, the notice mapping, and the source contracts (`ShippedSource.test.ts`, `welcomeContentTriggers.contract.test.ts`).

---

## 7. Application Layer — `FolderOperations`

### Responsibilities
The same lifecycle ownership as `PageOperations`, scoped to folders.

### Public API

```ts
+ class FolderOperations {
    open(folderId: string): Promise<void>;
    create(name: string, parentId: string | null): Promise<string>;
    createFromSource(source: ShippedFolderSource): Promise<CreateFromSourceOutcome>;
      // ADR-067 — enqueues exactly one Gate 'create-folder' with source.content as the folder's .folder.md, unchanged
    move(folderId: string, destinationFolderId: string): Promise<void>;
    rename(folderId: string, name: string): Promise<void>;
    delete(folderId: string): Promise<void>;
    archive(folderId: string): Promise<void>;
    restore(folderId: string): Promise<void>;
  }
```

`delete()` (ADR-024) is implemented, mirroring `PageOperations`'s equivalent one aggregate over. Folders have no `duplicate()` — unlike Notes, a Folder is never duplicable (product decision); `PageOperations.duplicate()` and the shared `VaultEntryDuplicator`/`VaultFileSystem.duplicate()` provider primitive remain Note-only consumers of ADR-028/ADR-029's duplicate mechanism. `archive()` (ADR-026) is implemented as of the folder-archive milestone: relocates the folder's entire subtree as a single directory move into the vault's reserved `Archive/` folder, mirroring `PageOperations.archive()`'s metadata-patch shape (`status`/`archivedAt`/`originalPath`/`originalParentId`) but reusing `Vault.moveFolder()`'s cascade instead of flattening, since a folder is a container, not a leaf (ADR-026 §2). Only the archived folder's own metadata changes; descendant folders/pages keep their own `status` untouched but are archived because they now sit inside `Archive/` — archived state is physical location, not `status` (ADR-026, final Archive-state amendment); `MembershipSelector.isEffectivelyArchived()` delegates to the Vault's path predicate. `restore()` is specified by ADR-026 but **not yet implemented** — its Gate kind, `Vault.restoreFolder()`, and `FolderPathResolver.resolveRestoreDestination` do not exist yet (ADR-026's implementation-sequencing amendment defers it to a follow-up milestone, mirroring how `move()` itself was deferred by ADR-024 until its own prerequisite UI existed).

[ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md): `createFromSource()` follows §6's `createFromSource()` invariants for folders: `source.content` is written unchanged as the `.folder.md`, exactly one Gate `create-folder` is enqueued under a queue slot that is never a folder id, and it refuses (`skipped`) when the id already resolves in the `Vault` or `parentId` is not a live, non-archived `Vault` folder. `ShippedFolderSource` is only minted after the caller created the folder's directory exclusively, because the Gate's `create-folder` itself creates the directory non-exclusively and would otherwise add a `.folder.md` to a directory that was already there. `ensureReservedFolder('templates')` is unchanged and remains the only way `Templates/` is created.

`create()`'s `parentId` is nullable (null means the vault root), matching `Folder.parentId`'s own type (§3) and `PageOperations.create()`'s equivalent `folderId: string | null` (§6) — a folder facade that couldn't create at the root would be unable to express a state the domain model already allows. This was corrected here after implementation (see the `architecture-migration` branch's folder-creation work) found the original text disagreed with the domain model; a documentation correction, not a design change — no alternative was considered or rejected.

### Internal collaborators
`PagePersistenceCoordinator` (folder-scoped operations reuse the same Gate, keyed by folder id instead of page id), `Vault`, `Workspace`.

### Lifecycle, invariants, concurrency, ownership, extension points, testing
Identical pattern to `PageOperations` (§6), scoped to folders. Notably: `Vault.moveFolder`'s existing cascade logic (updating every descendant page's path) is invoked from here, through the Gate, not called directly by any UI code — today it's fully implemented but has no application-layer caller; this specification is what gives it one.

### Example
```ts
await folderOperations.create('Projects', null); // vault root
await folderOperations.create('Q1', projectsFolderId); // nested
await folderOperations.move(folderId, newParentId);
```

---

## 8. Navigation / Intent Router

### Responsibilities
Translate named, view-level user intents into `Workspace` state changes and/or `VaultQuery` reads, for intents that don't correspond to a single `PageOperations`/`FolderOperations` call.

### Public API

```ts
+ class NavigationRouter {
    openArchive(): void;
    openInbox(): void;
    openTemplates(): void;
    openFavorites(): void;
    openAllNotes(): void;
    openAllTasks(): void;
    openSomedayTasks(): void;
    openCompletedTasks(): void;
    openAllTags(): void;
    back(): void;
    forward(): void;
  }
```

Note what is **absent** compared to the former `NavigationService`: `openNote`, `openDailyNote`, `createNote`, `createTask`, `createTag` are not router methods. Page creation/opening belongs to `PageOperations`; task and tag creation use their existing feature dialogs and owning operations, not navigation. ADR-012's deferred stub removal is now complete.

`back()`/`forward()` ([ADR-027](../adr/027-navigation-history.md)): walk `Workspace`'s navigation-history stacks one step, skipping any entry whose target no longer exists in the `Vault`, and reactivate the first valid one through `PageOperations.open()`/`FolderOperations.open()`/`Workspace.openFilteredView()` — each called with `{ recordHistory: false }` so the replay is never itself recorded. A no-op when the relevant stack is empty. Neither method is a bare forward (each combines a `Workspace` stack read, a `Vault` existence check, and a facade call), so their presence here does not reopen the "no unconditional forwards" finding that removed `openNote`/`openDailyNote`/`openFolder` in Phase 4.

### Internal collaborators
`Vault`/`VaultQuery` (read-only, for filtered views), `Workspace` (state changes and history-stack reads), `PageOperations` (reactivating a page history entry — added by ADR-027; the class lost this dependency in Phase 4 for the unrelated reason above and regains it here for a genuinely non-forwarding use).

### Lifecycle
Constructed once at the Composition Root. Stateless beyond its collaborators.

### Invariants
- No method body here is ever a bare forward to a single `PageOperations`/`FolderOperations` call — if it becomes one after a refactor, the method is deleted and callers redirected (enforced by code review, not tooling).
- Never calls the Persistence Gate directly — if an intent needs to mutate a page/folder, it delegates to `PageOperations`/`FolderOperations`, it doesn't reimplement the mutation.
- `back()`/`forward()` ([ADR-027](../adr/027-navigation-history.md)): a stale history entry is skipped via a plain `Vault.getPage()`/`getFolder()` existence read, never via a caught exception, and never by invoking `Application`'s delete-time fallback policy (ADR-025) — traversal and fallback are separate concerns. Committing a replayed entry always passes `recordHistory: false`; there is no code path by which `back()`/`forward()` cause a stack push.

### Concurrency model
None needed — pure read/navigate operations, no writes.

### Ownership
Owns cross-cutting/view-level navigation intent. Must never own an aggregate's lifecycle logic.

### Extension points
A new "view" (e.g., "open recently edited") is a new method here backed by a new `VaultQuery` method — no new subsystem.

### Testing strategy
Each method tested against a fixture `Vault` for correct `Workspace` state after the call.

### Example
```ts
router.openAllTasks(); // workspace.activeView = 'all-tasks'; UI reads vault.tasks() filtered accordingly
```

---

## 9. `DocumentEditing` (formerly `core/engine`)

### Responsibilities
Own the live edit buffer, revision tracking, and save-lifecycle state for pages currently open in an editor — kept as `PageOperations`'s internal collaborator, not a peer application-layer service.

### Public API (internal to `application/` — not exported outside it)

```ts
- class DocumentRegistry {
    open(id: string, initialContent: string): DocumentSession;
    get(pageId: string): DocumentSession | undefined;
    getAll(): readonly DocumentSession[];
    close(pageId: string): void;
    clear(): void;
    subscribe(listener: () => void): () => void; // ADR-080 accepted; implementation pending Phase 11 gate
  }

- class DocumentSession {
    commit(transaction: DocumentTransaction): DocumentRevision;
    publishInstalled(transaction: DocumentTransaction, fingerprint: string | undefined): void;
    beginSave(): void;
    markSaved(revision: DocumentRevision): void;
    markSaveFailed(): void;
    subscribe(listener: () => void): Unsubscribe;
    get id(): string;
    get currentRevision(): DocumentRevision;
    get isDirty(): boolean;
  }
```

[ADR-018](../adr/018-document-editing-identity-decoupling.md): `open`'s first parameter and `DocumentSession`'s own identity are a bare `id`, not a `Page` — `DocumentEditing` has no reference to `Page` or `Vault` anywhere. This was already this section's literal text; the shipped code had drifted from it (`open(page: Page)`) until ADR-018 corrected the code to match, rather than the reverse. `currentRevision`/`isDirty` are likewise a correction toward already-shipped code (`DocumentSession.ts`), added to this listing by [ADR-031](../adr/031-app-initiated-body-mutation-routing.md) because that ADR's dispatch rule depends on both being part of `DocumentEditing`'s stated public contract, not merely present in the implementation.

[ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `DocumentSession` is the exclusive owner of a page's current content for as long as a session is open for it. `commit(transaction)` is the canonical target for **every** app-initiated body mutation while a session is open — not only editor keystrokes — but it is never called directly for this purpose: `PageOperations.mutateBody()` (§6) reaches it exclusively through `PageOperations.commitEdit()`, the same method a keystroke-originated edit already uses, because `commitEdit()` is what also arms `SaveCoordinator`'s autosave timer — a bare `session.commit()` call would leave a non-editor-originated mutation committed but with no scheduled persistence. `DocumentEditing` itself remains unaware of any of this — `commit()` has no notion of "editor-originated" versus not, since a commit is a commit regardless of what produced the `DocumentTransaction` — this preserves ADR-018's identity-free boundary exactly, pushing all session-vs-`Vault` routing logic, and the choice of `commitEdit()` over `commit()`, up into `PageOperations`.

[ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md) B2 publication refinement: for content already installed on disk (guarded maintenance, Sync's eligible clean-session adoption, and explicit disk-version adoption), `publishInstalled` publishes the current and saved revision, Clean state and corresponding disk fingerprint together before notifying observers. Reuse the ordinary revision construction/no-op rule; disposed sessions remain inert. This is an in-memory acknowledgement only, never an edit or persistence entrypoint. A reentrant edit or save observing the published revision starts from that settled base; the earlier acknowledgement must not clear its newer lifecycle/timers. Ordinary commits and ordinary save completions retain their existing contracts.

### Internal collaborators
`- DocumentRevision`, `- DocumentTransaction`, `- DocumentState`, `- SaveCoordinator`.

### Lifecycle
A `DocumentSession` is created on `PageOperations.open()` (seeded from the Vault's current content), `openDraft()`, or `openAtPath()` (both seeded empty — [ADR-017](../adr/017-draft-page-lifecycle.md); the id is real and stable from creation, whether or not a `Vault` page exists yet), and destroyed on `PageOperations.close()`. It is not persisted — closing and reopening a page creates a fresh session.

### Invariants
- `SaveCoordinator` guards against stale completions: if save #1 is still in flight when save #2 begins, save #1's eventual completion must not overwrite save #2's in-progress state.
- A `DocumentSession` never writes to disk itself — it only tracks state and hands a committed transaction to `PageOperations.save()`, which is what talks to the Gate.

### Concurrency model
One `SaveCoordinator` entry per page id, tracking the currently in-flight save's identity so a late-arriving completion for a superseded save is discarded rather than corrupting state.

### Ownership
Owns in-memory edit state only. Must never own persisted state (that's `Vault`) or the actual write (that's the Gate).

### Extension points
This is the seam a future richer editor (structured blocks, concurrent cursors, undo/redo) extends — `DocumentTransaction` is deliberately already shaped as a discrete, replayable unit for that reason. No redesign needed to grow into that; it's sized for today and shaped for tomorrow. [ADR-031](../adr/031-app-initiated-body-mutation-routing.md) is the first concrete case of this seam being used by something other than the editor itself — task mutation, and every future body-mutating feature, propose a `DocumentTransaction` against an `id` exactly the way a keystroke does, with no change to `DocumentEditing` required.

### Testing strategy
State-machine tests: verify every legal transition (Loading→Clean→Saving→Clean, Saving→SaveError, stale-completion rejection) and that illegal transitions are impossible to construct.

### Example
```ts
const session = documentRegistry.open(pageId, page.source.markdown);
const revision = session.commit(new DocumentTransaction(newMarkdown));
session.beginSave();
// ... PageOperations.save() enqueues the write via the Gate, then:
session.markSaved(revision);
```

---

## 10. Workspace

### Responsibilities
Own transient navigation UI state: active page/folder, open pages, expanded folders.

### Public API

```ts
+ class Workspace {
    openPage(pageId: string, options?: { recordHistory?: boolean }): void;
    openFolder(folderId: string, options?: { recordHistory?: boolean }): void;
    openFilteredView(view: FilteredView, options?: { recordHistory?: boolean }): void;
    closePage(pageId: string): void;
    toggleFolderExpanded(folderId: string): void;
    isPageOpen(pageId: string): boolean;
    isFolderExpanded(folderId: string): boolean;
    get activePageId(): string | undefined;
    get activeFolderId(): string | undefined;
    subscribe(listener: () => void): Unsubscribe;
    refresh(): void;

    // Navigation history (ADR-027) — mechanical stack bookkeeping only;
    // NavigationRouter.back()/forward() own the traversal policy.
    get canNavigateBack(): boolean;
    get canNavigateForward(): boolean;
    peekBack(): ActiveView | undefined;
    peekForward(): ActiveView | undefined;
    discardBackEntry(): void;
    discardForwardEntry(): void;
    popBackForReplay(): void;
    popForwardForReplay(): void;
  }
```

### Internal collaborators
None — this is already a minimal, self-contained subsystem (unchanged from today). This remains true after [ADR-027](../adr/027-navigation-history.md): navigation history is stored as `ActiveView` snapshots (already a `Workspace`-owned type) and validated only mechanically (stack push/pop/peek), never by checking `Vault` existence — that check, which would require a real dependency, is deliberately kept in `NavigationRouter` instead.

### Lifecycle
Constructed once at the Composition Root, lives for the app session. `Workspace` itself is in-memory only and has no filesystem or storage dependency — it never reads or writes persisted state. Per [ADR-035](../adr/035-persist-workspace-session-state.md), a defined subset of its session state (active sidebar tab, active view, sidebar visibility, section/folder collapse) is persisted across restarts by a separate owner, `WorkspaceSessionStore`, through the `workspaceSession` key of `.clutter/workspace.json`: the store seeds `Workspace` through its public setters at boot, and subscribes to it only after startup restoration completes. The same snapshot also carries Daily Notes sidebar Earlier/Upcoming expansion, whose runtime owner is `DailyNotesSidebarState`, not `Workspace` — a persistence requirement never by itself makes `Workspace` the owner of unrelated UI state. Open tabs and navigation history remain session-only. Editor fold state is persisted separately again, by [ADR-033](../adr/033-fold-state-persistence.md)'s `FoldStateStore`, also outside `Workspace` (fold state is editor content state, not navigation state). Per-note References display preferences (visibility and expansion) are likewise persisted outside `Workspace`, by [ADR-052](../adr/052-references-display-preferences.md)'s `ReferencesDisplayStore`, through the `referencesDisplay` key of `.clutter/workspace.json` — best-effort, outside the Persistence Gate and outside the durability stages.

### Invariants
- Exactly one of `activePageId`/`activeFolderId` is set at a time (opening a page clears the active folder and vice versa).
- `Workspace` is the only mutator of `activeView`, through exactly five call sites, all private to `Workspace.ts`: `openPage()`, `openFolder()`, `openFilteredView()`, `closePage()`, `closeFolder()` ([ADR-027](../adr/027-navigation-history.md)). No other file assigns `activeView` by any path.
- History recording and replay are mutually exclusive: `options.recordHistory === false` never triggers a stack push or a `forwardStack` clear; the default (`true`, or the option omitted) always does, subject to two guards — there must be a current `activeView` to remember (none at boot or right after everything closes), and the new target must differ from the one already active ([ADR-027](../adr/027-navigation-history.md)).
- A recorded navigation (the default `recordHistory: true` path) always clears `forwardStack` — browser-style branching: navigating anywhere new after `back()` permanently discards the redo path.
- `closePage()`/`closeFolder()` never touch the history stacks — restoring the last-open tab, or clearing to `null`, is tab lifecycle (ADR-025's Responsibilities split), not a recorded navigation.

### Concurrency model
Synchronous, single-threaded — no async operations, no races possible.

### Ownership
Owns navigation UI state. Must never own persisted product data or write logic.

`refresh()` is a general-purpose "external state changed, re-evaluate" notification, distinct from every other method here — it fires `notify()` without Workspace itself mutating any owned field. Per ADR-006's amendment, it may be called only when both hold: (1) the changed state has no other observable owner reachable from the UI (persisted-page state notifies through `Vault`; editor content notifies through `DocumentSession` — `refresh()` is never a substitute for wiring to an owner that already exists), and (2) the change concerns a target Workspace already tracks (the active page/folder, or another currently open page) — not a domain event unrelated to what Workspace tracks. `refresh()` must never become a default "make the UI update" convenience.

### Extension points
Workspace session persistence exists as of [ADR-035](../adr/035-persist-workspace-session-state.md) (`WorkspaceSessionStore`, a sibling store observing `Workspace` — never I/O inside `Workspace`). Persisting further `Workspace`-owned state (e.g. open tabs, navigation history) extends `WorkspaceSessionStore`'s versioned `workspaceSession` shape, decided deliberately when it becomes a product requirement; don't half-build it speculatively. `.clutter/workspace.json` (the file this extension point originally named) is no longer entirely dead: [ADR-033](../adr/033-fold-state-persistence.md)'s `FoldStateStore` is its first real reader/writer, scoped narrowly to fold state and deliberately not generalized into a `WorkspaceSnapshot` covering every field above — see that ADR for why, and for the shape a future extension here should follow (a sibling top-level key or a sibling store, not a rewrite of `FoldStateStore`). [ADR-052](../adr/052-references-display-preferences.md) is the second use of that extension point (a sibling store, `ReferencesDisplayStore`).

### Testing strategy
Unit tests for the mutual-exclusivity invariant and subscriber notification.

### Example
```ts
workspace.openPage(pageId);
useWorkspace(workspace).activePageId; // pageId
```

---

## 11. Composition Root

### Responsibilities
Construct every subsystem in the correct order and wire dependencies. Own nothing else.

### Public API

```ts
+ class Application {
    static async bootstrap(rootPath: string): Promise<Application>;
    attachVault(vault: Vault): void;
    async open(): Promise<void>;
    close(): void;

    readonly vault: Vault;
    readonly workspace: Workspace;
    readonly pageOperations: PageOperations;
    readonly folderOperations: FolderOperations;
    readonly navigation: NavigationRouter;
  }
```

Field names `pageOperations`/`folderOperations` (not `pages`/`folders`) — matches the implementation, which used these names throughout and predates this spec's `pages`/`folders` wording. Corrected here rather than renaming shipped, working code with no functional reason to change (see the Architecture v1.0 audit).

### Lifecycle
`bootstrap(rootPath)` — constructs Platform + Vault Ingest; runs the initial scan and build; calls `attachVault(vault)` internally, now that a real `Vault` exists. It performs no Daily-Notes-specific work at all ([ADR-019](../adr/019-retire-boot-time-daily-note-scaffolding.md) retires the boot-time directory scaffolding ADR-014/ADR-017 disclosed as temporary — Daily Note folder materialization now happens entirely at persist time, see §6's `PageOperations.persistDraft`/`DailyNoteService.ensureFolderChain`); `attachVault()` still runs inside `bootstrap()` regardless, since `open()` needs `pageOperations` constructed before its resolve-or-draft call can run. `attachVault(vault)` — constructs `PageOperations`, `FolderOperations`, `NavigationRouter`, `Sync`, and `WelcomeContentService` ([ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md), §6a). Kept as its own callable method (matching a named, testable construction seam) even though `bootstrap()` is its only caller today. `open()` starts the watcher and resolves today's note — the real page if the scan found one, otherwise an unpersisted draft at its deterministic path, computed at call time rather than read from a bootstrap-time field ([ADR-019](../adr/019-retire-boot-time-daily-note-scaffolding.md)). `close()` stops the watcher and tears down subscriptions.

### Invariants
- This is the only file in the codebase that imports `LocalFileSystem`/`LocalFileSystemWatcher` concretely — everything else imports the interface types.
- No conditional business logic — the only branch allowed here is `open()`'s "does the vault already have today's note, real page or draft," which is a resolve-or-draft ordering question ([ADR-017](../adr/017-draft-page-lifecycle.md)), not a product rule. This is also the one documented seam for a future startup-strategy branch ([ADR-019](../adr/019-retire-boot-time-daily-note-scaffolding.md)) — not yet implemented.
- No object is constructed more than once for the same purpose (the two-phase split exists precisely so the pre-Vault and post-Vault construction needs are each satisfied by exactly one instance, not two overlapping ones).

### Concurrency model
N/A — construction is sequential and awaited; no concurrent construction paths exist.

### Ownership
Owns wiring. Explicitly must never own a capability's implementation.

### Extension points
Swapping Platform implementations, or adding a new top-level subsystem, both happen here and only here.

### Testing strategy
An integration test that calls `bootstrap()` + `attachVault()` + `open()` against the in-memory Platform doubles and asserts every expected object is constructed exactly once (this test is what makes the "no duplicate construction" invariant enforceable, not just documented).

---

## 12. UI / Features

### Responsibilities
Render the product; dispatch user actions to `PageOperations`/`FolderOperations`/`NavigationRouter` via props.

### Public API
N/A in the subsystem-contract sense — this is the consumer, not a service with a contract other code depends on. The contract runs the other direction: every feature component's props are typed against the facade interfaces above.

### Internal collaborators
Shared `components/` primitives; `VaultQuery` (constructed once, passed down — never `new VaultQuery(vault)` inside a component body).

### Lifecycle
Standard React component lifecycle; no special rules beyond receiving facades as props/context rather than importing `Application` directly.

### Invariants
No feature component imports a concrete application-layer class; all receive typed facade references from `PageHost`/composition.

### Concurrency model
N/A (React's own scheduling).

### Ownership
Owns presentation only.

### Extension points
New features are new folders under `features/`, following the existing callback-prop pattern.

### Testing strategy
Component tests with mock facades (`PageOperations`/`FolderOperations` test doubles implementing the same interface) — never a real `Application` instance in a UI unit test.

---

## Sequence Specifications

Each sequence lists the exact call chain implementers should produce. `Gate` = Persistence Gate, `Ops` = `PageOperations`/`FolderOperations`.

### Startup

> Amended by [ADR-014](../adr/014-phase4-composition-root-and-navigation-cleanup.md): the version of this sequence below (a "minimal Gate" running before the Vault exists) was internally inconsistent with §5's own invariant that the Gate requires a `Vault` to construct. The sequence below is the corrected version — no minimal Gate, `attachVault()` called internally by `bootstrap()` rather than by `AppShell`.
>
> Further amended by [ADR-017](../adr/017-draft-page-lifecycle.md): `DailyNoteService.ensurePage()` (the step that created today's note through the Gate during `bootstrap()`) is retired. Navigation must never create durable knowledge — not even at boot — so resolving today's note moves entirely into `open()`, as a resolve-or-draft call.
>
> Further amended by [ADR-019](../adr/019-retire-boot-time-daily-note-scaffolding.md): `DailyNoteService.ensureDirectoryForToday()` (the disclosed, temporary directory-scaffolding step ADR-017 §9 retained) is retired now that Daily Note folder materialization happens entirely at persist time (`DailyNoteService.ensureFolderChain`, called from `PageOperations.persistDraft` — see §6). `bootstrap()` no longer does anything Daily-Notes-specific, and `open()` computes today's deterministic path itself at call time instead of reading a `todayNotePath` field `bootstrap()` used to precompute.
>
> Further amended by [ADR-030](../adr/030-lazy-reserved-resource-materialization.md): the `VaultInitializer.initialize(rootPath) [ensure reserved folders]` step this sequence previously listed here is removed — no file named `VaultInitializer` exists, and no reserved resource (any entry in `RESERVED_RESOURCES`: `.clutter`, `Daily Notes`, `Archive`, `Inbox`, `Templates`, or the two reserved files) is ever materialized eagerly at boot. This generalizes ADR-019's Daily-Notes-specific finding to a standing rule: **defined ≠ materialized** — a reserved resource being declared in `RESERVED_RESOURCES` never implies it exists on disk or in `Vault`. `bootstrap()`'s scan simply discovers whichever reserved resources happen to already exist, exactly like any other vault content; a missing one is an ordinary, unremarkable state, not an error condition to correct at boot. Each reserved resource is materialized only at the moment some feature actually requires it, through exactly one of two sanctioned primitives: `FolderOperations.ensureReservedFolder(id)` (Vault-domain reserved folders — Daily Notes, Archive, Inbox, Templates) or `ensureClutterDirectory` (`.clutter`, which is filesystem-only and never a Vault `Folder`). No other reserved-resource creation path is permitted anywhere in the codebase.

```
AppShell
  → Application.bootstrap(rootPath)
      → Platform: construct LocalFileSystem (atomic provider when enabled)
      → Ingest: VaultScanner.scan(rootPath) → VaultBuilder.build(scanResult) → Vault
          [no reserved-resource materialization step — see ADR-030 above]
      → Application.attachVault(vault)   [called internally here, not by AppShell —
        open() needs pageOperations constructed before its resolve-or-draft call]
          → construct full Gate, PageOperations, FolderOperations, NavigationRouter,
            Sync (Sync subscribes to the watcher here, not before — no events are
            meaningful before the Vault exists)
  → Application.open()
      → watcher.start(rootPath)
      → path = DailyNotePath.absoluteFrom(vault.root, today)   [computed here, not
        read from a bootstrap-time field]
      → vault.getPageByPath(path)
          → [found]      pageOperations.open(todayPage.id)
          → [not found]  pageOperations.openAtPath(path, { type: 'daily-note' })
              [opens an unpersisted draft — no Gate call, no Vault call. Title
              defaults to the filename (minus .md), folderId resolved from
              whatever the scan found for that month, if anything. Persists only
              on the first save(), through the ordinary draft-promotion path
              (§6), which materializes the year/month Folder chain at that point
              via DailyNoteService.ensureFolderChain — not before.]
  → AppLayout renders, PageHost shows today's note (real or draft)
```

### Save

```
MarkdownEditor.onBlur(content)
  → PageOperations.save(pageId, content)
      → vault.getPage(pageId) → [undefined] this is a draft's first save — see
        "Draft" sequence below, persistDraft() handles it instead of the rest
        of this sequence
      → DocumentSession.commit(new DocumentTransaction(content)) → DocumentRevision
      → SaveCoordinator.beginSave()
      → Gate.enqueue(pageId, { kind: 'save', content })
          → FrontmatterSerializer.serializeDocument
          → VaultFileSystem.writeFile
          → FrontmatterParser.parse (re-read)
          → PageRebuilder.rebuild
          → Vault.replacePage → notify()
      → SaveCoordinator.completeSave()
      → DocumentSession.markSaved(newRevision)
```

`shouldPromoteDraft`/`promoteDraftToActive`, named here in earlier revisions of this spec, were never built (ADR-012: no `'draft'` `PageStatus` existed to promote from). [ADR-017](../adr/017-draft-page-lifecycle.md) gives the underlying idea its real, shipped shape — not a status-promotion step inside `save()`, but the `vault.getPage(pageId)` branch above, dispatching to an entirely different Gate call.

### Create

```
UI "New Note" action
  → PageOperations.create({ folderId, title })
      → PagePathResolver.createNotePath(folderId, title)  [collision-free path]
      → PageCreator.create() → { id, content }
      → Gate.enqueue(newPageId, { kind: 'create', path, content })
          → VaultFileSystem.writeFile
          → FrontmatterParser.parse
          → PageBuilder.build
          → Vault.addPage → notify()
      → Workspace.openPage(newPageId)
  → returns newPageId to caller
```

Eager, immediate-persist entry point for non-interactive/programmatic callers ([ADR-017](../adr/017-draft-page-lifecycle.md) §6) — UI entry points ("New Note", "Today") use the Draft sequence below instead.

### Draft (open, then first save promotes it)

```
UI "New Note" action
  → PageOperations.openDraft({ folderId, title? })
      → PageCreator.generateId()   [no content built yet — nothing to build for]
      → DocumentRegistry.open(id, '')   [no Vault call, no Gate call]
      → Workspace.openPage(id)
  → returns draft id to caller

UI "Today" / Calendar date action
  → PageOperations.openAtPath(path, { type, title? })
      → vault.getPageByPath(path) → [found] PageOperations.open(existing.id), done
      → [not found] reuse the already-open draft for this exact path, if any
        (draftIdByDeterministicPath) — otherwise mint a new one, same as
        openDraft() above, with folderId resolved from path's directory and
        title defaulted to the filename (minus .md) if none given

MarkdownEditor.onBlur(content)   [first save for a draft id]
  → PageOperations.save(pageId, content)
      → vault.getPage(pageId) → undefined
      → DocumentSession.commit(...) → DocumentRevision
      → SaveCoordinator.beginSave()
      → persistDraft(pageId, revision.markdown)   [shared with create() — Rule 4]
          → PagePathResolver.createNotePath(...)   [or the draft's stored
            deterministic path, if opened via openAtPath — never both]
          → PageCreator.buildContent(id, type, body)   [same id the draft
            already had — never a new one]
          → Gate.enqueue(pageId, { kind: 'create', path, parentId, content })
              → runCreate's dequeue-time existence guard (§5) — normally a
                no-op here, since nothing raced this first persist
              → VaultFileSystem.writeFile → FrontmatterParser.parse →
                PageBuilder.build → Vault.addPage → notify()
      → SaveCoordinator.completeSave()
      → DocumentSession.markSaved(newRevision)
```

### Delete

```
UI "Delete" menu item
  → PageOperations.delete(pageId)
      → Gate.enqueue(pageId, { kind: 'delete' })   [admitted edit hold during physical delete]
      → DocumentRegistry.close(pageId)   [only after successful removal or missing-draft abandonment]
          → [pageId resolves in Vault]  VaultFileSystem.trashFile (ADR-072: to the OS Trash) →
            Vault.removePage → notify()
          → [pageId does not resolve]  abandoned — no disk write, no error
            surfaced to the caller (ADR-017 §5/§7): a delete for a draft
            that was never persisted is indistinguishable, from here, from
            deleting an already-gone real page, and both are harmless no-ops
      → Workspace.closePage(pageId)   [restores a previously-open page if
        one exists — Workspace's own navigation-history job, unchanged]
      → [Workspace.activeView is still null after that]
          → the Composition-Root-injected openFallbackPage callback
            (ADR-025) — PageOperations never decides what the fallback
            page is, only that one must be opened when deleting left none
```

### Rename

```
UI title edit, onCommit(newTitle)
  → PageOperations.rename(pageId, newTitle)
      → Gate.enqueue(pageId, { kind: 'rename', title: newTitle })
          → FrontmatterSerializer.serializeDocument (frontmatter title field only,
            content and path unchanged)
          → VaultFileSystem.writeFile
          → FrontmatterParser.parse → PageRebuilder.rebuild
          → Vault.replacePage → notify()
```

### Move

```
UI "Move to…" action, destinationFolderId
  → PageOperations.move(pageId, destinationFolderId)
      → Gate.enqueue(pageId, { kind: 'move', destinationFolderId })
          → MoveService.movePage(current, computed-destination)
              → VaultFileSystem.createDirectory (if needed)
              → VaultFileSystem.moveFile
          → Vault.updatePagePath → notify()
```

### Archive

```
UI "Archive" action
  → PageOperations.archive(pageId)
      → Gate.enqueue(pageId, { kind: 'archive' })
          → MoveService.movePage(current, Archive/...)
          → Vault.updatePagePath
          → FrontmatterSerializer.serializeDocument (status: archived)
          → VaultFileSystem.writeFile
          → FrontmatterParser.parse → PageRebuilder.rebuild
          → Vault.replacePage → notify()
```

### External file change

```
OS file event → notify (Rust) → vault_watcher.rs classify + rename-pair
  → Tauri emit('vault:file-change')
  → LocalFileSystemWatcher → VaultSyncService (admit and inspect actual disk state)
      → VaultSyncCoordinator.enqueue(path, handler)
          → [created]  Ingest.build → Vault.addPage
          → [changed]  writeParseRebuildReplace-equivalent read path:
                       Ingest.parse → PageRebuilder.rebuild → Vault.replacePage
          → [deleted]  tracked page's file gone: look for the same frontmatter id at an untracked path
                       → found: Vault.updatePagePath (entry, tab and session kept); not found: Vault.removePage
          → [moved]    Vault.updatePagePath (validated destination; refusal reconciles both endpoints)
          → reconcileArchiveMetadata (if the move crossed the Archive/ boundary)
          → reconcileTemplateMetadata (if the page is in/out of Templates/ — ADR-041; also after a rebuild and at startup)
      → Vault.notify() → React re-renders
```

---

## Why This Stays Coherent After 300 More Features and 1,000 More Commits

**Every new feature answers "where does this go?" in one step, not several.** There are exactly two kinds of new work: a new verb on an existing aggregate (goes on `PageOperations`/`FolderOperations`, backed by a new `PersistenceOperation` kind if it writes) or a new aggregate entirely (Templates, Attachments, whatever the product grows into — gets its own `*Operations` facade following the identical shape: open/create/mutate/delete, backed by the same Gate). There is no third option, which is exactly what prevents the six-way fragmentation this project already lived through once from recurring — a contributor under deadline pressure has nowhere convenient to bolt on a bypass, because the "convenient" path (add a method to the facade they already have open) is also the correct one.

**The concurrency guarantee is centralized, so correctness doesn't degrade as surface area grows.** Today's actual bug risk was three independently-reasoned write paths. In this spec there is exactly one queue (§5) that every write funnels through, regardless of which of the 300 future features triggered it. Adding a feature must retain the same identity ordering and ADR-083 shared path-scope admission before domain-affecting disk work; per-id queues alone are insufficient for overlapping subtrees and Gate/Sync interleavings.

**Layers only point downward, and that's mechanically checkable, not just documented.** The dependency diagram in the target document has one direction. An ESLint boundary rule (already precedented in this project's own git history) can enforce "nothing outside `vault/persistence` and `vault/sync` imports `Vault`'s mutation methods" and "nothing outside `application/` imports a concrete `PagePersistenceCoordinator`." That turns architectural drift from something a code reviewer has to notice into something CI rejects — the single biggest reason the current six-service fragmentation was able to happen unnoticed for months.

**Speculative work is contained, not eliminated, by an explicit rule rather than vigilance.** The knowledge graph, embeds, and aliases are allowed to exist ahead of their UI — that's not forbidden — but Coding Rule 4 makes "no new unconsumed machinery" a review-time question with a yes/no answer, rather than a judgment call that erodes gradually. 300 features from now, there will likely still be some ahead-of-need code; the rule keeps it bounded to deliberate, named exceptions instead of an accumulating pattern.

**The parts that were already correctly scoped don't move, so the surface area that could regress is smaller than it looks.** Platform, Vault Ingest's parsing rules, `Vault`'s core mutation methods, and `Workspace` are unchanged by this specification. A design that touches everything to fix a fragmented sixth of the codebase would spend the next year re-earning trust in parts that already worked; this one spends its migration budget exactly where the review found the actual problem and leaves the rest alone, which is also why five out of six months of the migration plan in the target document are additive (ship Move, ship Delete, ship Restore) rather than corrective.

**The specification is falsifiable, not aspirational.** Every invariant above names its enforcement mechanism (a lint rule, a specific test, or an explicit code-review checklist item) rather than stating a hope. A specification whose rules can't be checked decays the same way the current `NavigationService` decayed from "the future API" into "half of it throws" — nobody was ever forced to notice the gap opening. This one is designed so the gap between spec and code shows up in CI before it shows up in a review document a year from now.

## Task Inbox amendment (ADR-074)

[ADR-074](../adr/074-task-inbox-and-default-task-location.md) adds one managed Markdown source at `.clutter/inbox.md` to the existing Page/task pipeline, without making `.clutter` a Folder or another task store. It defines source visibility, scanner/Sync exceptions, creation preferences, and recoverable transfer metadata.

PageOperations additionally exposes `mutateBodyAndSave(pageId: string, transform: (markdown: string) => string): Promise<void>`: the existing body broker plus a verified Durable boundary that rejects when the expected content has not been persisted. Closed-document body transformations use an optional `transform: (markdown: string, source: PageSource) => string` on the existing Gate save operation, evaluated against the latest source at dequeue time; open-session edits retain synchronous commit behavior. Concurrent `ensureAtPath` calls for the same path share one promise. TaskOperations adds `tidyInbox(vaultRoot: string, inboxPageId: string): Promise<void>`; it owns transfer policy, uses the existing extractor/insertion semantics and only writes through PageOperations. No new PersistenceOperation kind or filesystem writer is added.

`PageOperations.isTaskInbox(pageId: string): boolean` classifies the managed source for TaskOperations; it reads source identity only, never body content. The pending-transfer edit guard applies exclusively to that source, so ordinary notes containing example recovery-comment text keep their existing behavior.

## Task collection date grouping (ADR-076)

[ADR-076](../adr/076-task-collections-group-by-due-date.md) extends the existing collection presentation contract: `CollectionViewConfig.groupBy?: 'none' | 'dueDate'` is persisted by `CollectionViewConfigStore.update` in its existing metadata key. The resolver exposes grouping only for tasks, defaulting to None. List and Table consume one shared due-date grouping calculation; the generic table accepts optional `{ id, header, rows }` groups without importing task or sidebar code. Task membership, identity, editing and persistence APIs are unchanged.

`ResolvedCollectionView.disabled?: readonly PropertyId[]` describes properties temporarily unavailable in a view. Grouping tasks by Due date excludes `dueDate` from `visible` and disables its unchecked Properties option, preserving the stored visibility choice for ungrouped layouts. Properties, Group by and Display reuse the existing replacement-submenu mechanism, in that order above Sort by.

## List-only task collections amendment (ADR-076, 2026-11-15)

Tasks and Inbox support only List. The existing collection resolver falls back from obsolete saved layouts without changing persisted preferences. Optional `configurableProperties` on collection definitions and resolved views defaults to enabled; Tasks and Inbox disable the Properties menu. Layout choices are hidden for a single supported layout. Group by and Display use flat menu sections above Sort by, superseding the task submenu policy above. Due-date grouping still suppresses the row due date without overwriting its saved visibility. Other collection layouts and task storage APIs are unchanged.

## Task-row date mention amendment (ADR-076, 2026-12-12)

Owner-approved task-row presentation (2026-12-12): Edit stays beside the title. A dated task displays a clickable `@date` (including due time when present) in the trailing slot, then the source wiki link. The date opens the existing TaskDatePicker; the title calendar appears only when there is no visible date control (undated tasks or a retained explicit hidden-date preference). Due-date grouping no longer masks the due-date property: the trailing value is an action, not merely repeated metadata. Source is visible by default for task collections except the source-fixed Task Inbox. Saved explicit property choices, grouping, sorting, membership and persistence remain unchanged. Locked tasks have read-only date text and no editing actions. Reuse the shared Button for the editable date with compact metadata typography, standard focus outline and hover states; retire the custom CollectionEntryProperties action surface and its 1px inset ring. The `@` is presentation only. No editor widget or additional task write owner. This supersedes the grouped due-date suppression described above.
