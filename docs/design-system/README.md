# Design system

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

[Application typography](typography.md) records the owner-approved UI size roles, protected document metrics and migration checks. [Typography and geometry sprint progress](typography-geometry-progress.md) tracks the active candidate, remaining work and verification evidence.

## Foundations

| Source | Responsibility |
| --- | --- |
| [tokens.css](../../apps/app/src/design-system/tokens.css) | Primitive palette, spacing, size, radius, motion and Markdown metrics |
| [theme.css](../../apps/app/src/design-system/theme.css) | Theme-scoped semantic colours, surfaces, borders and presentation |
| [syntax-tokens.css](../../apps/app/src/design-system/syntax-tokens.css) | Syntax presentation tokens |
| [markdownIndent.ts](../../apps/app/src/design-system/markdownIndent.ts) | Cached computed indentation metrics, four spaces per level |
| [useTheme.ts](../../apps/app/src/design-system/useTheme.ts) | Shared theme preference, System fallback, explicit reset |
| [TagColors.ts](../../apps/app/src/design-system/TagColors.ts) | Tag colours |

Use the existing token and component owners; documentation must not create a second table of values as an independent authority. Theme preference is distinct from resolved light/dark state. useTheme stores preference under `clutter-theme`, shares it across subscribers, listens for system scheme changes in System mode, and applies the resolved theme at the root.

Reconciliation finding: markdownIndent.ts's prose claims a 24px fallback while the actual fallback expression returns 28. Record the distinction; do not change runtime or silently establish either as a new product decision.

## Shared UI

[Writing principles](writing-and-feedback.md) governs sentence case, American English, typographic punctuation, no terminal period for standalone UI strings and feedback surface selection. [Naming conventions](../engineering/naming.md) governs file/component naming; historical owner names in examples need reconciliation. [AGENTS.md](../../AGENTS.md) preserves the shared collection scroll container and exactly-one trailing spacer, and permanent editor geometry constraints.

[Writing and feedback](writing-and-feedback.md) contains the complete existing writing principles, including exact conventions, feedback surface ownership and historical deviations. It is the canonical writing policy, with all original conventions retained. The shared menu keyboard mechanism and fenced-code language selection are documented in [fenced code](../editor/fenced-code.md); resource action surface profiles are documented in [product actions](../product/actions.md). Component states, accessibility, layout and exact token/test crosswalk remain outstanding. No visual redesign, copy or CSS change.

## Approved refinement: shared icon stroke (2026-12-02)

The owner changed the AppIcon default from 1.2px to 1.1px in `eef46c99e6596dac866ca65af60ed81256dbc766` and approved aligning the other shared icon renderer and editor icon token. This supersedes the numeric default recorded in the historical sidebar-search-action ledger only; its approved note-pencil geometry and theme colour remain intact. [iconDefaults.ts](../../apps/app/src/shared/icon/iconDefaults.ts) owns the numeric size (unchanged 16) and stroke used by both AppIcon and systemIconSvg. CSS `--icon-stroke` mirrors that stroke for existing editor CSS consumers, with test-enforced parity. Preserve fixed screen-pixel strokes for default AppIcon rendering, explicit stroke overrides and their scaling, registry identity, raw-DOM SVG memoization, currentColor, viewBoxes, path geometry and intentional per-glyph attributes. Do not migrate hand-copied editor glyphs, alter non-icon strokes, or modify editor interaction, Markdown, task mutations or persistence as part of this refinement.

Post-migration shared UI presentation (frozen spec §12, architecture rules 5–7, workflow §7). Behavioural impact matrix:

| Contract / owner | Approved delta and preserved behaviour | Positive / negative assertions | Evidence |
| --- | --- | --- | --- |
| AppIcon default and fixed-stroke CSS | Default 1.1px, same 16px size, fixed screen-pixel policy; explicit overrides still scale | AppIcon.test.tsx checks default at multiple sizes, explicit 0.8 override, no SVG for emoji/empty, exact note-pencil paths and colour; CSS non-scaling assertion retained | Owner baseline: two 1.2-vs-1.1 assertion failures, 18,607/18,609 passed |
| systemIconSvg / same registry | Same shared size and default stroke; same memoization and theme colour, no duplicate registry | systemIconSvg.test.ts checks default size/stroke, all registry glyphs, cache stability and distinct glyphs, refresh colour/shape | Source review; candidate tests not run |
| Existing editor CSS icon token | 1.1px; preserve every consumer selector and layout | AppIcon.css.test.ts checks CSS token parity and explicit approved default; existing editor widget tests retained | Source review; full build, native appearance and full regression/architecture gate outstanding |

Consumer inventory: AppIcon is the React rendering boundary; systemIconSvg supplies raw-DOM WikiLink completion rows, non-page WikiLink widget identity and note embed headers. The CSS token is consumed by MarkdownEditor, NoteEmbedWidget, PdfEmbedWidget, MediaFloatingControls and invalidEmbedCard styles. No application/domain API, state or write path changes. Previous numeric assumptions are updated only for the explicitly approved default; all other assertions remain. Candidate stays on testing/css-refinements until exact-tree verification and owner acceptance. No release.


## Approved refinement: dragged originals remain faintly visible (2026-12-02)

Owner approved trying the existing theme token `--opacity-strong` on the original source during a shared drag, instead of complete concealment. Applies to the shared visual system (Notes and Tasks sidebar, collection rows/cards including multi-item drags, and property reorder); no per-feature styling or new opacity token. Ghost content, background opacity, geometry, drop feedback, selection/gesture rules, movement/reorder/date semantics and animation-free policy remain unchanged. The original remains in layout and is non-interactive; the shared visual lifecycle temporarily sets `inert` because opacity and pointer-events alone would allow keyboard focus. Restore the exact pre-existing marker and inert attribute on every end path. Borders, shadows and pseudo-elements of the original now remain faintly visible as part of the approved change; the clone's border/shadow treatment is unchanged.

Impact and verification (workflow §7, ADR-055/036/078): base `6b31937fd0c60e512e518e1a96050fc69618afa1` has owner-reported passing task drag native checks; automated acceptance for this batch is outstanding. Shared source presentation: CSS regression asserts the existing token, pointer transparency and no hiding/display removal; all other ghost opacity/animation prohibitions retained. Shared source lifecycle: test single/multi source marking, unchanged layout and inline styles, inert isolation, exact prior attribute restoration, unaffected neighbours, disposal, repeated disposal and drag replacement. Existing consumer integration tests remain intact. Native light/dark appearance, hit testing, focus, cleanup, single/multi dragging, task dates, note moves and property ordering must be checked on the candidate. No changes to application/domain APIs, date/Markdown mutation, layout geometry, persistence or drag targets. Source review only; full build, regression and native acceptance required before promotion. No release.

### Owner-approved colour consolidation — 2026-12-04

First step: retire the dedicated placeholder foreground and use the existing tertiary foreground throughout app and generated public-site CSS. Preserve existing tertiary values, opacity, link-decoration properties, typography, geometry, hover/focus, editor folding, keyboard and source behaviour. No compatibility alias or new colour role. This is a presentation-only migration under frozen specification §12 and workflow §7; no subsystem API, data, mutation or persistence change. Source review and portable token-retirement regression coverage; build, full regression and native light/dark checks pending on the isolated candidate. Base `c77c153377547b2e3a048f8f4ce7171e58cbe6e8`.

#### Surface roles

Owner-approved second step (same isolated colour-consolidation batch): retire the independent root role in favour of secondary (identical light/dark values), and consolidate subtle and strong translucent surfaces into the existing subtle values under one layer role. Five foundational roles remain: primary, secondary, tertiary, brand and layer. Filled buttons, alerts and shortcut badges intentionally use the lighter layer; table quick-add hover and focus-visible use the existing strong interaction state. Preserve initial loading background literals, table header visibility, input focus, geometry, foregrounds and all other interaction behaviour. Apply the same migration to the generated public-site CSS. Historical verification records remain intact. No compatibility aliases. Source and diff review plus portable regression assertions; build, full regression and native visual verification remain pending. Base `3e05ae1604b062ce164cd3a3b1d2b168e8b90912`.

Owner-approved layer refinement: retain light black at 4%, increase dark white from 2.5% to 3.5% for clearer separation across shared filled surfaces. All other colour roles and interactions remain unchanged. Update generated CSS and the exact token assertion. Source review only; automated and native visual verification pending on the same isolated batch.

Owner-approved dark foreground refinement: primary `#f4f4f4`, secondary `#b8b8b8`, tertiary `#909090`. Retain solid foregrounds to avoid overlapping translucent SVG strokes. Light hierarchy, inverse, brand, foreground neutral, all other tokens, icon architecture and interaction contracts remain unchanged. Synchronise the three dark roles in the public-site CSS (its prior primary value differed from the app). Update exact per-theme assertions; source review only, automated and native verification pending.

Owner-approved light warm-neutral refinement (same isolated colour batch): retain pure-white primary and existing `#f9f8f7` secondary, update the existing neutral-200 primitive from `#efeeec` to `#efedea` (light tertiary), use `rgba(41, 40, 38, 0.04)` for light layer, and set solid light foregrounds to `#292826`, `#585651`, `#6e6b66`. Retain existing theme aliases and mirror app primitives and roles to public-site assets. All dark values, brand, scrims, borders, interaction states, SVG geometry and opacity policies unchanged. Post-migration UI presentation only (frozen spec §12; workflow §7); no new dependencies, APIs, data or write paths. Shared surface/foreground consumers inherit the approved visual delta; existing retirement, interaction-state and per-theme assertions retained, primitive-value assertions added. Source and diff review only; full portable/build and native visual verification pending. Base `4e876fa5c586b3fe12e0acf45683f1ee2877f388`.

#### Foreground roles — owner-approved consolidation

Preserve owner's light palette from `38cd966f2b29e76c317de9e9082c772fba4705b1`: primary `#292826`, secondary `#55534f`, tertiary `#9c9994`; mirror it to the public site and exact assertions. Dark palette unchanged. Remove unused white/black roles and the single-use inverse role; shared inverse icon badge uses surface-primary on foreground-primary (Welcome and Space Details arrows). Rename foreground-brand to foreground-on-brand, preserving white on brand for primary buttons, collection add controls/divider and drag count badge. Exactly four foreground roles; no compatibility aliases. Preserve hover, focus, selection, drag semantics, SVG geometry, layout, data and subsystem APIs. Owner's independent settings-group surface change remains untouched. UI presentation only (frozen spec §12, workflow §7); existing shared CSS owners and dependency directions unchanged. Positive assertions cover exact palettes and badge/brand pairs; negative assertion rejects retired names. Light tertiary contrast is below WCAG AA for normal-sized text; meaningful text and functional icon usage needs a separate semantic contrast review, not an unapproved broad remap here. Source/diff review; portable/build and native visual verification pending on this isolated batch. No promotion.
