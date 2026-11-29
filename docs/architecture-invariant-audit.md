# Repository-wide architecture invariant audit

Status: inventory and initial evidence; not completed. Pinned revision `a53c95e8f47afda70eaa69324797aea9947280c1`, runtime `2633a4d2470296c824ab8d18b4c0edc49f9d1705`. Baseline 18,096/967, 253.88s; build/native confirmation pending. Main `31b3eee5c20d2d24376478d657382479aba8305d`. No runtime change.

## Scope and coverage

Git tree returned 2815 tracked blobs, not truncated. 1409 paths in the initial source/config/style/script inventory (filter described below). This is enumeration, NOT evidence those files have been read. Audit production code, relevant tests, ADRs, docs, native permissions/config, build/release scripts, Worker and package boundaries; every relevant path must be inspected or explicitly excluded with rationale. Test files, fixtures, lockfiles, Markdown documentation, assets, and other extensions are outside this initial *source* inventory only; relevant tests and contracts are required for verification, lockfiles/config and non-code resources must be classified where relevant. Do not equate extension filtering with exhaustive coverage. Full manifest at the bottom; default status unreviewed, except specific inspected paths and findings below. Update coverage as work proceeds, with exact revision and inspected contracts.

## Invariant matrix

| ID | Responsibility | Closure criteria |
|---|---|---|
| I01 | Capability ownership / dependencies | All production entrypoints traced; one owning capability; permitted dependency graph and reviewed exceptions; no duplicate implementations |
| I02 | Canonical state / coherent reads | Classify durable, committed and transient facts; same revision for content, derived facts, identity/ranges and actionable rows; durable-only reads justified; all consumers covered |
| I03 | Lifecycle / notifications | Actual session identity, atomic observable boundaries, subscription teardown, draft promotion/discard, Space switch, no stale render/notification gaps |
| I04 | Writes / concurrency / recovery | One approved app write path, transform against current authority, queue semantics, external conflict and failure handling, atomic and recovery guarantees retained |
| I05 | Parsing / editor interaction | Shared grammar, coordinate semantics, root document transaction/undo, selection and render ownership; native input parity |
| I06 | Platform / configuration | OS and native capabilities, settings ownership and lifecycle, bootstrap and release boundaries; scoped permissions and safe error handling |
| I07 | Redundancy / performance | Remove proven duplicate/obsolete paths, verify callers and parity; profile actual workloads and compare memory/latency; no abstractions for their own sake |
| I08 | Governance / enforcement | Reconcile current rules and ADRs; machine-checkable boundaries with reviewed exceptions; real integration tests; final evidence per invariant |

## Initial source-confirmed findings (not a complete audit)

| ID | Evidence at pinned revision | Risk and next evidence |
|---|---|---|
| R01 | `EffectivePageState.ts:128–153,228–234,306–350`: live body/task reconciliation but durable tag membership; Task Inbox intentionally excluded from page resolve | Need coherent analysis over applicable revisions, not universal replacement of durable reads; retain special Inbox and draft policies. Inventory all analysis callers. |
| R02 | `getPageReferences.ts:75,109,149,184`; `PageReferences.tsx:155`: durable graph and occurrences drive interactive actions | Stale actionable task/range risk. Design consistent edge/analysis/range provenance; not safe to mix live offsets with saved edges. |
| R03 | `renderTags.tsx:188–215`, `toCollectionPageModel.ts:231–266`: parallel membership/context derivation and durable analysis | Shared membership/context owner; verify ordering, independent frontmatter/inline membership, occurrence reveals. |
| R04 | `SearchService.ts:332–380,397–420,461`: live body with saved headings/tags; draft metadata path distinct | Verify removed/added heading/tag matching, ranking and labels against exact revision. |
| R05 | `DocumentRegistry.ts:40,84,112`, `EffectivePageState.ts:110–116,356–378`: Workspace used as session lifecycle proxy, subscriptions keyed only by id | ADR-080 already accepted; verify independent registry changes, identity replacement and teardown. |
| R06 | `useEffectivePageState.ts:1–17` effect-based subscription/version bump versus synchronous `useDocumentSession` adapter; `AppLayout.tsx:114` central observer | Source-level timing difference; not a demonstrated race. Verify missed notification between render/subscription and before next input; design coherent snapshot contract, not per-component fixes. |
| R07 | `MembershipSelector.ts:504–534`: asset usage derived from durable pages, separately from effective presentation | Determine actual asset usage/deletion policy: some safety checks must remain durable or include both states. Do not assume every durable asset read is wrong. |
| R08 | `PageOperations.ts:1273–1310`: open-body transform targets current session; closed-body transform queues via Gate | Positive existing ownership evidence; check callers, source-range freshness, concurrent edits, errors and persistence boundary before change. |
| R09 | `Sidebar.Tasks.tsx` passes undefined effective read to WikiLink resolver; editor resolver supports live fragments | Same revision/consumer boundary, include all resolver callsites, not only tasks. |

Task sidebar/collection correction already implemented on isolated branch and automated regression passed; it is not system-wide closure. Prior source-level evidence for references/tags/search and direct lifecycle reviewed again. Do not claim native reproduction of other findings. Initial reviewed portions (not full-file certification): EffectivePageState, SearchService, getPageReferences, PageReferences, renderTags, toCollectionPageModel, MembershipSelector, PageOperations, DocumentRegistry, DocumentSession, useEffectivePageState, AppLayout, Sidebar.Tasks, resolveWikiLink, useDocumentSession. Earlier governance review inspected AGENTS, rulebook, architecture rules/checklist/target/assessment and package scripts. Every other path remains unreviewed in this audit until logged. No architectural contract amendment inferred merely from this evidence.

## Audit pass A1 — authority, observation and persistence seams (2026-11-29)

Inspected at `3933314c65827141295cebd97dc06519c9ca2306` (same application runtime as baseline). These are verified source observations, not blanket file-level compliance or reproduced native failures. Repository search results identify candidates only: the index may lag the branch and the source.markdown query reached its 100-hit limit. Direct revision-pinned reads support the findings below.

| ID | Evidence | Disposition / acceptance |
|---|---|---|
| R10 | `useVault.ts`, `useWorkspace.ts`, `useTagExpansionStore.ts`, `useReferencesDisplayStore.ts`, `useDailyNotesSidebarState.ts`, `useEffectivePageState.ts` all repeat effect-subscribe/state-counter adapters. `SearchOverlay.tsx:236–240` has a related separate revision counter, with intentional sliced search scheduling. | Audit all mutable external-store owners and consumers, not only page state. Stable owner snapshot/version and synchronous React observation where required; preserve intentional debounce, scheduling and per-Space teardown. Test the render-to-subscribe window and replacement identity. Do not introduce a global event bus. |
| R11 | `PageOperations.ts:1180–1184,1972–1992` owns committed title/description channels; `EffectivePageState.ts:306–350` uses saved page name/description; SearchService independently overlays the live title. ADR-020's original metadata rationale predates these channels. | Map actual field authorities and notification paths (including cancellation, in-flight save, external edit). A live display title must not change durable path identity or reference resolution prematurely. Formal contract review; do not invent another metadata editing store. |
| R12 | `Sidebar.DailyNotes.tsx:127–135` and `Sidebar.Tasks.tsx` omit effective state from WikiLink resolution; Notes and Tags supply it. | Same read authority problem across features. Inventory every resolver construction and test consistent fragment status and activation. Retain deliberate durable-only path rules. |
| R13 | `PagePersistenceCoordinator.ts:1909–1927` and `persistSyncedPageDocument.ts:41–78` independently serialize, write, parse, rebuild and replace the Vault page. Gate's comment says mechanics exist in exactly one place, but the source shows two implementations. | Rule 2 and spec/target promise shared mechanics. Distinct triggers and conflict policies are legitimate (Gate expected session fingerprint and idempotent same-document result; Sync inspected fingerprint/mtime, stale skip/reconcile, missing target handling). Audit all other save variants and extract only genuinely shared mechanics; preserve separate queues and errors. No changes to atomic writer or recovery guarantees. |
| R14 | `VaultSyncService.ts:653–658,1400–1408` installs durable page before converging clean open session. `PageOperations.ts:1078–1080` closes Workspace membership before registry disposal. | Observable transition ordering needs characterization; not proven data loss or race. Define observer-consistency boundary, keep intentional dirty-session conflict handling. ADR-080 lifecycle subscription must not expose partially promoted/disposed entries. |
| R15 | `MarkdownAnalyzer.ts` combines six existing body extractors; `PageAnalysisMapper.ts` maps tasks/tags/links/embeds separately with sourceVersion undefined. `Page.ts` explicitly represents durable state, not an editing session. | Prefer existing analysis grammar/mapping over another parser or synthetic mutable Page. Design source-revision provenance and coherent read contracts for shipped consumers; keep metadata aliases distinct from body analysis. Do not assign a version value without specifying its identity and lifetime. |
| R16 | `Application.ts:926–952,2291–2318` owns projection construction, search and explicit teardown; SaveCoordinator captures immutable revisions and guards stale completions. `MarkdownEditor.tsx:1739–1757` syncs external Markdown without adding history. | Positive boundaries to preserve; not evidence that all callers or race cases are safe. Verify all construction/teardown, field-channel/save, transaction and watcher entrypoints before redesign. |

Review scope: direct reads of the five effect-based adapters above, SearchOverlay subscription/scheduling portions, Sidebar.Notes/DailyNotes/Tags resolver composition, EffectivePageState contract/resolve/subscriptions, PageAnalysisMapper, FrontmatterParser analysis entry, MarkdownAnalyzer, Page model, PageOperations field/close/mutation excerpts, Gate guarded write/save, Sync repair and convergence, SaveCoordinator revision/timer interfaces, Workspace ownership, Application wiring/teardown, MarkdownEditor dispatch/external-sync boundaries, app tsconfig/package scripts. Prior reviewed paths retained; whole-file semantics not claimed for excerpt-only reads. All I01–I08 remain open.

### Shared read architecture decision to develop during audit

Use the existing canonical owners: durable Vault page/metadata/path, committed DocumentSession and PageOperations field channels, transient editor/workspace/interaction state. EffectivePageState is the reconciliation boundary for UI/feature reads requiring current committed content; its contract must specify body-derived facts, provenance, visibility and invalidation, not just page labels. Reuse MarkdownAnalyzer/extractors and PageAnalysisMapper with revision-keyed disposable results; evaluate demand-driven extraction and graph scope before choosing full analysis on each edit. Do not route persistence, recovery, disk conflict detection or archive safety blindly through a live-only view. For safety-sensitive references, classify whether durable, live or both are required. Registry lifecycle is already accepted under ADR-080; additional frozen APIs/rule changes require precise ADR review. For observable stores, compare existing useSyncExternalStore patterns and design a consistent stable snapshot contract rather than per-component repairs. Retain root editor transaction/history authority, current file paths until persisted rename, separate frontmatter/inline tags and all accepted ordering/visibility.

### Comprehensive call-site evidence collection

Add a read-only diagnostic `apps/app/scripts/audit-architecture.mjs`. It enumerates every tracked path (not just the earlier 1,409-path filter), labels source/test/config/asset/contract paths, reads tracked source text, parses TS/JS syntax with the existing TypeScript dependency, resolves local imports against the owning tsconfig when available, records imports and candidate call/access/construction sites for all invariant families and text candidates in native/scripts/config. Records are JSON Lines, path/line/column and short evidence, not automatic violations. No imports from application runtime, no filesystem mutation, no network, no dependency changes, no test changes. Requires a checkout with node_modules installed. Run from repository root with clean tracked files; script refuses a dirty tracked checkout to preserve reproducible evidence. Report revision, counts, parse/read failures and unresolved local imports; no compliance pass claim. TypeScript syntactic evidence does not resolve every dynamic/aliased call or semantic ownership; native and scripts use lexical candidates; reviewed exceptions and actual source tracing remain required. Output to a temporary file for review in one local run. This is an audit accelerator, not an enforcement gate or another runtime subsystem.


## Audit pass A2 — diagnostic ingestion and read/lifecycle boundary (2026-11-29)

Owner supplied complete JSONL report for `292678ccb5d9930a330ff26295daba641ff5d6b2` (Node 24.11.0, TS 5.9.3). Parsed 13,664 records: 2,817 file, 5,415 import, 5,430 candidate, one header and one summary. Zero parse/read failures; no config diagnostic records. This is a syntactic inventory, not a typecheck or semantic review. All eight invariants remain open. Runtime remains `2633a4d2470296c824ab8d18b4c0edc49f9d1705`.

Reconciled all 2,278 unresolved local import records against the tracked manifest, app tsconfig and Vite aliases. Normalised relative paths, the eight configured aliases, extension/index lookup, trailing slash and Vite query suffixes. 2,277 match tracked paths: 1,350 .ts, 605 .tsx, 181 .css, 141 .svg. One unmatched: `apps/app/src/app/layouts/page/referenceV1/ReferenceV2.tsx` imports `./Reference.css`. Path existence is not compiler resolution, usage, or permitted dependency proof. Do not treat the 2,277 matches as verified dependency edges. Review historical component reachability before removal. No scanner change in this checkpoint.

### New and expanded evidence

| ID | Source evidence / scope | Disposition |
|---|---|---|
| R17 | PageHost.tsx:930–970 opens target and derives tag occurrence ranges from vault.getPage, then sends page id/ranges; editorPendingReveal drops the id after active-page check. | Source-revision mismatch risk; no native reproduction claimed. Trace all reveal producers and consumers, including task/search/reference and editor fragment interactions. |
| R18 | Same PageHost excerpt: async navigation and page-id matching protect target identity but not the revision that produced offsets. | Specify provenance/revalidation or semantic intent at activation; never silently clamp stale coordinates or pick ambiguous duplicate occurrences. Preserve current navigation and root editor history. |
| R19 | Unmatched stylesheet in historical referenceV1 component (inventory evidence). | Confirm complete reachability (including reexports/dynamic entrypoints), tests and intentional retention before deletion; not an active build failure established by inventory. |
| R20 | audit-architecture.mjs: configFor/resolveImport and app tsconfig/Vite aliases. | Scanner resolution limitations confirmed by independent path matching; future enforcement requires accurate type/value and asset classification, explicit exceptions and tests. |
| R21 | Native/config scanner scope requires direct review including Objective-C bridge; inventory classification alone is not semantic evidence. | Include bridge, native embedded tests, generated permissions, release/Worker config and non-code security contracts in I06/I08. |
| R22 | wikiLinkSuggestions.ts: createWikiLinkSuggester enumerates durable pages, aliases and path labels; embedSuggestions.ts enumerates durable embeddable pages; headingSuggestions.ts obtains effective markdown but resolves durable path/alias targets. | Distinguish linkable durable target identity from live presentation and body-derived facts; preserve archive/Inbox/system-folder rules, canonical path insertion, ambiguity and matching semantics. Do not automatically expose drafts as linkable targets. |
| R23 | tagSuggestions.ts enumerates Vault.tags; resolveTag.ts intentionally resolves occurrences even before save, using durable preferred spelling/icon and an archived-note existence guard. | Explicitly classify autocomplete, display and action eligibility separately. Preserve first-typed casing and archive guard; do not apply blanket live-only reads to established intentional durable policies. |
| R24 | SearchService.ts:332–461 candidateFor overlays committed body and title on cached saved headings/tags, draftCandidate supplies empty headings and descriptor tags, toResult recomputes candidate while retaining hit classification/snippets. | Review sliced scan snapshot and result activation freshness along with R04. Test changes between candidate scan, result assembly and activation. Preserve ranking, cancellation and scheduling; no independent search authority. |
| R25 | EffectivePageState.ts:128–166 loops Workspace.openPages for task override eligibility; 228–257 uses saved tag membership and draft descriptor; 306–381 resolves saved name/description, session body, subscribes by Workspace id. DocumentRegistry.ts open/close/clear lacks observer, disposes before removal. | D06/ADR-080 authorises registry observation, not automatic change of product eligibility. Distinguish session observation from view membership and draft promotion. Characterise notifications while disposing and replacement of same id; preserve task Inbox exclusion and ordering. |

### Consumer inventory — first mapped read/lifecycle cluster

Report contains 21 direct EffectivePageState import records in 20 files (including dev lab and type imports): app hook; page heading, embed, identity-icon and WikiLink helpers; Application and MembershipSelector; collection model; DailyNotesList and Sidebar.DailyNotes; createTemplateFromPage, getFavoriteItems, FolderTree, Sidebar.Notes and sidebarSort; SearchOverlay; renderTags and Sidebar.Tags; Sidebar.Tasks. Import count does not include transitive consumers via Application (notably PageHost and AppLayout), nor prove actual runtime reachability. DocumentRegistry direct imports: Application, PageOperations, FolderOperations, VaultSyncService, benchmark-core. WikiLink resolver module has eight importing files; tag resolver five; reference derivation three. Include composition call sites and injected editor callbacks, not just importers.

Non-test syntax candidates include 35 subscribe calls in 27 files and 41 useSyncExternalStore calls in 38 files (whole report; not full semantic coverage). Existing useDocumentSession uses revision/state/savedRevision snapshot and synchronous external-store observation; useEffectivePageState uses effect-based subscription with a counter; AppLayout directly observes Vault, EffectivePageState and Workspace. Review duplicate notifications and actual stable snapshots before changing any owner; distinguish persistence scheduling, search slices, local preferences, native subscriptions and transient drag state from render-consistency observers. Do not create a global event bus or indiscriminately merge stores.

### Proposed Stage B contract questions (not accepted amendments)

1. Durable path/entity/visibility and explicit safety policies remain with Vault/MembershipSelector and relevant facades; current committed body with DocumentSession; committed metadata with existing PageOperations channels. EffectivePageState remains a reconstructable read boundary, not a writer. Keep transient editor input, composition, selection and view state separate.
2. Define a coherent immutable read identity for body plus derived analysis and coordinates. Reuse MarkdownAnalyzer/extractors and PageAnalysisMapper; compare revision-keyed demand-driven extraction against full analysis and preserve performance. Durable facts may be reused only when they match the contractual source and visibility. Do not change frozen public contracts without an approved ADR.
3. Implement accepted D06 only with proof of notification consistency across draft open/promote/discard, independent registry open/close/clear, same-id replacement, clean external reconcile, dirty conflict and Space close. Preserve genuine Workspace view membership and existing draft/task eligibility.
4. Source-range consumers must validate the actual target revision or recompute the semantic occurrence under the same authority, with deterministic ambiguity refusal. Search result rank/snippet/offset provenance must be addressed together; preserve distinct durable path and committed display identities.
5. Verify every affected consumer and real UI entrypoint (including resolver, autocomplete, search, tags, tasks, references, embeds and collection reveal). Regression cases: add/remove/shift occurrences pre-save, duplicate occurrence, title/description changes, failed and in-flight save, external edit, undo/redo, close/reopen, promotion/discard, Space switch. Include fresh-source and observer-time consistency tests; full production build, full app suite and applicable native verification at the coherent batch gate.

This pass reviewed the uploaded report structurally and selected pinned source excerpts/full files; it did not certify all 2,817 paths, trace every dependency, or close Stage A. Continue dependency/ownership, write/persistence, parser/editor and native/config evidence review before approving runtime batches. Existing task correction production build/native retest still pending. No runtime change, contract amendment, promotion or release.


## Audit pass A3 — ownership, persistence and structural changes (2026-11-29)

Reviewed runtime unchanged at documentation checkpoint `9ab4bfb117a9909b90e1a38669674e974b1f5d4d`. Parsed uploaded report's I04 candidates: 360 source-or-tool records under apps/app/src (365 in whole report); includes timers and UI commits, not 360 writes. Enumerated named enqueue/write/move/delete and Vault mutation call sites in core, then directly inspected selected owning implementations. Scanner does not capture all aliased/dynamic calls, and candidate enumeration is not a complete dependency or semantic proof.

| ID | Pinned source evidence | Assessment / required closure |
|---|---|---|
| R26 | PagePersistenceCoordinator.ts:1026–1094 runArchive moves with noClobber and checks matching id on partial-attempt recovery, then serializes current.source.markdown and writes with unconditional 'replace'. Normal save uses replaceFileGuarded (1867–1900); restore (1391 onward) calls writeParseRebuildReplace after move. | Confirmed guard divergence and stale-overwrite risk, not reproduced data loss. Trace facade preflush and watcher/in-flight behavior, then preserve expected-content protection at the structural write boundary, partial recovery, destination claims and no-clobber. No claim that a multi-step archive becomes atomic. |
| R27 | FolderOperations.ts:781–825 syncTemplateMarkers computes metadata and passes page.source.markdown directly to coordinator.enqueue. PageOperations.ts:3200–3210 uses saveCustomFrontmatter for individual moves; enqueueGate (1552–1566) supplies session fingerprint and updates session base. Gate save switch (416–421) uses supplied content unless transform is present. | Folder move uses a second page metadata write orchestration, bypassing facade session-base handling; potential stale queued body/metadata and false conflict. Trace all metadata operations and session reconciliation, reuse page-owned metadata mutation, evaluate against current state at dequeue. Do not confuse metadata-only writes with body transforms. |
| R28 | PageOperations.ts:2303–2323 updateMetadata passes captured durable body and metadata patch to enqueueGate; Gate save uses current metadata merged with patch but supplied body unless transform. | Potential queued interleaving: earlier body save can advance durable body before metadata operation dequeues. Need regression interleavings and review custom-frontmatter edits, expected fingerprint policy and dirty session behavior. Do not assert data loss until reproduced. |
| R29 | PagePersistenceCoordinator.ts:1362–1388 runUpdateFolderMetadata serializes folder and uses upsert; Sync persistSyncedFolderDocument.ts:49–81 checks inspected metadata and uses create/replaceIf with stale refusal. | Folder metadata guard asymmetry. Review folder archive/restore upserts, missing-file creation semantics, external field edits and partial moves; share only equivalent mechanisms, preserve policy differences. |
| R30 | rewriteMovedAssetReferences.ts plan loops pages using scanText(durable) OR (live differs AND scanText(live)); scanText both discovers references and refuses ambiguous/unrepresentable paths. | JS short-circuit skips live validation whenever saved text already matches. Source-confirmed risk for a different live spelling introduced before save. Test both revisions independently, draft refusals and failure summaries; audit all destructive/move reference preflights, not one asset caller. |
| R31 | Application.ts:523–565 calls Sync repair helpers for duplicate ids during startup before runtime Sync exists; fresh serializer/parser/rebuilder inside page loop. persistSyncedFolderDocument.ts:36–37 has module-owned builder/parser and stillMatches parses currentText twice. | Startup repair is explicitly distinct from app-initiated mutations. Review documented bootstrap exception and lifetime/reuse; no automatic violation from pure collaborator construction or file size. Shared R13 mechanism review should include startup and folder repair, keeping stale-path reconciliation. |
| R32 | managedSpaceAvatar.ts:7–29 restricts deletes to generated .clutter/media names; SpaceProfileStore.ts:185–243 verifies saved avatar and checks reference before cleanup on failure. ensureAssetsFolder.ts:39–58 registers ordinary Assets folder in persistence helper. | Preserve legitimate infrastructure and persistence-internal exceptions; private avatars are not general library deletion. Audit remaining asset import/export, native providers, recovery, config stores and exact caller reachability before boundary enforcement. |

Positive boundaries: mutateBody (PageOperations.ts:1273–1310) uses current session or a dequeue-time transform; mutateBodyAndSave additionally checks destination durability for transfers; normal save conditional write refuses mismatched expected content and treats identical intended document as idempotent; Sync stale repairs return without installing refused content and request reconciliation. ResourceOperations methods enqueue resource kinds and handle feedback. MoveService and Gate's archive claim/no-clobber guards must remain. writeFileAtomic's temp/move branch is explicitly for a non-atomic provider; native packaged writer branch delegates to the provider. Do not remove alternate providers/test contracts on the assumption they are unused; ADR-063 retirement conditions require separate evidence. Durability model distinguishes Committed/Durable/Reconciled and explicitly excludes multi-file atomicity and general external-writer race elimination.

Proposed C batch design (not a frozen contract amendment): inventory every queued operation by current-content selection, field patch, expected source, destination and revalidation, commit outcome, Vault install, session convergence, Sync suppression/reconciliation, and failure/recovery; then consolidate shared mechanics under existing owners without conflating different trigger/conflict policies. Include archive/restore, folder metadata/template transitions, tag/property changes, reference rewrites, bulk transfers and asset moves. Regression evidence must cover older/newer queued writes, open dirty sessions, external changes before/after move, partial attempts, no-clobber, failed/unconfirmed/uncertain writes and native Space close/reopen. Existing targeted suites identified: PageOperations.atomicSave/archiveRestore/mutateBody/moveReferences, FolderOperations and referenceRewrite, PagePersistenceCoordinator archive/archiveConcurrency/restoreIdempotent/moveFolder/concurrency, persistSyncedPageDocument.atomic, persistSyncedFolderDocument, rewriteMovedAssetReferences, SpaceProfileStore.refusedWrite, workspaceStateFile.atomic. This is a candidate suite inventory, not executed or complete. Review actual tests before implementation.

All I01–I08 remain open. The scope of this pass is selected write paths and named candidate inventory, not comprehensive source coverage. Continue full dependency direction and composition review, remaining persistence/concurrency (Gate queues, recovery and watcher), editor/parser and native/config. No runtime changes, no ADR amendment, no tests rerun. Latest runtime build/native correction confirmation remains pending.


## Audit pass A4 — queues, watcher and teardown (2026-11-29)

Reviewed pinned `a182b0c1e9b146222c867efe67ab255f29758cb5`; no runtime changes since the reported full regression. Read Gate enqueue/idle and structural-operation call sites, Sync coordinator/dispatch/convergence/dispose, production Application wiring/open/quiesce/close, SelfWriteRegistry and both decorators, InFlightPaths, AtomicWriteFileSystem, DurabilityTracker, RecoveryJournal lifecycle/queue and workspace-state merge. This is a selected cross-boundary source review, not complete proof of all execution paths.

| ID | Pinned evidence | Assessment / required closure |
|---|---|---|
| R33 | SelfWriteRegistry.ts:12–67 counts paths/move pairs; SelfWriteAwareFileSystem.ts:46–87 marks before I/O and consumes on throw; SelfWriteAwareWatcher.ts:47–58 drops events by path/pair alone. Application.ts:420–424 wraps filesystem before startup repairs (523–565), watcher starts at 1090. | Source-confirmed suppression lacks event/content identity and expiration; startup writes or coalesced/missing echoes can leave unmatched marks, and an external event can consume one. Reproduce against actual native event delivery, including uncertain/failed writes, asset registration and coalescence. Do not merely remove suppression: must preserve committed Vault install and avoid processing half-finished writes. |
| R34 | Gate:1012 uses InFlightPaths.begin only via withArchiveDestination; ordinary move/rename, restore, folder/resource move have separate paths (471,520,921,1341,1451,1514,1656,1775). InFlightPaths.ts:39–56 covers registered subtree descendants but not ancestor events. Sync dispatch:283 and reconcilePath:378 wait on supplied paths. | Audit structural operation protection uniformly, including ancestor rescan, source/destination and identity changes. Confirm race with native paired/unpaired events and two overlapping operations. No assumption that existing archive protection applies universally. |
| R35 | Gate:300–330 queues raw id; VaultSyncCoordinator.ts:32–70 separate typed keys; AtomicWriteFileSystem.ts:90–110 serializes text writes per literal path. | Different ordering responsibilities are legitimate, but none alone serializes folder-subtree operations with descendant saves or Sync path-to-entity lane transitions. Inventory lock scope, acquisition order and revalidation; preserve parallel unrelated work and avoid deadlock. Do not merge queues simply because their implementation resembles each other. |
| R36 | VaultSyncService.ts:93–95 dispose only unsubscribes; dispatch:275–290 awaits InFlightPaths then runs queued operation, coordinator has no dispose/drain. Application.ts:2255–2319 flushes, stops raw watcher, unsubscribes and clears session registry. | Already-admitted Sync work is not cancelled/drained by unsubscribe itself. Review old Space asynchronous completion, pending Gate/asset work, callback admission and recovery handoff; prove no post-teardown mutation or write to wrong lifecycle. Keep terminal disposed-session guards. |
| R37 | Application.ts:2141–2215 quiesce checks activeWrites, Gate, settings and unsaved state; awaits allSettled, Gate.whenIdle and flushWorkspaceStateWrites before deadline/cancel recheck. | Bounded timeout/cancellation is not enforced while an awaited dependency never settles. Also verify which Sync/native/durability work is excluded from quiescence. Do not abandon in-flight writes merely to meet timeout; distinguish refusal to rename from safe sealing. |
| R38 | AtomicWriteFileSystem.ts:90–110 assertWritable at submission, then queued write awaits ready and earlier doubt before native writer.write; tails map retains settled entries (no cleanup). | Revalidate sealing/admission at actual write boundary; test already queued operations across root loss/rename. Retention proportional to distinct written paths is source-confirmed; assess with many paths, remove settled tail only when still current; preserve unresolved-write inspection state. Native in-flight calls are distinct from queued work. |
| R39 | VaultSyncService.ts:1384–1410 clean external revision commits, marks saved, then assigns diskFingerprint; DocumentSession.ts:89–140 notifies after commit and after markSaved. Sync replaces Vault before convergeOpenSession (656–657,982–983). | Observer-time intermediate state confirmed, including old disk base during notifications. Characterise recovery, projection, autosave and UI subscribers; define coherent externally adopted revision notification boundary under existing owners. Dirty-session conflict remains intentionally separate. |
| R40 | DurabilityTracker.ts:55–114 settleOnce can call confirm alongside timer-started confirmation; dispose cancels timers, but outstanding confirm may still complete and invoke onChange. RecoveryJournal.ts:198–225,459–512 queues independently and flushes current ids before dispose; Application.ts:735–750 holdRecord maps page id to current path. | Review exact-attempt completion ownership, path relocation while durability pending, old lifecycle notifications and flush/recovery record retention. No proven loss; preserve revision-specific flush-only confirmation and user-owned recovery entries. |

Positive boundaries: Gate and Sync queues isolate failed predecessors and remove settled tails; Gate.whenIdle drains newly enqueued work. InFlightPaths releases idempotently and Sync waits rather than dropping protected events. AtomicWriteFileSystem distinguishes committed/not-committed/uncertain and inspects before retry. Workspace-state helper serializes read/merge/conditional write, retries conflict once, quarantines corrupt bytes and propagates conditional recovery refusals. RecoveryJournal keeps prior session records separate, serializes per page and checks holdRecord before deleting. Application tracks remote-image writes as activeWrites as well as imports, and disposes EffectivePageState before clearing sessions. Preserve these mechanisms and their distinct ownership.

Required C-batch scenarios: queued save vs metadata/folder move; archive/restore vs watcher source/destination/ancestor events; external edit before own echo, missing/coalesced echo, startup repair before watch; uncertain write and subsequent conflicting write; root seal while provider has pending tail; rename timeout/cancel with stalled dependencies; Space switch while Sync/asset/recovery work runs; clean external adoption with observer-time assertions; durability confirmation while path moves and duplicate confirmation/teardown. Trace corresponding existing tests and native boundary; exact regression scope still to be established. No new queue, lock manager, event bus or recovery scheme approved here.

All I01–I08 remain open. Remaining source/dependency direction and complete consumer classification, parser/editor, native/config/permission and governance/enforcement audit must still be completed. Earlier recorded risks remain unverified until tests. No runtime edits, tests rerun, contract amendments or promotion. Latest runtime production build/native task retest remain pending.


## Audit pass A5 — shared grammar, editor transactions and initial native boundary (2026-11-29)

Reviewed pinned `b237d0bc12278830bda1e5eb0cfc64dcc63e2b39`. Read relevant frozen editor decision sections (grammar, synchronous session/editor contract and refused edits), table progress invariants and recent boundary checkpoints; inspected MarkdownAnalyzer, PageAnalysisMapper, shared grammar, task/link/tag/embed extraction, code-range parser, date/embed scanners, table leaf boundary guard, root table transaction, active nested cell dispatch and editor reveal/sync effects. Enumerated native command/capability/entitlement paths from complete Git tree and inspected selected native boundary source. Historical editor decisions contain superseded entries; later accepted table ledger and ADRs govern. This pass is not a full read of every historical decision, editor extension, or native implementation.

| ID | Evidence | Disposition |
|---|---|---|
| R41 | TaskExtractor.ts uses raw per-line TASK_LINE_PATTERN and fencedCodeRanges only; markdownCodeRanges.ts uses bare Lezer with FENCED excluding CodeBlock. Shared markdownGrammarExtensions.ts explicitly restored indented code on Nov 3; TaskExtractor.test.ts includes indented task expectations. | Confirmed different recognition mechanism; construct test matrix for identical text in prose, nested lists, indented/fenced code and custom blocks. Decide intentional task semantics vs true grammar conflict from accepted contracts before change; do not blindly drop indented tasks or weaken historical tests. |
| R42 | EmbedExtractor.ts uses regex matching anywhere outside allCodeRanges; embedSyntax.ts delegates to scanEmbed/wikiLink scanner with escaping and continuation lookahead (e.g. ![[Alt]](url) must remain Image). LinkExtractor.ts already uses shared tree and context-aware scanner. | Source-confirmed competing embed recognition: the regex also matches the prefix of genuine doubled-bracket-alt CommonMark images. Verify extractor/renderer/rewrite/reference/asset parity for escaped delimiters, table transport, image continuation, aliases and fragments. Shared scanner/tree is the existing owner; no new regex parser. |
| R43 | TaskExtractor.ts BARE_DATE_PATTERN and splitDueDate independently implement shape; grammar/dateScanner.ts has pure scanner and context helper in core (not UI). Task metadata stripping runs on raw task remainder, not inline node context. | Old dependency rationale for duplicate date grammar is stale; review whether due-date inference/metadata inside inline code or other protected contexts is intentionally supported. Preserve explicit legacy @due precedence, first bare date policy and shape-vs-calendar-validation distinction. |
| R44 | markdownCodeRanges.ts parses bare CommonMark while LinkExtractor and TagExtractor use configured grammar. MarkdownAnalyzer invokes six extractors separately; PageAnalysisMapper explicitly assigns undefined sourceVersion. | Extend R15: review shared configured parse context and provenance rather than inventing new analyzer. Measure repeated parsing and preserve immutable revision-keyed demand-driven reads; different emoji-list presentation preference is explicit and must not change persisted facts. |
| R45 | MarkdownEditor.tsx:1730–1737 consumes pendingReveal in effect, applies raw ranges and acknowledges; 1740–1766 syncs session Markdown in layout effect. Earlier PageHost range path lacks source revision. | Extend R17/R18: retain post-mount ownership and externalSync outside history, specify validation/recompute of ranges and acknowledgment outcome. Test same-page/cross-page edits, delayed navigation, nested cell, undo/redo and selection. No timeout/focus workaround. |
| R46 | tableTransaction.ts validatedRootEdit checks proposed root doc, userEvent, history annotation and effect; tableCellEditor.ts:852–989 shares inline grammar/factories and uses one nested CM6 without local history, rejects advancement when root dispatch refuses or sync supersedes. tableProjection.ts has separate static HTML projection. | Positive boundary evidence: preserve single root history, root preflight, active-cell lifecycle, static/read-only projection and intentional cell-specific transport. Further audit root dispatch canEdit, extension precedence, widget cleanup, clipboard, IME, coordinate mapping and embed nesting; no replacement of accepted table engine. |
| R47 | Native initial inventory: tauri.conf.json packaged CSP, main capability default.json, generated command permissions, Entitlements.*. fs_authorization.rs and atomic_commands.rs both implement scope/canonical-path policy; atomic commands additionally require main caller and initialized root and narrow target within root. | Trace all native command callers, registration/features, explicit scope and symlink policy, plugin read scope vs native write authority, export separate destination consent, cache/recovery private paths. Similar mechanisms are not automatically interchangeable. No security vulnerability or packaged test result asserted from source alone. |
| R48 | sparkle_bridge.m holds update phases and prepare/install/retry callbacks on main thread; sparkle_update.rs validates action names including commit_restart. | Objective-C is production source omitted by earlier TS/Rust scanner classification (R21). Review safe-close frontend/native state machine, retries, cancellation, distribution variants, build/permissions and actual native acceptance before closure; no updater implementation changes. |

Preserved editor contract: Markdown sole persistent source; root CM6 transaction/history; at most one active nested cell view per editable root; static HTML is projection only; accepted inline participant and completion factories shared; table boundary guard uses the shared Embed scanner. No legacy table engine restoration. Do not conflate token recognition, semantic interpretation, stored occurrence eligibility, presentation or rewrite policy. Build a fixture matrix from accepted Markdown grammar and actual historical tests (including task dates, CommonMark image ambiguity, escaping, table pipes, custom quotes/emoji lists, code contexts, headings and tags), cross-check each intended consumer and add provenance/offset/negative mutation assertions at B/D gates. Any changed frozen semantics require ADR/owner approval, never silently change stored Markdown or narrow product behaviour.

All I01–I08 remain open. Next complete native security/config/build/distribution and dependency/ownership/enforcement coverage, then consolidate verified findings and contract decisions. No runtime changes or tests run. Existing latest runtime production build and native task correction retest still pending.


## Audit pass A6 — native boundaries, distribution and enforcement (2026-11-29)

Reviewed pinned `21fe61cb2278c36c29802bd273c148a58fc02495`: native build manifest, Cargo feature declarations, invoke registration, command_permissions tests, selected export/asset/watcher/cache/recovery implementations; distribution entrypoints, publisher, Worker route and configuration; existing plugin filesystem/write/clipboard ownership source audits. Complete Git-tree enumeration (not truncated) establishes inventory only. No native binaries or signed bundles executed, no releases built or published, no credential access.

| ID | Evidence | Disposition |
|---|---|---|
| R49 | vault_watcher.rs:234–338 start accepts path and replaces previous watcher; ownership token protects stop; callback emits shared vault:file-change event. LocalFileSystemWatcher.ts:28–47 listens globally before awaiting start; forwards payload without generation check. | Verify scope authorization of start and event provenance, including stale rename-pair callbacks, overlapping start/stop and failed start. Stop token alone does not establish event ownership. Extend R36 lifecycle batch; preserve one native watcher and valid notifications. |
| R50 | Native build.rs APP_COMMANDS, lib.rs invoke_handler, default capability and command_permissions.rs have parity checks, main-only command grant, CSP and entitlement assertions. pluginFsCapabilityAudit.test.ts explicitly permits only five read commands and fs:scope HOME; native write authority uses runtime scope, export tickets and private stores. | Positive safeguards; review read vs write vs watch vs asset authorization separately, including actual sandbox/direct effective scope. HOME read scope is explicit existing policy, not proof of unrestricted access or a newly discovered exploit. |
| R51 | vaultTextWriteAudit.test.ts scans apps/app/src TS/TSX and first named single-quoted fs-plugin import; pluginFsCapabilityAudit uses a related regex; pasteHandlerOwnership.test.ts scans handler patterns and named installation. | Existing narrow tripwires are valuable but not complete semantic enforcement; aliases, namespaces, reexports, dynamic imports, direct IPC, package/devtool/native callers and comment/string matches need explicit classification. Extend existing audit machinery with tested AST/module-resolution evidence; retain current assertions until equivalent or stronger coverage demonstrated. |
| R52 | check-release.sh runs shell/Python syntax, version, Sparkle frontend build, focused Rust tests and Worker tests. release-channel.sh requires explicit version, local lock, cargo check and version check, and dispatches direct/App Store builds; base beforeBuild checks version/atomic/privacy/build. | Trace mandatory full regression/approval evidence through every supported release entrypoint; focused release checks are not proof of full application or native acceptance. Establish explicit release provenance and gate without requiring 18k tests at every internal step. App Store script explicitly says end-to-end signing not verified. |
| R53 | release-channel.sh reuses existing versioned direct artifacts; publish-update.sh verifies bundle/feed/key/signatures/checksums and checks previous feed before publication; comments require single release machine, local locks cannot serialize separate machines. Worker GET/HEAD serves R2 with authoritative route metadata. | Positive immutable-release intent; verify prepared artifact source revision and clean state, interrupted publish and concurrent publisher assumptions; no assertion of live race or remote state. Do not publish, rotate keys, deploy, or change channel policy during architecture audit. |
| R54 | build.rs compiles Sparkle Objective-C only with feature; Cargo defaults atomic-writes, automation optional and separate, Sparkle feature direct only; build-share delegates direct builder; App Store invokes universal build with Sparkle frontend off and verifies bundle. | Preserve distribution-specific features, entitlements, native runtime tests and actual safe-close acceptance. Source inspection is not packaged enforcement proof. Review exact release-mode commands/variants and outstanding native checks before release. |

### Consolidated implementation programme — proposed, not approved for runtime changes

| Batch | Shared responsibility and findings | Acceptance evidence |
|---|---|---|
| A-close | I01–I08 coverage, accurate dependency/capability inventory, scanner gaps R19–R21/R47/R51, and explicit contract dispositions for R01–R54. | Classified production edges and exceptions; review remaining source paths, native commands, editor/clipboard/IME, tests/config/build/dependency manifests; positive/intentional vs risk vs reproduced defect classification. No claim that diagnostic alone certifies architecture. |
| B1 | Current committed/durable read and analysis authority, R01–R04/R09/R11–R12/R15/R17–R18/R22–R25/R39/R41–R45. | Shared grammar/provenance and consumer matrix; preserve path identity and intentional durable safety/read rules; test all affected views and occurrence actions before/after save, external edit, undo/redo and lifecycle transitions. Resolve grammar policy decisions before altering historical behaviour. |
| B2 | Registry and lifecycle observation, R05–R06/R10/R14/R25/R36/R39/R49. | ADR-080 direct registry observation; stable owner snapshots; generation-safe notification and teardown; exact observer-time and native Space-switch tests. |
| C1 | Content and metadata write intent, conflict/queue/revision ownership, R13/R26–R29/R31/R35/R38. | Shared Gate/Sync/bootstrap mechanics only where equivalent; preserve distinct trigger/conflict policy, no-clobber, uncertain-write inspection, queued current-body and metadata interleavings. |
| C2 | Structural operation scope, watcher and recovery, R07/R30/R33–R38/R40/R49. | Source/destination/subtree ordering and independent saved/live safety scans; recovery durability and cancellation/teardown tests; actual native watcher and Space rename/close. |
| D | Editor/native boundary parity and authority, R17–R18/R41–R48/R50/R54. | Root history/one nested view, shared parser and presentation, clipboard/focus/selection/IME, native IPC/scope/build variants. Reuse B1 grammar contracts, not duplicate implementation. |
| E | Dependency enforcement, performance and release, R19–R21/R31/R38/R44/R51–R54 plus remaining Phase 11 D06 and Phase 12–14 work. | Strengthened architecture tests, exact benchmark comparisons, all required focused/full/native gates, accepted release provenance and explicit owner promotion. |

Ordering is provisional: freeze shared B1/B2/C contracts together before runtime edits; implement coherent bounded batches, with targeted dependent checks per internal step and full high-risk/promotion gates per implementation-rules §7. B1/B2/C2/D share findings deliberately; record one owner and one implementation for each root cause. R08/R16/R32/R46 are positive safeguards, not mandatory fixes; preserve R50/R54 positive aspects. Findings still need individual disposition and reproduction/contract evidence. No change to frozen spec or approved ADRs here.

Remaining blockers: the complete semantic/path/dependency review and exact consumer closure are not established; remaining native command implementations, effective permissions, build variants, worker/automation/config, editor interactions, tests and enforceable import classification still require review. Need resolve all open contract questions and owner approval before new runtime implementation. Latest runtime production build and native task correction retest outstanding. No full regression rerun for documentation-only pass. All I01–I08 remain open; main and release unchanged.


## Audit pass A7 — dependency graph and implementation entry decisions (2026-11-29)

Reopened the owner's pinned JSONL report from `292678ccb5d9930a330ff26295daba641ff5d6b2` and independently recomputed local path matches from all 5,415 import records. Current complete Git tree at `a2bd635517d259c9cee1fb6dfdc0d57853fabeb7` contains 2,817 blobs (same count; not a semantic proof). 4,559 local import records: 4,558 match a tracked target after relative/alias/extension/index/trailing-slash/Vite-query normalization; 1 unmatched. 856 nonlocal records remain a separate package/externals inventory. 1,052 vertices and 3,012 unique edges in the approximate non-type-only JS/TS path graph; two nontrivial strongly connected components, both two-file. Mixed named type-only imports can be classified as value by this report; dynamic nonliteral imports, compiler resolution, runtime cycles and test imports are not fully represented. Do not enforce a blanket graph rule on these counts.

| ID | Evidence | Disposition |
|---|---|---|
| R55 | 45 value and 7 type-only recorded feature→app import edges; 6 value and 5 type-only components→features; one value components→app edge. Actual source includes DatePicker importing Calendar, DailyNote sidebar importing app resolver/layout/provider helpers and SpaceAvatarPicker importing app upload. | Placement/ownership review, not blanket violation: map shared primitives vs feature-specific components vs composition adapters, preserve public behaviour, relocate existing owner only where justified. Do not create wrapper facades or indiscriminately move every file. |
| R56 | core/presentation/getDailyNotePrimaryDisplayText.ts imports features/markdown/render/blocks/selectCompactBlock.ts, which imports parser/tokenizer and core grammar. Core presentation also has five type-only imports of component OverflowMenu. | Confirmed upward source dependency on feature implementation; preserve single compact block policy. Assess lower-layer pure selection policy vs UI token presentation; no copy of parser or heuristic. Separate type dependencies from runtime edges. |
| R57 | liveMarkDecoration.ts imports liveMarkSelectionSnap.ts, which imports isMarkEngaged from liveMarkDecoration; buildEditorExtensions.ts imports embedLivePreview.ts which calls buildEditorExtensions for read-only nested note content. | Two source-confirmed mutual imports; first shares engagement predicate, second intentional recursive editor construction. Review initialization and recursive lifecycle semantics before changing; retain shared read-only extensions and ancestry/cycle guards. No demonstrated runtime import failure. |
| R58 | Report's named constructions of Workspace, PagePersistenceCoordinator, FolderOperations, PageOperations, LocalFileSystemWatcher and VaultSyncService occur in Application; DocumentRegistry additionally benchmark-core. Application has actual asset/reference/cleanup business orchestration and lifecycle logic (A3/A4). Rule 11 says composition root owns wiring only. | Positive named-construction evidence, not all constructor forms or ownership proof. Classify composition root policies by existing owning capability; review approved later ADRs before relocating. Benchmark/test/short-lived factories distinct from production singletons. |
| R59 | R19 reconfirmed: ReferenceV2.tsx imports missing ./Reference.css; tracked sibling is ReferenceV1.css; no incoming resolved static/literal import to either in report. | Candidate for proven-dead cleanup in E, pending dynamic reachability/test/config check. Do not repair unused CSS by guessing or delete on absence of static edges alone. |

### Contract decision and disposition ledger

Group all R01–R59 by primary closure responsibility; overlap remains cross-batch verification, not another implementation. Positive/preserve: R08/R16/R32/R46/R50/R54. Audit/tool/retirement E: R19–R21/R51–R53/R55–R59 (R56 shared presentation policy must be coordinated with B1; R57 with D; R58 with C). Read and grammar B1: R01–R04/R09/R11–R12/R15/R17–R18/R22–R24/R41–R45. Registry/lifecycle B2: R05–R06/R10/R14/R25/R36/R39/R49. Write intent and shared mechanisms C1: R13/R26–R29/R31/R35/R38. Structural/recovery C2: R07/R30/R33–R34/R37/R40. Native authority/bridge D: R47–R48. This accounts for each finding once as primary disposition; preserve/positive findings still have relevant regression gates. Findings are not 59 accepted defects.

- **Already accepted:** ADR-080 D06 permits registry subscribe/getAll and identity-aware session observation, with no change to Workspace/task/draft eligibility. This is the smallest approved next runtime scope once entry gates are met. Current registry marks disposed before removal and lacks lifecycle listeners; direct session listeners can observe that intermediate state, so verify consistent notification design before edits. ADR-020's Workspace proxy is explicitly historical. Do not change read eligibility in D06.
- **Requires contract decision before implementation:** ADR-020 §3 originally classifies tags/tasks/links/embeds as durable structural and description as lacking a Committed stage. Current live tasks and committed title/description channels supersede parts of its factual rationale; B1 must explicitly amend the stale merge contract and identify current committed fields vs durable identity/eligibility. Propose existing EffectivePageState as current presentation/body-analysis boundary with disposable revision-keyed results, no synthetic durable Page, preserve safety reads where durable/both required. Source range provenance must distinguish same-id session replacement and exact durable source; validate/recompute on activation. Do not choose specific new public API or freeze this proposal without owner approval.
- **Requires contract characterization:** grammar parity is not a license to change task eligibility, date precedence, embed ambiguity, emoji-list preference, ordering or saved source. Build cross-surface fixture evidence before changing semantic rules. Preserve accepted root CM6 and nested editor transport.
- **Requires design and approval if frozen contracts change:** C1/C2 ordering/admission and external-write guard semantics, recovery durability across moves, watcher provenance and actual native authorization. Do not silently add a global queue or event bus. Audit existing tests before implementation.
- **Enforcement:** improve existing diagnostic and tripwires using actual compiler resolution/type/value distinction and native/Objective-C/IPC/script inventory. Explicit allowed boundaries and justified exceptions; no blanket allowlist accepting every existing edge. No claim of CI enforcement: current tree has no tracked .github/workflows entry.

### Entry gate and coverage remaining

GitHub comparison from runtime `2633a4d2470296c824ab8d18b4c0edc49f9d1705` to `a2bd635517d259c9cee1fb6dfdc0d57853fabeb7`: eight commits, zero behind; only AGENTS, rulebook, compliance checklist, progress/audit docs and diagnostic script changed. No app runtime/test changes. Owner-reported 18,096/967 passing remains the automated runtime baseline, not new test execution. Obtain production build and exact HEAD/status plus native reproduction retest of the task issue (unsaved source edit shifts task, sidebar/collection toggle, verify correct source and undo/save/reopen). No need to repeat full suite for unchanged runtime merely for documentation. If required checks fail, stop and record.

Stage A cannot be marked complete: actual remaining semantic path review is not quantified by scanner counts; remaining native implementation, automation/Worker/config/lockfile/test contract, indirect consumers and complete owner/eligibility proof still open. The next bounded work is the B1/B2 contract and complete affected consumer closure, alongside the baseline native/build gate. D06 already approved by ADR-080, but runtime freeze remains until audit entry requirements met; do not start unrelated corrections or claim acceptance. For remaining coverage, use concrete per-path reviewed/excluded/open dispositions with exact evidence, not additional broad keyword scans labelled complete. No new runtime changes, no spec amendments, no tests rerun, no promotion or release.


## Baseline production build evidence (2026-11-29)

Owner supplied terminal transcript on `testing/architecture-phase-11-indexing`: fast-forward to `eda23b0809df83ca68ae5d99c8dd2451bcf510c4`, `npm run build --workspace=apps/app` completed (`tsc && vite build`, Vite 6.4.5, 1,435 modules transformed, Vite build 5.38s). Chained `git rev-parse HEAD` reports the exact SHA above, and `git status --short` produced no entries. Build gate passed; no new automated regression execution, packaged/native build or native task retest is claimed.

Retain both nonfatal warnings for the existing performance/dependency batch E: (1) plugin-dialog dynamically imported by AppShell.tsx and statically imported by ImagePicker.Upload.tsx, pickSpaceFolder.ts and uploadAssets.ts, so dynamic import does not split that module; (2) chunks exceed 500 kB after minification, including index-CMYDAfhO.js at 3,444.21 kB (930.26 kB gzip). These are build observations, not measured startup bottlenecks. Profile actual startup before changing chunk boundaries; do not silence warnings as a substitute for work reduction. No runtime changes.

Outstanding baseline gate: owner native task verification on this runtime, including shifted unsaved task source, sidebar and Tasks collection action, undo, save/reopen. All I01–I08 and remaining semantic/consumer audit entry conditions remain open. No repeat of full suite required solely for this documentation update.


## D06 — bounded implementation preparation (2026-11-29)

Read exact baseline `e3b24e59252daa3d8307e265a1765ed224d6211a`: ADR-080, spec §9 existing accepted subscribe signature, DocumentRegistry and EffectivePageState in full, PageOperations open/acquireDraft/close/delete and registry call-site inventory, Application construction/teardown, existing DocumentRegistry.test and EffectivePageState.test fixture and case inventory. Build already accepted; native task retest and remaining semantic/consumer coverage entry requirements still open. No runtime implementation authorised by this checkpoint.

D06 contract and intended scope: add accepted DocumentRegistry.subscribe(listener: () => void): () => void; notify after real membership changes, once for clear, no notification for repeated open/missing close/empty clear. Keep existing terminal session disposal and old-session guards. Inject the existing registry into EffectivePageState through Application, reconcile subscriptions by actual session object identity, remove Workspace-as-session-proxy, retain Workspace's genuine view/draft/retarget/promotion notifications and existing getTasks/getChildPages/draftIdsForTag eligibility/order. No change to parser, saved indexes, write queues, task mutation, durable paths, title/description merge, or UI/CM6 behaviour. No new service or async notification scheduler.

Observer boundary details requiring tests before implementation:
- PageOperations.ts:611–619 opens persisted session, then initializes diskFingerprint, then opens workspace view. Registry membership notification is not proof of completed facade navigation or initialized persistence base. Specify which consumers may observe registry notification; do not expose partially initialized persistence state to a consumer that acts on it. If public open contract must change beyond ADR-080, escalate before editing.
- PageOperations.ts:818–827 installs draft descriptor before session open and view membership; 796–814 retargets/reuses same session. Registry-only observation cannot replace Workspace observation.
- DocumentRegistry.close/clear currently calls markDisposed before removal; DocumentSession notifies synchronously. Preserve existing disposal-before-removal semantics (existing tests explicitly name it); the new projection subscriber must not republish a disposed-session lifecycle event before membership settles. Distinguish direct session lifecycle listeners from registry membership observers, and test consistency at both. Do not silence unrelated session changes.
- PageOperations.ts:1078–1090 closes view, then registry, then clears draft/metadata state and timers; delete:3645–3668 closes registry before queued disk delete and view closure. Verify no phantom draft/duplicate occurrence/stale disposed session at each observed transition. Do not reorder operations without demonstrating existing close/delete/save contracts preserved. Application.ts:2310/2318 disposes projection before clearing registry.
- EffectivePageState.test.ts:65–95 creates actual registry but helper FolderOperations uses a separate fixture registry. Return/inject actual shared owner in integration fixtures where needed; preserve all existing assertions and isolate unrelated fixture changes.

Proposed regression matrix: registry repeated/open/close/clear/no-op and unsubscribe counts with snapshots inside callback; close/reopen same id (old object no longer observed); independent registry open/commit/close for durable page without workspace membership; preexisting session at projection construction; existing Workspace eligibility for tasks/drafts unchanged; retarget/promotion/discard/delete/failed save and folder subtree close; no stale projection on disposed notification; teardown and second Space isolation; live task scan cache unchanged. Existing tests already cover draft lifecycle, promotion dedup, live edits, favorites, tag membership, repeated open/close, concurrent subscriptions, disposal and live task scans. Extend rather than replace them.

Initial affected test families identified in tracked tree: DocumentRegistry, DocumentSession, EffectivePageState, PageOperations draftLifecycle/reusableDrafts/navigation/timers/flushAll/atomicSave/archiveRestore, FolderOperations, Application lifecycle/workspaceSession/recovery/permanentDelete/quiesce/missingRoot, VaultSyncService and useDocumentSession; complete constructor and transitive consumer inventory including collection/sidebar fixtures still required before implementation. Focused dependent suites plus production build and full app regression at coherent high-risk batch acceptance, applicable native Space/task/folder/reference/save checks. No full test repetition for this documentation-only checkpoint. Main/release unchanged; all I01–I08 still open.


## Baseline native acceptance (2026-11-29)

Owner confirmed the requested manual test passed following the production build at eda23b0809df83ca68ae5d99c8dd2451bcf510c4 and documentation-only D06 preparation at 03f4bd3faedf5fb9fa30d40982074e1dca0ed7be. Accept owner-reported native verification of the original task issue for the requested checklist; no independent native execution or per-step transcript is claimed. Prior reported full regression 18,096/967 and production build remain valid for unchanged runtime 2633a4d2470296c824ab8d18b4c0edc49f9d1705. Baseline runtime verification is no longer a blocker. Stage A semantic coverage and exact D06 constructor/consumer closure remain open; this acceptance does not authorise unrelated runtime changes, main promotion or release. Proceed with bounded remaining coverage and contract work under §7.


## D06 — constructor and consumer closure evidence (2026-11-29)

Source pinned to `86c3cae649df4eb6480675dca5cc007f964f8604`. Reopened owner diagnostic (header independently verified: Node v24.11.0 / TypeScript 5.9.3, revision 292678ccb); cross-checked repository search for literal EffectivePageState construction (20 paths, no reported truncation) and fetched each matching file at the pinned SHA. Search is default-branch indexed, not an exhaustive compiler call graph; exact candidate runtime unchanged from prior audit. Known constructor inventory:

| Path relative to apps/app/src | Constructor disposition |
|---|---|
| core/application/Application.ts:926 | Sole identified production projection constructor; inject existing this.documentRegistry, shared with PageOperations/FolderOperations. |
| app/layouts/page/effectiveDates.consistency.test.ts:35 | Stub PageOperations, new Workspace; supply empty actual registry, no session behaviour needed. |
| core/presentation/buildBreadcrumbs.test.ts:166 | Existing PageOperations fixture registry. |
| features/notes/helpers/getFavoriteItems.test.ts:152 | Existing PageOperations fixture registry. |
| features/notes/sidebar/FolderTree.test.tsx:194 | Existing PageOperations fixture registry. |
| core/application/search/SearchService.test.ts:133 | Existing PageOperations fixture registry. |
| core/application/page/EffectivePageState.test.ts:88 | Existing PageOperations fixture registry; expose it for direct lifecycle regressions. |
| features/notes/sidebar/Sidebar.Notes.test.tsx:205 | Existing PageOperations fixture registry. |
| features/notes/helpers/createTemplateFromPage.test.ts:90 | Existing PageOperations fixture registry. |
| features/notes/sidebar/FolderTree.drag.test.tsx:129 | Existing PageOperations fixture registry. |
| app/layouts/page/topbar/buildTopBarActions.test.tsx:194 | Existing PageOperations fixture registry. |
| features/notes/sidebar/FolderTree.reorder.test.tsx:127 | Existing PageOperations fixture registry. |
| features/notes/sidebar/FolderTree.rowActions.test.tsx:164 | Existing PageOperations fixture registry. |
| features/daily-notes/sidebar/DailyNotesList.test.tsx:240 | Existing PageOperations fixture registry. |
| features/notes/helpers/buildMoveDestinationItems.test.ts:103 | Existing PageOperations fixture registry. |
| core/application/page/PageOperations.draftLifecycle.test.ts:105 | Existing PageOperations fixture registry. |
| features/collection/page/toCollectionPageModel.test.ts:160 | Existing PageOperations fixture registry. |
| core/application/membership/MembershipSelector.test.ts:171 | Existing PageOperations fixture registry. |
| core/application/page/PageOperations.reusableDrafts.test.ts:103 | Existing PageOperations fixture registry. |
| features/notes/sidebar/FolderTree.resourceFileSystemActions.test.tsx:119 | Existing PageOperations fixture registry. |

19 test construction sites, one production. Test-only separate FolderOperations registries in several fixtures are not new production owners; do not change them indiscriminately, but share the actual registry for tests requiring real subtree-close behaviour. DevLab labVault.ts uses a structural read stub, not a constructor. Benchmark constructs a registry, not an EffectivePageState. Existing PageOperations.getSession forwards registry.get; no new facade getter needed. No production UI imports concrete registry to construct its own projection.

Actual runtime lifecycle entrypoint review: PageOperations.open (611), acquireDraft (826), activated eager create (2916), close (1080), delete (3645); FolderOperations.delete (400) closes descendant sessions before queued disk deletion and later closes only views actually deleted (including abandoned-delete policy); Application.close (2318) clears registry after disposing projection. VaultSyncService.convergeOpenSession reads existing registry session; no new ownership on Sync. Registry open/close/clear membership signals must not themselves perform domain persistence or navigation. Direct notification consumers identified in app hook AppLayout and SearchOverlay (the latter uses invalidation counter to restart sliced search); projection reads in MembershipSelector, Notes/FolderTree/DailyNotes/Favorites, Tags, collection, task sidebar/collection and count, resolver/heading/embed/icon/menu and template creation paths. PageHost also separately observes active session via useDocumentSession. Preserve existing public read shapes; don't migrate unrelated semantic consumers under D06. Direct constructor migration must be checked with actual checkout typecheck/grep including tests; the supplied diagnostic excludes test syntax and is not proof of absence of aliased or generated construction.

Concrete contract considerations:
1. Registry subscription is membership-level, not a notification that PageOperations completed navigation or initialized diskFingerprint. Existing two saved-session creation paths initialize fingerprint immediately after open. Registry stays domain-free; new observer is read-only. Any needed initialization API change beyond ADR-080 needs an explicit amendment. Test no save is initiated by membership notification.
2. During markDisposed, direct session subscribers are synchronous and registry still contains old session. EffectivePageState must not publish its session disposal notification as though membership already changed; handle terminal state via registry removal notification, retain existing other session subscribers and terminal guards. Clear should cause one registry membership event. No event bus or asynchronous delay.
3. Newly visible registry-close event occurs before PageOperations.clearDraft and (delete) before Workspace.closePage. Characterize draft-only getPage as well as membership lists at observer time: closed draft descriptor must not become a phantom empty note merely because session disappears. Preserve actual descriptor ownership, eligibility and durable promotion; do not indiscriminately filter saved pages when their session closes. Existing task ordering and Inbox/template/archive eligibility remain unchanged. Folder abandoned delete and retained tabs need explicit regression, not a reordered disk write.
4. Keep broad B1 merge amendment separate: ADR-020 §3's original table says body-derived tags/tasks/links/embeds durable-only and persisted title/description lack committed channel. PageOperations.getLiveTitle (1180), commitTitle (1821), commitDescription (1972) and SearchService.candidateFor (367–370)/toResult (442) establish that this rationale needs amendment. Proposed contract: durable id/path/archive/favorite/other durable-only metadata; draft descriptor for pre-promotion identity/membership; committed body from current live session, committed fields from existing field channels where applicable; derived semantic facts from exact source identity; durable or combined reads for safety/eligibility. Need determine description channel read/notification, title-vs-path semantics, tag/task/ref eligibility and exact API before ADR acceptance. No product-semantic changes in D06.

Known literal constructor inventory is now source-reviewed; complete compiler/test consumer closure, lifecycle transition tests, broader B1/B2/C contract freeze and repository-wide semantic coverage still not established. The previous Stage A runtime freeze remains in force; do not silently reinterpret owner approval of D06 as approval to bypass it. A practical alternative for owner decision is to allow D06 as a separately gated, already-approved bounded implementation while the wider audit remains explicitly open; this would change the audit sequencing, not the architecture/regression rules. No runtime changes or tests run in this pass. Baseline build and native task retest remain accepted; no repeat needed for docs.


## D06 — isolated implementation candidate (2026-11-29)

Owner's subsequent “proceed” accepted the proposed separate D06 sequencing, not closure of Stage A. Base `226e510251e4ff7ea5e46ef3e7648a9aa6a79fc4` (verified unchanged runtime 2633a4d24; 18,096 tests, build and owner native task retest). Phase 11 debt D06, part of B2: existing ADR-080/spec §9 DocumentRegistry.subscribe(listener: () => void): () => void and getAll(): readonly DocumentSession[]; DocumentSession.subscribe/read identity and revision; Workspace.subscribe and view membership; Vault.subscribe and immutable durable reads; PageOperations.getDraft; Application composition; UI consumers retain same projection API. Rules 1–3, 5–9, 11–14 apply: sole facade/write path, downward internal dependency, disposable read projection, one composition root. Platform, Ingest grammar, Gate, Sync, SaveCoordinator, PageOperations/FolderOperations and Workspace implementations, CM6 and product eligibility/order untouched. No new service or frozen API beyond accepted ADR-080.

Candidate replaces Workspace-based session discovery with direct registry membership observation. Registry emits after actual insertion/removal or completed clear; no-op operations silent; terminal session disposal still precedes removal. EffectivePageState subscribes by object identity, releases subscription on removal, ignores terminal disposal callback until registry membership notification, reads only non-disposed sessions, requires live session for draft-only projection (including tag membership) so lingering descriptor cannot produce a phantom empty draft. Workspace remains observed for navigation, draft retarget/membership and task eligibility; no change to task iteration order or durable-only Inbox/template/archive rules. No new scheduling or save invocation. Application injects existing registry; all 19 identified test constructor paths adapted to actual fixture registry (durable-only date test uses empty registry); no existing assertions removed. Six new regressions cover registry snapshots/no-op/disposal ordering, independent observation without expanding task eligibility, same-id reopen/old session, closed draft consistency, pre-existing session and disposal, and actual Application wiring. Existing wider lifecycle and feature suites remain mandatory.

Candidate verification unavailable to remote editor: source diff review only; local typecheck/build, full app regression and applicable native Space/task/folder/reference/save checks required before acceptance. Run git pull --ff-only on testing/architecture-phase-11-indexing, npm run build --workspace=apps/app, npm run test:run, git rev-parse HEAD and git status --short. D06 is high-risk shared read/lifecycle work so one complete regression run is warranted at this batch gate. Do not claim performance improvement until relevant measurements; no release or main promotion, no unrelated runtime changes. Wider B1/B2/C contract/semantic audit remains open. R05/D06 implemented as candidate only, not accepted; R06/R10/R14/R36/R39/R49 are not closed by it.


## D06 — automated regression evidence (2026-11-29)

Owner's supplied terminal excerpt: 18,102/18,102 tests, 967/967 files passed, 208.08s, exact HEAD `81151a60a3d6b726fe13504897f08ef0d5cd006a`. Six additional tests relative to the verified 18,096 baseline, including DocumentRegistry (10), EffectivePageState (28), Application (20) suites. No failed tests or unhandled-error summary shown; stderr excerpts are associated with named failure-path tests. No status entries appear after SHA. The excerpt starts partway through the test output; the previous requested chained command places build before tests and HEAD/status after them, but actual build stdout and command invocation are not included in this excerpt. Record production build as inferred if the requested command was used, not independently evidenced. Obtain native Space/task/folder/reference/save checks on this runtime; confirm the build/command if necessary. D06 remains pending final acceptance and benchmark evidence; no unrelated runtime work, main promotion or release. Wider Stage A remains open.


## Consolidated release execution — owner approved five milestones (2026-11-29)

Owner accepted the proposed five-milestone sequencing, not a reduction in original Phase 11–14 or I01–I08 closure requirements. Stop creating a separate progress commit for each small investigation; record material contract decisions and coherent verification boundaries. One consolidated release, no new feature/UI work. Prior findings are classified risks/positive safeguards, not 59 confirmed defects.

| Milestone | Existing scope retained | Exit gate |
|---|---|---|
| M1 State architecture | D06 acceptance, A-close affected coverage, B1/B2: canonical reads/fields, semantic source identity, registry/session/store observation, task/tag/search/reference and action/reveal consumers | Accepted contracts, complete consumer migration, targeted then full shared-contract regression, native state/lifecycle and relevant benchmarks |
| M2 Persistence architecture | C1/C2: Gate/Sync/shared mechanics, field/body intents, structural operations, queues, watchers, durability/recovery | Explicit conflict/admission/ordering decisions, tested interleavings and native persistence/recovery, full regression |
| M3 Editor/platform architecture | D: shared grammar and native command authority, editor/table/clipboard/selection/focus/IME; coordinate shared recognition with M1 | Existing grammar/history parity, actual native checks and packaged variant evidence where applicable |
| M4 Enforcement/performance | E except final release: dependencies, coverage gaps, redundancy, source audit tooling and measured startup/core performance; Phase 11 remaining benchmark trade-off/Phase 12–13 | Resolved or explicitly approved deferrals for each finding, enforceable checks with justified exceptions, measured workload trade-offs, remaining semantic coverage closure |
| M5 Release readiness | Phase 14: full integration, main promotion, exact release revision, signed/notarised direct DMG, Sparkle update/package/feed verification and publish | Build/full regression/native acceptance of exact release tree, explicit owner main/version/publication approval; no premature external publication |

D06 automated gate passed at 81151a60; native acceptance and confirmation of preceding build still outstanding, so unrelated runtime work remains blocked. Source-based preparation of M1 only: proposed ADR-081 (coherent committed page reads and actionable source provenance) documents title/description channels, same-revision semantic facts, durable identity/safety, consumer-specific eligibility and observation. Requires owner contract approval and subsequent exact consumer/API/grammar decisions before edits; no frozen spec amended. All I01–I08 remain open. No new runtime or test changes in this checkpoint.


## M1 — owner acceptance and concrete contract review (2026-11-29)

Owner confirmed D06 build/native tests passed and approved ADR-081 direction. Regression at 81151a60 18,102/967 in 208.08s (owner transcript), no independently captured build/native output; D06 accepted within its scoped lifecycle responsibility. Main unchanged. Read pinned actual FieldEditState/PageOperations title and description channels, SearchService candidate/recent/toResult, SearchOverlay sliced subscription, EffectivePageState, Page/DocumentRevision/GraphEdge, shared display label, Tasks locateLine, PendingEditorReveal, References grouping/due tasks, Tags sidebar and tag collection contexts. Added R60: positional raw-text validation can match a different identical occurrence after an edit; grammar-blind unique line fallback also needs characterization. Risk from actual source, not reproduced failure. Record as M1/B3 provenance (shared with R17/R18), not a spot fix. Exact API proposal and single product eligibility decision set added to ADR-081 for owner approval before frozen API edits; direction already accepted. Remaining actual constructor/consumer and implementation test coverage must be closed within M1. No runtime changes, no tests rerun for docs, no release.


## M1a — committed field and observer implementation candidate (2026-11-29)

Owner approved the combined ADR-081 exact API/product eligibility decisions (“proceed”). Base `a102185b3ffdb61b0f26fcaed154671517c189a8`, accepted D06 runtime 81151a60, 18,102/967, build and native owner-confirmed. M1 post-migration architecture correction; scope §6 PageOperations, §9 existing DocumentEditing/FieldEditState and registry, §10 Workspace observation, §11 Composition Root, §12 UI/Features, read-only Vault §3; Rule 1–3/5–9/11–14. Spec §6 amended before code to include accepted committed field getters/subscription and projection snapshot. Existing single draft identity, sole live body owner, Gate-only persistence, canonical path, ordering, read-only/disposable projections and existing recovery/save-failure signals retained. No changes to timers, mutation routing, writes, field conflict/rebase, parser, root CM6 or native implementation. No parallel store.

Internal step candidate: PageOperations owns subscribeCommittedFields and dirty description getter (null clear vs undefined no override), notifies on commit/cancel/save transition/field teardown, retires persisted title Workspace.refresh proxy (draft refresh retained). EffectivePageState reads committed display fields and observes owner directly; getSnapshot numeric invalidation before notify, stable subscription functions, unsubscribe on disposal. SearchService constructor wiring and title/recent display use existing projection rather than independent live title overlay; SearchOverlay and useEffectivePageState subscribe synchronously with React useSyncExternalStore, stale job publication and stale click guard use current projection version. Existing search service deleted-result filtering retained; complete job-level candidate/hit revision and action range provenance remains M1b. Exact search display and source eligibility must be tested, not assumed by source review. Search now reads effective page for title (possible large-Space cost; measure M1/M4). Direct label readers in references, tag/task context and suggestion surfaces requiring semantic models remain M1b; no full M1 acceptance claimed. Durable resolution and destructive safety unchanged.

Tests: migrated three existing persisted-title observation assertions to accepted field-owner contract (same notification/no-op/cancel assertions, plus integrated negative Workspace notification test); existing date-only fixture and Search constructor/overlay doubles adapted. New integrated tests for current name/description, clear/cancel/no-op snapshot/durable path, save/close/disposal, and stale sliced Search publication. Existing tests retained; no full suite yet. Internal candidate required checks: production build/typecheck and complete affected/dependent suites (PageOperations, EffectivePageState, Application, SearchService/Overlay, app layouts, Notes/DailyNotes/Tags/Tasks/Collections and page presentation/resolvers). Local execution unavailable remotely; owner runs targeted gate; expand to full if unexpected reach or failures. Full app regression and applicable native/performance at combined M1 acceptance, before unrelated runtime work/promotion. Remaining M1b source/grammar/membership/action contracts still open. Wider audit not closed.


M1a diff review caught a related membership boundary: MembershipSelector.isVisiblePage previously used the supplied name, which now may be a committed display value. Use the durable page by id for filename visibility and managed Inbox exclusion, fallback to draft name only when no durable page exists. This preserves the approved persisted identity/visibility rule, including Search. Added regression for pending dot-prefixed name vs durable visible name and vice versa; four new regression cases in total. The test command must include membership and its consumers.


## M1a — archive transition regression gate (2026-11-29)

Owner's pasted terminal excerpt reports 8,253/8,254 tests, 436/437 files, 93.55s; all four added tests passed. The only failing assertion is PageHost.editorSync.test.tsx:383, expecting readOnly=false after archive() plus 50 microtasks, received true. The excerpt contains neither initial build stdout nor final HEAD/status (the && chain stops on failure); the intended candidate is 3bf9e290, confirmed remote branch, not independently proven local HEAD. Do not accept M1a or proceed to M1b while this gate is red.

Source review at 3bf9e290: editor decisions “Refusing an edit before it is applied” (around lines 1127–1137) require live dispatch guard even before React readOnly reconfiguration, no document/session/selection/history change, no rollback. PageHost.tsx:3565–3582 supplies live archived predicate; createEditorView.ts:472–482 refuses document-changing non-external transactions before editorView.update; these production paths unchanged by M1a. Gate.runArchive (around 1030–1098) replaces rebuilt archived Page via Vault.replacePage; Vault.ts:835–861 installs current state/projections then synchronously notifies (746–776). New useSyncExternalStore projection adapter explains earlier readOnly, but source reasoning is not test execution. The test's timing precondition, not its safety contract, is invalidated by ADR-081.

Test-only correction retains the original mandatory readOnly=false assertion, moves both original dispatches into the synchronous Vault archive notification while the real AppLayout/PageHost/MarkdownEditor view is still editable, asserts callback actually executed once, adds immediate content, session revision, selection and history invariants, and tests a further refused dispatch in settled read-only state. Retains no errors, unchanged document/session, no undo entry, final readOnly=true; verifies same view identity and cleans up subscription/spy/environment. No production changes and no weakened assertions. Local focused rerun including complete PageHost.editorSync and createEditorView.refusedEdit required. If failure persists investigate the actual boundary instead of loosening preconditions. Cross-subsystem full suite remains mandatory at coherent M1 acceptance per §7; no further runtime work until internal gate passes.


## M1a focused regression passed / M1b read foundation (2026-11-29)

Owner transcript 19/19 across 2, 6.50s, exact bf537da0 and clean status; all original safety assertions pass at actual Vault boundary. Sole previous affected-suite failure cleared; no new runtime or full-suite acceptance. Build stdout omitted from earlier evidence. Proceed within accepted M1 root-cause batch: Application read reconciliation, Vault Ingest existing analyzer, DocumentEditing immutable revisions, Workspace eligibility and Search/Tasks consumers. Approved spec §6 ADR-081 amended with exact BodySnapshot/getBodyAnalysis/MarkdownAnalyzer.scan contracts. Rules 2–3/7–8/13–14: read-only, disposable, no parser duplication, no mutation or navigation change. Current task selection and search semantic reads migrate together to snapshot; remaining tag/reference/reveal and stale action paths explicitly pending, with grammar/persistence/native work deferred to their assigned milestones. Full suite required before M1 acceptance.


## M1b — immutable body snapshot / semantic read candidate (2026-11-29)

Internal implementation on accepted ADR-081, base bf537da0 (19/19 focused; previous affected suite sole failure cleared). Changed four production modules: existing MarkdownAnalyzer gains a typed per-kind scan path used by full ingest and lazy reads; EffectivePageState owns getBodySnapshot/getBodyAnalysis, caches lazily mapped semantic facts per immutable source, reuses compatible durable arrays, and routes ordinary page body and existing task iteration through the same source selection. No synthetic Page or new parser. Managed Inbox is still excluded from ordinary page lists; body snapshots can represent it, with live task contribution only within existing Workspace eligibility. No changes to TaskOperations.locateLine, task occurrence shape or persistence in this internal read step.

SearchService builds heading/tag/body facts from the same selected snapshot; durable aliases/frontmatter retained, draft descriptor tags merged with current inline tags. RankingJob retains candidate for each confirmed hit without altering ScanHit's value shape; mapping rejects obsolete source object, durable page identity, display name/type/folder or tag set and deleted/replaced file candidates. Existing UI projection-version guard remains. Do not claim complete search activation provenance: already published rows and pending editor reveals require M1b action work. Source review only, no measured throughput result. Conservative rejection of changed source at result mapping is the approved stale-action policy; unchanged durable ranking, visibility and deleted-result filtering remain tested. Other grammar differences, tag catalog/count/contexts, live graph/reference grouping, task actions, and raw display consumers remain M1b/M3 as assigned. No claim full audit closure.

Five new regressions (2 EffectivePageState: historical identity/lazy per-kind cache and durable reuse/same-id reopen; 3 SearchService: saved current headings/tags, draft inline facts, stale ranked hit). No existing assertion weakened or removed. Internal gate requires production build/typecheck, complete Vault Ingest, Application and affected app/feature/presentation suites, plus existing editor synchronization/refused-edit checks; full suite and native gate at combined M1 acceptance. Candidate UNVERIFIED locally, isolated branch only. No main integration or release.


## M1b — shared semantic read internal gate passed (2026-11-29)

Owner supplied terminal excerpt reports exact HEAD `0cfb740896a37b03e3e1e9c5d6a2a587f69d7a75`, no status entries after SHA, 9,166/9,166 tests, 481/481 files, 100.61s. EffectivePageState 32, SearchService 59, RankingJob 32, editorSync 10 and refusedEdit 9 tests passed; all five new tests passed. Build precedes tests in the requested && chain, but initial command/build stdout omitted in supplied excerpt; record conditional build success rather than independent observation. No failed or unhandled-error summary shown. Passing suites contain stderr (including mocked missing archive file, saveToVaultFeedback undefined-length, overlap act warnings, network/clipboard failures); not evidence of failed tests or independently proven harmless in production. Preserve diagnostic evidence; classify fixture/real error before final release, do not suppress or count as failed assertions. This clears the internal semantic read gate, not M1 acceptance; full build/regression/native/performance still required.

Next M1b consumer batch — actual source review at 0cfb7408, not a new architecture direction: TagIndex uses first spelling, normalised unique page membership (inline then frontmatter), activePages excludes effective archive. EffectivePageState.getPagesByTag currently adds descriptor-tagged drafts only; Sidebar.Tags reads vault.tags and renderTags.getTagChildren reads durable Page.analysis/source independently; toCollectionPageModel repeats grouping; PageHost.openNoteFromCollection recomputes durable ranges. getTagLineContexts and getTagOccurrenceRanges share domain shapes but not a source identity. Tag suggestion/resolution and collection labels read durable catalogue (archived editor requires existing tag); NavigationRouter.openTag is filtered view navigation, not creation. Known literal consumer paths and test doubles inspected (including devLab, Sidebar.Tags/renameFlicker, renderTags fixtures); search results are default-branch indexed, not exhaustive compiler reach. Preserve durable spelling/icon/favorite/declaration and no write-on-read; use durable index plus per-open-source contribution differences, no full-vault scan per tag; one shared child/context model with exact source snapshot, distinct frontmatter and inline reasons, unique note counts, order unchanged for unaffected saved pages. Keep actual read-only reveal validation in same batch before acceptance.

R61 — live tag action safety prerequisite found in TagOperations: affectedPages enumerates only vault.pages (including saved pages' current unsaved body), not unpersisted draft; rewriteNotes requires disk match and writes through existing facade. findCollision and new-tag checks read durable catalogue; explicit countUnusedTags/deleteUnusedTags use durable usage with optional reference guard, while Application automatic cleanup supplies open/archived reference guard. Exposing transient tags and draft memberships with unchanged action handlers could therefore show a tag as present while a rename/delete/collision/cleanup action misses current-only use. Source-confirmed gap, no reproduced runtime failure; do not introduce a display-only patch, do not broaden mutation authority or force draft promotion. Next batch must preserve both durable and live safety policy, handle draft participation via existing PageOperations ownership or explicitly prevent unsupported action until a safe contract is implemented, and preserve definitions until complete. Audit remaining action/cleanup/create/rename entrypoints and existing draft metadata APIs together. M1b current tag/reference/provenance batch remains pending; main/release held.


## M1b — tag action safety candidate (2026-11-29)

Owner confirmed continuation after verified semantic-read baseline 0cfb7408 (9,166/481, 100.61s). R61 safety prerequisite within M1b, not the final live catalogue implementation. Reviewed ADR-081, spec §6/9/11, PageOperations draft promotion/mutateBody/updateMetadata contracts, TagIndex and TagOperations source, Application automatic cleanup, TagMetadataStore queue, sidebar/collection rename/delete feedback and all four identified TagOperations construction files. Indexed repository search is not compiler proof. EffectivePageState.getOpenTagUses supplies current recognized inline and applicable metadata spellings for live registry sessions, including draft descriptor tags. Application injects the existing projection and retires its duplicate open-tag extractor. TagOperations combines durable and current facts for collision validation, explicit/automatic unused cleanup and saved-note batch discovery; durable/archive safety retained. Existing mutation routes, storage, grammar, timers, editor, Workspace and Gate/Sync unchanged. No new content write path.

Conservative decision: a matching unpersisted draft blocks tag rewriting before saved-note edits; recheck after awaited saved rewrites, return incomplete with reason unpersisted-draft and empty path (no file), preserve definitions and explain save/discard then retry. No draft metadata mutation or forced promotion through updateMetadata. Both rename surfaces handle incomplete outcomes; collection stays on old identity, sidebar uses shared feedback. Six new regressions cover live/durable collision, explicit cleanup and discard, draft rename refusal/retry, delete/remove/restyle refusal, incomplete rename navigation and feedback; existing assertions retained and fixture success values made explicit. Existing automatic cleanup tests exercise real Application wiring. Source review only. The post-rewrite recheck does not establish atomic admission across TagMetadataStore's later queued read/write or concurrent edits/promotion; those remain M2. Review final draft restriction before M1 acceptance; live catalogue, membership/count/context/reveal and references still pending. No display-only catalogue shipped here.

Required internal gate: production build, core/application, core/presentation, vault/ingest and tag-index/metadata/persistence/sync suites, app and affected notes/daily-notes/tags/collection/tasks/search, prior editor refusal regression; expand if dependency uncertainty. Full regression/native at M1 acceptance. Candidate UNVERIFIED on isolated branch. Main/release unchanged.


## M1b — tag action safety internal gate passed (2026-11-29)

Owner terminal excerpt confirms exact HEAD 3b7c25f9da9eb80fd1600a982bf00a4d355f5bbc, 10,633/10,633 tests, 585/585 files, 104.39s, no status entries after SHA. TagOperations.batch 72, TagOperations 35, automatic cleanup 19, collection rename 18, shared feedback 3, editorSync 10 and refusedEdit 9 all passed. All six new regressions green. Build stdout and initial command omitted; if requested && chain was used, build succeeded before tests; independently visible build evidence remains pending final M1 gate. Stderr includes the already recorded saveToVaultFeedback undefined-length error, overlapping act warnings, deliberate refusal/error fixtures and new rename failure reporting (disk full fixture); no failing or unhandled-error summary shown. Do not hide these diagnostics or infer production failures from passing negative-path fixtures. This is internal acceptance of the tested safety changes only, not acceptance of the draft restriction as final product behaviour, concurrent batch admission, or M1.

Next coherent consumer migration, source review pinned to 3b7c25f9da9eb80fd1600a982bf00a4d355f5bbc: TagIndex.ts contributionOf deduplicates normalized keys per page, inline first then frontmatter; tags() returns used union declared with durable first spelling and configured metadata. EffectivePageState.getOpenTagUses is conservative safety evidence and omits empty contributions, so it cannot itself be used as a replacement overlay: removing the last inline tag requires an explicit empty current contribution. Preserve the distinction between safety union (including archived/open non-view sources) and current presentation eligibility. Derive catalogue/count/membership from durable index and per-eligible-session deltas, not a second persistent index or repeated whole-vault scan. Share context model between renderTags and toCollectionPageModel; both currently read durable Page.analysis/source separately from EffectivePageState, and both independently group inline-first/frontmatter rows. Use current source snapshot plus existing mapped occurrence facts; preserve separate note-level membership, per-line grouping, same-line dedup and duplicate identical-line identity. Keep declared zero-count tags and existing saved-order/casing/configuration; explicitly verify draft count semantics versus existing hasDraftForTag expansion behaviour, Inbox/archive and template rules. Review existing test fixtures and getTagOccurrenceRanges/getTagLineContexts contracts rather than fabricating Page. PageHost openNoteFromCollection presently derives saved offsets; PendingEditorReveal only carries id/ranges. Migrate click and delayed reveal provenance with the tag contexts, refuse ambiguous/stale ranges rather than risk the wrong line. Review tagSuggestions/resolveTag and all call sites (including archived requireExisting) with the same catalogue contract. No runtime changes in this evidence checkpoint. Full regression/native gate still required at M1 acceptance; no promotion/release.


## M1b — live tag catalogue, contexts and source-safe reveals candidate (2026-11-29)

Base c941b51d1b13ef9915c530a0add3ef59b82d82a4; verified tag action safety runtime 3b7c25f9 (10,633/585, 104.39s, owner transcript). ADR-081 approved live presentation; spec §6 names new read contracts. Reviewed actual TagIndex/TagBuilder/Vault, EffectivePageState, sidebar and collection projection, tag suggestion/resolution, PageHost pending reveal and MarkdownEditor actual effect, NavigationRouter restoration, existing fixtures and implementation/editor boundary rules. The existing normalized page contribution algorithm is now shared by durable TagIndex and the live delta projection. No new persistent index, parser, state authority, mutation route, or storage. EffectivePageState lazily memoises the catalogue and changed membership deltas per existing notification version, including empty replacements, and derives membership from the existing durable index plus eligible registry/draft changes. It keeps retained saved id ordering, persisted tag spelling/metadata and declared zero-count tags. Unique note count includes eligible visible drafts (previously drafts expanded under zero-count tags); managed Task Inbox excluded from display, archive isolation preserved, template tag eligibility unchanged. Safety reads deliberately remain conservative durable/current union. NavigationRouter's durable-only fresh session restoration is unchanged.

One getTagChildren model now supplies sidebar and collection membership reason, exact source and grouped line contexts; previous duplicated saved-Page read/grouping paths retired. getTagOccurrenceRanges shares occurrence filtering with grouping. Production resolver composition in Notes, Daily Notes, Tasks, Tags and PageHost and PageHost suggestions/property icon/collection label now use current catalogue; devLab and durable fixtures still use structural catalogue interface. Existing collection whole-tag click semantics recompute from current source; individual sidebar contexts carry captured source. Draft line clicks follow existing PageOperations.open and shared semantic reveal. PendingEditorReveal carries optional BodySnapshot during migration; PageHost injects a validator using EffectivePageState.isBodySnapshotCurrent and root text, MarkdownEditor consumes invalid requests without applying ranges. Exact live source identity required; unchanged durable-to-open transition allowed. Editor remains independent of application/Vault and no transaction/history/selection owner changes. Non-tag legacy pending reveal producers (tasks, references, heading) are intentionally still unversioned and must migrate in remaining M1b, not claimed safe by this step. Existing tag action draft refusal and concurrent admission limitations remain explicit.

Six new regression cases: four core (saved/live replacement and independent metadata, visible drafts and promotion/discard, declared zero-count and no whole-vault scan, exact source/reopened session guard), one real collection source integration, one MarkdownEditor refused/valid reveal test. Existing renderer fixtures adapt to projection child shape and range assertions additionally check source; no previous assertion removed. Indexed repository search used to identify call sites; not proof of compiler/test closure. Source-reviewed diff only; no local execution. Because the shared editor reveal contract and multiple presentation consumers changed, require production build and full application regression now under §7 (uncertain transitive reach), plus native tag context/reveal/selection/navigation and broader final M1 checks. No performance claim; per-notification catalogue iteration/sort and open contribution cost must be measured at M4. Candidate UNVERIFIED on isolated branch only. Main unchanged.

## Execution and acceptance

First complete inventory review and root-cause classification. Group all consumers by shared authority, derive facts from a coherent source revision using existing parser/owners, propose precise ADR amendments where needed, then migrate complete responsibility. Follow §7 risk-based cadence; full suite at high-risk batches/promotion/release. For every finding record code evidence, affected callers, tests, exception/decision, disposition and verified closure. Do not mark an invariant closed on a successful test count alone. Preserve Markdown authority, Gate/atomic/recovery, editor history, accepted product behaviour and existing tests. No intermediate releases.

## Source/config/style/script inventory (unreviewed by default)

Filter: tracked files with ts/tsx/rs/mjs/cjs/js/sh/py/json/toml/yaml/yml/css/html extensions; exclude .test., .spec., fixtures, __tests__, node_modules, package-lock.json and Cargo.lock. Generated files and tooling/test harnesses appearing here still need classification. This inventory is not a list of defects.

### .claude (1)

- `.claude/launch.json`

### .cursor (1)

- `.cursor/settings.json`

### (root) (1)

- `package.json`

### apps/app (7)

- `apps/app/index.html`
- `apps/app/package.json`
- `apps/app/recovery-ui.html`
- `apps/app/tsconfig.json`
- `apps/app/tsconfig.node.json`
- `apps/app/vite.config.ts`
- `apps/app/vitest.setup.ts`

### apps/app/.claude (1)

- `apps/app/.claude/launch.json`

### apps/app/devtools (2)

- `apps/app/devtools/index.ts`
- `apps/app/devtools/workspace/reset.ts`

### apps/app/scripts (26)

- `apps/app/scripts/add-sparkle-delta.py`
- `apps/app/scripts/benchmark-core.ts`
- `apps/app/scripts/benchmark-search.ts`
- `apps/app/scripts/build-app-store.sh`
- `apps/app/scripts/build-beta.sh`
- `apps/app/scripts/build-share.sh`
- `apps/app/scripts/build-sparkle-integration.sh`
- `apps/app/scripts/check-appstore.sh`
- `apps/app/scripts/check-atomic-default.sh`
- `apps/app/scripts/check-legal-links.sh`
- `apps/app/scripts/check-privacy-manifest.py`
- `apps/app/scripts/check-release.sh`
- `apps/app/scripts/check-version-sync.sh`
- `apps/app/scripts/compare-bundles.py`
- `apps/app/scripts/dev-sandboxed.sh`
- `apps/app/scripts/package-direct-dmg.sh`
- `apps/app/scripts/prepare-sparkle-fallback-test.sh`
- `apps/app/scripts/prepare-sparkle-sdk.sh`
- `apps/app/scripts/probe-sparkle.sh`
- `apps/app/scripts/publish-update.sh`
- `apps/app/scripts/release-channel.sh`
- `apps/app/scripts/release.sh`
- `apps/app/scripts/searchBenchmarkVault.ts`
- `apps/app/scripts/tauri.sh`
- `apps/app/scripts/test-compare-bundles.py`
- `apps/app/scripts/verify-bundle.sh`

### apps/app/src-tauri (79)

- `apps/app/src-tauri/Cargo.toml`
- `apps/app/src-tauri/build.rs`
- `apps/app/src-tauri/capabilities/default.json`
- `apps/app/src-tauri/icons/Clutter.icon/icon.json`
- `apps/app/src-tauri/permissions/autogenerated/align_traffic_lights.toml`
- `apps/app/src-tauri/permissions/autogenerated/allow_vault_asset_scope.toml`
- `apps/app/src-tauri/permissions/autogenerated/atomic_confirm_durability.toml`
- `apps/app/src-tauri/permissions/autogenerated/atomic_inspect_write.toml`
- `apps/app/src-tauri/permissions/autogenerated/atomic_write_file.toml`
- `apps/app/src-tauri/permissions/autogenerated/canonical_space_path.toml`
- `apps/app/src-tauri/permissions/autogenerated/check_rename_parent_access.toml`
- `apps/app/src-tauri/permissions/autogenerated/check_space_filesystem.toml`
- `apps/app/src-tauri/permissions/autogenerated/copy_file_no_clobber.toml`
- `apps/app/src-tauri/permissions/autogenerated/create_directory.toml`
- `apps/app/src-tauri/permissions/autogenerated/create_space_folder.toml`
- `apps/app/src-tauri/permissions/autogenerated/delete_path.toml`
- `apps/app/src-tauri/permissions/autogenerated/documents_access.toml`
- `apps/app/src-tauri/permissions/autogenerated/documents_permission_status.toml`
- `apps/app/src-tauri/permissions/autogenerated/ensure_space_access.toml`
- `apps/app/src-tauri/permissions/autogenerated/export_copy_file.toml`
- `apps/app/src-tauri/permissions/autogenerated/export_pick_destination.toml`
- `apps/app/src-tauri/permissions/autogenerated/export_write_file.toml`
- `apps/app/src-tauri/permissions/autogenerated/forget_space_access.toml`
- `apps/app/src-tauri/permissions/autogenerated/frontend_failed.toml`
- `apps/app/src-tauri/permissions/autogenerated/frontend_ready.toml`
- `apps/app/src-tauri/permissions/autogenerated/get_launch_at_login_status.toml`
- `apps/app/src-tauri/permissions/autogenerated/initialize_space.toml`
- `apps/app/src-tauri/permissions/autogenerated/move_file_no_clobber.toml`
- `apps/app/src-tauri/permissions/autogenerated/open_login_items_settings.toml`
- `apps/app/src-tauri/permissions/autogenerated/parse_cache_read.toml`
- `apps/app/src-tauri/permissions/autogenerated/parse_cache_remove.toml`
- `apps/app/src-tauri/permissions/autogenerated/parse_cache_write.toml`
- `apps/app/src-tauri/permissions/autogenerated/recovery_remove.toml`
- `apps/app/src-tauri/permissions/autogenerated/recovery_write.toml`
- `apps/app/src-tauri/permissions/autogenerated/remember_space_access.toml`
- `apps/app/src-tauri/permissions/autogenerated/rename_space_folder.toml`
- `apps/app/src-tauri/permissions/autogenerated/request_documents_access.toml`
- `apps/app/src-tauri/permissions/autogenerated/request_rename_parent_access.toml`
- `apps/app/src-tauri/permissions/autogenerated/restore_space_access.toml`
- `apps/app/src-tauri/permissions/autogenerated/sandbox_info.toml`
- `apps/app/src-tauri/permissions/autogenerated/set_copy_page_link_enabled.toml`
- `apps/app/src-tauri/permissions/autogenerated/set_dock_badge.toml`
- `apps/app/src-tauri/permissions/autogenerated/set_launch_at_login_enabled.toml`
- `apps/app/src-tauri/permissions/autogenerated/should_use_gmail_for_support_email.toml`
- `apps/app/src-tauri/permissions/autogenerated/show_documents_permission_alert.toml`
- `apps/app/src-tauri/permissions/autogenerated/sparkle_update.toml`
- `apps/app/src-tauri/permissions/autogenerated/start_vault_watcher.toml`
- `apps/app/src-tauri/permissions/autogenerated/stop_vault_watcher.toml`
- `apps/app/src-tauri/permissions/autogenerated/trash_path.toml`
- `apps/app/src-tauri/permissions/autogenerated/write_file_no_clobber.toml`
- `apps/app/src-tauri/src/app_menu.rs`
- `apps/app/src-tauri/src/atomic_commands.rs`
- `apps/app/src-tauri/src/atomic_replace.rs`
- `apps/app/src-tauri/src/direct_profile.rs`
- `apps/app/src-tauri/src/dock_badge.rs`
- `apps/app/src-tauri/src/documents_permission.rs`
- `apps/app/src-tauri/src/export_file.rs`
- `apps/app/src-tauri/src/fs_authorization.rs`
- `apps/app/src-tauri/src/launch_at_login.rs`
- `apps/app/src-tauri/src/lib.rs`
- `apps/app/src-tauri/src/macos_trash.rs`
- `apps/app/src-tauri/src/mailto_handler.rs`
- `apps/app/src-tauri/src/main.rs`
- `apps/app/src-tauri/src/move_no_clobber.rs`
- `apps/app/src-tauri/src/new_file_no_clobber.rs`
- `apps/app/src-tauri/src/parse_cache.rs`
- `apps/app/src-tauri/src/recovery_store.rs`
- `apps/app/src-tauri/src/space_access.rs`
- `apps/app/src-tauri/src/space_folder.rs`
- `apps/app/src-tauri/src/sparkle_update.rs`
- `apps/app/src-tauri/src/startup_notice.rs`
- `apps/app/src-tauri/src/traffic_lights.rs`
- `apps/app/src-tauri/src/vault_asset_scope.rs`
- `apps/app/src-tauri/src/vault_entries.rs`
- `apps/app/src-tauri/src/vault_watcher.rs`
- `apps/app/src-tauri/tauri.conf.json`
- `apps/app/src-tauri/tauri.dev.conf.json`
- `apps/app/src-tauri/tests/command_permissions.rs`
- `apps/app/src-tauri/tests/http_redirects.rs`

### apps/app/src/app (214)

- `apps/app/src/app/ActiveSpaceSettingsDialog.tsx`
- `apps/app/src/app/App.tsx`
- `apps/app/src/app/AppShell.tsx`
- `apps/app/src/app/StartupFrame.css`
- `apps/app/src/app/StartupFrame.tsx`
- `apps/app/src/app/UnsavedCloseDialog.tsx`
- `apps/app/src/app/devLab/DevLab.css`
- `apps/app/src/app/devLab/DevLab.tsx`
- `apps/app/src/app/devLab/labVault.ts`
- `apps/app/src/app/devLab/mountDevLab.tsx`
- `apps/app/src/app/devLab/recoveryUiGallery.tsx`
- `apps/app/src/app/devResizeDiagnostics.ts`
- `apps/app/src/app/frontendReady.ts`
- `apps/app/src/app/hooks/useActivePage.ts`
- `apps/app/src/app/hooks/useArchiveCleanup.ts`
- `apps/app/src/app/hooks/useDailyNotesSidebarState.ts`
- `apps/app/src/app/hooks/useDateDisplayVersion.ts`
- `apps/app/src/app/hooks/useDeletedPageEditorCacheCleanup.ts`
- `apps/app/src/app/hooks/useDocumentSession.ts`
- `apps/app/src/app/hooks/useEffectivePageState.ts`
- `apps/app/src/app/hooks/useLocalDay.ts`
- `apps/app/src/app/hooks/useMaxWidth.ts`
- `apps/app/src/app/hooks/useReferencesDisplayStore.ts`
- `apps/app/src/app/hooks/useSpaceSettingsMigration.ts`
- `apps/app/src/app/hooks/useTagExpansionStore.ts`
- `apps/app/src/app/hooks/useVault.ts`
- `apps/app/src/app/hooks/useWorkspace.ts`
- `apps/app/src/app/layouts/app-layout/AppLayout.css`
- `apps/app/src/app/layouts/app-layout/AppLayout.tsx`
- `apps/app/src/app/layouts/app-layout/CoverNotePicker.tsx`
- `apps/app/src/app/layouts/app-layout/RestoreDestinationPicker.tsx`
- `apps/app/src/app/layouts/app-layout/sidebar-resize-handle/SidebarResizeHandle.css`
- `apps/app/src/app/layouts/app-layout/sidebar-resize-handle/SidebarResizeHandle.tsx`
- `apps/app/src/app/layouts/app-layout/sidebar-toggle/SidebarToggle.css`
- `apps/app/src/app/layouts/app-layout/sidebar-toggle/SidebarToggle.tsx`
- `apps/app/src/app/layouts/app-layout/status/AppStatus.tsx`
- `apps/app/src/app/layouts/app-layout/status/RecoveryDialog.css`
- `apps/app/src/app/layouts/app-layout/status/RecoveryDialog.tsx`
- `apps/app/src/app/layouts/app-layout/status/useRecovery.ts`
- `apps/app/src/app/layouts/app-layout/useLayoutShortcuts.ts`
- `apps/app/src/app/layouts/app-layout/useNativeGoMenu.ts`
- `apps/app/src/app/layouts/app-layout/useSidebarTransition.ts`
- `apps/app/src/app/layouts/app-layout/useSidebarVisibility.ts`
- `apps/app/src/app/layouts/app-layout/useSidebarWidth.ts`
- `apps/app/src/app/layouts/coverImageBytes.ts`
- `apps/app/src/app/layouts/createTemplate/CreateTemplateProvider.tsx`
- `apps/app/src/app/layouts/page/AddPropertyRow.css`
- `apps/app/src/app/layouts/page/AddPropertyRow.tsx`
- `apps/app/src/app/layouts/page/ArchivedBanner.css`
- `apps/app/src/app/layouts/page/ArchivedBanner.tsx`
- `apps/app/src/app/layouts/page/CoverSuppressedContext.ts`
- `apps/app/src/app/layouts/page/CurrentNoteTemplateSuggestions.tsx`
- `apps/app/src/app/layouts/page/ImageFileActionsContext.tsx`
- `apps/app/src/app/layouts/page/Page.css`
- `apps/app/src/app/layouts/page/Page.tsx`
- `apps/app/src/app/layouts/page/PageDivider.css`
- `apps/app/src/app/layouts/page/PageDivider.tsx`
- `apps/app/src/app/layouts/page/PageHost.tsx`
- `apps/app/src/app/layouts/page/PendingEditorReveal.ts`
- `apps/app/src/app/layouts/page/addableProperties.ts`
- `apps/app/src/app/layouts/page/aliasSuggestions.ts`
- `apps/app/src/app/layouts/page/body/ArchiveCollectionBody.tsx`
- `apps/app/src/app/layouts/page/body/AssetsCollectionBody.tsx`
- `apps/app/src/app/layouts/page/body/CollectionBody.css`
- `apps/app/src/app/layouts/page/body/CollectionBody.tsx`
- `apps/app/src/app/layouts/page/body/CollectionHeaderAction.css`
- `apps/app/src/app/layouts/page/body/CollectionHeaderActions.tsx`
- `apps/app/src/app/layouts/page/body/CollectionViewMenu.css`
- `apps/app/src/app/layouts/page/body/CollectionViewMenu.tsx`
- `apps/app/src/app/layouts/page/body/MarkdownBody.tsx`
- `apps/app/src/app/layouts/page/body/Page.Body.css`
- `apps/app/src/app/layouts/page/body/Page.Body.tsx`
- `apps/app/src/app/layouts/page/body/ResourceContextMenu.tsx`
- `apps/app/src/app/layouts/page/body/buildCollectionItemMenu.ts`
- `apps/app/src/app/layouts/page/body/buildSelectionContextMenu.ts`
- `apps/app/src/app/layouts/page/body/collectionCreate.tsx`
- `apps/app/src/app/layouts/page/body/collectionFolders.css`
- `apps/app/src/app/layouts/page/body/collectionFolders.tsx`
- `apps/app/src/app/layouts/page/body/selectionBatchFeedback.ts`
- `apps/app/src/app/layouts/page/body/useCollectionItemContextMenu.tsx`
- `apps/app/src/app/layouts/page/body/useCollectionMoveDrag.tsx`
- `apps/app/src/app/layouts/page/body/useCollectionSelectionMenu.tsx`
- `apps/app/src/app/layouts/page/breadcrumb/Breadcrumb.css`
- `apps/app/src/app/layouts/page/breadcrumb/BreadcrumbItem.tsx`
- `apps/app/src/app/layouts/page/breadcrumb/Breadcrumbs.css`
- `apps/app/src/app/layouts/page/breadcrumb/Breadcrumbs.tsx`
- `apps/app/src/app/layouts/page/buildPageProperties.ts`
- `apps/app/src/app/layouts/page/cover/CoverPickerOverlay.css`
- `apps/app/src/app/layouts/page/cover/CoverPickerOverlay.tsx`
- `apps/app/src/app/layouts/page/cover/Page.Cover.css`
- `apps/app/src/app/layouts/page/cover/Page.Cover.tsx`
- `apps/app/src/app/layouts/page/cover/image-picker/CoverAssetsContext.tsx`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.Asset.css`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.Asset.tsx`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.Link.css`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.Link.tsx`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.Unsplash.css`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.Unsplash.tsx`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.Upload.css`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.Upload.tsx`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.css`
- `apps/app/src/app/layouts/page/cover/image-picker/ImagePicker.tsx`
- `apps/app/src/app/layouts/page/cover/image-picker/unsplashFailureMessage.ts`
- `apps/app/src/app/layouts/page/embedSuggestions.ts`
- `apps/app/src/app/layouts/page/header/AddPropertyMenu.css`
- `apps/app/src/app/layouts/page/header/AddPropertyMenu.tsx`
- `apps/app/src/app/layouts/page/header/Page.Description.css`
- `apps/app/src/app/layouts/page/header/Page.Description.tsx`
- `apps/app/src/app/layouts/page/header/Page.Title.css`
- `apps/app/src/app/layouts/page/header/Page.Title.tsx`
- `apps/app/src/app/layouts/page/header/Page.TitleSection.css`
- `apps/app/src/app/layouts/page/header/Page.TitleSection.tsx`
- `apps/app/src/app/layouts/page/header/PageHeaderControls.css`
- `apps/app/src/app/layouts/page/header/PageHeaderControls.tsx`
- `apps/app/src/app/layouts/page/header/PageHeaderMoreActionsMenu.css`
- `apps/app/src/app/layouts/page/header/PageHeaderMoreActionsMenu.tsx`
- `apps/app/src/app/layouts/page/header/propertiesControl.ts`
- `apps/app/src/app/layouts/page/headerSeparator.ts`
- `apps/app/src/app/layouts/page/headingReveal.ts`
- `apps/app/src/app/layouts/page/headingSuggestions.ts`
- `apps/app/src/app/layouts/page/propertiesSectionState.ts`
- `apps/app/src/app/layouts/page/propertiesTestHarness.tsx`
- `apps/app/src/app/layouts/page/reference/PageReferences.tsx`
- `apps/app/src/app/layouts/page/reference/Reference.css`
- `apps/app/src/app/layouts/page/reference/Reference.tsx`
- `apps/app/src/app/layouts/page/reference/ReferencePreview.tsx`
- `apps/app/src/app/layouts/page/reference/extractReferenceLine.ts`
- `apps/app/src/app/layouts/page/reference/getPageReferences.ts`
- `apps/app/src/app/layouts/page/reference/referencesDisplay.ts`
- `apps/app/src/app/layouts/page/reference/sourceNoteHeadings.ts`
- `apps/app/src/app/layouts/page/referenceV1/ReferenceV1.css`
- `apps/app/src/app/layouts/page/referenceV1/ReferenceV2.tsx`
- `apps/app/src/app/layouts/page/resolveDate.ts`
- `apps/app/src/app/layouts/page/resolveEmbedImage.ts`
- `apps/app/src/app/layouts/page/resolveEmbedPdf.ts`
- `apps/app/src/app/layouts/page/resolveImageResource.ts`
- `apps/app/src/app/layouts/page/resolveImageSrc.ts`
- `apps/app/src/app/layouts/page/resolvePageEmbed.ts`
- `apps/app/src/app/layouts/page/resolvePageIdentityIcon.ts`
- `apps/app/src/app/layouts/page/resolveResourceEmbed.ts`
- `apps/app/src/app/layouts/page/resolveTag.ts`
- `apps/app/src/app/layouts/page/resolveWikiLink.ts`
- `apps/app/src/app/layouts/page/resourceSuggestionBreadcrumb.ts`
- `apps/app/src/app/layouts/page/restoreDestination.ts`
- `apps/app/src/app/layouts/page/suggestionRanking.ts`
- `apps/app/src/app/layouts/page/tagCollectionDelete.ts`
- `apps/app/src/app/layouts/page/tagCollectionRename.ts`
- `apps/app/src/app/layouts/page/tagSuggestions.ts`
- `apps/app/src/app/layouts/page/toResourcePageModel.ts`
- `apps/app/src/app/layouts/page/topbar/Page.TopBar.css`
- `apps/app/src/app/layouts/page/topbar/Page.TopBar.tsx`
- `apps/app/src/app/layouts/page/topbar/ResourceTopBarActions.tsx`
- `apps/app/src/app/layouts/page/topbar/SaveFailureNotice.css`
- `apps/app/src/app/layouts/page/topbar/SaveFailureNotice.tsx`
- `apps/app/src/app/layouts/page/topbar/buildResourceMenuOptions.ts`
- `apps/app/src/app/layouts/page/topbar/buildTopBarActions.tsx`
- `apps/app/src/app/layouts/page/topbar/topBarRegistry.tsx`
- `apps/app/src/app/layouts/page/topbar/useResourceMenuDispatch.tsx`
- `apps/app/src/app/layouts/page/useArchivedResourceDates.ts`
- `apps/app/src/app/layouts/page/useCustomPropertyDrafts.ts`
- `apps/app/src/app/layouts/page/useSaveFailures.ts`
- `apps/app/src/app/layouts/page/wikiLinkSuggestions.ts`
- `apps/app/src/app/layouts/resourceLocationActions.ts`
- `apps/app/src/app/layouts/resourceOverlay.ts`
- `apps/app/src/app/layouts/sidebar/Sidebar.css`
- `apps/app/src/app/layouts/sidebar/Sidebar.tsx`
- `apps/app/src/app/layouts/sidebar/View/Sidebar.View.css`
- `apps/app/src/app/layouts/sidebar/View/Sidebar.View.tsx`
- `apps/app/src/app/layouts/sidebar/controls/Controls.css`
- `apps/app/src/app/layouts/sidebar/controls/Controls.tsx`
- `apps/app/src/app/layouts/sidebar/footer/Footer.css`
- `apps/app/src/app/layouts/sidebar/footer/Footer.tsx`
- `apps/app/src/app/layouts/sidebar/footer/SettingsDialog.tsx`
- `apps/app/src/app/layouts/sidebar/footer/SpaceMenu.tsx`
- `apps/app/src/app/layouts/sidebar/navigation/Navigation.css`
- `apps/app/src/app/layouts/sidebar/navigation/Navigation.tsx`
- `apps/app/src/app/layouts/sidebar/navigation/NavigationItem.ts`
- `apps/app/src/app/layouts/sidebar/section/FavoritesSection.tsx`
- `apps/app/src/app/layouts/sidebar/section/Section.Header.css`
- `apps/app/src/app/layouts/sidebar/section/Section.Header.tsx`
- `apps/app/src/app/layouts/sidebar/section/Section.css`
- `apps/app/src/app/layouts/sidebar/section/Section.tsx`
- `apps/app/src/app/layouts/sidebar/useNativeEditMenu.ts`
- `apps/app/src/app/layouts/sidebar/useNativeFileMenu.ts`
- `apps/app/src/app/layouts/sidebar/useSettingsSources.ts`
- `apps/app/src/app/main.tsx`
- `apps/app/src/app/saveFailureMessages.ts`
- `apps/app/src/app/scheduleAfterFirstPaint.ts`
- `apps/app/src/app/shortcuts/KeyboardShortcutsDialog.tsx`
- `apps/app/src/app/shortcuts/MarkdownShortcutsDialog.tsx`
- `apps/app/src/app/shortcuts/ShortcutEntry.tsx`
- `apps/app/src/app/shortcuts/ShortcutsDialog.css`
- `apps/app/src/app/shortcuts/ShortcutsDialog.tsx`
- `apps/app/src/app/shortcuts/ShortcutsProvider.tsx`
- `apps/app/src/app/shortcuts/markdownShortcuts.ts`
- `apps/app/src/app/shortcuts/shortcutRows.ts`
- `apps/app/src/app/shortcuts/shortcuts.ts`
- `apps/app/src/app/spaces/SpacesContext.tsx`
- `apps/app/src/app/spaces/changeInactiveSpaceAvatar.ts`
- `apps/app/src/app/spaces/forgetRemovedSpaceAccess.ts`
- `apps/app/src/app/spaces/pickSpaceFolder.ts`
- `apps/app/src/app/spaces/readSpaceId.ts`
- `apps/app/src/app/spaces/reconcilePendingRename.ts`
- `apps/app/src/app/spaces/renameActiveSpace.ts`
- `apps/app/src/app/spaces/renameInactiveSpace.ts`
- `apps/app/src/app/spaces/runWelcomeContent.ts`
- `apps/app/src/app/spaces/spaceLifecycleGuard.ts`
- `apps/app/src/app/spaces/spaceRegistry.ts`
- `apps/app/src/app/spaces/useSpaceRegistry.ts`
- `apps/app/src/app/suppressNativeContextMenu.ts`
- `apps/app/src/app/unsavedCloseCopy.ts`
- `apps/app/src/app/useInitialLoadingFrame.ts`
- `apps/app/src/app/useNativeSettingsMenu.ts`
- `apps/app/src/app/windowCloseHandler.ts`

### apps/app/src/components (135)

- `apps/app/src/components/alert/Alert.css`
- `apps/app/src/components/alert/Alert.tsx`
- `apps/app/src/components/button/Button.css`
- `apps/app/src/components/button/Button.tsx`
- `apps/app/src/components/button/RoundIconButton.css`
- `apps/app/src/components/button/RoundIconButton.tsx`
- `apps/app/src/components/caret/Caret.css`
- `apps/app/src/components/caret/Caret.tsx`
- `apps/app/src/components/change-icon-picker/ChangeIconPicker.tsx`
- `apps/app/src/components/change-icon-picker/useChangeIconTrigger.ts`
- `apps/app/src/components/checkbox/Checkbox.css`
- `apps/app/src/components/checkbox/Checkbox.tsx`
- `apps/app/src/components/confirmation/Confirmation.css`
- `apps/app/src/components/confirmation/Confirmation.tsx`
- `apps/app/src/components/confirmation/useConfirmationSurface.ts`
- `apps/app/src/components/count-badge/CountBadge.css`
- `apps/app/src/components/count-badge/CountBadge.tsx`
- `apps/app/src/components/cover-attribution/CoverAttribution.css`
- `apps/app/src/components/cover-attribution/CoverAttribution.tsx`
- `apps/app/src/components/date-label/DateLabel.css`
- `apps/app/src/components/date-label/DateLabel.tsx`
- `apps/app/src/components/date-picker/DatePicker.css`
- `apps/app/src/components/date-picker/DatePicker.tsx`
- `apps/app/src/components/dialog/Dialog.css`
- `apps/app/src/components/dialog/Dialog.tsx`
- `apps/app/src/components/drag-ghost/DragGhost.css`
- `apps/app/src/components/drag-ghost/DragGhost.tsx`
- `apps/app/src/components/drag-ghost/DropFeedback.css`
- `apps/app/src/components/drag-ghost/DropFeedback.tsx`
- `apps/app/src/components/drag-ghost/dragVisuals.ts`
- `apps/app/src/components/editable-text/EditableText.css`
- `apps/app/src/components/editable-text/EditableText.tsx`
- `apps/app/src/components/editable-text/EditableText.types.ts`
- `apps/app/src/components/emoji-tray/EmojiTray.css`
- `apps/app/src/components/emoji-tray/EmojiTray.tsx`
- `apps/app/src/components/emoji-tray/emoji.ts`
- `apps/app/src/components/entry/EmptyEntry.css`
- `apps/app/src/components/entry/EmptyEntry.tsx`
- `apps/app/src/components/entry/Entry.css`
- `apps/app/src/components/entry/Entry.tsx`
- `apps/app/src/components/entry/EntryMenuContext.tsx`
- `apps/app/src/components/entry/SearchEntry.css`
- `apps/app/src/components/entry/SearchEntry.tsx`
- `apps/app/src/components/entry/ShowMoreEntry.css`
- `apps/app/src/components/entry/ShowMoreEntry.tsx`
- `apps/app/src/components/gradient-grainy/GradientGrainy.css`
- `apps/app/src/components/gradient-grainy/GradientGrainy.tsx`
- `apps/app/src/components/input/Input.css`
- `apps/app/src/components/input/Input.tsx`
- `apps/app/src/components/input/Input.types.ts`
- `apps/app/src/components/loading-bar/LoadingBar.css`
- `apps/app/src/components/loading-bar/LoadingBar.tsx`
- `apps/app/src/components/menu/Menu.context.tsx`
- `apps/app/src/components/menu/Menu.css`
- `apps/app/src/components/menu/Menu.tsx`
- `apps/app/src/components/menu/Menu.types.ts`
- `apps/app/src/components/menu/MenuGroupTitle.css`
- `apps/app/src/components/menu/MenuGroupTitle.tsx`
- `apps/app/src/components/menu/MenuItem.css`
- `apps/app/src/components/menu/MenuItem.tsx`
- `apps/app/src/components/menu/OverflowMenu.tsx`
- `apps/app/src/components/menu/useMenuKeyboard.ts`
- `apps/app/src/components/missing-space-dialog/MissingSpaceDialog.css`
- `apps/app/src/components/missing-space-dialog/MissingSpaceDialog.tsx`
- `apps/app/src/components/move-destination-picker/MoveDestinationPicker.tsx`
- `apps/app/src/components/move-destination-picker/useMoveDestinationTrigger.ts`
- `apps/app/src/components/overlay/Overlay.css`
- `apps/app/src/components/overlay/Overlay.tsx`
- `apps/app/src/components/overlay/Overlay.types.ts`
- `apps/app/src/components/overlay/collisionPadding.ts`
- `apps/app/src/components/overlay/hooks/useEscape.ts`
- `apps/app/src/components/overlay/hooks/useOverlay.ts`
- `apps/app/src/components/overlay/hooks/useOverlayCenteredPosition.ts`
- `apps/app/src/components/overlay/hooks/useOverlayFocus.ts`
- `apps/app/src/components/overlay/hooks/useOverlayPosition.ts`
- `apps/app/src/components/picker-card/PickerCard.css`
- `apps/app/src/components/picker-card/PickerCard.tsx`
- `apps/app/src/components/picker-list/PickerList.css`
- `apps/app/src/components/picker-list/PickerList.tsx`
- `apps/app/src/components/picker-list/PickerList.types.ts`
- `apps/app/src/components/popover/Popover.css`
- `apps/app/src/components/popover/Popover.tsx`
- `apps/app/src/components/property-list/CheckboxPropertyValue.tsx`
- `apps/app/src/components/property-list/DatePropertyValue.tsx`
- `apps/app/src/components/property-list/MultiSelectPropertyValue.tsx`
- `apps/app/src/components/property-list/NumberPropertyValue.tsx`
- `apps/app/src/components/property-list/Pill.css`
- `apps/app/src/components/property-list/Pill.tsx`
- `apps/app/src/components/property-list/PillListEditor.css`
- `apps/app/src/components/property-list/PillListEditor.tsx`
- `apps/app/src/components/property-list/PillValueEditor.tsx`
- `apps/app/src/components/property-list/PropertyList.css`
- `apps/app/src/components/property-list/PropertyList.tsx`
- `apps/app/src/components/property-list/PropertyList.types.ts`
- `apps/app/src/components/property-list/PropertyListDragHandle.css`
- `apps/app/src/components/property-list/PropertyMenu.tsx`
- `apps/app/src/components/property-list/PropertyValueCell.tsx`
- `apps/app/src/components/property-list/TagPropertyValue.tsx`
- `apps/app/src/components/property-list/TextPropertyValue.tsx`
- `apps/app/src/components/property-list/UrlPropertyValue.tsx`
- `apps/app/src/components/property-list/formatDatePropertyValue.ts`
- `apps/app/src/components/property-list/propertyTypeRegistry.tsx`
- `apps/app/src/components/property-list/useRejectShake.ts`
- `apps/app/src/components/property-list/useValidatedPropertyDraft.ts`
- `apps/app/src/components/search/Search.css`
- `apps/app/src/components/search/Search.tsx`
- `apps/app/src/components/search/Search.types.ts`
- `apps/app/src/components/shortcut-key/ShortcutKey.css`
- `apps/app/src/components/shortcut-key/ShortcutKey.tsx`
- `apps/app/src/components/space-avatar-picker/SpaceAvatarPicker.css`
- `apps/app/src/components/space-avatar-picker/SpaceAvatarPicker.tsx`
- `apps/app/src/components/space-avatar/ActiveSpaceAvatarContext.tsx`
- `apps/app/src/components/space-avatar/SpaceAvatar.css`
- `apps/app/src/components/space-avatar/SpaceAvatar.tsx`
- `apps/app/src/components/space-details/SpaceDetails.css`
- `apps/app/src/components/space-details/SpaceDetails.tsx`
- `apps/app/src/components/switch/Switch.css`
- `apps/app/src/components/switch/Switch.tsx`
- `apps/app/src/components/tabs/Tabs.css`
- `apps/app/src/components/tabs/Tabs.tsx`
- `apps/app/src/components/tauri-drag-strip/TauriDragStrip.css`
- `apps/app/src/components/tauri-drag-strip/TauriDragStrip.tsx`
- `apps/app/src/components/template-picker/TemplatePicker.tsx`
- `apps/app/src/components/template-suggestions/TemplateSuggestions.css`
- `apps/app/src/components/template-suggestions/TemplateSuggestions.tsx`
- `apps/app/src/components/template-suggestions/visibleTemplateCount.ts`
- `apps/app/src/components/toast/Toast.css`
- `apps/app/src/components/toast/Toast.tsx`
- `apps/app/src/components/toast/ToastProvider.tsx`
- `apps/app/src/components/toast/showNameTaken.tsx`
- `apps/app/src/components/welcome-screen/WelcomeScreen.css`
- `apps/app/src/components/welcome-screen/WelcomeScreen.tsx`
- `apps/app/src/components/welcome-screen/WelcomeScreenDialog.tsx`
- `apps/app/src/components/wiki/Wiki.css`
- `apps/app/src/components/wiki/Wiki.tsx`

### apps/app/src/core/application (50)

- `apps/app/src/core/application/Application.ts`
- `apps/app/src/core/application/NameTakenError.ts`
- `apps/app/src/core/application/archive/archiveRetention.ts`
- `apps/app/src/core/application/archive/archivedAssetReferences.ts`
- `apps/app/src/core/application/asset/remoteImageDisplayName.ts`
- `apps/app/src/core/application/asset/rewriteMovedAssetReferences.ts`
- `apps/app/src/core/application/asset/rewriteRemoteAssetReferences.ts`
- `apps/app/src/core/application/asset/saveRemoteImage.ts`
- `apps/app/src/core/application/collection/CollectionViewConfigStore.ts`
- `apps/app/src/core/application/collection/collectionViewKey.ts`
- `apps/app/src/core/application/daily-notes/DailyNoteService.ts`
- `apps/app/src/core/application/daily-notes/DailyNotesSidebarState.ts`
- `apps/app/src/core/application/editor/FoldStateStore.ts`
- `apps/app/src/core/application/folder/FolderCreator.ts`
- `apps/app/src/core/application/folder/FolderOperations.ts`
- `apps/app/src/core/application/membership/AssetCatalogBuilder.ts`
- `apps/app/src/core/application/membership/MembershipSelector.ts`
- `apps/app/src/core/application/navigation/NavigationRouter.ts`
- `apps/app/src/core/application/page/EffectivePageState.ts`
- `apps/app/src/core/application/page/PageCreator.ts`
- `apps/app/src/core/application/page/PageFactory.ts`
- `apps/app/src/core/application/page/PageOperations.ts`
- `apps/app/src/core/application/page/PagePathResolver.ts`
- `apps/app/src/core/application/page/coverCredit.ts`
- `apps/app/src/core/application/page/coverPatch.ts`
- `apps/app/src/core/application/page/pageReferenceRewrite.ts`
- `apps/app/src/core/application/recovery/RecoveryOperations.ts`
- `apps/app/src/core/application/references/ReferencesDisplayStore.ts`
- `apps/app/src/core/application/resource/ResourceOperations.ts`
- `apps/app/src/core/application/search/SearchService.ts`
- `apps/app/src/core/application/search/foldText.ts`
- `apps/app/src/core/application/search/matchPage.ts`
- `apps/app/src/core/application/search/rankPages.ts`
- `apps/app/src/core/application/search/visibleText.ts`
- `apps/app/src/core/application/space/SpaceProfileStore.ts`
- `apps/app/src/core/application/space/managedSpaceAvatar.ts`
- `apps/app/src/core/application/space/migrateRenamedRootState.ts`
- `apps/app/src/core/application/tags/TagExpansionStore.ts`
- `apps/app/src/core/application/tags/TagOperations.ts`
- `apps/app/src/core/application/task/TaskOperations.ts`
- `apps/app/src/core/application/task/TasksViewConfigStore.ts`
- `apps/app/src/core/application/templates/PreferredTemplatesStore.ts`
- `apps/app/src/core/application/templates/TemplateUsageStore.ts`
- `apps/app/src/core/application/welcome-content/ShippedSource.ts`
- `apps/app/src/core/application/welcome-content/WelcomeContentService.ts`
- `apps/app/src/core/application/welcome-content/WelcomeInstallLedger.ts`
- `apps/app/src/core/application/welcome-content/welcomeContentManifest.ts`
- `apps/app/src/core/application/welcome-content/welcomeContentTestRig.ts`
- `apps/app/src/core/application/welcome-content/welcomeInstallNotice.ts`
- `apps/app/src/core/application/workspace/WorkspaceSessionStore.ts`

### apps/app/src/core/engine (7)

- `apps/app/src/core/engine/DocumentRegistry.ts`
- `apps/app/src/core/engine/DocumentRevision.ts`
- `apps/app/src/core/engine/DocumentSession.ts`
- `apps/app/src/core/engine/DocumentState.ts`
- `apps/app/src/core/engine/DocumentTransaction.ts`
- `apps/app/src/core/engine/FieldEditState.ts`
- `apps/app/src/core/engine/SaveCoordinator.ts`

### apps/app/src/core/featureFlags.ts (1)

- `apps/app/src/core/featureFlags.ts`

### apps/app/src/core/integrations (5)

- `apps/app/src/core/integrations/unsplash/UnsplashApi.ts`
- `apps/app/src/core/integrations/unsplash/UnsplashPhoto.ts`
- `apps/app/src/core/integrations/unsplash/UnsplashRequestError.ts`
- `apps/app/src/core/integrations/unsplash/editorialCache.ts`
- `apps/app/src/core/integrations/unsplash/unsplashAttribution.ts`

### apps/app/src/core/legalLinks.ts (1)

- `apps/app/src/core/legalLinks.ts`

### apps/app/src/core/presentation (29)

- `apps/app/src/core/presentation/Breadcrumb.ts`
- `apps/app/src/core/presentation/PageDisplayPlaceholders.ts`
- `apps/app/src/core/presentation/buildBreadcrumbs.ts`
- `apps/app/src/core/presentation/buildEntryPresentation.ts`
- `apps/app/src/core/presentation/collection/collectionBehaviors.ts`
- `apps/app/src/core/presentation/collection/collectionDefinitions.ts`
- `apps/app/src/core/presentation/collection/resolveCollectionView.ts`
- `apps/app/src/core/presentation/dailyNoteSearchText.ts`
- `apps/app/src/core/presentation/formatDailyNoteTitle.ts`
- `apps/app/src/core/presentation/getDailyNotePrimaryDisplayText.ts`
- `apps/app/src/core/presentation/getFolderDisplayLabel.ts`
- `apps/app/src/core/presentation/getLocationPathRepresentations.ts`
- `apps/app/src/core/presentation/getPageDisplayLabel.ts`
- `apps/app/src/core/presentation/getPageIcon.ts`
- `apps/app/src/core/presentation/getResourceDisplayName.ts`
- `apps/app/src/core/presentation/getResourceIcon.ts`
- `apps/app/src/core/presentation/getTagLineContexts.ts`
- `apps/app/src/core/presentation/getTagOccurrenceRanges.ts`
- `apps/app/src/core/presentation/getVaultDisplayName.ts`
- `apps/app/src/core/presentation/isPageTitleEditable.ts`
- `apps/app/src/core/presentation/resourceActionLabels.ts`
- `apps/app/src/core/presentation/resourceActions/buildResourceActionMenu.ts`
- `apps/app/src/core/presentation/resourceActions/buildSelectionActionMenu.ts`
- `apps/app/src/core/presentation/resourceActions/folderSortAction.tsx`
- `apps/app/src/core/presentation/resourceActions/moveZoneFor.ts`
- `apps/app/src/core/presentation/resourceActions/resourceActionDefinitions.ts`
- `apps/app/src/core/presentation/resourceActions/resourceActionSurfaces.ts`
- `apps/app/src/core/presentation/resourceActions/resourceActionTypes.ts`
- `apps/app/src/core/presentation/systemPresentation.ts`

### apps/app/src/core/properties (6)

- `apps/app/src/core/properties/Property.types.ts`
- `apps/app/src/core/properties/collectionProperties.ts`
- `apps/app/src/core/properties/collectionSort.ts`
- `apps/app/src/core/properties/collectionViewConfig.ts`
- `apps/app/src/core/properties/sidebarSort.ts`
- `apps/app/src/core/properties/systemProperties.ts`

### apps/app/src/core/recovery (5)

- `apps/app/src/core/recovery/RecoveryJournal.ts`
- `apps/app/src/core/recovery/RecoveryRecord.ts`
- `apps/app/src/core/recovery/RecoveryStorage.ts`
- `apps/app/src/core/recovery/TauriRecoveryStorage.ts`
- `apps/app/src/core/recovery/fingerprint.ts`

### apps/app/src/core/shared (7)

- `apps/app/src/core/shared/Observable.ts`
- `apps/app/src/core/shared/identity/IdGenerator.ts`
- `apps/app/src/core/shared/identity/UuidGenerator.ts`
- `apps/app/src/core/shared/identity/textFingerprint.ts`
- `apps/app/src/core/shared/naming/AutoGeneratedName.ts`
- `apps/app/src/core/shared/naming/archiveCollisionName.ts`
- `apps/app/src/core/shared/naming/resolveCollisionFreeName.ts`

### apps/app/src/core/vault (196)

- `apps/app/src/core/vault/asset/assetDisplayName.ts`
- `apps/app/src/core/vault/asset/importAsset.ts`
- `apps/app/src/core/vault/asset/importRemoteAsset.ts`
- `apps/app/src/core/vault/asset/listAssets.ts`
- `apps/app/src/core/vault/atomicWrite/AtomicWriteContract.ts`
- `apps/app/src/core/vault/atomicWrite/AtomicWriteFileSystem.ts`
- `apps/app/src/core/vault/atomicWrite/DurabilityTracker.ts`
- `apps/app/src/core/vault/atomicWrite/NativeAtomicVaultWriter.ts`
- `apps/app/src/core/vault/atomicWrite/atomicWriteErrors.ts`
- `apps/app/src/core/vault/atomicWrite/createAtomicWriteStack.ts`
- `apps/app/src/core/vault/atomicWrite/durabilityLedger.ts`
- `apps/app/src/core/vault/atomicWrite/uncertainWritePolicy.ts`
- `apps/app/src/core/vault/importCoverAsset.ts`
- `apps/app/src/core/vault/index.ts`
- `apps/app/src/core/vault/ingest/DailyNotePath.ts`
- `apps/app/src/core/vault/ingest/DocumentLoader.ts`
- `apps/app/src/core/vault/ingest/FolderBuilder.ts`
- `apps/app/src/core/vault/ingest/FrontmatterParser.ts`
- `apps/app/src/core/vault/ingest/FrontmatterSerializer.ts`
- `apps/app/src/core/vault/ingest/PageAnalysisMapper.ts`
- `apps/app/src/core/vault/ingest/PageBuilder.ts`
- `apps/app/src/core/vault/ingest/PageRebuilder.ts`
- `apps/app/src/core/vault/ingest/ParseMemo.ts`
- `apps/app/src/core/vault/ingest/ResourceBuilder.ts`
- `apps/app/src/core/vault/ingest/SupportedResourceKind.ts`
- `apps/app/src/core/vault/ingest/VaultBuilder.ts`
- `apps/app/src/core/vault/ingest/VaultPath.ts`
- `apps/app/src/core/vault/ingest/VaultScanResult.ts`
- `apps/app/src/core/vault/ingest/VaultScanner.ts`
- `apps/app/src/core/vault/ingest/analysis/FrontmatterAnalyzer.ts`
- `apps/app/src/core/vault/ingest/analysis/MarkdownAnalyzer.ts`
- `apps/app/src/core/vault/ingest/analysis/ScannedPageAnalysis.ts`
- `apps/app/src/core/vault/ingest/analysis/index.ts`
- `apps/app/src/core/vault/ingest/buildDiscoveredEntities.ts`
- `apps/app/src/core/vault/ingest/extractors/AliasExtractor.ts`
- `apps/app/src/core/vault/ingest/extractors/BlockReferenceExtractor.ts`
- `apps/app/src/core/vault/ingest/extractors/EmbedExtractor.ts`
- `apps/app/src/core/vault/ingest/extractors/HeadingExtractor.ts`
- `apps/app/src/core/vault/ingest/extractors/ImageReferenceExtractor.ts`
- `apps/app/src/core/vault/ingest/extractors/LinkExtractor.ts`
- `apps/app/src/core/vault/ingest/extractors/TagExtractor.ts`
- `apps/app/src/core/vault/ingest/extractors/TaskExtractor.ts`
- `apps/app/src/core/vault/ingest/extractors/headingSemantics.ts`
- `apps/app/src/core/vault/ingest/extractors/index.ts`
- `apps/app/src/core/vault/ingest/extractors/markdownCodeRanges.ts`
- `apps/app/src/core/vault/ingest/frontmatter/FolderFrontmatter.ts`
- `apps/app/src/core/vault/ingest/frontmatter/PageFrontmatter.ts`
- `apps/app/src/core/vault/ingest/frontmatter/coverCredit.ts`
- `apps/app/src/core/vault/ingest/frontmatter/customFrontmatter.ts`
- `apps/app/src/core/vault/ingest/frontmatter/frontmatterStringValue.ts`
- `apps/app/src/core/vault/ingest/frontmatter/index.ts`
- `apps/app/src/core/vault/ingest/frontmatter/ownedFrontmatterKeys.ts`
- `apps/app/src/core/vault/ingest/frontmatter/propertyDocumentTestSupport.ts`
- `apps/app/src/core/vault/ingest/frontmatter/propertyLines.ts`
- `apps/app/src/core/vault/ingest/frontmatter/propertyVisibility.ts`
- `apps/app/src/core/vault/ingest/frontmatter/templateMarker.ts`
- `apps/app/src/core/vault/ingest/grammar/bareDomainScanner.ts`
- `apps/app/src/core/vault/ingest/grammar/bareDomainSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/clutterQuoteSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/dateScanner.ts`
- `apps/app/src/core/vault/ingest/grammar/dateSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/dividerLabelMatch.ts`
- `apps/app/src/core/vault/ingest/grammar/dottedHorizontalRuleSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/doubleHorizontalRuleSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/embedScanner.ts`
- `apps/app/src/core/vault/ingest/grammar/embedSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/emojiListSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/highlightSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/imageSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/labeledHorizontalRuleSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/listMarkerParagraphInterrupt.ts`
- `apps/app/src/core/vault/ingest/grammar/markdownGrammarExtensions.ts`
- `apps/app/src/core/vault/ingest/grammar/quoteNodes.ts`
- `apps/app/src/core/vault/ingest/grammar/tableDelimiterLine.ts`
- `apps/app/src/core/vault/ingest/grammar/tableLazyAbsorptionGuard.ts`
- `apps/app/src/core/vault/ingest/grammar/targetFragment.ts`
- `apps/app/src/core/vault/ingest/grammar/taskCompletionMetadataScanner.ts`
- `apps/app/src/core/vault/ingest/grammar/taskCompletionMetadataSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/toStandardMarkdown.ts`
- `apps/app/src/core/vault/ingest/grammar/wavyHorizontalRuleSyntax.ts`
- `apps/app/src/core/vault/ingest/grammar/wikiLinkScanner.ts`
- `apps/app/src/core/vault/ingest/grammar/wikiLinkSyntax.ts`
- `apps/app/src/core/vault/ingest/identity/IdentityResolver.ts`
- `apps/app/src/core/vault/ingest/identity/resolveDuplicateId.ts`
- `apps/app/src/core/vault/ingest/index.ts`
- `apps/app/src/core/vault/ingest/readResourceMetadata.ts`
- `apps/app/src/core/vault/ingest/resolvePageMetadata.ts`
- `apps/app/src/core/vault/ingest/spaceFolderName.ts`
- `apps/app/src/core/vault/ingest/tag/findTagOccurrences.ts`
- `apps/app/src/core/vault/ingest/tag/tagEdits.ts`
- `apps/app/src/core/vault/ingest/tag/tagParser.ts`
- `apps/app/src/core/vault/ingest/tag/tagScanner.ts`
- `apps/app/src/core/vault/ingest/tag/tagSyntax.ts`
- `apps/app/src/core/vault/initialize/ReservedResources.ts`
- `apps/app/src/core/vault/initialize/ensureAssetsDirectory.ts`
- `apps/app/src/core/vault/initialize/ensureClutterDirectory.ts`
- `apps/app/src/core/vault/initialize/initializeSpace.ts`
- `apps/app/src/core/vault/initialize/workspaceStateFile.ts`
- `apps/app/src/core/vault/knowledge/EmbedBuilder.ts`
- `apps/app/src/core/vault/knowledge/KnowledgeGraphBuilder.ts`
- `apps/app/src/core/vault/knowledge/LinkResolver.ts`
- `apps/app/src/core/vault/knowledge/PageIndex.ts`
- `apps/app/src/core/vault/knowledge/TagBuilder.ts`
- `apps/app/src/core/vault/knowledge/TagIndex.ts`
- `apps/app/src/core/vault/knowledge/TaskBuilder.ts`
- `apps/app/src/core/vault/knowledge/VaultProjectionBuilder.ts`
- `apps/app/src/core/vault/knowledge/index.ts`
- `apps/app/src/core/vault/knowledge/nonPageLinkTarget.ts`
- `apps/app/src/core/vault/models/Alias.ts`
- `apps/app/src/core/vault/models/Asset.ts`
- `apps/app/src/core/vault/models/Embed.ts`
- `apps/app/src/core/vault/models/Folder.ts`
- `apps/app/src/core/vault/models/FolderMetadata.ts`
- `apps/app/src/core/vault/models/Page.ts`
- `apps/app/src/core/vault/models/PageMetadata.ts`
- `apps/app/src/core/vault/models/Tag.ts`
- `apps/app/src/core/vault/models/Vault.ts`
- `apps/app/src/core/vault/models/VaultResource.ts`
- `apps/app/src/core/vault/models/analysis/BlockReference.ts`
- `apps/app/src/core/vault/models/analysis/Heading.ts`
- `apps/app/src/core/vault/models/analysis/index.ts`
- `apps/app/src/core/vault/models/archivedOrigin.ts`
- `apps/app/src/core/vault/models/effectivePageDates.ts`
- `apps/app/src/core/vault/models/graph/GraphEdge.ts`
- `apps/app/src/core/vault/models/graph/KnowledgeGraph.ts`
- `apps/app/src/core/vault/models/graph/index.ts`
- `apps/app/src/core/vault/models/index.ts`
- `apps/app/src/core/vault/models/occurrences/EmbedOccurrence.ts`
- `apps/app/src/core/vault/models/occurrences/LinkOccurrence.ts`
- `apps/app/src/core/vault/models/occurrences/Occurrence.ts`
- `apps/app/src/core/vault/models/occurrences/TagOccurrence.ts`
- `apps/app/src/core/vault/models/occurrences/TaskOccurrence.ts`
- `apps/app/src/core/vault/models/occurrences/index.ts`
- `apps/app/src/core/vault/persistence/ArchivedResourceOriginIndex.ts`
- `apps/app/src/core/vault/persistence/AssetMovePolicy.ts`
- `apps/app/src/core/vault/persistence/FolderPathResolver.ts`
- `apps/app/src/core/vault/persistence/MoveService.ts`
- `apps/app/src/core/vault/persistence/PagePersistenceCoordinator.ts`
- `apps/app/src/core/vault/persistence/ResourceArchiveMetadataStore.ts`
- `apps/app/src/core/vault/persistence/TagMetadataStore.ts`
- `apps/app/src/core/vault/persistence/TaskTransferRecoveryStore.ts`
- `apps/app/src/core/vault/persistence/VaultEntryDuplicator.ts`
- `apps/app/src/core/vault/persistence/ensureAssetsFolder.ts`
- `apps/app/src/core/vault/persistence/parsedNoteCache/ParsedNoteCache.ts`
- `apps/app/src/core/vault/persistence/parsedNoteCache/ParsedNoteCacheBackend.ts`
- `apps/app/src/core/vault/persistence/parsedNoteCache/__golden__/parserCorpus.json`
- `apps/app/src/core/vault/persistence/parsedNoteCache/index.ts`
- `apps/app/src/core/vault/persistence/parsedNoteCache/parseCorpus.ts`
- `apps/app/src/core/vault/persistence/parsedNoteCache/parseResultCodec.ts`
- `apps/app/src/core/vault/persistence/parsedNoteCache/parsedNoteCacheTestSupport.ts`
- `apps/app/src/core/vault/persistence/parsedNoteCache/parserFingerprint.ts`
- `apps/app/src/core/vault/persistence/resolveFolderPathOrRoot.ts`
- `apps/app/src/core/vault/persistence/resolveResourceRestoreDestination.ts`
- `apps/app/src/core/vault/persistence/tagMetadataFile.ts`
- `apps/app/src/core/vault/persistence/writeFileAtomic.ts`
- `apps/app/src/core/vault/providers/BrowserCoverImageUrlResolver.ts`
- `apps/app/src/core/vault/providers/BrowserFileSystemWatcher.ts`
- `apps/app/src/core/vault/providers/CoverImageUrlResolver.ts`
- `apps/app/src/core/vault/providers/InFlightPaths.ts`
- `apps/app/src/core/vault/providers/LocalCoverImageUrlResolver.ts`
- `apps/app/src/core/vault/providers/LocalFileSystem.ts`
- `apps/app/src/core/vault/providers/LocalFileSystemWatcher.ts`
- `apps/app/src/core/vault/providers/SelfWriteAwareFileSystem.ts`
- `apps/app/src/core/vault/providers/SelfWriteAwareWatcher.ts`
- `apps/app/src/core/vault/providers/SelfWriteRegistry.ts`
- `apps/app/src/core/vault/providers/TauriParsedNoteCacheBackend.ts`
- `apps/app/src/core/vault/providers/VaultFileSystem.ts`
- `apps/app/src/core/vault/providers/VaultFileSystemWatcher.ts`
- `apps/app/src/core/vault/providers/VaultRootMissingError.ts`
- `apps/app/src/core/vault/providers/ensureSpaceAccessIfDesktop.ts`
- `apps/app/src/core/vault/providers/fetchRemoteAsset.ts`
- `apps/app/src/core/vault/providers/index.ts`
- `apps/app/src/core/vault/providers/localDuplicateNaming.ts`
- `apps/app/src/core/vault/providers/openVaultFileSystem.ts`
- `apps/app/src/core/vault/providers/probeSpaceFolder.ts`
- `apps/app/src/core/vault/providers/registerVaultAssetScope.ts`
- `apps/app/src/core/vault/providers/sandboxAccess.ts`
- `apps/app/src/core/vault/providers/spaceFolders.ts`
- `apps/app/src/core/vault/queries/VaultQuery.ts`
- `apps/app/src/core/vault/sync/ArchiveMetadataReconciler.ts`
- `apps/app/src/core/vault/sync/VaultSyncCoordinator.ts`
- `apps/app/src/core/vault/sync/VaultSyncService.ts`
- `apps/app/src/core/vault/sync/confirmFileMissing.ts`
- `apps/app/src/core/vault/sync/persistSyncedFolderDocument.ts`
- `apps/app/src/core/vault/sync/persistSyncedPageDocument.ts`
- `apps/app/src/core/vault/sync/reconcileArchiveMetadata.ts`
- `apps/app/src/core/vault/sync/reconcileResourceArchiveRecords.ts`
- `apps/app/src/core/vault/sync/reconcileTemplateMetadata.ts`
- `apps/app/src/core/vault/testing/FakeIdGenerator.ts`
- `apps/app/src/core/vault/testing/FakeVaultFileSystemWatcher.ts`
- `apps/app/src/core/vault/testing/InMemoryAtomicVaultWriter.ts`
- `apps/app/src/core/vault/testing/InMemoryParsedNoteCacheBackend.ts`
- `apps/app/src/core/vault/testing/InMemoryVaultFileSystem.ts`
- `apps/app/src/core/vault/testing/LostableVaultFileSystem.ts`
- `apps/app/src/core/vault/testing/TwoInstanceFolderWorld.ts`
- `apps/app/src/core/vault/testing/localAsset.ts`

### apps/app/src/core/workspace (1)

- `apps/app/src/core/workspace/Workspace.ts`

### apps/app/src/design-system (9)

- `apps/app/src/design-system/TagColors.ts`
- `apps/app/src/design-system/markdownIndent.ts`
- `apps/app/src/design-system/styles/base.css`
- `apps/app/src/design-system/styles/font.css`
- `apps/app/src/design-system/styles/utilities.css`
- `apps/app/src/design-system/syntax-tokens.css`
- `apps/app/src/design-system/theme.css`
- `apps/app/src/design-system/tokens.css`
- `apps/app/src/design-system/useTheme.ts`

### apps/app/src/features/collection (67)

- `apps/app/src/features/collection/components/asset/AssetPdfPreview.css`
- `apps/app/src/features/collection/components/asset/AssetPdfPreview.tsx`
- `apps/app/src/features/collection/components/asset/AssetPreview.tsx`
- `apps/app/src/features/collection/components/asset/toAssetCardProps.tsx`
- `apps/app/src/features/collection/components/asset/toAssetEntry.ts`
- `apps/app/src/features/collection/components/asset/toAssetListItem.ts`
- `apps/app/src/features/collection/components/asset/toAssetTableRow.tsx`
- `apps/app/src/features/collection/components/card/CardDivider.css`
- `apps/app/src/features/collection/components/card/CardDivider.tsx`
- `apps/app/src/features/collection/components/card/CardTitleSection.css`
- `apps/app/src/features/collection/components/card/CardTitleSection.tsx`
- `apps/app/src/features/collection/components/card/CollectionCard.css`
- `apps/app/src/features/collection/components/card/CollectionCard.tsx`
- `apps/app/src/features/collection/components/collectionTokens.css`
- `apps/app/src/features/collection/components/empty/CollectionEmptyState.css`
- `apps/app/src/features/collection/components/empty/CollectionEmptyState.tsx`
- `apps/app/src/features/collection/components/entry/CollectionEntry.css`
- `apps/app/src/features/collection/components/entry/CollectionEntry.tsx`
- `apps/app/src/features/collection/components/entry/CollectionEntryProperties.css`
- `apps/app/src/features/collection/components/entry/CollectionEntryProperties.tsx`
- `apps/app/src/features/collection/components/entry/CollectionSelectionCheckbox.tsx`
- `apps/app/src/features/collection/components/entry/CollectionSourceLink.tsx`
- `apps/app/src/features/collection/components/entry/collectionEntryAttributes.ts`
- `apps/app/src/features/collection/components/folder/toFolderEntryProps.tsx`
- `apps/app/src/features/collection/components/folder/toFolderListItem.ts`
- `apps/app/src/features/collection/components/grid/CollectionGrid.css`
- `apps/app/src/features/collection/components/grid/CollectionGrid.tsx`
- `apps/app/src/features/collection/components/list/CollectionDataList.css`
- `apps/app/src/features/collection/components/list/CollectionDataList.tsx`
- `apps/app/src/features/collection/components/media/CollectionImage.css`
- `apps/app/src/features/collection/components/media/CollectionImage.tsx`
- `apps/app/src/features/collection/components/media/CollectionMedia.css`
- `apps/app/src/features/collection/components/media/CollectionMedia.tsx`
- `apps/app/src/features/collection/components/note/noteCoverAttributionLabel.ts`
- `apps/app/src/features/collection/components/note/notePreviewResolvers.ts`
- `apps/app/src/features/collection/components/note/preview/NotePageCanvas.css`
- `apps/app/src/features/collection/components/note/preview/NotePageCanvas.tsx`
- `apps/app/src/features/collection/components/note/preview/NotePreviewCard.css`
- `apps/app/src/features/collection/components/note/preview/NotePreviewCard.tsx`
- `apps/app/src/features/collection/components/note/toNoteCardProps.tsx`
- `apps/app/src/features/collection/components/note/toNoteCoverImage.css`
- `apps/app/src/features/collection/components/note/toNoteCoverImage.tsx`
- `apps/app/src/features/collection/components/note/toNoteListItem.ts`
- `apps/app/src/features/collection/components/note/toNoteTableRow.tsx`
- `apps/app/src/features/collection/components/note/toNoteTagContent.tsx`
- `apps/app/src/features/collection/components/scale/ScaledCanvas.css`
- `apps/app/src/features/collection/components/scale/ScaledCanvas.tsx`
- `apps/app/src/features/collection/components/scale/useHasBeenNearViewport.ts`
- `apps/app/src/features/collection/components/table/CollectionDataTable.tsx`
- `apps/app/src/features/collection/components/table/CollectionTable.css`
- `apps/app/src/features/collection/components/table/CollectionTable.tsx`
- `apps/app/src/features/collection/components/table/CollectionTableRow.css`
- `apps/app/src/features/collection/components/table/CollectionTableRow.tsx`
- `apps/app/src/features/collection/components/table/cells/CollectionTableCell.css`
- `apps/app/src/features/collection/components/table/cells/CollectionTableCell.tsx`
- `apps/app/src/features/collection/components/table/collectionTableColumns.ts`
- `apps/app/src/features/collection/page/CollectionEntryModel.ts`
- `apps/app/src/features/collection/page/CollectionPageModel.ts`
- `apps/app/src/features/collection/page/toCollectionPageModel.ts`
- `apps/app/src/features/collection/properties/cardMetadata.ts`
- `apps/app/src/features/collection/properties/formatProperty.ts`
- `apps/app/src/features/collection/properties/tableColumns.ts`
- `apps/app/src/features/collection/selection/marquee.css`
- `apps/app/src/features/collection/selection/useCollectionSelection.ts`
- `apps/app/src/features/collection/selection/useMarqueeSelection.ts`
- `apps/app/src/features/collection/testing/collectionEntry.ts`
- `apps/app/src/features/collection/testing/visibleProperties.ts`

### apps/app/src/features/daily-notes (30)

- `apps/app/src/features/daily-notes/calendar/components/calendar/Calendar.css`
- `apps/app/src/features/daily-notes/calendar/components/calendar/Calendar.tsx`
- `apps/app/src/features/daily-notes/calendar/components/date/Date.css`
- `apps/app/src/features/daily-notes/calendar/components/date/Date.tsx`
- `apps/app/src/features/daily-notes/calendar/components/header/Header.css`
- `apps/app/src/features/daily-notes/calendar/components/header/Header.tsx`
- `apps/app/src/features/daily-notes/calendar/components/month/Month.css`
- `apps/app/src/features/daily-notes/calendar/components/month/Month.tsx`
- `apps/app/src/features/daily-notes/calendar/components/week/Week.css`
- `apps/app/src/features/daily-notes/calendar/components/week/Week.tsx`
- `apps/app/src/features/daily-notes/calendar/components/weekdays/Weekdays.css`
- `apps/app/src/features/daily-notes/calendar/components/weekdays/Weekdays.tsx`
- `apps/app/src/features/daily-notes/calendar/helpers/datesWithNotes.ts`
- `apps/app/src/features/daily-notes/calendar/helpers/getCalendarTitle.ts`
- `apps/app/src/features/daily-notes/calendar/helpers/getMonth.ts`
- `apps/app/src/features/daily-notes/calendar/helpers/getWeek.ts`
- `apps/app/src/features/daily-notes/calendar/helpers/moveCalendar.ts`
- `apps/app/src/features/daily-notes/calendar/models/CalendarDate.ts`
- `apps/app/src/features/daily-notes/calendar/models/CalendarMode.ts`
- `apps/app/src/features/daily-notes/calendar/weekStart.ts`
- `apps/app/src/features/daily-notes/controls/DailyNoteNavControls.css`
- `apps/app/src/features/daily-notes/controls/DailyNoteNavControls.tsx`
- `apps/app/src/features/daily-notes/helpers/findTodayNote.ts`
- `apps/app/src/features/daily-notes/helpers/getActiveDailyNoteDate.ts`
- `apps/app/src/features/daily-notes/helpers/shiftDailyNoteDate.ts`
- `apps/app/src/features/daily-notes/shortcuts/DailyNotesShortcuts.tsx`
- `apps/app/src/features/daily-notes/sidebar/DailyNote.css`
- `apps/app/src/features/daily-notes/sidebar/DailyNote.tsx`
- `apps/app/src/features/daily-notes/sidebar/DailyNotesList.tsx`
- `apps/app/src/features/daily-notes/sidebar/Sidebar.DailyNotes.tsx`

### apps/app/src/features/markdown (246)

- `apps/app/src/features/markdown/editor/MarkdownEditor.css`
- `apps/app/src/features/markdown/editor/MarkdownEditor.tsx`
- `apps/app/src/features/markdown/editor/MarkdownEditor.types.ts`
- `apps/app/src/features/markdown/editor/codemirror/at/atTrigger.ts`
- `apps/app/src/features/markdown/editor/codemirror/blockRangeSelection.css`
- `apps/app/src/features/markdown/editor/codemirror/blockRangeSelection.ts`
- `apps/app/src/features/markdown/editor/codemirror/buildEditorExtensions.ts`
- `apps/app/src/features/markdown/editor/codemirror/caretBottomClearance.ts`
- `apps/app/src/features/markdown/editor/codemirror/closeBracketsQuoteMarker.ts`
- `apps/app/src/features/markdown/editor/codemirror/completion.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionLifecycle.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/assetCompletionRow.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/completionIcons.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/completionPopupTheme.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/completionRow.css`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/completionRow.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/completionScrollFade.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/completionSectionLimit.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/completionSections.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/completionTooltipSpace.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/headingCompletion.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/mixedGroups.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/trailingSpace.testHelpers.ts`
- `apps/app/src/features/markdown/editor/codemirror/completionPopup/trailingSpace.ts`
- `apps/app/src/features/markdown/editor/codemirror/createEditorView.ts`
- `apps/app/src/features/markdown/editor/codemirror/cspNonce.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/DateWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateActivation.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateAutocomplete.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateCompletionRow.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateCompletionSource.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateDecorations.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateEngagement.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateExpressions.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateMouseHandlers.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateQueryResolver.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateResolution.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateSuggestion.ts`
- `apps/app/src/features/markdown/editor/codemirror/date/dateTrigger.ts`
- `apps/app/src/features/markdown/editor/codemirror/editorBottomClick.ts`
- `apps/app/src/features/markdown/editor/codemirror/editorDefaultKeymap.ts`
- `apps/app/src/features/markdown/editor/codemirror/editorExitUp.ts`
- `apps/app/src/features/markdown/editor/codemirror/editorHistoryCache.ts`
- `apps/app/src/features/markdown/editor/codemirror/editorTheme.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/NoteEmbedMoreActions.tsx`
- `apps/app/src/features/markdown/editor/codemirror/embed/NoteEmbedWidget.css`
- `apps/app/src/features/markdown/editor/codemirror/embed/NoteEmbedWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedAutocomplete.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedCompletionRow.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedCompletionSource.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedEngagement.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedImageResolution.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedLivePreview.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedObjectSelection.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedSerialize.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedSuggestion.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/embedTargetKind.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/insertedEmbedEffects.ts`
- `apps/app/src/features/markdown/editor/codemirror/embed/noteEmbedAncestry.ts`
- `apps/app/src/features/markdown/editor/codemirror/emptyLeadingLineDeletion.ts`
- `apps/app/src/features/markdown/editor/codemirror/enter/markdownEnterKeymap.ts`
- `apps/app/src/features/markdown/editor/codemirror/enter/tableCreateSpaceShortcut.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/FencedCodeActionsButtonWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/FencedCodeActionsMenu.css`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/FencedCodeActionsMenu.tsx`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/FencedCodeCopyButtonWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/FencedCodeLanguageLabelWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/codeFormatting.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeBlockGeometry.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeControlWidgetCoords.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeFenceAutoClose.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeFileExtension.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeHighlighting.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeHoverMouseHandlers.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeInfoRange.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeLanguageLabel.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeLanguages.ts`
- `apps/app/src/features/markdown/editor/codemirror/fencedCode/fencedCodeRemovalRange.ts`
- `apps/app/src/features/markdown/editor/codemirror/fold/FoldToggleWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/fold/foldAwareArrowKeymap.ts`
- `apps/app/src/features/markdown/editor/codemirror/fold/foldAwareMoveLineKeymap.ts`
- `apps/app/src/features/markdown/editor/codemirror/fold/foldSemantics.ts`
- `apps/app/src/features/markdown/editor/codemirror/fold/foldSemanticsKeymap.ts`
- `apps/app/src/features/markdown/editor/codemirror/fold/foldToggleDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/fold/unfoldToReveal.ts`
- `apps/app/src/features/markdown/editor/codemirror/format/formatShortcutsKeymap.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/ConcealedMarkerWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/IndentTokenWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/blockSeparatorDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/blockSpacingParticipants.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/blockquoteLineDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/blockquoteMarkerDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/editorRevealHighlight.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/fencedCodeActionsButtonDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/fencedCodeBackgroundLayer.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/fencedCodeBlockLineDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/fencedCodeCopyButtonDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/fencedCodeLanguageLabelDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/fencedCodeMarkerDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/hardBreakMarkerDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/headingMarkerDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/indentedCodeLineDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/inlineLivePreviewParticipants.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/inlineLivePreviewRegion.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/leadingIndentDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/liveMarkDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/liveMarkSelectionSnap.ts`
- `apps/app/src/features/markdown/editor/codemirror/highlight/separatorScope.ts`
- `apps/app/src/features/markdown/editor/codemirror/hr/DividerLabelWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/hr/horizontalRuleDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/image/ImageOptionsMenu.tsx`
- `apps/app/src/features/markdown/editor/codemirror/image/ImageOverlay.css`
- `apps/app/src/features/markdown/editor/codemirror/image/ImageOverlay.tsx`
- `apps/app/src/features/markdown/editor/codemirror/image/ImageOverlayMoreActions.tsx`
- `apps/app/src/features/markdown/editor/codemirror/image/ImageWidget.css`
- `apps/app/src/features/markdown/editor/codemirror/image/ImageWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/image/imageLivePreview.ts`
- `apps/app/src/features/markdown/editor/codemirror/image/imageResizeHandle.ts`
- `apps/app/src/features/markdown/editor/codemirror/image/imageResourceResolution.ts`
- `apps/app/src/features/markdown/editor/codemirror/image/imageScanner.ts`
- `apps/app/src/features/markdown/editor/codemirror/image/imageSrcResolution.ts`
- `apps/app/src/features/markdown/editor/codemirror/image/imageUiState.ts`
- `apps/app/src/features/markdown/editor/codemirror/indent/markdownIndentContext.ts`
- `apps/app/src/features/markdown/editor/codemirror/indent/markdownIndentKeymap.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/linkActivation.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/linkContextMenu.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/linkEngagement.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/linkMouseHandlers.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/urlActivation.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/urlEngagement.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/urlMouseHandlers.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/urlPaste/UrlPasteAnchorWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/urlPaste/UrlPasteMenu.tsx`
- `apps/app/src/features/markdown/editor/codemirror/link/urlPaste/urlPasteAnchorDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/urlPaste/urlPasteChoiceState.ts`
- `apps/app/src/features/markdown/editor/codemirror/link/useLinkContextMenu.tsx`
- `apps/app/src/features/markdown/editor/codemirror/list/listItemDescendantRange.ts`
- `apps/app/src/features/markdown/editor/codemirror/list/listLineDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/list/listMarkerDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/list/listMarkerWidth.ts`
- `apps/app/src/features/markdown/editor/codemirror/list/orderedListMarkerCreation.ts`
- `apps/app/src/features/markdown/editor/codemirror/list/orderedListRenumbering.ts`
- `apps/app/src/features/markdown/editor/codemirror/list/orderedListStructuralNormalization.ts`
- `apps/app/src/features/markdown/editor/codemirror/list/orderedListTabNormalization.ts`
- `apps/app/src/features/markdown/editor/codemirror/markdownLanguage.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/MediaFloatingControls.css`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/UnknownEmbedWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/embedControlIcons.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/embedLayout.css`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/embedRemovalRange.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/invalidEmbedCard.css`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/invalidEmbedCard.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/mediaAlignmentItems.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/mediaLayoutStyle.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/mediaPresentationModel.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/mediaPresentationUpdate.ts`
- `apps/app/src/features/markdown/editor/codemirror/mediaPresentation/pageIdentityIcons.ts`
- `apps/app/src/features/markdown/editor/codemirror/metadataHistoryStep.ts`
- `apps/app/src/features/markdown/editor/codemirror/paste/assetPaste.ts`
- `apps/app/src/features/markdown/editor/codemirror/paste/externalPaste.ts`
- `apps/app/src/features/markdown/editor/codemirror/paste/htmlToMarkdown.ts`
- `apps/app/src/features/markdown/editor/codemirror/paste/pasteClassification.ts`
- `apps/app/src/features/markdown/editor/codemirror/paste/pasteContext.ts`
- `apps/app/src/features/markdown/editor/codemirror/paste/pasteRouting.ts`
- `apps/app/src/features/markdown/editor/codemirror/pdf/PdfEmbedMoreActions.tsx`
- `apps/app/src/features/markdown/editor/codemirror/pdf/PdfEmbedWidget.css`
- `apps/app/src/features/markdown/editor/codemirror/pdf/PdfEmbedWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/pdf/embedPdfResolution.ts`
- `apps/app/src/features/markdown/editor/codemirror/pdf/pdfDocumentCache.ts`
- `apps/app/src/features/markdown/editor/codemirror/pdf/pdfResizeHandle.ts`
- `apps/app/src/features/markdown/editor/codemirror/semanticToken/tokenEngagement.ts`
- `apps/app/src/features/markdown/editor/codemirror/semanticToken/tokenMouseHandlers.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableCellEditor.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableCellTransaction.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableCellTransport.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableClipboard.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableCommands.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableCreatePaste.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableDragScroll.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableDragSelection.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableFormatTestFixtures.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableInteraction.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableModel.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableProjection.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableSavePolicy.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableSelectionHistory.ts`
- `apps/app/src/features/markdown/editor/codemirror/table-engine/tableTransaction.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/TableHandleMenu.tsx`
- `apps/app/src/features/markdown/editor/codemirror/table/renderInlineMarkdown.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableAlignment.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableBoundaryNavigation.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableClipboardFixtures.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableDeletionSelection.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableDragGhost.css`
- `apps/app/src/features/markdown/editor/codemirror/table/tableDragGhost.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableGeometry.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableHandleMenuSync.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableHandleOverlay.css`
- `apps/app/src/features/markdown/editor/codemirror/table/tableHandleOverlay.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableOutsideClick.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableRootSelectionSnap.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableSelectionOverlay.css`
- `apps/app/src/features/markdown/editor/codemirror/table/tableSelectionOverlay.ts`
- `apps/app/src/features/markdown/editor/codemirror/table/tableWidget.css`
- `apps/app/src/features/markdown/editor/codemirror/table/tableWidgetField.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/TagWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagActivation.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagAutocomplete.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagCompletionRow.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagCompletionSource.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagDecorations.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagEngagement.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagMouseHandlers.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagResolution.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagSuggestion.ts`
- `apps/app/src/features/markdown/editor/codemirror/tag/tagTrigger.ts`
- `apps/app/src/features/markdown/editor/codemirror/task/TaskCheckboxWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/task/taskCheckboxActivation.ts`
- `apps/app/src/features/markdown/editor/codemirror/task/taskCheckboxDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/task/taskCheckboxMouseHandlers.ts`
- `apps/app/src/features/markdown/editor/codemirror/task/taskCompletedContentDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/task/taskCompletionMetadataDecoration.ts`
- `apps/app/src/features/markdown/editor/codemirror/task/taskEngagement.ts`
- `apps/app/src/features/markdown/editor/codemirror/task/taskMarkerCreation.ts`
- `apps/app/src/features/markdown/editor/codemirror/tripleClickLineSelection.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/WikiLinkWidget.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkActivation.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkAutocomplete.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkCompletionRow.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkCompletionSource.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkDecorations.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkEngagement.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkLivePreview.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkMouseHandlers.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkResolution.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkSerialize.ts`
- `apps/app/src/features/markdown/editor/codemirror/wikilink/wikiLinkSuggestion.ts`
- `apps/app/src/features/markdown/render/CompactMarkdown.css`
- `apps/app/src/features/markdown/render/blocks/pageEmbedResolution.ts`
- `apps/app/src/features/markdown/render/blocks/selectCompactBlock.ts`
- `apps/app/src/features/markdown/render/extractPreviewBlocks.ts`
- `apps/app/src/features/markdown/render/inlineSpan.ts`
- `apps/app/src/features/markdown/render/renderCompactMarkdown.tsx`
- `apps/app/src/features/markdown/render/renderMarkdownBlocks.tsx`
- `apps/app/src/features/markdown/render/sharedMarkdownParser.ts`
- `apps/app/src/features/markdown/render/tokenizeCompactMarkdown.ts`

### apps/app/src/features/notes (53)

- `apps/app/src/features/notes/helpers/applyTemplateToNote.ts`
- `apps/app/src/features/notes/helpers/archiveWithUndo.ts`
- `apps/app/src/features/notes/helpers/buildAssetMenuHandlers.ts`
- `apps/app/src/features/notes/helpers/buildCoverFolderItems.ts`
- `apps/app/src/features/notes/helpers/buildCoverNoteItems.ts`
- `apps/app/src/features/notes/helpers/buildFolderMenuHandlers.ts`
- `apps/app/src/features/notes/helpers/buildMoveDestinationItems.ts`
- `apps/app/src/features/notes/helpers/buildMoveDropActions.ts`
- `apps/app/src/features/notes/helpers/buildNoteLocationFolders.ts`
- `apps/app/src/features/notes/helpers/buildNoteRowActions.ts`
- `apps/app/src/features/notes/helpers/buildPageMenuHandlers.ts`
- `apps/app/src/features/notes/helpers/countFolderItems.ts`
- `apps/app/src/features/notes/helpers/createAndOpenFolder.ts`
- `apps/app/src/features/notes/helpers/createFolderInZone.ts`
- `apps/app/src/features/notes/helpers/createLocationActions.ts`
- `apps/app/src/features/notes/helpers/createNote.ts`
- `apps/app/src/features/notes/helpers/createNoteFromTemplate.ts`
- `apps/app/src/features/notes/helpers/createTemplate.ts`
- `apps/app/src/features/notes/helpers/createTemplateFromPage.ts`
- `apps/app/src/features/notes/helpers/deleteAllArchived.ts`
- `apps/app/src/features/notes/helpers/duplicateAndOpenPage.ts`
- `apps/app/src/features/notes/helpers/folderActionConfirmation.ts`
- `apps/app/src/features/notes/helpers/getFavoriteItems.ts`
- `apps/app/src/features/notes/helpers/reportMoveFailure.ts`
- `apps/app/src/features/notes/helpers/resolveDefaultTemplateId.ts`
- `apps/app/src/features/notes/helpers/saveToVaultFeedback.ts`
- `apps/app/src/features/notes/helpers/templateSuggestions.ts`
- `apps/app/src/features/notes/helpers/uploadAssets.ts`
- `apps/app/src/features/notes/models/FavoriteItem.ts`
- `apps/app/src/features/notes/shortcuts/NewFolderContent.css`
- `apps/app/src/features/notes/shortcuts/NewFolderContent.tsx`
- `apps/app/src/features/notes/shortcuts/NewFolderDialog.tsx`
- `apps/app/src/features/notes/shortcuts/NotesShortcuts.tsx`
- `apps/app/src/features/notes/shortcuts/buildNotesShortcutHandler.ts`
- `apps/app/src/features/notes/shortcuts/notesShortcuts.config.ts`
- `apps/app/src/features/notes/sidebar/FavoriteList.tsx`
- `apps/app/src/features/notes/sidebar/Folder.css`
- `apps/app/src/features/notes/sidebar/Folder.tsx`
- `apps/app/src/features/notes/sidebar/FolderLeading.tsx`
- `apps/app/src/features/notes/sidebar/FolderTree.tsx`
- `apps/app/src/features/notes/sidebar/Note.css`
- `apps/app/src/features/notes/sidebar/Note.tsx`
- `apps/app/src/features/notes/sidebar/Resource.css`
- `apps/app/src/features/notes/sidebar/Resource.tsx`
- `apps/app/src/features/notes/sidebar/Sidebar.Notes.tsx`
- `apps/app/src/features/notes/sidebar/dragRevealStore.ts`
- `apps/app/src/features/notes/sidebar/dropTarget.ts`
- `apps/app/src/features/notes/sidebar/dropTargetStore.tsx`
- `apps/app/src/features/notes/sidebar/executeDrop.ts`
- `apps/app/src/features/notes/sidebar/sidebarOrderActions.ts`
- `apps/app/src/features/notes/sidebar/sidebarSort.ts`
- `apps/app/src/features/notes/sidebar/useDropTargetTracking.ts`
- `apps/app/src/features/notes/topbar/archiveTopBarMenu.config.ts`

### apps/app/src/features/pdf (12)

- `apps/app/src/features/pdf/PdfOverlay.css`
- `apps/app/src/features/pdf/PdfOverlay.tsx`
- `apps/app/src/features/pdf/PdfPageCanvas.tsx`
- `apps/app/src/features/pdf/PdfViewer.css`
- `apps/app/src/features/pdf/PdfViewer.tsx`
- `apps/app/src/features/pdf/PdfViewerMoreActions.tsx`
- `apps/app/src/features/pdf/pdfFitWidth.ts`
- `apps/app/src/features/pdf/pdfPageRenderer.ts`
- `apps/app/src/features/pdf/pdfThumbnail.ts`
- `apps/app/src/features/pdf/pdfWorker.ts`
- `apps/app/src/features/pdf/pdfZoom.ts`
- `apps/app/src/features/pdf/usePdfDocument.ts`

### apps/app/src/features/search (2)

- `apps/app/src/features/search/SearchOverlay.css`
- `apps/app/src/features/search/SearchOverlay.tsx`

### apps/app/src/features/settings (56)

- `apps/app/src/features/settings/Settings.css`
- `apps/app/src/features/settings/Settings.tsx`
- `apps/app/src/features/settings/SettingsDialogState.tsx`
- `apps/app/src/features/settings/allow-moving-assets-setting/AllowMovingAssetsSetting.tsx`
- `apps/app/src/features/settings/assets-setting/ShowAssetsInFoldersSetting.tsx`
- `apps/app/src/features/settings/auto-delete-archived-setting/AutoDeleteArchivedSetting.tsx`
- `apps/app/src/features/settings/auto-delete-unused-tags-setting/AutoDeleteUnusedTagsSetting.tsx`
- `apps/app/src/features/settings/cover-position-setting/CoverPositionSetting.tsx`
- `apps/app/src/features/settings/daily-notes-setting/ShowDailyNoteEmojiSetting.tsx`
- `apps/app/src/features/settings/date-format-setting/DateFormatSetting.tsx`
- `apps/app/src/features/settings/default-note-location-setting/DefaultNoteLocationSetting.tsx`
- `apps/app/src/features/settings/folder-items-setting/FolderItemsSetting.tsx`
- `apps/app/src/features/settings/get-support-page/GetSupportPage.tsx`
- `apps/app/src/features/settings/header-separator-setting/HeaderSeparatorSetting.tsx`
- `apps/app/src/features/settings/header-separator-style-setting/HeaderSeparatorStyleSetting.css`
- `apps/app/src/features/settings/header-separator-style-setting/HeaderSeparatorStyleSetting.tsx`
- `apps/app/src/features/settings/item-limit-setting/ItemLimitSetting.tsx`
- `apps/app/src/features/settings/launch-at-login-setting/LaunchAtLoginSetting.tsx`
- `apps/app/src/features/settings/markdown-setting/EnableEmojiListsSetting.tsx`
- `apps/app/src/features/settings/markdown-setting/MarkdownItalicFontSetting.tsx`
- `apps/app/src/features/settings/markdown-setting/PreferClutterQuoteSyntaxSetting.tsx`
- `apps/app/src/features/settings/markdown-setting/PreserveBulletStyleSetting.tsx`
- `apps/app/src/features/settings/preferred-templates/PreferredTemplates.css`
- `apps/app/src/features/settings/preferred-templates/PreferredTemplates.tsx`
- `apps/app/src/features/settings/references-setting/ShowReferencesAutomaticallySetting.tsx`
- `apps/app/src/features/settings/reset-settings/ResetSettings.tsx`
- `apps/app/src/features/settings/reset-settings/resetAppPreferences.ts`
- `apps/app/src/features/settings/reset-settings/resetSettingsToDefaults.ts`
- `apps/app/src/features/settings/settings-entry/SettingsChoice.tsx`
- `apps/app/src/features/settings/settings-entry/SettingsEntry.css`
- `apps/app/src/features/settings/settings-entry/SettingsEntry.tsx`
- `apps/app/src/features/settings/settings-group/SettingsGroup.css`
- `apps/app/src/features/settings/settings-group/SettingsGroup.tsx`
- `apps/app/src/features/settings/settings-page/SettingsPage.css`
- `apps/app/src/features/settings/settings-page/SettingsPage.tsx`
- `apps/app/src/features/settings/settings-section/SettingsSection.css`
- `apps/app/src/features/settings/settings-section/SettingsSection.tsx`
- `apps/app/src/features/settings/settings-sidebar/SettingsSidebar.css`
- `apps/app/src/features/settings/settings-sidebar/SettingsSidebar.tsx`
- `apps/app/src/features/settings/show-tag-emojis-setting/ShowTagEmojisSetting.tsx`
- `apps/app/src/features/settings/space-page/SpacePage.css`
- `apps/app/src/features/settings/space-page/SpacePage.tsx`
- `apps/app/src/features/settings/space-settings/SpaceSettingsSource.ts`
- `apps/app/src/features/settings/startup-setting/StartupSetting.tsx`
- `apps/app/src/features/settings/startup-setting/startupPreference.ts`
- `apps/app/src/features/settings/support-page/SupportPage.css`
- `apps/app/src/features/settings/support-page/SupportPage.tsx`
- `apps/app/src/features/settings/tasks-setting/DefaultTaskLocationSetting.tsx`
- `apps/app/src/features/settings/tasks-setting/GroupTasksByDueDateSetting.tsx`
- `apps/app/src/features/settings/tasks-setting/TaskItemsSetting.tsx`
- `apps/app/src/features/settings/templates-setting/ApplyTemplateCoverSetting.tsx`
- `apps/app/src/features/settings/templates-setting/ApplyTemplateIconSetting.tsx`
- `apps/app/src/features/settings/templates-setting/ShowTemplateSuggestionsSetting.tsx`
- `apps/app/src/features/settings/theme-setting/ThemeSetting.tsx`
- `apps/app/src/features/settings/updates-setting/DirectUpdatesSetting.tsx`
- `apps/app/src/features/settings/week-start-setting/WeekStartSetting.tsx`

### apps/app/src/features/tags (18)

- `apps/app/src/features/tags/helpers/buildTagLineMenu.ts`
- `apps/app/src/features/tags/helpers/buildTagMenuHandlers.ts`
- `apps/app/src/features/tags/helpers/createNoteForTag.ts`
- `apps/app/src/features/tags/helpers/groupTagsByFavorite.ts`
- `apps/app/src/features/tags/helpers/pendingTagRename.ts`
- `apps/app/src/features/tags/helpers/renderTags.tsx`
- `apps/app/src/features/tags/helpers/tagBatchFeedback.ts`
- `apps/app/src/features/tags/shortcuts/NewTagContent.css`
- `apps/app/src/features/tags/shortcuts/NewTagContent.tsx`
- `apps/app/src/features/tags/shortcuts/NewTagDialog.tsx`
- `apps/app/src/features/tags/shortcuts/TagsShortcuts.tsx`
- `apps/app/src/features/tags/shortcuts/tagsShortcuts.config.ts`
- `apps/app/src/features/tags/sidebar/Sidebar.Tags.tsx`
- `apps/app/src/features/tags/sidebar/Tag.css`
- `apps/app/src/features/tags/sidebar/Tag.tsx`
- `apps/app/src/features/tags/sidebar/TagContextEntry.css`
- `apps/app/src/features/tags/sidebar/TagContextEntry.tsx`
- `apps/app/src/features/tags/sidebar/TagLeading.tsx`

### apps/app/src/features/tasks (28)

- `apps/app/src/features/tasks/helpers/buildTaskMenu.ts`
- `apps/app/src/features/tasks/helpers/createTask.ts`
- `apps/app/src/features/tasks/helpers/createTaskActions.ts`
- `apps/app/src/features/tasks/helpers/formatTaskDueDate.ts`
- `apps/app/src/features/tasks/helpers/formatTaskTitle.ts`
- `apps/app/src/features/tasks/helpers/getCompletedTasks.ts`
- `apps/app/src/features/tasks/helpers/groupByTaskDueDate.ts`
- `apps/app/src/features/tasks/helpers/groupTasks.ts`
- `apps/app/src/features/tasks/helpers/renderTasksByDate.css`
- `apps/app/src/features/tasks/helpers/renderTasksByDate.tsx`
- `apps/app/src/features/tasks/helpers/taskDueDate.ts`
- `apps/app/src/features/tasks/helpers/taskPropertyValues.ts`
- `apps/app/src/features/tasks/helpers/tasksForView.ts`
- `apps/app/src/features/tasks/page/TaskDueDateButton.tsx`
- `apps/app/src/features/tasks/page/TaskTitleActions.tsx`
- `apps/app/src/features/tasks/page/TasksCollectionBody.tsx`
- `apps/app/src/features/tasks/page/TasksTabs.tsx`
- `apps/app/src/features/tasks/shortcuts/EditTaskDialog.tsx`
- `apps/app/src/features/tasks/shortcuts/NewTaskContent.css`
- `apps/app/src/features/tasks/shortcuts/NewTaskContent.tsx`
- `apps/app/src/features/tasks/shortcuts/NewTaskDialog.tsx`
- `apps/app/src/features/tasks/shortcuts/TasksShortcuts.tsx`
- `apps/app/src/features/tasks/shortcuts/buildTasksShortcutHandler.ts`
- `apps/app/src/features/tasks/shortcuts/tasksShortcuts.config.ts`
- `apps/app/src/features/tasks/sidebar/Sidebar.Tasks.tsx`
- `apps/app/src/features/tasks/sidebar/Task.css`
- `apps/app/src/features/tasks/sidebar/Task.tsx`
- `apps/app/src/features/tasks/sidebar/TaskDatePicker.tsx`

### apps/app/src/shared (66)

- `apps/app/src/shared/helpers/appFetch.ts`
- `apps/app/src/shared/helpers/applyTemplateCoverPreference.ts`
- `apps/app/src/shared/helpers/applyTemplateIconPreference.ts`
- `apps/app/src/shared/helpers/copyImageToClipboard.ts`
- `apps/app/src/shared/helpers/copyTextToClipboard.ts`
- `apps/app/src/shared/helpers/copyWithFeedback.ts`
- `apps/app/src/shared/helpers/defaultTaskLocationPreference.ts`
- `apps/app/src/shared/helpers/downloadRemoteBytes.ts`
- `apps/app/src/shared/helpers/downloadRemoteImage.ts`
- `apps/app/src/shared/helpers/downloadResource.ts`
- `apps/app/src/shared/helpers/downloadTextFile.ts`
- `apps/app/src/shared/helpers/enableEmojiListsPreference.ts`
- `apps/app/src/shared/helpers/fileSize.ts`
- `apps/app/src/shared/helpers/flashRevealHighlight.ts`
- `apps/app/src/shared/helpers/folderItemLimitPreference.ts`
- `apps/app/src/shared/helpers/groupTasksByDueDatePreference.ts`
- `apps/app/src/shared/helpers/launchAtLoginPreference.ts`
- `apps/app/src/shared/helpers/legacyAppSettings.ts`
- `apps/app/src/shared/helpers/markdownItalicFontPreference.ts`
- `apps/app/src/shared/helpers/matchesSearchText.ts`
- `apps/app/src/shared/helpers/nativeExport.ts`
- `apps/app/src/shared/helpers/openExternalUrl.ts`
- `apps/app/src/shared/helpers/parseWebUrl.ts`
- `apps/app/src/shared/helpers/preferClutterQuoteSyntaxPreference.ts`
- `apps/app/src/shared/helpers/preserveBulletStylePreference.ts`
- `apps/app/src/shared/helpers/revealInFinder.ts`
- `apps/app/src/shared/helpers/scrollRowIntoView.ts`
- `apps/app/src/shared/helpers/showAssetsInFoldersPreference.ts`
- `apps/app/src/shared/helpers/showDailyNoteEmojiPreference.ts`
- `apps/app/src/shared/helpers/showReferencesAutomaticallyPreference.ts`
- `apps/app/src/shared/helpers/showTagEmojisPreference.ts`
- `apps/app/src/shared/helpers/showTemplateSuggestionsPreference.ts`
- `apps/app/src/shared/helpers/storedPreference.ts`
- `apps/app/src/shared/helpers/taskItemLimitPreference.ts`
- `apps/app/src/shared/helpers/time/calendarMath.ts`
- `apps/app/src/shared/helpers/time/compare.ts`
- `apps/app/src/shared/helpers/time/dateDisplay.ts`
- `apps/app/src/shared/helpers/time/dateFormatPreference.ts`
- `apps/app/src/shared/helpers/time/dateLocale.ts`
- `apps/app/src/shared/helpers/time/dateReference.ts`
- `apps/app/src/shared/helpers/time/format.ts`
- `apps/app/src/shared/helpers/time/helpers/isValidCalendarDate.ts`
- `apps/app/src/shared/helpers/time/helpers/toDate.ts`
- `apps/app/src/shared/helpers/time/helpers/toISODate.ts`
- `apps/app/src/shared/helpers/time/index.ts`
- `apps/app/src/shared/helpers/time/math.ts`
- `apps/app/src/shared/helpers/time/parseDateInput.ts`
- `apps/app/src/shared/helpers/time/types.ts`
- `apps/app/src/shared/helpers/waitForImage.ts`
- `apps/app/src/shared/hooks/useFileDropTarget.tsx`
- `apps/app/src/shared/icon/AppIcon.css`
- `apps/app/src/shared/icon/AppIcon.tsx`
- `apps/app/src/shared/icon/iconRegistry.ts`
- `apps/app/src/shared/icon/index.ts`
- `apps/app/src/shared/icon/svg/calendar-today.tsx`
- `apps/app/src/shared/icon/systemIconSvg.ts`
- `apps/app/src/shared/icon/types.ts`
- `apps/app/src/shared/interaction/buildActivationProps.ts`
- `apps/app/src/shared/interaction/dragAutoScroll.ts`
- `apps/app/src/shared/interaction/index.ts`
- `apps/app/src/shared/interaction/multiSelectClick.ts`
- `apps/app/src/shared/interaction/platform.ts`
- `apps/app/src/shared/interaction/pointerDrag.css`
- `apps/app/src/shared/interaction/usePointerDrag.ts`
- `apps/app/src/shared/testing/pinDateFormat.ts`
- `apps/app/src/shared/testing/selectors.ts`

### apps/app/src/vite-env.d.ts (1)

- `apps/app/src/vite-env.d.ts`

### apps/native-verify (4)

- `apps/native-verify/Cargo.toml`
- `apps/native-verify/build.rs`
- `apps/native-verify/crash-loop.sh`
- `apps/native-verify/tauri.conf.json`

### apps/native-verify/capabilities (1)

- `apps/native-verify/capabilities/default.json`

### apps/native-verify/dist (1)

- `apps/native-verify/dist/index.html`

### apps/native-verify/src (1)

- `apps/native-verify/src/main.rs`

### docs (1)

- `docs/third-party-dependency-inventory.json`

### docs/public-site (1)

- `docs/public-site/index.html`

### docs/public-site/contact (1)

- `docs/public-site/contact/index.html`

### docs/public-site/privacy (1)

- `docs/public-site/privacy/index.html`

### packages/automation (2)

- `packages/automation/package.json`
- `packages/automation/wdio.conf.ts`

### packages/automation/atomic-test (6)

- `packages/automation/atomic-test/build-isolated-app.sh`
- `packages/automation/atomic-test/isolation.ts`
- `packages/automation/atomic-test/run-matrix.sh`
- `packages/automation/atomic-test/run.sh`
- `packages/automation/atomic-test/specs/helpers.ts`
- `packages/automation/atomic-test/wdio.atomic.conf.ts`

### packages/automation/bootstrap (1)

- `packages/automation/bootstrap/session.ts`

### packages/automation/sandbox-test (14)

- `packages/automation/sandbox-test/specs-accept/common.ts`
- `packages/automation/sandbox-test/specs-final/common.ts`
- `packages/automation/sandbox-test/specs-trash/common.ts`
- `packages/automation/sandbox-test/specs-trash/scenarios.ts`
- `packages/automation/sandbox-test/specs/helpers.ts`
- `packages/automation/sandbox-test/specs/sandboxIsolation.ts`
- `packages/automation/sandbox-test/tools/clean-and-run.sh`
- `packages/automation/sandbox-test/tools/run-sandbox.sh`
- `packages/automation/sandbox-test/tools/run-trash.sh`
- `packages/automation/sandbox-test/tools/safekey.sh`
- `packages/automation/sandbox-test/tools/seq-final.sh`
- `packages/automation/sandbox-test/tools/seq2.sh`
- `packages/automation/sandbox-test/tools/tauri.sbx.json`
- `packages/automation/sandbox-test/wdio.sandbox.conf.ts`

### workers/unsplash-proxy (3)

- `workers/unsplash-proxy/package.json`
- `workers/unsplash-proxy/tsconfig.json`
- `workers/unsplash-proxy/wrangler.toml`

### workers/unsplash-proxy/src (3)

- `workers/unsplash-proxy/src/index.ts`
- `workers/unsplash-proxy/src/sanitize.ts`
- `workers/unsplash-proxy/src/validation.ts`

### workers/unsplash-proxy/test (1)

- `workers/unsplash-proxy/test/support.ts`

### workers/updates (3)

- `workers/updates/package.json`
- `workers/updates/tsconfig.json`
- `workers/updates/wrangler.toml`

### workers/updates/src (2)

- `workers/updates/src/index.ts`
- `workers/updates/src/installer.ts`
