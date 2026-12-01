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

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [2. Vault Ingest](frozen-specification.md#2-vault-ingest)
