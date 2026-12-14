# Quote presentation correction — unverified candidate

**Later decision (2026-12-14):** This record preserves historical source and acceptance evidence. The [current Markdown structure and integrity contract](markdown-structure-and-integrity.md) supersedes its document hard-break compatibility, concealment, pending state, special spacing and editing rules; native parsing, literal source and independent table-cell transport remain. Do not revive the retired files or historical regression expectations.

Base: `ac9f9d2444c80d2b519c3f2ab6b75b15087a7b0d`. Scope: editor presentation only, no release or main promotion.

Owner report: a quote must not visually activate on a lone `>` or `"` before the separator space; the empty/first-character caret and text origins jump before subsequent characters settle. The 20px visual marker slot and 8px gap stay fixed. Earlier attempted quote changes are not separately identifiable in the published base; no speculative revert of accepted typography, code, embed or other work.

## Evidence and scope

- `d8e377d0` introduced native grammar; its space requirement is unchanged from `29dbe9db` to this base. Keep source, parse semantics and the Prefer Clutter quote syntax setting intact.
- CommonMark's bare `>` is parsed as a quote. Presentation now distinguishes an isolated, marker-only opener from a legitimate empty separator inside an established quote. Compact nonempty standard quotes, lazy continuation, native strict continuation and nested markers retain their existing syntax and presentation.
- `41063104` corrected parser-only invalidation for list markers. Quote marker/line consumers lacked the same invalidation. Share the predicate with list consumers; the existing block separator state field also observes the published tree. Quote bar, marker, content and separator scope share one eligibility check.
- The existing source-backed list caret anchor is extracted without replacing marker text. Quote markers reuse it only when a marker ends at the line's end; the following content node replaces that boundary naturally. No CSS overrides, new keymaps, parser fork, document mutations, selection filters, or independent geometry owner.

## Behavioural preservation review

| Contract | Preserved / intended delta | Evidence required |
| --- | --- | --- |
| Grammar, source, preferences, history | Native space requirement and standard CommonMark semantics unchanged; only bare opener presentation changes | Existing grammar and editing tests; real keystroke sequence, ordinary quotation and code negatives, undo/redo |
| Marker, line, spacing | Same source-backed marker span and 20+8 geometry; one quote bar and existing per-line engagement, depth, join and lazy continuation | Existing decoration and spacing tests, added parser-only transition in both directions, empty/first/subsequent character DOM states |
| Caret, selection, wrapping | Reuse existing zero-content anchor for an empty source-backed marker; no source or selection mutation | Existing list anchor and navigation tests, native caret/selection rect and wrap checks |
| Other owners | No persistence, table engine, fenced-code, embed, task, completion, theme or CSS changes | Full app and architecture checks, relevant native regression |

Source reviewed against AGENTS.md and the editor decision/DOM contracts. Candidate is not verified: no local repository/Node dependency installation or native Tauri/WebKit session available to the agent. No red/green execution, type check, full suite or pixel measurement performed. The exact reported first-letter jump and its original regression commit remain unconfirmed; the shared lifecycle and caret-boundary discrepancies are source-supported, not yet native-proven causes. Follow workflow §7 before promotion. Native reproduction at the reported revision and the exact candidate must assert all four keystroke stages and both directions, not merely the final text.

## Native trigger isolated; paint-only candidate

Owner verified the parent suite (18,651 tests, 983 files), then demonstrated native failure. Content-span probe `c6a0420b` and explicit pixel probe `607a4fda` did not resolve it. Both branches are excluded from this candidate. The latter flag was verified active by the inspector. Native identity trace on system WebKit 21624.5.1.11.3: quote line ID 1 and marker ID 3 unchanged across Space/t/e; marker x=0/28/0, computed padding=28px and text-indent=-28px throughout. Bullet line ID 8/marker ID 10 retained, x=0/0/0. A live style disabling only `.cm-quote-line::before` on the same pixel-probe runtime produced x=0/0/0, marker ID 17 retained, content span still present. Owner confirmed the jump disappeared. This isolates the generated bar as a trigger in that environment, not proof of the exact upstream WebKit internals.

The quote bar and its spacer bridge now share three background layers (two rounded caps and a straight middle), at the same token-derived offset and 4px width, primary foreground, radius clamped to half the width. Existing data-quote-join ownership suppresses caps; bridges suppress both. No generated child on editable quote lines or bridges, no layout reads, new editor layer, widget, margin, source mutation, geometry or parser/selection changes. Static note preview uses independent noneditable DOM; only its outdated cross-reference changes. Other generated elements have no demonstrated defect in this owner and are outside scope.

| Contract | Evidence / pending gate |
| --- | --- |
| No first-letter marker movement | Native counterexample and bar-off trace above; rerun Space/t/e and reverse with visible replacement bar on exact candidate, both syntaxes and list comparator. |
| Existing marker/content/indent and source semantics | Candidate inherits original quote presentation branch; no experimental flags. Existing full-stack quote and list tests untouched. |
| Rounded ends, continuous paragraphs/spacer, nesting, wrapping, quote exit | Existing DOM sequence and join tests retained; paint-specific assertions replace old pseudo-element implementation assertions, including forbidden generated children. Native light/dark, wrap, joins, split/exit/re-entry, selection and caret verification required. |
| No unrelated layout changes | Only quote background owner, its CSS contract test, explanatory source/preview comments and this ledger changed. Verify type/build/full suite and native editor gate before promotion. |

Candidate is unverified; source diff reviewed, execution unavailable. Do not promote or release until the exact revision satisfies workflow §7.

## Approved quote spacing amendment

Owner agreed on 2026-12-03 to stable ordinary Enter spacing (6px), explicit Shift+Enter spacing (0px) and existing separate-block boundaries (12px). Baseline `540df894be336bb0b66f0fb8b219f069c9ebcea1` contains the historical `isContiguousBlockquoteParagraph` exception; the same rule existed before quote-bar correction, and it removes the spacer once the parser groups the newly populated line into the previous paragraph. The 2026-11-03 spacer bridge made this exception redundant for bar continuity.

| Scope | Preservation / approved change | Verification |
| --- | --- | --- |
| Shared separator owner | Delete obsolete quote-only paragraph exception; use genuine shared grouping at 6px. Preserve hard-break priority, normal boundaries, heading/task/list/atomic spacing. | Existing block separator tests, updated explicit superseded expectations and reversible quote typing cases. |
| Native/standard quotes | Enter stays 6px through first/subsequent characters and deletion; Shift+Enter stays 0px. No source, grammar, history or keymap changes. | Full-stack real keydown and input-handler tests for both marker syntaxes; existing hard-break tests retained. |
| Quote bar | Keep continuous painted bridges, rounded ends, wrapping and quote joins; no CSS changes in this amendment. | Updated bridge sequence assertions; native rendering still pending on exact candidate. |

Binding amendment appended to the editor decision log. Source review only; no dependency installation, type check, regression execution or native WKWebView available to agent. The prior 18,651-test result does not validate this runtime tree. Do not promote or release before the combined acceptance gate.

## Shared hard-break quote-prefix integration (owner-approved 2026-12-03)

Base `39a1e4d277cea98b1a20aec7abc236ea0a83497e`. User requires Shift+Enter to reuse the existing backslash hard-break architecture, otherwise use ordinary Enter. The existing command already emits both quote syntaxes, but the pending-break and join regexes recognised only standard `>`. The native parser's existing same-paragraph and nested-quote contracts remain unchanged.

Use `quotePrefixOf` through one shared `quoteIndentPrefixEnd` helper for insertion, pending recognition and Backspace/Delete. Retain the existing list-marker/emoji suffix handling, IME guard and invalid-context Enter fallback. Pending marked lines must belong to the same parsed quote as the previous line: an unrelated quote must not conceal a literal trailing backslash. No new hard-break syntax, keymap, selection filter, separator mechanism, CSS, parser or persistence change.

| Contract | Evidence / required checks |
| --- | --- |
| Existing hard-break insertion and fallback | Same command and list suffix widths; existing paragraph/list/task/emoji/code/table/multicaret/IME cases retained; add empty quote fallback parity. |
| Pending and committed concealment / spacing | Both quote syntaxes and nested/mixed prefixes; source preserved, caret leave/return, first and second character; independent quote boundary and ordinary quotation negative cases. |
| Deletion, source and history | Existing commands remove the complete prefix when joining; both directions, pending backward join and undo, no literal backslash deletion outside a break. |
| Ordinary Enter and bar geometry | Prior 6px grouping and 0px valid hard-break priority unchanged; no paint or separator changes; full-stack quote typing and existing regression assertions retained. |

Source and test-integrity review only; automated and native execution unavailable to agent. The exact candidate requires full app/editor regression, build, architecture checks and native verification before promotion. No release.

## Marker alignment simplification

Owner approved start alignment and removal of unnecessary centring mechanisms. Base `e4d8bfa99631f4f2280c9c8c22c4ca6fbfba8fc3`. Exact geometry review: bullet glyph flex-centred in its slot, ordered mark padded 4px (measured in TS), emoji padded 2px, task SVG flex-centred, quote paint centred at 8px. `cm-list-marker`'s inline-flex rule was overridden by the kind-specific inline-block declarations. Consolidate the common box CSS while retaining the class used by measurement/tests; remove the redundant ordered padding cache and use measured text without padding. No changes to source/mark ranges, caret association, structural indent, atomic ranges or parser.

| Owner | Approved delta / preservation | Evidence |
| --- | --- | --- |
| List and task presentation | Start alignment, no optical padding; preserve width floor, dynamic number growth, visible substitution, task hit area, no new widgets | CSS contract and updated numeric width assertions; existing DOM/source/caret and setting tests |
| Quote line/bridge | Start-edge paint; retain rounded caps, joins, 28px hanging indent. Revealed syntax stays end-aligned to avoid painting it over the bar | Updated paint assertions, native first-character/selection/wrap checks |
| Preview | Start-align existing bullet, emoji, task and quote glyphs; retain native ordered numbering; independent quote and bullet pseudo-elements still serve painting, not centring | Existing renderer semantic/source assertions and added preview CSS contract |
| Pseudo-element audit | Keep source-preserving bullet glyph, preview pill/dot, code, HR and reveal paint; no additional pseudo-elements | Source review only, no native proof |

Only the approved alignment and consequent measured width changed. Preserve old accepted runtime contracts elsewhere; native and automated acceptance pending. No main promotion or release.

Independent source checks: 13 alignment/width/paint assertions passed against the final candidate stylesheet and metric implementation. These are not a Vitest run or native geometry evidence.

## Continuous quote-bar paint correction (2026-12-03)

Owner screenshot and report on base `dc26ce405a02b6b7cb7826d55e341e31b08845f6`: bar looked cropped/broken into pieces after the start-alignment refinement. The current three independently sized background layers meet at cap/body boundaries; the screenshot confirms a visual defect, but not the exact WebKit rasterisation cause. Replace the sliced paint with three layers sharing a single full-height 4px background geometry: a solid middle with hard stops and two circular caps overlapping it. Existing join attributes extend the middle to the appropriate edge; the spacer bridge remains full-height and square. No generated child, new widget, transform, line border, source, spacing, selection or indentation changes. Start alignment, theme foreground and radius token retained. Existing independent preview bar is unchanged.

Preservation: retain the DOM sequence and join tests; replace sliced-paint assertions with same-area/overlap assertions and retain the explicit ban on generated quote children. Native acceptance must confirm a straight continuous rounded standalone bar, joined/spacer/wrapped bars and no first-letter displacement. Source review is not native evidence. No promotion or release.

## Base line clipping ownership correction (2026-12-03)

Base `6524d77e322b4513ea180e54f514880b063c66b5`. Owner reports the overlapping-cap change did not resolve the defect and supplied a second native screenshot: the line segments are clipped at each row's start-side corners, while the 6px bridge remains rectangular. Pixel inspection of the supplied screenshot shows the straight segment is eight device pixels wide and the narrowing occurs across substantially more vertical pixels than the intended two-CSS-pixel cap. Source inspection identifies `.markdown__editor .cm-line { border-radius: var(--radius-md); }` (8px): CSS backgrounds are clipped by the host's rounded corners, independently of their own gradient geometry. The start-alignment change moved the 4px bar directly into that clipping area. The previous gradient change did not address this owner. Native verification of the correction remains outstanding.

Move the generic radius off ordinary line boxes, retaining it on the actual code line surface and non-quote reveal lines (including fading media/table cue); retain all explicit code first/last/folded and independently painted reveal/card radii. Ordinary quote reveals must not introduce the same clipping radius. The existing quote background layers and join attributes remain unchanged; no third gradient experiment, generated box, border, indentation, spacing, parser or selection changes. The existing media/card/selection surfaces remain separate.

Preservation review: inspected MarkdownEditor.css, editorTheme.ts (ordinary active-line background is transparent, selection drawn independently), embed/table/image/invalid/media-layout CSS consumers of .cm-line, and the existing reveal owner. Add a source-contract assertion that generic lines have no radius while code and nonquote reveal surfaces retain it. Native gate: standalone and consecutive quote lines, the separator bridge, first-letter typing, code corners and media/table reveal fade, including nested projections. Source checks do not substitute for native or full-suite execution. No promotion or release.

## Integrate previously approved contained surfaces (2026-12-03)

Owner reported circular-embed row padding inconsistent inside and outside note embeds. The current quote branch descended from `ac9f9d24`, omitting the parallel `testing/contained-block-surfaces` containment change (owner accepted its visual card design, quote issues remained). Source comparison at `cb8acb966c6ea1f89dab244f25bddf62aa617614` confirms the shared invalid row had zero inline padding while only top-level paint extended 6px, making its apparent inset differ from nested cards. Port the contained-card changes only: note/invalid CSS and code surface/header rules, related CSS contract tests, and authoritative typography amendment. Do not merge older quote parser/marker experiments. Keep current quote bar/spacing, list alignment, base-line radius ownership, code layout/fold bounds, nested flat valid note headers, invalid width reserve, hover/focus controls, source/selection/history, and blue object selection/reveal behavior unchanged. The prior containment branch's source guard is restored, including a nested invalid row padding override guard. Migrate the stale quote centring assertion to the already-approved start-edge background contract.

Native screenshot establishes the inconsistency; exact integrated candidate requires local type/build/full regression and native confirmation for nested/standalone invalid, resolved note, code, selection/reveal and quote rendering. No promotion or release.

## Stable invalid-card actions and compact tag line metrics

Owner approved CSS-only correction on `db4bfd630f0b86206fe61f40bc0ac4d822937671`. Invalid controls previously collapsed their flex basis at rest and changed overflow on hover; a 20px title/icon can then be smaller than the 24px square controls. Preserve the resolved note header pattern: reserve intrinsic controls space even at rest, reveal via opacity and pointer interaction only, maintain keyboard focus and existing read-only removal. This intentionally trades the full-width resting title for stable truncation and row geometry. No explicit new height. Shared button chrome, 6px padding, 1px width reserve, selection, handlers and all invalid media types retained.

The 14px tag used the full 24px document line-height both before and after typography migration, so its baseline metrics can enlarge the 16px prose line box. Use font-native `line-height: normal` for the compact inline span rather than another full-height box or a new token. Keep badge padding, background, radius, wrapping, source/widget DOM, emoji, semantic atomicity and selection unchanged. Date and WikiLink have independent inline geometry (date inherits text metrics; WikiLink uses top-aligned icon); no unrelated changes. Exact native font/emoji metrics remain unmeasured.

| Owner | Required evidence |
| --- | --- |
| Shared invalid card | Existing image/PDF/note DOM and interaction tests; static visibility-only guard detects prior flex toggle; native rest/hover/leave/focus heights, narrow long title, read-only suppression |
| Tag | Static compact line-height and existing paint guard detects prior full-body line-height; existing tag, emoji, wrapping, formatting, atomicity tests; native ordinary text vs tag in the same line, reveal/conceal and emoji variants |
| Prior correction | No other CSS, token, grammar, keymap, DOM or selection changes; full editor/app regression, build and native gate still required |

Source review only; no runtime execution available. No promotion or release.

## Pill size consolidation (owner-approved)

Base `7b78454789b8c3e14150a6d8a0bfcb87006792aa`. Owner explicitly approved two variants: default 13/20 text in a 24px box; small 12/16 text in a 20px box. Four host typography override sites and both retired Pill typography hooks removed. Existing small property and editing call sites remain small; change editing font to inherit size rather than jump to 13px, retaining the native input's box-height line-height. Existing emoji-specific clearance and button geometry unchanged. No change to click, focus, commit/cancel, removal, navigation, source/history, wrapping or Markdown TagWidget.

Verification contract: static assertions for the two role pairs, box heights, absence of host hooks and editor font inheritance; existing Pill/PropertyList, collection/search/picker/menu interaction tests; native read/edit transitions (including emoji), truncation, dismissal and keyboard focus; exact candidate full build and regression. Native and executable tests unavailable to the remote connector. No promotion or release. Sidebar toggle position is a separate identified issue, not changed in this candidate.

## Stationary sidebar toggle

Owner reported 4px displacement after sidebar inline padding changed from 12px to 8px. In Tauri, expanded used 72px + sidebar padding; collapsed independently used 76px + 8px. The browser had duplicate identical rules. Retain the expanded origin as the common authority, defined on AppLayout with its runtime-specific native clearance. Toggle position is state-independent; collapsed topbar padding derives from that same origin plus the existing medium square button dimension. At 8px sidebar padding, topbar clearance is unchanged (40px browser, 108px Tauri); at other padding values it tracks the toggle. No new global design token, DOM, event, resize, drag region, traffic-light alignment invocation, or animation change. Update stale component documentation; add CSS contract guards for both runtime origins and topbar reservation. Native smoke: collapse/expand and reverse, confirm stationary toggle and no collision with history controls or traffic lights, resize and drag region unchanged. Build and full regression pending; source-only review. No promotion/release.

## Final promotion preflight

At `78d7cff35c4e395a3df19464e36a18e2bc3100b1`, main is `ac9f9d24` and candidate is 11 commits ahead, zero behind. No push workflow runs or combined statuses are recorded; native and full build/regression evidence for the exact candidate is outstanding. Preflight found a test-only selector matcher defect: the emoji marker assertion selected the grouped width declaration first and missed the subsequent whitespace rule. Collect both matching declarations, retaining the white-space and no-padding/no-centring assertions. Controlled source check reproduces failure of the old matcher and success of the corrected matcher against unchanged runtime CSS. No runtime changes; no executable test run. Main remains unchanged until the required gates are satisfied.

## Full regression result and test-only correction

Owner supplied local regression output after the final preflight candidate `634f47e00db19c30f16555be05f6d4feb7b36519`: 981/983 files and 18,682/18,684 tests passed (241.48s). Two failures: the horizontal-rule adjacency test retained the superseded 0px quote grouping expectation (actual 6/12/24px, expected 12/24px), and the independent emoji CSS contract selected only the grouped width declaration, missing the existing whitespace rule. Update only the explicitly owner-approved 6px grouping expectation, retaining normal and horizontal-rule boundaries; gather all emoji declaration blocks while preserving both width and non-wrapping assertions. The pasted output does not independently identify the checkout SHA or native acceptance; confirm exact revision and rerun affected tests and full regression before promotion. Source counterexample for the CSS matcher passes; no runtime change, test bypass, or merge.

## Acceptance and closure — 2026-12-03

Owner's final local regression log reports 983/983 files, 18,684/18,684 tests passed, zero failures, 218.24s. Both corrected assertions are covered by that rerun. The earlier build-then-test command used `&&` and the test output was supplied in response; build success is inferred from that sequence, not independently logged in the supplied excerpt. The final rerun followed the pull to `ee3d8a1e3e88bcea9796afea320834522ae82876`; the excerpt does not include the printed SHA. The two intervening commits since the build candidate `78d7cff3` changed tests and documentation only. Owner explicitly confirmed "manual test passed" and had requested integration into main. No separate per-scenario native measurements were supplied. No runtime changes are made by this acceptance record. Promote by fast-forward only from `ac9f9d2444c80d2b519c3f2ab6b75b15087a7b0d`, preserving the accepted runtime tree; do not publish a release. Superseded diagnostic and containment branches are not merged independently.

## Retire document Shift+Enter hard-break creation — owner-approved 2026-12-03

Base `e3ff9063b014c99187bef99186b8df0a688fb670` (18,684 tests and manual acceptance). Owner reports Shift+Enter, Enter, Enter in quote leaves a literal backslash. Existing Enter handler explicitly excludes empty non-list pending continuations; instead of expanding creation/cleanup logic, owner chose to retire the special insertion shortcut globally in document text. Supersedes earlier Shift+Enter creation/zero-gap promises only for keyboard creation; ordinary Enter spacing and legacy Markdown hard-break support remain binding. Keep the shared Enter handler and default fallback; remove softBreakInsert, its creation-only list/emoji prefix calculation and exported insertion command. Preserve IME guard, existing hardBreakContinuationAt/continueHardBreakListItem for imported/existing syntax, pending decoration, atomic deletion, source, undo/redo and table-cell owner. Selected embed Shift+Enter protected no-op unchanged (not a text insertion context). No CSS, parser, table, persistence or selection model changes.

| Contract | Owner / evidence required |
| --- | --- |
| Ordinary Enter / Shift+Enter parity | markdownEnterKeymap; real keydown tests across prose, selection, lists, emoji, tasks, both quote syntaxes, heading, fence, multiline and IME; exact reproduction exits quote without orphan marker |
| Existing Markdown compatibility | Existing hard-break marker, spacing, list continuation and geometry tests retained using explicit source fixtures/transactions in place of retired shortcut; preserve literal backslashes, imported two-space breaks, editing and history; no document migration |
| Table and atomic embeds | Independent tableCellEditor and embedObjectSelection unchanged; complete full editor/app gate plus native testing |

Source review only; executable tests/build/native unavailable remotely. No promotion or release. Previous user-approved insertion-specific test expectations superseded; compatibility assertions retained. Verify full regression and native quote exit, code, lists, tables before integration.

### Regression gate — first run and corrections

Owner confirmed manual check passed and requested merge. Supplied full test output after candidate `d38dbceeb57a8a6296c4457f0d46917f42aa3a86`: 18,686/18,689 passed, 980/983 files, 215.16s. Three failures: obsolete document shortcut guide row (advertised the removed behaviour), stale native quote hard-break assertion, and a genuine keymap fall-through in the simulated IME case (returning false let CodeMirror's default Shift-Enter insert a newline). Remove only the redundant document shortcut row and matching guide test inventory; table entries remain untouched. Update the missed native quote assertion to approved ordinary Enter source, preserving quote parse assertion. Consume a composing Shift-Enter in the existing command binding if it reaches the keymap, without editing; CM6 normally filters composing keydowns before dispatch. Retain and extend the failing real-keydown simulated composition test to check unchanged selection and normal behaviour after composition ends. No alteration to ordinary Enter, legacy hard breaks, selected embeds, table cell keymap, other shortcuts, parser, CSS or persistence. Native IME behaviour is not established by the synthetic test. Build success inferred from prior chained command, not directly logged. Rerun full gate on corrected candidate; main untouched; no release.

### Regression gate — second run, test fixture correction

Owner supplied full regression output following `ea7ba877e85bc89b3e52213b1a6cb87919d4c6cf`: 982/983 files and 18,686/18,687 tests passed, 216.26s. The composing Shift-Enter no-edit and unchanged-caret assertions passed; the subsequent mock reset failed with TypeError (Cannot redefine property: composing). Object.defineProperty defaults configurable to false. Set configurable: true on the first mock definition only, retaining all assertions and the same-view post-composition keydown. Controlled JavaScript reproduction confirms the original property cannot be redefined and the corrected fixture can. No production code changed. Exact build and test SHA absent from the pasted excerpt; rerun full regression before promotion. No main change or release.

### Acceptance and main integration — 2026-12-03

Owner confirmed manual verification passed before the final regression fixes and subsequently reported “All passed” after the final test-fixture-only correction at `82ff1439325f640fd96b3940de0f47d5246e83a1`, explicitly requesting main integration and deletion of this testing branch. The expected full regression count is 18,687 tests across 983 files; the final detailed log, exact checkout SHA and duration were not supplied, so record the owner's confirmation rather than an independently observed numerical result. Production build success is inferred from the earlier chained build-and-test run; the last commit changes only the test fixture and documentation, preserving the production tree of `ea7ba877`. Native composition was not separately measured. Promote the accepted candidate by fast-forward only; no release. This record changes documentation only. Branch cleanup is requested, but the available remote interface cannot delete branch refs; provide the safe local Git command after main is verified.
