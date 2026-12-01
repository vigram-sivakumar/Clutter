# Compact Markdown — target-state plan

Status: planning only, 2026-11-29. Owner approved the Daily Note and tag-context UX below, and the direction of isolating Compact Markdown to sidebar and collection list/table views. Other design decisions are proposals unless explicitly marked approved. No runtime implementation or milestone acceptance.

Baseline for this planning update: `30bc27a2e732a56704ed4951f1f00865cf0f517c` on `testing/architecture-phase-11-indexing`. This is a source inspection baseline, not a verified runtime checkpoint. Coordinate with the M3 editor/platform work in [the architecture progress ledger](architecture-simplification-progress.md); do not interrupt the outstanding M2 verification/admission work.

## Approved UX: select content before formatting

There are two independent responsibilities: content selection chooses the source region appropriate to the surface; Compact Markdown projects that region into a single readable string. The formatter does not choose a document block, group tag occurrences, or infer sentence boundaries. A “sentence” here means readable selected content, not a grammatical sentence split by punctuation.

| Surface | Content selection |
| --- | --- |
| Notes sidebar | Existing note title/label policy. |
| Daily Notes sidebar | Existing description precedence, otherwise first meaningful top-level content block; skip tables, fenced code and unlabelled dividers. Keep existing heading/list/quote and labelled-divider selection behaviour. |
| Tasks sidebar and applicable collection rows | Existing task content and due-date policy. |
| Tags sidebar and Tags collection list/table | Existing matching line outside tables; inside a recognised table, only the cell containing the matching tag. |
| Regular note collection titles | Retain existing title strings. |

Daily Note example:

```markdown
| Activity | Status |
| --- | --- |
| Review architecture #work | Completed |
| Update components #design | Pending |

Discuss implementation with the team.
```

With no description, the Daily Note preview is “Discuss implementation with the team.” A table is structured data, not a summary. For a table-only Daily Note, retain the existing empty-body label/placeholder behaviour pending an explicit decision on a first-cell fallback. Do not introduce a new fallback by implication. Description remains a plain metadata field, not Markdown-parsed.

### Approved tag-context granularity

For the example above, expanding #work or opening its collection shows “Review architecture #work”; #design shows “Update components #design”. Neither includes the sibling Status cell, the header, table separators or unrelated cells.

```markdown
| Activity | Remarks |
| --- | --- |
| Review design #work #work | Discuss with team #work |
| Review design #work #work | No action |
```

The #work context list contains three entries in source order: “Review design #work #work”, “Discuss with team #work”, “Review design #work #work”. The first and third are distinct source cells even though their display strings match.

- Group repeated occurrences of the same tag within one cell into one entry carrying every exact occurrence range.
- Distinct cells produce distinct entries, including cells on the same row or with identical text. The same rule applies to header cells.
- Retain ordinary non-table line grouping and frontmatter-only note membership, ordering and unique-note count semantics. Do not silently expand line context to entire paragraphs, lists or quotes.
- Tags sidebar and both collection layouts share the same context projection and readable string. Keep the existing context icon, Source property and row/menu interaction; these are not part of the string.
- Open/Show in note uses the originating source snapshot and exact matched occurrence ranges; stale identity refuses an incorrect reveal under ADR-081. Do not resolve by display text or reinterpret offsets after formatting.

## Architecture and ownership

Current source evidence: `core/presentation/getTagLineContexts.ts` groups recognised tag spans by physical line, and `EffectivePageState.getTagChildren()` supplies the result to both tag surfaces. `getDailyNotePrimaryDisplayText.ts` already delegates to `selectCompactBlock.ts` to skip structural blocks but passes marker-stripped Markdown onwards for a second parse. `TagContextEntry.tsx` and `toNoteTagContent.tsx` use the rich Compact renderer. These are the existing owners to extend or migrate, not parallel consumers to patch.

Use the existing grammar and source-aware table model to identify the actual containing cell (including header cells, escaped pipes and supported imported tables). Use the full source context/snapshot rather than reparsing an isolated raw row or cell as a top-level document. Only a recognised tag occurrence inside a recognised cell qualifies; a pipe inside literal text or a fenced/code example does not establish table membership. Reuse shared grammar and existing table coordinate/transport semantics; no second parser, manual pipe splitting, regex Markdown stripping, new index, or per-view context extraction. Review the exact shared dependency placement before implementation: core must not depend upwards on UI, and the existing core-to-feature compact-block dependency must not expand. Change the shared context model/name if needed so its contract is not misleadingly limited to a physical line. Preserve the exact body snapshot, source-coordinate ranges, ordering and membership supplied by EffectivePageState.

The compact projection should flatten readable formatting containers generically, omit structural markers and obtain semantic labels from existing semantic owners. Unknown/literal text remains literal. New semantic constructs may need a label in the shared interpretation layer, not a separate Compact renderer. A string is not source identity and must never be persisted or used to reconstruct source offsets. Prefer parse reuse over a select/strip/reparse pipeline; no performance claim without measurement.

## Proposed target-state boundaries and sequence

1. **References isolation.** Preserve existing read-only CodeMirror rendering; all valid Embed nodes (`![[...]]`) use the existing WikiLink presentation in References, including assets and unresolved/ambiguous targets. Introduce an explicit presentation policy in the existing editor rendering owner; normal editors and note embeds retain embed mode. Never rewrite source. Reuse media alias/dimension semantics; preserve ordinary Markdown images, exact occurrence ranges, source reveal, task toggles and display preferences. Retain the existing bounded-work limit until a separate reference-specific fallback is agreed. Remove eager Compact fallback creation and the Compact dependency after replacement. Verify relevant table paths without altering the production table interaction engine.
2. **Card preview isolation.** Move existing rich inline presentation consumed by `renderMarkdownBlocks.tsx` into its appropriate rich preview owner; preserve the visual contract, bounded work and shared semantic utilities. Do not introduce another Markdown parser or preview engine.
3. **Shared content selection.** Implement approved Daily Note and tag context rules above, in existing owners. Use source ranges and syntax context, not ad hoc syntax rules in each view. Preserve task/note/title policies and existing ADR-081 membership/provenance.
4. **Compact string projection and consumer migration.** Replace React output with a pure presentation string contract (proposed name `formatCompactMarkdown`). Existing title container owns typography, truncation and interaction. Inventory Notes/Daily Notes/Tasks/Tags sidebar, applicable task collection rows and Tags collection list/table; ordinary note titles remain strings. Separate semantic reading from visual styling. No per-token DOM wrappers; no React/HTML/widgets in the formatter.
5. **Retirement and verification.** Remove obsolete compact React paths, reference-only flags and CSS once every rich consumer is migrated; do not uncomment intentionally disabled CSS or carry forward unscoped selectors. Migrate behavioural tests; remove implementation-specific expectations only when the old behaviour is explicitly superseded. Preserve editor/table semantics and card appearance. No half-migrated production path.

Open decisions: exact table-only Daily Note fallback beyond the existing placeholder, oversized/unavailable reference fallback visual contract, retirement of independently clickable URLs and italic appearance in Compact entries (strict string cannot preserve those), and exact internal API/type/module shape. These are not implicitly approved by the Daily Note/tag UX decision. Ordinary tag contexts outside tables stay line-based unless separately agreed.

## Acceptance and verification

Post-migration UI/Features responsibility (spec §12), existing EffectivePageState/body provenance (ADR-081), grammar and DocumentEditing contracts (§9), existing References display rules (ADR-052/053), editor architecture decisions and Markdown DOM agreement. No new service, facade, persistent model, write path, parser, selection owner or frozen API amendment assumed. Follow AGENTS.md, CLAUDE.md, architecture rules 5–8, 10, 13–14, compliance checklist and implementation rulebook §§1–7. If an amendment is needed, stop and propose it before implementation. No durability-stage change.

Required regression cases: Daily Note description precedence, table before meaningful content, table-only placeholder, nested formatting/semantic labels; tag in a body or header cell, two cells on one row, repeated tag within one cell, identical text in distinct cells, escaped pipes/WikiLink aliases, code/escaped non-occurrences, current unsaved edit/removal and undo, same-id replacement and stale reveal refusal, exact source order/ranges and note count, sidebar/list/table parity, existing frontmatter-only and non-table grouping. Test shared context projection and real UI entrypoints, not just formatter output. References must exercise resolved/unresolved note and asset embeds, aliases/dimensions, ordinary Markdown image, syntax precedence, long/missing fallback and original source fidelity. Card and main editor/table regressions remain mandatory. Verify no unwanted compact wrapper or token CSS remains in migrated title DOM.

Use bounded internal steps with type checking and complete affected dependent suites, then coherent batch production build, full app regression and applicable native Tauri/WebKit verification under rulebook §7. Native smoke includes tag navigation to correct cell/occurrence, live updates and row interactions, Daily Note preview/truncation, references and unchanged editor/table contract. Measure rendering/allocation/parse work and memory on representative workloads; do not infer speed from DOM reduction alone. No promotion or release without exact verified tree and owner approval.

This document records planning decisions only. It does not change the frozen architecture specification or certify any outstanding runtime candidate.

## M3 entry — promoted M1/M2 baseline (2026-11-30)

Owner local main synchronised to `c566a7c0175bbad6f25877d033a858364a879c73`, clean; remote main verified identical. Full runtime baseline: 18,353 tests/970 files, manual pass reported, M2 promotion recorded. Begin M3 on existing isolated programme testing branch to avoid redundant branches; main remains unchanged until acceptance. Additional native independent-process/fault-injection coverage remains explicitly unconfirmed, tracked for M4/M5. This checkpoint is source review/planning, not implementation acceptance.

### M3a reference rendering inventory and implementation boundary

- `PageReferences.tsx` constructs both the compact child and read-only CM6 preview; `ReferenceEntry` chooses the preview at render time, so the compact React tree has already been built. `extractReferenceLine.ts` uses a substring regex `!\\[\\[` to exclude all apparent embeds (including literal syntax) from preview, and retains a 1500-character line work limit. Task rows have their own containsEmbed check. Replace both embed exclusions by the same actual syntax-aware rendering policy, not a text substitution in source or a regex-based fallback. Preserve original source snapshots/occurrence ranges, row activation, task toggle, preview non-interactivity, trimming and existing ordinary Markdown media semantics.
- `ReferencePreview.tsx` builds a shared permanently read-only extension configuration via `buildEditorExtensions`. Normal page editor and nested note embeds use this same builder; default embed behavior must remain intact. Introduce an explicit References-only embed presentation mode in the existing shared extension/decorations owners; never create a second parser or independently resolve WikiLinks in a view component. `embedLivePreview` owns actual Embed-node traversal and media classification; `wikiLinkDecorations.renderWikiLink` owns scanning/resolution/widget construction for WikiLinks. Prefer extracting/reusing the parsed-target widget construction so valid Embed nodes can use identical WikiLink DOM without fabricating a source WikiLink or changing offsets. Reuse `resolveEmbedAliasFields` for presentation tokens vs display alias; check resolver eligibility for resources, unresolved and ambiguous targets. Do not render embedded note/PDF/image content in References; ordinary Markdown images remain unaffected. Verify strikethrough ownership, semantic precedence, literal/incomplete embeds, repeated resolution refresh, bounded work and source fidelity. Table static inline rendering has its own presentation path through `renderInlineMarkdown.ts` and the existing WikiLink factory; audit whether the policy needs propagation through read-only table rendering before claiming parity. No new table engine or interaction owner.
- `renderMarkdownBlocks.tsx` imports `renderCompactSpans` and `CompactMarkdownResolvers` from the rich Compact implementation. Preserve rich card styling/image handling and shared semantic label resolution by moving the existing rich rendering implementation to the appropriate rich preview owner before replacing compact entry rendering with a string. Do not copy span-rendering code into parallel consumers.
- Proposed bounded fallback for oversized/unavailable reference preview: use existing excerpt as plain, inert, truncated text in the existing reference body container, computed only in the fallback branch. No Compact renderer dependency or new parser; use same 1500-character limit for ordinary and task preview creation; never truncate/rewrite persisted Markdown or reveal coordinates. This is a proposed visual contract (raw syntax may be visible), not an implicitly approved choice. Existing table-only Daily Note placeholder and ordinary tag line policy stay unchanged. Strict single-string Compact removes per-token visuals and URL activation; retain as explicit design consequence to approve before final migration. M3a may proceed after confirming fallback; audit full editor contracts, table paths and all consumers at implementation step, then affected and consolidated native/full gates. No runtime change in this checkpoint.

### M3a implementation decision and candidate (2026-11-30)

Owner approved proceeding after the proposed plain-text fallback. Use one 1500-character eligibility policy for note and task reference previews. Actual parsed Embed nodes use existing WikiLink widget and resolver under an immutable References view policy, excluding embed media/nested view extension only there. Presentation dimensions are not aliases; unresolved and ambiguous embeds use literal `[[target]]` labels. Shared strike range owner protects valid projected embeds only when this view uses WikiLink presentation; the existing static table inline painter receives the same policy. Preserve ordinary Markdown images, default editor, rich card rendering, source/reveal and table interaction engine. Remove reference-only media resolver wiring, substring embed exclusion and eager Compact rendering. Fallback is inert plain text clipped by existing CSS. Keep legacy Compact flags for M3e until rich consumer migration. Superseded reference tests migrated; add resolved/unresolved/ambiguous/alias/dimensions/strike/table source-preservation cases. No local execution. Affected build/editor/reference/renderer tests and full/native acceptance required; no main promotion.

### M3b extraction and M3c/d combined migration boundary (2026-11-30)

M3b: move the existing React rich inline span painter, its resolution type and CSS import to `renderRichMarkdownSpans.tsx`. Card block renderer, NotePageCanvas and NotePreviewResolvers import the rich owner directly; existing compact renderer becomes a transitional adapter, not a second implementation. No class name, visual, image, link, strike or resolver behavior change. Preserve all existing CSS (including manually commented declarations and card canvas selectors); rename/scope/retire obsolete Compact classes only after consumer migration, not while two surfaces still consume them. Existing Compact resolver type remains a temporary alias, removed or narrowed at M3d/e. Existing reference-only embed branch remains pending retirement; no new consumer. Test card/compact behavior against same assertions.

M3c/d must be one coherent batch: selecting a cell and feeding its raw slice into the old first-block parser is not correct for transported WikiLink pipes or source-sensitive syntax. `TagExtractor` delegates to `findTagOccurrences` and core `tagParser`; `EffectivePageState.getTagChildren` already supplies exact BodySnapshot and authoritative ranges. Extend the existing context owner with containing parsed TableCell ranges from the same core grammar (no upward dependency on feature table engine). Compare actual Lezer TableHeader/TableRow/overflow and escaped transport behavior with `snapshotFromTableNode`, which is an editor-specific mutation/projection adapter, not a second grammar. Group by source cell boundary, ordinary non-table line unchanged. Carry source-region context through shared sidebar/collection model; project from original tree/body rather than isolated cell. Preserve exact occurrence ranges and provenance, repeated cells and unique-note membership. Daily Notes already select structural blocks using `selectCompactBlock`; `compactBlockText` currently strips markers and takes first line, and DailyNote.tsx reparses all titles including plain description. Carry a selected source region through the preview path, avoid reparsing and ensure plain description/placeholder stay literal. Audit all consumers of getDailyNotePreviewLabel and tagLine before changing contract. No new persisted state. Combine M3c and M3d when all consumers are migrated in one coherent candidate; do not ship an intermediate isolated-cell reparse. Strict string eliminates per-token URL activation/italic visuals; still an explicitly proposed consequence, confirm before changing those behaviors. M3b automated gate may be targeted to affected render and collection surfaces, then consolidated full/native gate at M3f. No main promotion.

### Owner confirmation — final M3c–e contract (2026-11-30)

Owner explicitly confirmed single-string values sent to Sidebar and Collection list/table, not a Compact Markdown renderer in those surfaces. Remove legacy Compact React renderer, adapters, obsolete CSS, and token-level URL activation/italic formatting; keep rich card painter independently. References remain read-only CodeMirror, actual Embed nodes presented as WikiLinks. Use existing source selection/provenance and semantic interpretation; do not parse isolated table slices or alter source. M3c–e may be combined into one coherent candidate with targeted tests and M3f full/native acceptance, no compromise to coverage. Preserve approved existing placeholder, literal metadata and row-level actions. M3b owner verified 1,314/59, build 5.39s, clean e2724738. No release or promotion.

### M3c–e combined candidate

The sidebar row leaves and collection list/table now receive readable strings from their producer. The old React renderer, CSS, production token adapter, obsolete Reference flag and per-token activation are removed. Rich cards retain their own renderer and scoped styling. Daily Note descriptions are literal; selected body blocks use the shared semantic reader. Tag context grouping follows the original parse tree, cell boundaries and exact ranges, not text equality. Table source transport decoding is shared with the editor. Collection context navigation carries the original BodySnapshot and selected occurrence ranges; stale contexts cannot request a reveal. Existing source membership, row actions and document data remain unchanged. Source review and new regression cases only; local compilation, full automated verification and native acceptance are pending. No main promotion.
