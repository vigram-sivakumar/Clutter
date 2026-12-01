# Documentation restructuring — preparation ledger

**Baseline:** `3768345ac2af63ced653088d256f192f3f714501`. **Branch:** `testing/documentation-restructure`. Owner authorised non-destructive preparation following migration proposal V4. Existing documents and root discovery paths remain binding. This is documentation-only; no architecture decision, runtime, build configuration, tests, legal publication, bundled content or release is changed.

## First checkpoint

The new [wiki entry](README.md) and [architecture index](architecture/README.md) are navigation drafts. Existing spec sections 4, 5 and 9 have been extracted without dropping their original body, except adjusted relative ADR links, under explicit non-authoritative working blocks. New read-model and durability drafts distinguish verified source facts from remaining contract reconciliation. This is a temporary working state; original and new copies must not remain competing authorities after cutover.

## Source reconciliation register

| Existing material | Finding / required treatment | Candidate owner |
|---|---|---|
| Specification §4 | API example omits admitted known-relocation and lifecycle surface; uncertainty/absence needs later ADR reconciliation | [Sync](architecture/sync.md) |
| Specification §5 | API example incomplete; duplicate example must not imply a new writer; preserve admitted guards and exact base/acknowledgement | [Persistence](architecture/persistence.md) |
| Specification §9 | Registry observation no longer pending; exact session and channel APIs and draft/close lifecycle need crosswalk | [Document lifecycle](architecture/document-lifecycle.md) |
| Specification §3 / ADR-003/004 | Rebuildability remains mandatory, not full rebuild after each write; ADR-080/081 amend read ownership | [Read models](architecture/read-models.md) |
| Durability model | CodeMirror history exists; distinguish user undo from persistent revision history; title/description channels and recovery native storage need reconciliation | [Durability](architecture/durability.md) |
| ADR-062, 067, 073 | Distinguish approval, implementation and verification. ADR-073 remains Proposed; do not infer acceptance from source | Decision catalogue (pending) |
| ADR-080–084 | Accepted direction and later implementation/owner evidence in ledger; preserve limitations and exact checkpoint provenance | Decision catalogue (pending) |
| Table help and task help; public support | Stale user guidance; protected product/public content, no incidental edits | Product/distribution (pending) |

## Coverage and remaining gate

This checkpoint does not complete the repository-wide audit. Remaining: all unextracted specification sections and sequences; all embedded ADR/ODR decisions and amendments; subsystem API/test reconciliation, product/editor/design/engineering/testing/distribution specifications, exact file and anchor migration map and all source/comment/test/tool references. Keep historical revision evidence; no obsolete path is removed yet. All original ADR identifiers remain intact, including the missing 075 number (do not invent a record).

Before retirement, review every binding source clause and its destination; report unresolved divergence and obtain owner approval of the complete migration map. Preserve root agent discovery and the entire [mandatory rulebook](implementation-rules.md). Existing architecture enforcement, parser guards, release checks and public-site paths must retain their semantics. Review final diff and run required architecture checks, build, full regression and applicable native checks before explicit fast-forward promotion approval. No release.

**Evidence status:** preparation based on pinned GitHub source and prior owner-reported verification, not a newly executed build or runtime test. Exact source/reference audit and final local acceptance remain outstanding.

## Second checkpoint — core specification coverage

All remaining numbered sections of the pinned specification (1–3, 6/6a/7/8, 10–12), sequence specifications, concluding rationale and task amendments now have temporary extraction destinations. No original source section is deleted. Resource lifecycle has a separate cross-reference draft rather than another full copy of the domain/facade sections.

| Original section | Preparation destination | Reconciliation focus |
|---|---|---|
| 1 | [Platform](architecture/platform.md) | Native per-path lock versus domain scope admission; conditional writer/API |
| 2 | [Ingest](architecture/ingest.md) | Scanner I/O, diagnostic discovery, identity repair and managed Inbox source |
| 3 | [Domain model](architecture/domain-model.md) | Rebuildability, source contributions, resource and library membership |
| 6, 6a, 7 | [Application](architecture/application.md) | Exact facade APIs, live fields, welcome status and existing folder operations |
| 8 | [Navigation](architecture/navigation.md) | Current intents, history, fallback and retired task views |
| 10 | [Spaces and Workspace](architecture/spaces-and-workspace.md) | Session store, legacy Search tab, Space registry and proposed ADR-073 |
| 11 | [Composition root](architecture/composition-root.md) | Startup options, lifecycle admission and composition collaborators |
| 12 | [UI and features](architecture/ui-features.md) | Facade/read ownership, permanent interaction rules |
| Sequences, rationale, task amendments | [Sequences](architecture/sequences.md) | Current cross-owner diagrams and historical evidence placement |

Source-confirmed discrepancies are review items, not approval to change the architecture. Original API examples remain temporarily verbatim with corrected ADR link prefixes, including outdated language. Complete exact API and decision reconciliation during preparation; final authority must not retain duplicate working blocks. This checkpoint is documentation-only; no runtime changes, test changes, new test execution, release or legal/product-content changes. Next: product/editor/design-system and engineering/distribution preparation, then unified decision catalogue and complete reference/cutover audit.

## Third checkpoint — initial product, editor and design-system contracts

Seven new review drafts prepare these families. Source reviewed at the pinned baseline: TasksTabs, tasksForView, projectInlineText, getTagLineContexts, markdownLanguage, markdownGrammarExtensions, tokens, theme, useTheme and markdownIndent. Accepted ADRs and migration records distinguish decisions from source observations. Notable reconciliation: ordinary tag context is physical-line based, Daily Note body preview is first physical line of the selected block, and markdownIndent prose fallback (24px) differs from its expression (28px). No runtime, tests or new decision.

These drafts are partial and do not replace existing authorities. Remaining Batch 1: detailed product/editor/component coverage, architecture/API reconciliation, engineering/testing/distribution. Batch 2: decision/ODR status and clause crosswalk, migration map, agent governance, archive/reference migration. Batch 3: integrity, architecture/regression acceptance and separate main promotion. No local tests executed. Relative file paths were reviewed against fetched source files, repository directory listings and the existing draft indexes; full automated link and anchor validation remains outstanding.

## Fourth checkpoint — engineering, testing and distribution preparation

Five new review drafts identify the current engineering enforcement, app and native verification boundaries, channel and release provenance, security/privacy and licence evidence. Verified source reads: root/app manifests, Vite test configuration, architecture audit flag/exit semantics, Tauri base config, release channel entry point, focused release and Store preflight scripts. Existing rulebook, automation guide, release ODR, security audit, privacy and licence evidence remain authoritative in full. Stale descriptions: app test suite is not unit-only, test:run is a root command, older all-sandboxed packaging is superseded for direct distribution. No workflow, command, test, version, legal text or publication changed. No build or test was run. Full link/anchor and clause crosswalk still pending. Next: detailed contract reconciliation and decision/reference migration; do not retire any original authority before complete approved cutover map.

## Fifth checkpoint — decision inventory

Pinned docs-tree enumeration confirmed 83 numbered ADRs, 11 absent from the old index. All have inventory entries; 16 selected headers were inspected individually, with known amendment/approval discrepancies recorded. The old index is reproduced as historical metadata, never assumed authoritative. ADR-063 is in force despite its stale index; ADR-062, 067 and 073 retain their explicit header qualifications; later accepted ADR-080–084 require implementation/verification crosswalk. ODR/source record inventory identifies decision-bearing research, agreements and ledgers. This is not the complete clause-level decision audit; no original decision was moved, rewritten, retired or newly approved. No tests run. Complete the remaining detailed contract and decision review and migration/reference map before cutover.

### Preparation verification — 1 December 2026

Compared checkpoint `a677789e8b2de8337531d200ff021b8a339278cf` with main `3768345ac2af63ced653088d256f192f3f714501`: five commits ahead, zero behind, 33 added documentation files, no modified/deleted original file and no non-documentation change. Enumerated the complete recursive Git tree (3,205 entries, not truncated). Read all 33 added documents on that exact revision; checked 437 relative Markdown link occurrences against the tree, zero missing file targets and zero read errors. One explicit anchor was checked against the mandatory rulebook section 7 heading. This is a file-link check, not a repository-wide migration/reference or rendered Markdown audit. The original authority and root discovery paths are unchanged. No production build, runtime, native or architecture enforcement command was executed. The remaining detailed contract/decision reconciliation, complete migration map and coordinated cutover are not yet accepted. Keep main and release unchanged.

## Sixth checkpoint — individual ADR first-pass reconciliation

All 83 numbered ADR records have individual first-pass header/decision/amendment review entries and candidate contract owners. This includes the 16 previously inspected headers, now reviewed for decision direction, plus the other 67. The register separates accepted decisions, amended clauses, historical implementation scope, proposed records and later verification evidence. Confirmed stale index entries include ADR-024 (Accepted), ADR-063 (In force), ADR-068 (Superseded), and missing status for ADR-062/065. The embedded visibility amendment labelled ADR-053 in ADR-052 is distinct from the numbered parsed-cache ADR-053; ADR-060 supersedes the hidden-default behaviour. No original identifiers or statuses edited.

Initial ODR amendment chains checked against the pinned source: canonical four-space indentation and heading/fenced-code fold eligibility, with separate embed collapse. The historical three-space keyboard ODR and older list/paragraph fold decisions must not be reintroduced. Architecture final acceptance evidence has been located in the original ledger, distinct from stale pending ADR headers. No runtime edits or test execution. Detailed per-clause extraction, implementation/API/consumer/test validation, full ODR review, archive and reference migration remain outstanding. Existing authority preserved.

## Seventh checkpoint — source-reconciled editor contracts

Three additional editor review drafts cover keyboard/indentation/folding, production table ownership and representative live interactions, and inline visibility/strike ownership. Pinned source inspected: indentation context/keymap, Enter command chain and soft-break tests, structural list range, default keymap, fold semantics, table model/commands/cell transaction/controller/transport/projection/save policy/clipboard, live and boundary test assertions, inline region implementation. Explicitly recorded mismatches: older uniform indentation prose omits the current list safety pass; Shift-Enter still inserts a valid prose hard break (fallback to Enter otherwise); table Enter at the last row preserves the current edit rather than appending; old whole-region inline visibility was superseded by independent participant engagement. These are observations and existing accepted contracts, not new decisions or behaviour changes. The historical table ledger and UX comparisons must be read with later accepted implementation evidence, never removed yet. Full editor ODR clause coverage, source/test crosswalk and migration still outstanding. No build or tests executed.

## Eighth checkpoint — repository file-level migration and governance inventory

Enumerated the full pinned main tree (3,165 entries, not truncated). The new file-level map covers all 161 original docs files (83 numbered ADRs, 18 editor-research files), plus 13 outside-docs Markdown documentation/discovery files. Protected public policy/site, support, licence inventory, bundled welcome content, font notices and signing runbook paths/content remain untouched. Root discovery and permanent AGENTS/CLAUDE/Copilot clauses have a candidate owner crosswalk. No tracked repository-local SKILL.md found. Default-branch code searches confirm live source references to old authority paths; capped results are not exhaustive. The map identifies candidate destinations including not-yet-created contracts. It is explicitly not the final exact clause/anchor/reference map; do not retire or redirect any existing source yet. No runtime, root instructions, tests, public content, tooling or configuration changed. No local execution.

## Ninth checkpoint — facade, persistence, Sync and read-side contract reconciliation

Pinned source reviewed for PageOperations, FolderOperations, ResourceOperations, TagOperations, TaskOperations, EffectivePageState, MembershipSelector, SearchService, PagePersistenceCoordinator, InFlightPaths, VaultSyncService, collection definitions, sidebar sort, system property registry and task classification/grouping. Added current contract sections to existing architecture drafts, preserving original extraction as working evidence, and added product property/tag/collection drafts. Corrected old void move/rename API, restore destination/outcome distinctions, removed rename-folder kind, metadata-only dequeued transform, admission-aware Sync entrypoints, confirmed relocation scope/release ordering and source-provenance refusal rules. Existing tests located, not executed. This is a focused current-source reconciliation, not complete line/consumer coverage or authority cutover. Exact property delete-all helper, full facade signatures/options, all operation/repair/transfer and read-eligibility cases, remaining product/editor decisions and repository-wide inbound references remain to be audited. No runtime or original docs modified.

## Tenth checkpoint — product settings, search, media and action crosswalk

Added four product contract drafts and corrected earlier working text. Source/decision inspection confirmed ADR-074's explicit follow-up makes Inbox the default and reset value (not today's note); propertyLines.deleteAllPropertiesLines retracts listed system keys/values and clears visibility override, despite stale facade comment; Favorites and sidebar now share the action surface profile. SearchService/matchPage implement broader candidate scope, elevated tag baseline and up-to-two edits for long title/alias tokens unlike original ADR-061; later approval provenance is explicitly unresolved, not inferred. MediaImports current root admission, registration-before-reference and lifecycle boundaries captured. Settings app/Space/session/native separation and reset limits captured, no claim of native Login Item reset. Existing source, decisions, public text and root governance untouched. All new/affected relative file targets checked; no local build/tests, no runtime changes. Remaining work includes full product/editor decision and test matrix, exact historical clause/reference disposition, canonical authority cutover and verification.

### Search implementation provenance

Commit 1778d6d7281514a04037cc4b625459e7b01a26b6 explicitly introduced global search across notes, templates, assets and folders and is a verified ancestor of the pinned main. It is implementation history, not sufficient proof of explicit owner approval for every scoring/scope divergence from ADR-061. Keep the search discrepancy open pending precise decision provenance. No runtime changes.

## Eleventh checkpoint — semantic editor contracts and section routing

Pinned grammar, WikiLink/Embed scanner, table transport, serializer, injected resolvers, completion, token engagement, fenced-code registry/actions/coordinates, useDocumentSession and image/note-embed source reviewed. Added semantic tokens, fenced code, media widgets and session/history drafts. Enumerated all 77 top-level editor log sections with pinned line ranges, candidate owners and dispositions. Not a complete clause audit. Recorded later relative-date and alias-label rules, applicable Format action, wrapper retirement, explicit image reveal and history corrections. Exact nested activation, media presentation persistence, history/cache and native/test crosswalk remain open. No original files, runtime or agent instructions changed; no test execution.

## Twelfth checkpoint — full-fidelity engineering and writing governance

Staged complete implementation rulebook, architecture compliance checklist, naming conventions and writing principles at proposed wiki destinations. Reversing the added review banner and the checklist's relative-link relocation reproduces all four pinned source strings exactly. Enumerated all 14 architecture rules and 66 checklist checkbox items; retained original rule numbers, all pre/postflight, §7, risk-based cadence, isolated candidate, table/editor regression and operational clauses. Temporary copies are deliberate and must not remain competing authorities after cutover. Original root instructions and all existing files unchanged. Historical naming/feedback evidence and old path references still require reconciliation; no tests executed. Added preservation gate and linked candidates from their wiki indexes.

## Thirteenth checkpoint — remaining core source crosswalk and specification preservation

Expanded existing architecture drafts, without adding files: Platform interface, Ingest entrypoints, NavigationRouter and Workspace view union, WorkspaceSessionStore snapshot/cadence, DocumentRegistry/DocumentSession/SaveCoordinator, Application startup/shutdown and sequence correction index. Verified all 18 original frozen-specification section bodies are retained in existing working extracts after normalizing relative ADR links and section separator/whitespace boundaries. Exact original line-range/destination mapping recorded in the migration map. This is preservation and focused source verification, not complete clause/consumer/test acceptance. Important distinctions: actual seven filtered-view kinds vs task tab datasets; reserved navigation may ensure infrastructure while Daily Note fallback is draft; lower-level Application.open default last-opened-note differs from UI preference todays-note; lifecycle Clean may still be dirty after newer edit; provider directory duplicate primitive is not product Folder Duplicate. All original authorities remain intact, no source/test/native execution. Full exact operation/feature/failure matrices, all nested decision clauses, reference scan and cutover remain outstanding.

## Fourteenth checkpoint — autosave and durability reconciliation

Inspected the eight original autosave/durability research records at section/decision level and actual FieldEditState, page/folder channel constants/request loops, RecoveryJournal constants/API and RecoveryRecord shape. Consolidated current channel and stage boundaries into existing lifecycle/durability drafts; no new files. Corrected stale void requestSave, unreachable Disposed, single shared dirty/timer proposal, title-as-body-revision, no-undo and transitional self-write claims. Preserved separate research/verification status and explicit remaining transition, recovery and native outcome matrices. No runtime or original authority changed, no tests executed. This is focused reconciliation, not full clause acceptance or permission to retire historical records.
