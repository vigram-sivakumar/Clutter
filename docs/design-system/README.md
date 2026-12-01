# Design system

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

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
