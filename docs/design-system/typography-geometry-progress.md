# Typography and geometry standardisation — sprint progress

**Status:** all acceptance gates passed on runtime `53960451`; owner approved promotion. Fast-forward integration authorised. Started 2026-12-02. Updated 2026-12-03.

Branch: `testing/ui-typography-standardisation`. Base: `82b192922d7bff99aa0d6e86964e5651048fcda1`. Runtime checkpoint when this ledger was created: `4c7356c793841542fb8b627e2bd7ad031e720f4e`. The agreed design and behavioural impact matrix live in [typography.md](typography.md); this ledger tracks delivery and evidence, not a competing specification. Follow [workflow §7](../engineering/implementation-workflow.md#7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents), including the testing-branch exception. No main merge or release until exact-tree acceptance and explicit owner approval.

## Scope and completion

| Workstream | State | Evidence / remaining work |
| --- | --- | --- |
| UI font sizes | Verified | 20/14/13/12 role migration; source assertions and tracked inventory passed; prior native acceptance recorded. |
| UI line height and tracking | Verified | Four role heights and zero tracking; final source review and regression passed. |
| Document typography | Verified | Body 16/24, compact 14/24, annotations 12/16, heading tracking, divider and caret-clearance migration; prior native acceptance recorded, unchanged by final correction. |
| Marker geometry | Verified | 20px visual slot + 8px block gap; 28px source-mark footprint; measured task separator compensation; quote bar and inline gap aligned. Variable ordered width and source anchor retained; no additional ordered-marker refactor. Prior native acceptance recorded. |
| Page alignment and projections | Verified | Properties, references, valid/invalid embeds, code headers, rich preview and folding gutter; prior native acceptance recorded. |
| Decorative surfaces | Verified | Extend visual paint, not measured layout; preserve existing code/reveal/atomic object owners and selection layering. Prior native acceptance recorded. |
| Retire superseded tokens | Verified on `53960451` | Whole-runtime-source guard passed; exact tracked-tree enumeration confirms all 1,257 runtime CSS/TS/TSX files fall in its scope. No alternative source extensions or special runtime file modes in app/src. Separate local git grep was not executed. |
| Acceptance and integration | Accepted | Build and full regression passed on `53960451`; prior native acceptance retained and final menu check passed. Owner approved closure. |

Implementation checkpoints are not verified milestones. Do not report a percentage based on file count.

## Checkpoint history

| Commit | Internal checkpoint | Verification |
| --- | --- | --- |
| `89b18ea4` | Four UI font-size roles | Source review; not executed |
| `08318b67` | Agreed typography and geometry design recorded | Documentation only |
| `4d440545` | Shared UI line-height and tracking roles | Source review; not executed |
| `d2e17107` | Picker/completion, property/pill and settings | Source review; not executed |
| `5bf59f11` | Shell and page chrome | Source review; not executed |
| `85b9f228` | Calendar and feedback | Source review; not executed |
| `41aca1ad` | Base and collection typography | Source review; not executed |
| `51a74a3d` | Remaining reviewed feature UI surfaces | Source review; not executed |
| `4c7356c7` | Document typography and clearance | Source review; not executed |
| `c9d9bb83` | Sprint progress ledger | Documentation only |
| `99961d0a` | Shared marker geometry, first alignment consumers | Source review; not executed |
| `98241fcd` | Task marker separator regression | Source review; not executed |
| `3fbc1b75` | Card header alignment and decorative surfaces | Source review; not executed |
| `d305dead` | Extended navigation reveal layer | Source review; not executed |
| `2c82dbb` | Token retirement candidate | Local build failed at TypeScript; tests not reached |
| `6ec8893f` | TypeScript correction | Build passed; one architecture assertion failed |
| `b5b0e570` | Pill ownership and typography refinements | Included in verified descendant |
| `c989f920` | Shared spacing refinement | Superseded by owner CSS refinement |
| `1a83ac1e9` | Owner spacing and welcome colour refinements | Included in verified descendant |
| `a19e01b9` | Reconciled regression assertions and documentation | Full regression and owner native checks passed |
| `bf924326` | Automated acceptance evidence | Documentation-only descendant; runtime tree identical |
| `53960451` | Final menu metadata ownership correction | Build and full regression passed; focused native menu check passed |

## Current findings and constraints

- The existing indentation unit is 28px, four spaces at 7px. Do not alter parser or keymap indentation semantics.
- The source-backed list marks' full layout box includes the separator and is intentionally distinct from the painted glyph. A 20px visual slot does not justify moving the real caret anchor or using a replacement widget.
- Task checkboxes leave real source whitespace after the replaced prefix. The existing measured hanging-indent algorithm must still count every character. Compensate only the ordinary separator in the visual gap; preserve extra whitespace and the existing selection, reveal and atomic-range boundaries.
- Ordered markers use real variable-width text; retain measured expansion and the caret/selection boundary. No digit-count approximation.
- Existing quote joining, nonzero concealed marker rects, native caret/selection workarounds, table nested editor ownership and code background layers are protected. No margin on CM6-managed line/block paths.
- Connector can read/write Git objects but cannot execute the local macOS app or its test suite. Search-index inventories are partial; the tracked-tree audit is required before retirement and acceptance.

## Verification ledger

| Gate | Result |
| --- | --- |
| Source/contract review | Complete changed-file diff and tracked-source inventory review; final menu ownership correction regression passed. |
| Build / type checking | Passed on `53960451` as evidenced by completion of prescribed chained verification command; standalone build output not included in pasted excerpt. |
| Targeted and full app regression | 18,647/18,647 tests, 983/983 files, 226.64s on `53960451`; no failures |
| Architecture/consumer audit | Collection ownership guard 19/19 and full runtime-source guards passed on `53960451`, including expanded menu metadata assertion. Tracked inventory matched guard scope: 1,257 runtime files (162 CSS, 817 TS, 278 TSX). |
| Native WebKit/Tauri | Owner confirmed all ten native checklist categories passed on `a19e01b9`; focused menu recheck passed on the final corrected runtime, per owner report. |
| Exact candidate approval | Owner authorised closure after confirming native menu check and conditional pill sizing source review; condition satisfied. |
| Main / release | Fast-forward authorised after exact-tree check; no release authorised. |

Use the repository's documented verification commands on the exact candidate after the coherent batch is complete. Record actual commands, counts, failures, native scenarios and tested commit here. Keep the behavioural impact matrix in [typography.md](typography.md) current; do not weaken existing interaction assertions. No unrelated features or release in this sprint.

### Marker implementation checkpoint

Base `c9d9bb83116f408b8e7786a6932e58dffeed8005`. The common width is 20px; the source-backed box derives its 28px footprint rather than carrying an independent number. The bullet glyph is centred in the visual slot without transforming the source box; preserve source text, marker choice and existing caret association. Task checkbox and margin probe share the measured ordinary-space compensation; extra typed separators remain measured independently. The existing measured ordered-mark inner padding stays at 4px and variable width is preserved, rather than right-aligning source text before native caret/selection evidence. Quote rule moves to slot centre, fold gutter uses the full footprint, inline WikiLink keeps its separate 4px gap, property-name and reference gaps and embed icon slots adopt the new geometry. Native alignment of page chrome, code/embeds, folded and nested content remains outstanding; decorative surface extension not yet implemented. Tests added or migrated for the approved token delta only; not executed.

Marker verification follow-up: explicit task widget/probe metric parity regression, checked/unchecked semantics, single-space 28px footprint and preservation of extra whitespace. The fixture injects a resolved 3px margin because jsdom does not establish browser CSS layout; native exact-pixel alignment remains required. No runtime change in this follow-up.

### Card and projection alignment checkpoint

Base `98241fcd5fef69d57d13fccde53d859b37516432`. Align code-header icon and text, valid and invalid note/media headers and rich-card list/task/quote projections to the shared marker origin. Code and card backgrounds move to absolute paint-only pseudo-elements, with 6px horizontal extension and existing radius/shadows; measured block widths and code-layer rectangle bounds remain unchanged. Preserve 1px invalid-card caret reserve, nested flat embeds, compact containment, note-specific reveal ownership and existing content padding. Update CSS-contract tests for the explicitly approved surface/header geometry. Ordinary-line reveal layer remains outstanding. Native clipping, stacking, cursor-boundary and header alignment checks are required; not executed.

### Navigation reveal surface checkpoint

Base `3fbc1b75089caee8b7b0beb6b4fe9267ddb3996c`. Reuse the existing reveal state, line marks, timers and interaction handler. A CM6 layer measures only owned rendered line rectangles, merges adjacent paint before extension, and uses the existing root lifecycle projection for opacity fade. Ordinary reveal paint extends 6px inline / 2px block, radius 6px. Card-specific highlight stays on the card pseudo-surface; image/PDF/table keep their existing line cue without additional rectangle; nested containment is protected. Layer ordering follows existing drawSelection/reveal/code order. No layout padding, source edit, focus, selection or history changes. Added pure merge and lifecycle assertions; native paint order, actual viewport/scroll/overflow, wrapped lines, folds, adjacent highlights and selection/caret round-trips not yet verified. No acceptance claimed.

### Token retirement checkpoint

Base `d305deadcae0843ed26cf3629911f93da2a46481`. Reconciled known consumers from default-branch index and candidate-source reads, including remaining pill-list/Space/avatar/input, search, attribution, card metadata and support height formulas. Graphical folder/tag emoji use the standard icon size, not document text. Retire the remaining generic body/label/caption font-size, line-height and tracking aliases in this isolated candidate. The source-wide regression guard rejects declarations and references across runtime CSS/TS/TSX. Connector call limits prevented a complete remote tracked-tree scan; retirement remains provisional until local guard and tracked-source audit pass. No acceptance or main merge.

Targeted initial gate (from repository root):

```bash
git grep -nE -- '--(text-body(-small)?|text-label(-small)?|text-caption|(lh|ls)-(body(-small)?|label(-small)?|caption)|(lh-)?cm-content|md-base-space)([^[:alnum:]_-]|$)' -- 'apps/app/src/*.css' 'apps/app/src/*.ts' 'apps/app/src/*.tsx' ':!**/*.test.ts' ':!**/*.test.tsx' ':!**/*.spec.ts' ':!**/*.spec.tsx' || test "$?" -eq 1
npm run build --workspace=apps/app
npm exec --workspace=apps/app -- vitest run src/design-system/typographyTokens.test.ts src/features/markdown/editor/codemirror/highlight/editorRevealHighlight.test.ts src/features/markdown/editor/codemirror/list/listMarkerWidth.test.ts
```

The grep is a conservative inventory (comments may match and require inspection), not proof of runtime correctness. Follow with the full suite and architecture/native gates; do not publish. All results pending.

### Build blocker correction — 2026-12-03

Owner executed the full verification command on the testing branch at `2c82dbb8ab60a7bcb55ae2920cc9449fbd666acc`. `npm run build --workspace=apps/app` stopped in `tsc` with ten TS18048/TS2345 diagnostics in `typographyTokens.test.ts` and one TS2698 in `revealSurfaceGeometry.ts`; Vite and `npm run test:run` were not reached. Root causes: untyped indexed regex captures/array tuples under strict checking, and the loop-carried nullable rectangle accumulator's narrowing. Correct the existing test owner with checked capture extraction and a typed rule tuple; use the active result index in the existing surface merge helper, resetting it on null boundaries. No new runtime ownership, imports across subsystems, public API changes, geometry values, selection, Markdown writes, history, timing or acceptance expectations. Existing source guard and merge tests remain unchanged in intent and coverage. Source diff reviewed; actual compile, affected tests, full regression and native gate pending. This is a correction within the same blocked batch, not new feature work or acceptance. No main merge or release.

### CSS ownership blocker and owner typography refinements — 2026-12-03

Local verification after `6ec8893f4bc0ca24dbbdea1f722bb2fb60997bfa`: build reached the full suite. Vitest reported 982/983 files, 18,644/18,645 tests passed, duration 234.62s. The only failure was `collectionArchitecture.test.ts` generic stylesheet ownership, reporting `.pill` twice and `.pill--small` in CollectionEntryProperties.css. Final HEAD/status were not printed because the command chain stopped on failure; revision inferred from preceding pull. The architecture assertion is correct and unchanged. Pill owns contextual font-size and line-height through component-local inherited custom properties with control-role fallbacks; collection, search and picker metadata supply secondary values through their own context. Retain default/editing geometry and native input line-height, all existing interactions and styling outside this context. Typography contract tests now verify the owner and inherited hooks and reject private pill selectors in these hosts. Owner additionally requested control typography for overlay messages and secondary typography for Daily Notes Show earlier. Shared Confirmation body, missing-Space error and recovery intro adopt 13/20; missing-Space body inherits shared role; disclosure label adopts 12/16, retaining hover/focus behaviour. See typography.md for precise amendment. No parser, source, focus handlers, domain, persistence, selection or navigation changes; presentation scope under frozen spec §12 and workflow §7. Existing architecture guard not modified. Native layout, targeted tests, full regression and final exact-tree acceptance pending. No main merge or release.

### Shared SettingsEntry spacing refinement — 2026-12-03

Owner approved 6px as the standard title/description gap, matching the existing label/footer gap used by Space name and Location. Changed the shared `.settings-entry__content` gap from 4px to `var(--space-6)`; no page-specific override or new token. Added a source contract asserting both vertical layout slots share the 6px token. Existing padding, footer spacing, click/focus, field labelling and truncation preserved. Ordinary two-line text stacks grow by 2px; native measurement and automated verification pending alongside the preceding CSS ownership correction. No main merge or release.

### Owner refinements and verification preparation — 2026-12-03

Owner pushed `1a83ac1e9ae845cbdbe54e222bf40e122ea8126f` (two CSS files, three replacements). Reviewed the exact source against `c989f920`: both shared SettingsEntry vertical gaps now use `--space-4`, superseding the earlier six-pixel target while preserving consistent spacing. Welcome description foreground changes from tertiary to secondary; size, line-height and tracking are unchanged. Updated the approved typography contract, migrated the explicit spacing assertion to the new owner-selected value and added a welcome-copy source assertion. No runtime changes in this follow-up. Source inspection confirms the collection, search and picker CSS no longer target private `.pill` classes and retain their secondary typography hooks; the collection architecture guard itself is unchanged. The previous full-suite result remains 18,644 passed / one failed on the earlier candidate, not acceptance of the current tree. Run the build, typography and collection architecture tests, then the full app suite and native WebKit verification on this candidate. Remaining source audit and native geometry checks still gate promotion. No main merge or release.

### Automated acceptance evidence — 2026-12-03

Owner supplied terminal output from the chained build/targeted/full verification. Final revision: `a19e01b997cd73de579138d8c886bc466a6b61f8`; final status printed no changed paths. Full Vitest suite: 983/983 files, 18,647/18,647 tests, 232.48s (start 09:47:32). Collection architecture guard: 19/19. The test cases intentionally exercising refused moves, conflicts, recovery and unconfigured integrations emitted stderr but their suites passed. The final SHA and clean status imply successful preceding commands in the `&&` chain; standalone build/targeted summaries are not present in the excerpt. Automated gate passed on this exact revision, including typography source guards. This follow-up is documentation only, with no change to tested source or tests. Native WebKit visual/interaction acceptance, the separate tracked-source inventory, explicit approval and fast-forward promotion remain pending. Verify actual marker alignment, wrapped and nested lines, caret/selection boundaries, highlight clipping and fade, table cell parity, code/embeds, UI refinements, and light/dark mode before integration. No main merge or release.

### Final source audit and native acceptance — 2026-12-03

Owner confirmed all ten native checklist categories passed: settings/dialog/welcome typography, Daily Notes disclosure, property/reference/editor alignment, nested lists/tasks/quotes/ordered markers, heading/folding, caret/selection/soft breaks, code/embed paint, navigation reveal/fade, table cell/row parity and light/dark. This is owner-reported native evidence, not agent-executed measurement. Owner authorised closure. Compared actual Git trees at main `82b192922d7bff99aa0d6e86964e5651048fcda1`, verified `a19e01b997cd73de579138d8c886bc466a6b61f8`, and head `bf9243263981b36b3d5ac9468aec05699f61fc25`: all recursive tree responses complete, 21 commits ahead / zero behind, only progress Markdown differs from tested tree, 90 changed files (80 runtime, seven tests, three docs). Reviewed the full 90-file compare patch, including all 74 changed CSS files, six runtime TypeScript files and seven test files; no domain, persistence, parser, navigation or history owner change, and no added line/block margins in the CM6 fenced-code path. Only existing inline task margin compensation and inert preview margins change. The tracked source inventory is 162 CSS + 817 TS + 278 TSX = 1,257 runtime files under app/src, all regular files, no alternate runtime source extensions; the passing recursive source guard covers exactly these tracked source types and excludes tests, with block comments stripped. No independent local git grep was executed; the inventory plus executed source guard is the retired-reference evidence. Existing variable-width ordered markers and span-owned heading typography remain intentionally unchanged rather than adding further layout mechanisms.

**Audit finding:** MenuItem.css introduced one remaining direct `.pill` typography override in menu trailing metadata. This violates the shared Pill typography ownership established for collection/search/picker; the collection-specific architecture test did not cover menus. The fix uses the same public inherited hooks on the existing menu metadata context, keeping 12px/16px and all menu activation, focus, hover/keyboard, truncation, glyph and height behaviour unchanged; Pill still owns defaults and editing. Extend the existing host regression table to include menu, testing both the hook values and absence of private Pill selectors in all four migrated hosts. No other runtime modifications. The earlier candidate passed, but this CSS/test correction changes its runtime/test tree; do not transfer the full-suite pass to it. Required next evidence: production build, full app suite (includes amended typography test and menu/collection interaction guards), focused native menu metadata check, final exact-tree comparison and fast-forward-only integration. No main merge, branch deletion or release until verified. Prior full native acceptance remains recorded for unchanged areas; no repeated broad manual checklist requested.

### Final correction regression evidence — 2026-12-03

Owner supplied the end of the prescribed build/full regression/HEAD/status command output for `539604517fad140e37335f3384b0023da96c491f`. Full suite: 983/983 files, 18,647/18,647 tests, duration 226.64s, start 10:51:47. Collection architecture guard 19/19. HEAD printed the expected SHA and status printed no modified paths. The chained command completion supports successful build/type checking; standalone build output was not included. Reported stderr from negative-path test cases is not a failed suite. The final source inventory and expanded metadata ownership assertions are covered by this full pass. This record is documentation only. The only remaining acceptance evidence is the focused native menu metadata check (12px/16px appearance, truncation and keyboard/pointer activation unchanged), followed by exact-tree comparison and fast-forward integration. Do not re-run unchanged native areas or publish a release. No main merge or branch deletion performed at this checkpoint.

### Final native acceptance and closure authorisation — 2026-12-03

Owner reported the final native menu check was all good and authorised proceeding provided tag and multi-select property pills share sizing. Reviewed `TagPropertyValue.tsx`, `MultiSelectPropertyValue.tsx`, `Pill.tsx`, `Pill.css`, `PillListEditor.tsx`, `PillListEditor.css` and `PropertyList.css` on `ef0c6851`: both resting editable and read-only property value paths render the same small Pill variant, with 13px control text, 20px line-height, 20px height, 6px inline padding and shared badge radius. Tag prefixes (including emoji) are separately styled, not a different pill box. This is source-derived equivalence, not a new native computed-style measurement. No runtime change necessary. Owner confirmed continuation. Final source audit and automated verification complete on `53960451` (18,647/18,647 tests, 983/983 files, 226.64s); original native acceptance remains applicable to unchanged editor and UI areas, with final menu-specific check owner-reported passed. Documentation-only descendants may be promoted after confirming identical tested source and test tree and a fast-forward from main. No release authorised. Testing ref cleanup only after confirmed promotion; if remote deletion is unavailable to the connector, use local Git after confirming ancestry.


### Properties pill sizing correction — 2026-12-04 (isolated testing candidate)

Base `2db2b777bde05f6337bb6e52aeab6640a88c1828` (main). Owner-approved presentation-only correction under frozen specification §12, architecture rules 5–7 and 14, implementation workflow §7 and the updated typography contract. The default Pill previously selected the 13px control role and property callers explicitly selected small; the shared in-place editor also hardcoded small. The existing default box is already 24px and its list wrapper accommodates it. Change the shared Pill role to UI body, remove the explicit compact selections in the two property renderers and shared in-place editor. No new abstraction, variant, token, layout override, event handler, domain API or write path. Registry audit: only tag and multi-select render pills (Aliases and custom lists share the latter); text/date/URL/number/checkbox do not. Non-Properties Pill callers (SearchEntry, PickerList, PageHost template badge, CollectionHeaderActions default badge, SpacePage, SettingsSidebar) explicitly select small; untouched. Collection metadata's separate presentation, Markdown inline pills/TagWidget, CodeMirror, input/caret geometry mechanics, focus, property order, persistence and navigation owners remain unchanged.

| Contract / existing owner | Preserved behaviour and prohibited state | Regression evidence |
| --- | --- | --- |
| Typography two-size contract / Pill.css, Pill.tsx | Default body 14/20 in existing 24px box; small secondary 12/16 in existing 20px box; no third variant or contextual override. | typographyTokens.test.ts migrates only explicitly approved role/variant expectations; Pill.test.tsx retains compact opt-in and interaction coverage; existing metadata host tests retain their expectations. |
| Property type registry, TagPropertyValue and MultiSelectPropertyValue / ADR-036, ADR-058 | Read-only, editable, archived, Tags, Aliases and custom multi-select pills use default; no change to data, labels, emoji, ordering, remove or navigation semantics. | TagPropertyValue.test.tsx, MultiSelectPropertyValue.test.tsx, buildPageProperties.listEditing.test.tsx enforce default class alongside existing value/commit tests. |
| Shared PillValueEditor and PillListEditor / product Properties contract | In-place edit retains default geometry; inherited font and box-height line-height remain, commit/cancel restores default, reject/duplicate/focus and keyboard behaviour unchanged; no changes to caret mechanics or add-input geometry. | PillClickEditing.test.tsx checks default before editing, while focused in-place, after commit and after cancellation; PillListCommitModel.test.tsx and existing keyboard/dismiss assertions retained. |
| Existing layout and editor contracts | Preserve wrapping, truncation, gap, row alignment, dismiss badge, emoji clearance and source-backed editor caret/selection. No changes to layout rules or Markdown rendering. | PropertyList.layout.test.ts, PillListEditor.css.test.ts and existing integration tests; native WebKit check of narrow/wrapped property values, edit/cancel/commit, emoji, navigation/dismiss and adjacent editor typing/caret still required. |

Source-reviewed only. Regression assertions would detect the former compact classes and control role by inspection; no red/green execution. Local checkout/execution unavailable (GitHub DNS resolution failed); targeted property/design-system and dependent page/metadata suites, TypeScript, production build, full regression and native WebKit acceptance not run. Candidate publication only under §7 isolated branch exception; no main integration, promotion, release or changes to release-readiness branches. Do not accept until exact candidate checks and owner manual acceptance pass.

Integration checkpoint: the owner authorised merging on 2026-12-04, subject to the existing verification and acceptance gate. Main advanced 26 commits to `49c4962df91fbde1900401e733ef808838c2064e`; the Git compare shows no overlap with the 12 files changed in original candidate `1b0a7d483839a85dcc861a21a0cb6e95cd4374d4`. Reapply the same patch on current main, with this ledger-only addition; no force-push, no changes to intervening release-readiness work. Portable, native automated and attended WebKit acceptance must be established on the new exact runtime tree before fast-forward promotion; no passes asserted here.

### Properties pill acceptance and promotion — 2026-12-04

Owner reported manual desktop acceptance complete and authorised proceeding. Exact runtime candidate `fa2dcbaa0a178c74dd0f29a6297147f13bc8bdfa`: GitHub [Clutter verification run 47327079461](https://github.com/vigram-sivakumar/Clutter/actions/runs/47327079461) concluded success on the failed-job rerun. Portable `npm run verify:portable` passed 18,719/18,719 app tests (989/989 files), plus 116/116 additional tests (2/2 files); architecture audit reported zero violations, parse/read/config errors or unresolved local imports. Apple Silicon and Intel native jobs (frontend build and `npm run verify:native`) and npm security audit passed. First portable attempt failed the existing image Fit/Fill and table paragraph tests (18,717/18,719); both unchanged test files passed on main twice and on the exact candidate rerun without source or assertion changes. Timing sensitivity is suspected, not proven; retain the failures in the record for independent test reliability investigation. No exclusions or weakened assertions. This acceptance record alone changes documentation; production and test trees remain identical to the verified candidate. Promote only by fast-forward from `49c4962df91fbde1900401e733ef808838c2064e` with no release or change to separate release-readiness branches.
