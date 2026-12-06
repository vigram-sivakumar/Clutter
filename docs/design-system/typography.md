# Application typography

## Current typography contract — 2026-12-04

This section supersedes earlier numeric targets and temporary migration checkpoints below. The shared CSS defines exactly 12 font-size roles and corresponding line heights, with no compatibility aliases. Markdown title 36/40; headings 1–6 28/36, 24/32, 20/28, 18/24, 16/24, 14/24; body 15/24. UI title 20/28, body 13/20, control 13/20, caption 12/16. Tracking remains unchanged. All regular Markdown content, including fenced code, tables and reference excerpts, uses Markdown body; inline tags scale relative to their surrounding text at 0.9em in the editor and note preview; language labels and labelled dividers use UI caption. UI primary and control remain semantically independent despite equal metrics; former secondary text uses caption. Glyph geometry is independent: embedded note emoji 14px; existing 28px/36px initial and 36px emoji in Space settings and 18px onboarding initial preserve their previous sizes as graphical metrics, not document roles.

Owner's exact CSS refinements at `a66859bcf888b491c1e1fff27651bcfcb80ebea9` preserved: SettingsEntry 10px padding, 4px main and 2px content gap, regular inherited title weight and tertiary description; group header and About legal padding-inline 10px; sidebar section header styling moved to its own stylesheet. Standalone SettingsEntry backgrounds/radii remain. This supersedes the earlier identical 4px gap and secondary description targets only for the specified SettingsEntry rules. No additional layout/interaction redesign. Current UI role assignments otherwise unchanged from the approved hierarchy; no component-specific text tier. Public-site shared snapshots and local static CSS migrate with the tokens. No deployment.

Verification contract: post-migration presentation-only work, frozen specification §12, architecture rules 5–7 and 14, workflow §7. Source review of exact owner changes and all indexed legacy token consumers, including moved section header and public-site assets; update token-contract tests to assert canonical roles, absence of aliases and approved owner styles. Preserve existing UI control box sizes, source/selection/history/focus, persistence and navigation. Full portable and native verification, static site parity check and actual WebKit appearance remain required on exact candidate; superseded partial CI results are not acceptance. No merge/release authorised.

---


Owner-approved UI typography decisions, 2026-12-02. Source baseline: `82b192922d7bff99aa0d6e86964e5651048fcda1`. Implementation and verification are separate: the baseline audit used GitHub source inspection and code search; a tracked-tree audit, full build/regression and native acceptance are required before promotion.

## Font-size roles

The values live in [tokens.css](../../apps/app/src/design-system/tokens.css), not in component-specific scales. This table documents intended usage; it does not establish a second source of numeric values.

| Token | Role | Usage |
| --- | --- | --- |
| `--text-ui-title` | Screen-level title (20px) | Settings and welcome titles; support contribution amounts |
| `--text-ui-body` | Primary text (14px) | Sidebar and resource titles, editable inputs, property names/values (including property pills), dialog titles, page descriptions, reference section titles, calendar month/year |
| `--text-ui-control` | Compact interactive text (13px) | Buttons, tabs, menu and picker items, completion rows, form labels, breadcrumbs |
| `--text-ui-secondary` | Secondary text (12px) | Descriptions, metadata, paths, excerpts, section labels, counters, shortcuts, collection property values, calendar dates/weekdays, status/error messages, attribution |

Use the existing shared component owner and inherit typography where appropriate. A sidebar Entry is primary, a menu/picker Entry is a compact control. Do not shrink a shared Entry globally to change menus. Buttons remain 13px in every size and variant; icons are not text. Pill owns two size variants: default is 14px/20px in a 24px box for all note property pills, including Tags, Aliases and custom multi-select values; small is 12px/16px in a 20px box for compact metadata, pickers, menus and page chrome. Note property inputs remain 14px; in-place property pill editing inherits the default 14px font and uses its 24px box-height line-height for native WebKit vertical centering. Dialog/recovery content uses 14px titles and resource names, 12px descriptions, metadata and errors, and the shared 13px buttons. Settings uses 20px page titles, 14px headings/names, 12px descriptions and 13px controls. Global search uses 14px result titles and inputs; completion uses 13px item labels, matching pickers. No 11px UI role, primitive size tier, redundant UI aliases or per-component numeric font sizes.

Compact surfaces generally use two content sizes; shared controls may add the globally consistent third size. Weight and foreground colour distinguish roles with equal font size. Line heights, letter spacing, weights, font families, dimensions, paddings and colours are not redesigned in this batch. Font-size changes can nevertheless change wrapping/truncation: verify actual native layout.

## Protected document and graphical metrics

Page title, Markdown headings, editor body, table cells, code, tags, relative italic/code scaling, read-only reference previews and note preview content retain their effective existing metrics. Shared legacy sizes used by document content are separated into document-owned compact/annotation metrics without changing their numeric values. Emoji and avatar initials, icon geometry, PDF document text and concealment markers are not application text. Preserve their effective sizing. UI overlays within the editor (menus/completion) use UI roles; do not change editor transaction, selection or layout ownership.

## Migration and verification contract

Post-migration presentation refinement; frozen specification §12 and architecture rules 5–7, workflow §7. No new subsystem, application API, persistence, sync, navigation, state, source parser, event or write path. Only approved font sizes and directly related invalid font shorthand/cascade defects are in scope. Preserve existing line-box geometry where not explicitly requested to change. Review every tracked CSS and TS/TSX consumer, including inherited typography, old token references, CSS shorthand, computed styles and tests. Do not introduce a new typography abstraction; existing tokens and component styles own presentation.

| Affected contract and owner | Approved change / preserved behaviour | Required positive and negative verification |
| --- | --- | --- |
| Entry, menu, picker and completion; shared keyboard and selection model | Primary 14px; menu/picker/completion 13px; secondary 12px. No row geometry, focus, hover, keyboard/activation or selection changes. | Entry, MenuItem, useMenuKeyboard, completionRow/completionTab, SearchEntry tests; native keyboard navigation, truncation, matching picker/completion, light/dark. |
| Button, Input, Tabs, PropertyList, Pill | Buttons/tabs 13px, normal input 14px, default property pills/editing 14px, compact metadata pills 12px (owner-approved 2026-12-04 correction). No focus, editing, commit/cancel, wrapping or pointer changes beyond text metrics. | PropertyList and PillClickEditing/PillListCommitModel, Input and shared interaction suites; native edit transitions, long values, controls and selection. |
| Collection cards/list/table, search, sidebar/drag | 14px titles, 12px metadata/properties/counts, 13px controls; preserve layout, selection, drag, scroll and mutation owners. | CollectionEntry/CollectionEntryProperties, Sidebar count badge, DragGhost CSS, selection and search tests; native list/grid/table, multi-drag, narrow widths, scroll and focus. |
| Confirmation, RecoveryDialog, SettingsEntry, alerts/toasts, settings and media | Approved contextual sizes; remove unscoped confirmation body override and invalid font-size shorthand. No change to restore/discard/delete behavior, button semantics, focus or recovery durability. | Confirmation/RecoveryDialog, SettingsPage and dialog integration tests; native dialogs, status/error legibility, settings/support, image and PDF UI. |
| Document editor, previews, reference and table geometry | Preserve effective document metrics, CM6 ownership and all existing interactions; only UI overlay typography may change. | Existing Markdown italic, editor/table/embed and completion suites; static token parity assertions; native editor/reference/table typing, selection, keyboard, clipboard, read-only and geometry checks under §7. |

A source audit is not proof of execution. No main merge or release until build, complete regression and native checks on the exact candidate pass and owner approves. Record actual results and candidate commit in the implementation record.


## Follow-on review: line height, letter spacing and editor geometry (2026-12-02)

Design target recorded from the owner/component review; **not implemented or verified** at this checkpoint. The font-size-only candidate at `89b18ea4d86280e7b578ce0bb735f418586aa5bb` remains unverified. This section extends the earlier font-size scope for a subsequent implementation batch only. Existing behavioural and architectural contracts remain binding, including [DOM geometry](../editor/dom-geometry.md), [list item contract](../editor/list-item-contract.md), [keyboard and folding](../editor/keyboard-and-folding.md), [tables](../editor/tables.md), [fenced code](../editor/fenced-code.md), [media](../editor/media-widgets.md) and the [original decision log](../decisions/editor-decision-log.md). Numeric design targets here are migration requirements, not another runtime authority.

### Application typography

| Role | Size | Line height | Letter spacing |
| --- | ---: | ---: | ---: |
| Title | 20px | 28px | 0 |
| Body | 14px | 20px | 0 |
| Control | 13px | 20px | 0 |
| Secondary | 12px | 16px | 0 |

Use the four established font-size roles, four corresponding semantic line-height roles (`--lh-ui-title`, `--lh-ui-body`, `--lh-ui-control`, `--lh-ui-secondary`) and one `--ls-ui` value. Preserve intentional row heights, gaps, padding, media dimensions and hit targets except for the approved shared page alignment change below. Secondary text has its own line box even when centred in a primary alignment slot. Match leading wrapper height to the first line for wrapping content; single-line controls centre their contents. Glyph size is independent from wrapper size. Scope UI typography within the editor to its UI controls and chrome, not document text. Migrate all shared and inherited consumers, including shorthand and geometry consumers, before retiring legacy tokens.

### Document typography and page grid

| Role | Size | Line height | Letter spacing target |
| --- | ---: | ---: | ---: |
| Page title | 36px | 40px | -0.02em |
| H1 | 28px | 36px | -0.02em |
| H2 | 24px | 32px | -0.01em |
| H3 | 20px | 28px | -0.01em |
| H4 | 18px | 24px | 0 |
| H5 | 16px | 24px | 0 |
| H6 | 14px | 24px | 0 |
| Body | 15px | 24px | 0 |
| Code and table content | 14px | 24px | 0 |
| Document annotations | 12px | 16px | 0 |

Keep the existing heading scale, compact document roles, relative inline code and italic scaling. A parent line owns its line box; inline formatting does not introduce extra height. Preserve font-metric caret sizing, nonzero-height/zero-width concealed markers, indentation widget natural glyph metrics, and distinct source-mark versus semantic-widget mechanisms. Investigate line-level heading typography without changing engagement, source mapping or fold ownership; list/paragraph folding stays retired. Migrate the unitless body multiplier to an authoritative length only after inventorying all dependent CSS and TS calculations. Retain the authoritative block separator owner. Ordinary `.cm-line` has zero base padding and natural wrapping; existing construct-owned hanging indentation and card padding are not removed.

The agreed page grid is a 20px marker/wrapper width, 8px block gap, 28px ordinary content offset, 24px document body line height and 16px standard icon glyph. Body marker wrapper is 20 × 24px; UI wrappers follow their associated role. One indentation level remains 28px (one tab or four 7px leading spaces), with unchanged parser/keymap semantics. Align the property name/icon column, editor markers, block header icons and reference entries against the same page axes; verify their actual nested offsets rather than merely matching widths. Inline WikiLinks use a compact 4px gap, not the block gap. Wider ordered markers must grow without clipping and retain correct per-item hanging indentation; no new sibling-width or numbering behaviour is assumed. Keep existing continuous single quote rule through wrapped and consecutive quote lines and intervening separators; align its existing 4px width to the start of the marker slot (owner-approved 2026-12-03). Visible list and task glyphs use start alignment without inner optical padding; retain structural gutter, vertical alignment and source-backed caret/selection contracts. Revealed quote syntax remains end-aligned so it clears the always-on bar. Existing marker rendering and source ownership stay unchanged. Bullet glyph size/optical offsets require native verification. Do not apply the marker width to dynamic code-number gutters or inline concealment widgets.

`markdownIndent.ts` currently parses a literal pixel value, with 28px fallback; preserve 28px resolution and the four-space rule if token expressions change. Audit every consumer of `--md-base-space`, marker width/height, gap, list footprint, and indentation before removing aliases. CSS and JS must use one resolved geometry contract; avoid double-counting separator spaces, gaps or source indentation. Do not remove any existing caret association or selection workaround purely to reduce CSS.

### Decorative surfaces and block projections

Navigation highlight target: 6px horizontal extension, 2px vertical extension, 6px radius, no additional editable line padding. Permanent fenced-code and note/invalid embed card surfaces: no horizontal extension, existing 8px card radius, 6px internal header padding. The owner-approved 2026-12-03 follow-up supersedes the earlier 6px card extension/common outside-marker axis; markers inside cards need not align with markers outside. Keep code/embedded content internal padding and dynamic code gutters as intentional containment. Embed chrome uses UI body/secondary typography (14/20 and 12/16); preserve note/invalid-card shared layout and nested flat presentation. Fenced code retains 14/24 content, 12/16 label centred in the body-height header slot. All divider variants use a 24px resting line box; labelled divider retains 12px gap and 12/16 label. Table static, active nested editor, empty-cell minimum and drag ghost all use 14/24 and existing 6px block/12px inline padding. Preserve existing selection overlay, widths, borders, one active cell and root history; do not reopen the table rewrite.

Reuse the existing `fencedCodeBackgroundLayer` and geometry helpers and `editorRevealHighlight` lifecycle. Separate paint bounds from layout bounds, prefer existing CM6 layer mechanism behind selection for line/code surfaces, and use layout-neutral block decoration where suitable. Preserve embed-specific highlight ownership, avoid duplicate surfaces, clip safely in nested editors/table cells, and avoid seams/overpaint for consecutive reveals. No margin on any CM6-managed line or block; no extra widget, transform, selection change or negative layout offset merely to extend paint. Existing coordinate measurements remain authoritative. Precise surface implementation and layer ordering require measured validation, not assumed z-index values.

### Follow-on implementation gate

Presentation-only refinement under frozen specification §12; no domain APIs, parser grammar, Markdown writes, history, persistence, navigation, table engine or source/selection owner changes. Preserve all applicable positive and negative assertions under [workflow §7](../engineering/implementation-workflow.md). Before runtime changes complete the tracked-tree consumer inventory and clause-level review; resolve conflicts with binding records rather than silently superseding them.

| Area / existing owner | Required regression evidence |
| --- | --- |
| Shared UI roles and wrappers | All component states, inherited/shorthand typography, unchanged control geometry, multiline first-line alignment, properties and reference page axes, light/dark and narrow widths. |
| Marker and indentation rendering | Real source markers, tasks and emoji, variable ordered widths, nested mixed lists/quotes, soft wraps and Shift+Enter, Tab/Shift-Tab, engagement, Enter/Backspace, source unchanged and caret/selection round trips. |
| Heading, inline and code geometry | All heading levels and wrapped headings; existing fold owners only; bold/italic/strike/code/tag/date/WikiLink combinations, conceal/reveal, code numbering, divider variants, read-only parity. |
| Tables, embeds and references | Static/active/empty cell parity; root undo/redo and selection; embedded/nested/invalid media, atomic object selection, reference reveal provenance, no duplicated interactive preview ownership. |
| Decorative surfaces | No change in caret/selection or source when showing/fading highlights; measured text/block bounds before/after; consecutive lines, folds, viewport/resize/scroll, nested clipping, pointer transparency, no overflow or selection occlusion. |

Full build, affected tests, complete regression suite and actual native WebKit evidence required on the exact runtime candidate. No acceptance or main merge until checks and owner approval. This documentation checkpoint adds no runtime change and does not certify the earlier font-size candidate.

### Internal checkpoint: core UI typography owners

Base `08318b6741a8771441fc2dfba14050328a0edcec`. Four semantic UI line-height roles and shared tracking introduced; Entry, empty/search entry, MenuItem, MenuGroupTitle, Button, Input and Tabs consume them. Preserved structural dimensions, glyph sizes, events, keyboard, selection and state ownership. Static source contract assertions added. Remaining UI consumers, document geometry, alias retirement, build/full regression and native acceptance remain outstanding. Source review only; do not promote this candidate.

Continuation: picker/completion, property list/pill and settings titles/entries use their role line heights. Preserve 44px asset row and 32px property row, native pill field height, and centre secondary metadata within the first-line slot without enlarging its text line box. Added source assertions; native validation pending for picker alignment, editable/resting pill parity and multiline property rows. No acceptance or promotion.

Continuation (base `d2e171074a91298a0edf1bb70b535c3c508529b5`): shell/startup, recovery, archive banner, breadcrumbs, cover picker, page description, save status and shortcut dialog migrate to role-matched line heights and zero tracking where previously explicit. No structural dimensions, focus/command or persistence/recovery semantics changed. Paired-role assertions added. Source-reviewed only; build, affected tests, full regression and native typography/interaction verification outstanding.

Continuation (base `5bf59f1176a414a27c789a2e7363380b1e34c0e7`): calendar, alerts, confirmation and missing-space feedback, count/attribution/date labels, date picker, drag count and picker card now pair UI size and line-height roles. Preserve cell/control heights, date commands, confirmation and recovery actions, drag lifecycle and hit targets; no mutation or ownership changes. Static role assertions added, existing integration tests retained; all executable and native checks pending.

Continuation (base `85b9f2284016ce2e84c9ac1164bf4235bbcf49f7`): base UI body, welcome, Space details, template suggestions, toast, shortcuts, Wiki chrome and collection cards/entries/metadata/empty states migrate to paired roles. Retain actual document [data-node-id] metrics, graphical avatar size and collection selection, scroll, navigation and drag owners. Source assertions added. Changing inherited UI body line-height requires native checking of every inherited text/control context, including collection geometry; no native or automated acceptance is claimed.

Continuation (base `41aca1ad376979ecb6fc2390c062a1e964f1b640`): collection table metadata, Daily Notes disclosure, language menu, folder/tag/task dialogs, PDF chrome, search, settings groups/Space/support and task due-date text now consume matching role line heights. Preserve PDF page/text-layer metrics, graphical sizes, existing command, focus and selection ownership. Role assertions added; native disclosure alignment/hover, dialog focus, PDF text selection and collection/table layouts require verification. References and embedded headers will be reconciled with the document geometry consumers; remaining inherited/legacy references need tracked-tree audit before retiring tokens. No acceptance claimed.

Continuation (base `51a74a3d70d5e6ab1d66524baf6d68a5ca1e66dd`): document body uses literal 16px/24px tokens, heading tracking uses the existing scale, code and table line boxes and empty-cell floor share the body-height authority, divider size and reference clipping derive from that length. Cursor bottom-clearance reads the same pixel token rather than multiplying a font size and ratio, preserving fade distance and popup semantics. Rich card projections consume the same typography while retaining their separate non-CM6 layout and inert interactions. Embed title/path adopt UI roles; marker and surface alignment still pending. Retain all existing italic/concealed-marker workarounds, folding, table root history, parser, source, selection and editor ownership. Existing tests migrated only for the explicitly approved token change, with clearance numeric assertions retained; added source checks. Candidate is unverified; native caret/selection, wrapped headings, code/divider, table active/inactive, read-only projections and full regression still required. No promotion.


### Owner-approved refinement — 2026-12-03

Overlay confirmation messages use the existing UI control pair (13px/20px), rather than the secondary pair. This includes the shared confirmation body and missing-Space message; recovery dialog introductory prose and missing-Space inline error use the same readable role. Titles, metadata (including recovery count and paths), inline alert descriptions, action labels, colour and control geometry retain their existing roles. Daily Notes Show earlier / Hide earlier is a low-emphasis disclosure and uses the secondary pair (12px/16px); retain focus, hover suppression, divider and existing entry geometry. No new global tokens. Pill typography is owned by Pill; the earlier contextual typography hooks are superseded by the two-size contract below. Collection, search, picker and menu metadata retain 12px/16px, with native editing field height unchanged.

SettingsEntry vertical title/description and label/footer spacing is standardised to the existing `--space-4` (4px) token, superseding the earlier 6px choice in the owner's refinement at `1a83ac1e9`. Settings page headers and group headings retain their own spacing; entry padding, trailing controls, truncation and interaction ownership remain unchanged. Welcome supporting copy uses `--foreground-secondary` rather than `--foreground-tertiary`, retaining the 12px/16px secondary typography role.

### Final audit scope clarification — 2026-12-03

Owner accepted the native presentation and interaction checks on the automated checkpoint `a19e01b9` (documentation-only descendant `bf924326`). Ordered source markers retain measured inner padding and variable width; heading typography retains the existing span/fold ownership. No additional right-alignment or line-level heading-decoration refactor is introduced in this sprint. Final source audit found the remaining menu metadata pill typography selector; route it through the same inherited Pill hooks as the other metadata hosts, retaining the secondary pair. See the progress ledger for the final correction and exact-tree verification gates.

### Contained permanent cards — integrated with quote presentation (2026-12-03)

Restore the previously owner-approved contained-surface correction from the parallel testing branch: permanent code, resolved note and invalid embed paint stays inside its own box. The shared invalid card has real 6px internal padding in all projections, including circular embeds inside embedded notes. Preserve nested flat resolved note headers, 12px inner content padding, the 1px invalid-card caret reserve, existing typography and marker tokens. Keep the blue 4px object selection extension and ordinary navigation highlight unchanged. This integrates the accepted containment design without importing superseded quote experiments. See [quote presentation correction](../editor/quote-presentation-correction.md).

### Owner-approved Pill size consolidation — 2026-12-03 (superseded in sizing only by the 2026-12-04 correction below)

Exactly two variants, no contextual font overrides: default (13px/20px text, 24px box), small (12px/16px text, 20px box). Existing callers keep their variant; property tags and aliases already use small, so their resting and in-place editing font becomes 12px. The input still fills the 20px pill and uses its established box-height line-height for native WebKit vertical centering. Preserve 6px inline padding, radius, wrapping, emoji clearance, dismiss control and interaction contracts. Menu/picker/search/collection metadata remains 12px/16px without host hooks. No new tokens, tiers or changes to Markdown TagWidget.


### Owner typography refinement — 2026-12-03

The owner changed the shared `--text-md-body` token from 16px to 15px on `ce6df18f`. This supersedes the earlier body-size value, not the 24px body line height, marker/indent dimensions, heading scale, 14px compact role or annotation/UI metrics. The token's existing consumers include the editor, base stylesheet and rendered note previews; no editor-only override or new token. The same owner change strengthens the shared border token (dark white alpha .12, light black alpha .14), sets light primary foreground to `#2b2b2c`, and changes Markdown table borders to 1px. Owner reports manual acceptance. The candidate's build/full regression are pending; earlier verified typography records remain historical evidence.


The editor task checkbox explicitly overrides the shared button's horizontal centring with `justify-content: flex-start`, so its 16px glyph starts at the same origin as the other list markers. This completes the earlier start-alignment decision without changing the 20px × 24px button, 28px source-backed footprint, separator measurement or vertical alignment. The static preview already starts its checkbox glyph at the gutter origin; shared UI checkboxes remain centred. Native verification pending.

### List marker geometry: initial task wrapping (2026-12-03)

Owner reproduction on `49bc4f3358d2f40e9773f21d8930ff32100bf0c7`: identical single-task notes initially reserve 23.787109px; toggling any checkbox restores 28px. Actual widget width (20px), margin (4.212891px), separator (3.787109375px) and gap (8px) are unchanged. The difference is the missing margin term in the initial decoration, consistent with the documented premature WKWebView probe failure.

The existing list geometry owner derives fixed footprints from the slot and gap tokens, uses max(floor, measured source text) for wider ordered marks, and computes task width as slot + gap + measured separator - measured ordinary space. The ordinary single-space case equals the fixed footprint independently of layout readiness. Remove synthetic DOM margin probes and forced layout reads; preserve source whitespace, widget compensation and editor-scoped font metrics for variable text. CodeMirror's [update cycle](https://codemirror.net/docs/guide/#update-cycle) and [plugin contract](https://codemirror.net/docs/ref/#view.PluginValue) separate layout reads into the measure phase. No new measure cycle is required for deterministic geometry. Current mounted document body typography is fixed; eventual live typography settings must invalidate existing geometry consumers. No change to parser, selection, atomic boundaries, history, source, persistence or the owner's visual styling.

| Contract / owner | Preserved behaviour / prohibited state | Verification |
| --- | --- | --- |
| [List contract](../editor/list-item-contract.md), listLineDecoration and listMarkerWidth | Fixed bullet/emoji/task column; variable ordered text; existing nesting and continuation ownership; no early zero margin or edit-required correction. | listMarkerWidth.test.ts and listLineDecoration.test.ts: fixed floor, font metrics, extra spaces, first open/reopen, unrelated checkbox toggle, existing nesting and continuation coverage. |
| [DOM geometry](../editor/dom-geometry.md), taskCheckboxDecoration and taskCheckboxActivation | Source-backed markers and semantic checkbox ownership remain distinct; actual toggle is the only document edit, raw prefix engagement and atomic selection unchanged. | Existing marker, task and editor integration suites; new reopen/toggle checks document text. Native selection, pointer, history, keyboard and read-only checks required. |
| Shared typography and CSS | Preserve 20px slot, 8px gap, 15px body and existing glyph/colour styling; no new tokens, line margins or forced layout probes. | typographyTokens.test.ts, full build and native mixed marker geometry, checked/unchecked and note switching. |

Source-reviewed testing candidate only; automated tests, type check, full regression, build and native WKWebView acceptance were not executed in the remote connector environment. Tests for obsolete arbitrary-margin probes migrate to assertions of approved token geometry and absence of forced layout, without dropping supported marker behaviour. Native initial/reopen measurement and full editor contract remain acceptance gates.

### Regression evidence and test-only reconciliation (2026-12-03)

Owner reports native task-wrapping manual pass on `18f3c2553`. The subsequent `bc396c18d` test-only TypeScript guard allowed the build/test command chain to reach Vitest. Owner log: 18,700 passed, 3 failed of 18,703; 982 passed, 3 failed of 985 files (229.21s). No list geometry failures were reported. The three failing assertions concern the separate existing visual refinements/settings tests, not the list geometry implementation. The owner's `49bc4f3` colour change to tertiary for completed editor tasks is retained; update the exact colour assertion while keeping no-strikethrough and composition assertions. The quote gradient paint assertions accept whitespace changes only, preserving the three layers, cap geometry and forbidden generated boxes. Table header coverage evaluates unchanged document-root CSS selectors in document scope, filters to the fixture, verifies both root attributes, and retains all four exact expected sets across all three surfaces. No runtime, settings, token or interaction changes in this test-only correction. New build and full suite evidence pending; do not promote on the failed run.

### Verified regression checkpoint (2026-12-03)

The owner supplied a successful local `npm run build --workspace=apps/app && npm run test:run` verification sequence for `91b5f974fdf4b5a1c78a98c66fbf433b028ece0d`: 18,703/18,703 tests and 985/985 test files passed, zero failures, 235.41s. This supersedes the preceding failed test run. Intentional negative-path stderr appeared in passing tests. The owner previously confirmed the native manual task-wrap test passed on `18f3c2553`; subsequent commits changed only test assertions and documentation, not runtime behaviour. This records owner-reported native acceptance rather than independently executed native checks or a separate trace of every editor interaction. The existing layout, source, selection, history and persistence contracts remain binding. No additional runtime changes are introduced by this checkpoint. Owner approved proceeding with fast-forward integration; no release authorised.

### Owner-approved Properties pill sizing correction — 2026-12-04

The owner explicitly changes the default Pill typography to the existing UI body pair (14px/20px), retaining its 24px box. All note Properties pill renderers (Tags and multi-select, including Aliases and custom lists) use that default in read-only, editable and in-place editing states. The small variant remains 12px/16px in a 20px box for compact metadata and page chrome. This supersedes only the size selection and default font role in the 2026-12-03 decision. Preserve the input's inherited font and box-height line-height, layout and every interaction; no new token, variant, contextual override or Markdown TagWidget change. See the implementation ledger for the candidate's verification status.


### Owner-approved typography consolidation — 2026-12-04 (token-first checkpoint)

Base `387fb71c5cd12b0c876078515f276a2aa4105940`. Owner requests a token-first stage before reviewing component assignments individually. Under frozen specification §12 and architecture rules 5–7 and 14, retain the existing design-system CSS owner. Canonical font-size roles: Markdown title 36px, heading 1–6 28/24/20/18/16/14px, body 15px; UI title 20px, body 13px, control 13px, caption 12px. Use the md prefix for title/heading line heights and letter spacing as well. All line-height and tracking values, families, weights, structural dimensions, parser, source, selection, history, focus, layout ownership, persistence and navigation remain unchanged. UI body and control remain separate roles despite equal values. UI body reduction includes default property pills (24px box unchanged). The owner-approved target consolidates tables/code into Markdown body and language/divider labels into UI caption; component assignments are deferred to the next review.

| Contract / owner | Approved change and preservation | Regression gate |
| --- | --- | --- |
| Shared UI typography / tokens.css | UI body 14→13px; caption rename 12/16 unchanged via temporary aliases; control remains 13/20, title 20/28. Existing component selectors, semantics, box sizes and interactions unchanged. | Update canonical numeric assertions; retain all component usage, pill geometry and interaction assertions. Native checks of sidebar, properties/editing, settings, controls, wrapping and truncation. |
| Document typography / existing editor, table, preview and reference owners | Title/heading names become md-prefixed, old names resolve via temporary aliases; annotation resolves to UI caption at unchanged 12/16. Keep compact at 14px in this checkpoint: audit found inline tags, reference previews, embedded-note emoji, table/code projections and sizing probes share it. No unapproved tag/emoji/reference change; table/code migration deferred to explicit usage review. | Verify canonical and legacy resolution, all heading metrics, existing tag and line-box geometry assertions, editor/table and preview regressions. No change to transaction, source mapping or caret mechanisms. |
| Public-site token mirror | Keep identical snapshot with app token source; no website component assignment changes or deployment. | Source equality reviewed; existing release/portable verification remains applicable. |

Temporary aliases are an explicitly bounded staging bridge, not additional permanent roles or numeric authorities. Remove them and the legacy compact declaration in the subsequent consumer migration after every use is assigned and verified. No component CSS or TS/TSX consumer changed here; only shared token definitions, their mirror, the approved token-contract assertions and this record. Existing usage assertions remain intact. Source review only; local checkout/automated execution and native WKWebView unavailable to this agent. Isolated testing branch only; full portable/build/native and attended acceptance pending. No main integration or release authorised.


### Document consumer migration — 2026-12-04 (editor-first checkpoint)

Owner directs migration of editor typography before the UI usage review. Base `a755eab7b354616d8a4746d6b56848791700dd11`. This is the next internal step of the same bounded typography batch, under frozen specification §12 and workflow §7. Table static cells, nested active cells, intrinsic probes, drag ghosts and inert note-card cells now use 15px/24px Markdown body; fenced code and preview code use the same pair while retaining their respective existing monospace faces. Heading text, fold controls, note title and associated title row geometry use canonical md-prefixed roles with identical metrics. Fenced-code language and labelled divider (including note-card projection) use UI caption 12px/16px. No UI component assignment changes; remaining display/heading/secondary aliases are retained for the UI stage. Compact and annotation names retired from app tokens and all known consumers. Public-site generated CSS copies stay identical to their app owners; no deployment.

| Contract / owner | Intentional change and preserved invariant | Verification |
| --- | --- | --- |
| Editor/table projection, active cell, probe, drag ghost, card preview | 14→15px body; 24px line box, existing padding, column allocation, DOM addresses, root history, single active editor, selection, keyboard and source owners unchanged. | Exact per-selector font-size and line-height assertions added to existing typography tests; full editor/table regression and native activation, wrapping, widths, selection/clipboard/history/IME gate required. |
| Fenced code, headings/fold control, page title | Code 14→15px with unchanged font/gutter formula and line height; heading/title sizes, tracking and geometry unchanged by rename; labels 12/16 unchanged. No margins or decoration changes. | Shared body/caption/heading assertions; existing code and native caret/selection/line number checks. |
| Other compact document uses | Inline editor tags and reference excerpt body 14→15px as document text; preserve tag normal line height, badge paint/padding and interactions. Note embed emoji use existing 14px graphical token, no glyph size change. Inert preview tag's existing relative sizing remains untouched. | Existing tag geometry assertions migrated only for size; reference body and emoji assertions; native wrap and caret/selection checks. |
| Shared tokens and mirrors | No numeric authority for retired compact/annotation; UI aliases remain temporarily, no new role. | Source scan forbids compact/annotation declarations/references; existing UI tests unchanged; mirror equality. |

Source review only; local checkout/build/test/native execution unavailable. Prior internal checkpoint CI still running at review, no known failing result at that time; exact new candidate requires full verification, including native editor/table contract. No acceptance, main merge or release. Reference and inline tag body assignments are implementation decisions of this migration; flag them for owner visual review.


### Owner refinement and regression checkpoint (2026-12-04)

Owner CSS revision `8cfc7bc2c378f4050e1b2762916988747ed51281` uses 0.9em inline tag text (13.5px within 15px body, scales with surrounding typography) and the shared tag surface through the background shorthand. The native line-height, padding, wrapping, badge paint and semantic widget contracts remain unchanged. Owner-provided local Vitest output: 18,722 passed, one failed across 989 files, 206.81s; the sole reported failure was the obsolete fixed-size tag assertion. The correction updates the exact CSS expectation and adds preview parity coverage, without changing runtime CSS. Preserve all existing geometry assertions. Full portable rerun and native verification remain required; no merge or release claimed.

### Owner-approved tag hash font refinement (2026-12-05)

Apply the existing font-mono token only to the at-rest tag hash in MarkdownEditor.css (explicitly exclude the existing emoji modifier) and NotePageCanvas.css (the rich preview renderer always emits a literal hash, including for assigned emoji). Retain tag label font, relative size, opacity, prefix padding, line-height and existing widget/preview DOM, atomicity, selection, edit activation, source and accessibility semantics. No change to raw engaged Markdown, other prefixes, tag identity or data. Glyph metrics can differ; native wrapping and caret verification required. Existing code font families remain unchanged in this narrowly scoped prefix approval. Positive and negative source assertions cover prefix-only monospace, preserved emoji styling and padding; existing geometry and semantic tests untouched. Frozen spec §12, architecture rules 6–7/14 and workflow §7. Base `ff69a33a73978514044f9dfeef3b8414e06ae58c`: Apple Silicon native CI 47489176228 passed, Intel and portable pending at review; existing advisory failure separate. New candidate source review only; full regression/native visual verification pending, no promotion.


### Fenced code typography and marker geometry — 2026-12-06

Owner-approved presentation-only batch, based on `64b69ade9113957bf36ae3b1fa53b99d6dd1eb88`. Derive fenced-code text and inherited gutter numbers from `calc(var(--text-md-body) * 0.9)` (13.5px at 15px body); retain existing monospace families and 24px shared body line height. Browser-only inert code projection uses the same scale. Desktop snapshots and read-only editor instances already share editor CSS. Language labels remain 12px/16px. Number gutter is a single computed width: max(shared 20px marker slot, largest number's digit count in ch), followed by shared 8px marker-to-text gap, inside 8px left and existing 12px right body padding (owner follow-up). Header/footer padding is unchanged. Right-alignment and per-block numbering, counter reset, wrapping, folds, raw fence engagement, header controls and source/selection owners remain unchanged. Remove all per-line radii (including folded edge overrides); only the measured permanent card surface owns the 8px outer radius. The active line is a square full-width overlay using `--surface-selected` directly (same existing 6% state overlay in both themes); remove the redundant active-background syntax alias. Owner observed that the active gutter number remained grey: the resting selector has two :not() class conditions, giving it greater specificity than the old active-number selector. Use the same numbered-content selector with the additional active class and consume `--foreground-primary` directly, retiring the redundant active-number alias in both themes. Resting numbers and fence-header icons retain their existing styling. Regression assertions cover the selector relationship and direct semantic colour; native visual confirmation pending. No global typography token additions or unrelated inline-code, table or syntax palette changes.

| Affected contract | Verification |
| --- | --- |
| Proportional type, shared gutter geometry, square active row and card radius | Static typography tests updated/added, including browser fallback parity and inherited gutter font; existing body and caption roles preserved. |
| Existing line numbering and fold state | Existing decoration tests retained; three-digit owner regression added. |
| Snapshot/read-only/native editor geometry | Local focused suites, desktop build and manual WebKit checks required: short/three-digit blocks, wrapping, caret/selection, adjacent/folded blocks, header controls and snapshot parity. |

Source-reviewed candidate only; no local test/build or native acceptance evidence yet. Full regression at promotion, no main merge or release before owner acceptance. No workflow changes or hosted dispatch. 
