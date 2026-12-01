# Vault ingest and canonical parsing

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Ingest scans, loads, parses, analyses and constructs domain entities from canonical files; it does not write them or mutate installed Vault state. Scanner and loader own discovery/reading, parsers own Markdown/frontmatter interpretation, builders/rebuilders own construction. Identity repair is reported to the authorized caller. Preserve shared grammar and path semantics, filesystem-derived timestamps, frontmatter property declarations and parse-cache disposability. See [domain model](domain-model.md), [read models](read-models.md) and [synchronisation](sync.md).

## Reconciliation before cutover

[VaultScanner](../../apps/app/src/core/vault/ingest/VaultScanner.ts) explicitly inspects the managed task Inbox source while keeping `.clutter` out of navigable folders. [VaultBuilder](../../apps/app/src/core/vault/ingest/VaultBuilder.ts) returns the Vault plus reassigned page/folder paths; the caller owns identity repair writes. [PageRebuilder](../../apps/app/src/core/vault/ingest/PageRebuilder.ts) preserves immutable identity, consumes parsed Markdown and fresh file times, and never writes or mutates Vault. [MarkdownAnalyzer](../../apps/app/src/core/vault/ingest/analysis/MarkdownAnalyzer.ts) is an analysis entry point. Original pure-operation language needs qualification for scanning, cache memoization, identity generation and diagnostic observations. Review unreadable/ambiguous discovery and admitted scope requirements under ADR-083/084; do not treat an incomplete scan as proof of absence. The task Inbox amendment is preserved in [sequence and amendment crosswalk](sequences.md).

## Current ingestion entrypoints

[VaultScanner.ts](../../apps/app/src/core/vault/ingest/VaultScanner.ts) constructor takes VaultFileSystem, optional ParseMemo and optional contentRoot; scan(vaultPath) returns Promise<VaultScanResult>. Missing root rejects. The scan carries rootPath, directories, pages, files; discovery is separate from durable installation. The managed task Inbox receives a special parentless internal-source inspection only for the actual root scan, not arbitrary subtree scans. No navigable .clutter Folder. Do not interpret an unreadable directory as complete absence.

[DocumentLoader.ts](../../apps/app/src/core/vault/ingest/DocumentLoader.ts) load(path) returns ScannedPage or null, rejects non-.md path before reading, reads actual file text once, parses via the existing FrontmatterParser/memo, returns frontmatter/frontmatterAnalysis/body/analysis and contentIdentity of the exact read. Its directoryPath is filled by discovery, not guessed by parsing. A cache hit supplies expensive equivalent parsed facts and derives body using the parser split; never replace actual current bytes with cached canonical content. Optional noteSource records source/key association; cache is disposable. A read failure is not a negative identity result.

[VaultBuilder.ts](../../apps/app/src/core/vault/ingest/VaultBuilder.ts) returns VaultBuildResult: vault plus readonly reassignedPagePaths and reassignedFolderPaths. Caller owns conditional persisted identity repair; the builder does not write. Folder metadata markers and genuine duplicate identity decisions remain existing ingest policy, not a second writer. [PageRebuilder.ts](../../apps/app/src/core/vault/ingest/PageRebuilder.ts) rebuild(page, parsedMarkdown, fileTimes?, sourceFingerprint?) returns a reconstructed Page with unchanged id/name/path/parent at this boundary. Fresh file times replace previous values; no stale fallback. The final Vault.replacePage owner recomputes path-based page type; do not add a second type rule from frontmatter.

[MarkdownAnalyzer.ts](../../apps/app/src/core/vault/ingest/analysis/MarkdownAnalyzer.ts) scan(kind,content) is the per-kind lazy entrypoint; analyze(content) returns tasks, tags, links, embeds, headings, blockReferences through that same map. Analysis is page-local, no target resolution. This explicitly amends the historical fan-out-only example: live reads can lazily request one kind from the same recognizer. Shared grammar, table source context and scanner boundaries are detailed in [parser](../editor/parser.md) and [semantic tokens](../editor/semantic-tokens.md).

This source-backed section does not yet enumerate every frontmatter, path, identity, scanner exclusion, resource metadata and parsed-cache validation branch. Preserve the original section and related ADRs until that remaining matrix is reconciled.

## Existing specification extraction

The following preserves the original section of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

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

