# Editor and Markdown presentation

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

| Surface | Contract |
| --- | --- |
| Note editor | Root CodeMirror, owner-specific live preview |
| References | Read-only CodeMirror; actual Embed nodes represented as WikiLinks |
| Sidebar and collection list/table | Single readable string; no per-token activation or rich inline styling |
| Rich cards | Separate rich painter |
| Production table | Static inactive cells; at most one active nested cell per root; root owns history |

Sources: [compact/reference migration](../archive/legacy/compact-markdown-implementation-plan.md), [table ADR](../adr/034-table-architecture-html-projection-active-cell-editor.md), [DOM agreement](../markdown-dom-structure-agreement.md).

## Direct source evidence

[projectInlineText.ts](../../apps/app/src/features/markdown/render/projectInlineText.ts) projects semantic spans into one string, resolves WikiLink/tag/date/embed labels, reads link labels and image alt text, and normalises whitespace. It has no source mutation, selection or activation responsibility. Rich rendering remains in [renderMarkdownBlocks.tsx](../../apps/app/src/features/markdown/render/renderMarkdownBlocks.tsx) and [renderRichMarkdownSpans.tsx](../../apps/app/src/features/markdown/render/renderRichMarkdownSpans.tsx).

[getTagLineContexts.ts](../../apps/app/src/core/presentation/getTagLineContexts.ts) groups exact occurrence ranges by physical-line or recognised TableCell bounds. The cell is tokenised against original Markdown with shared transport decoding; a physical pipe is insufficient evidence of table membership. Do not reparse a cell in isolation. Ordinary selected line text still uses the shared parser in projectSelectedText; not all reparsing is eliminated. Daily Note projection retains the first physical line before normalisation. Navigation must validate source snapshot and occurrence ranges before reveal.

## Permanent constraints

[CLAUDE.md](../../CLAUDE.md) prohibits margin on CM6-managed line/block elements and nested tok-strike painters. Padding for established card presentation is not permission to manufacture marker geometry on .cm-line (DOM agreement). CSS and rendered highlights never own logical selection or history.

Reference wiring, cards/table consumers, reveal provenance, interaction and native geometry evidence remain to be crosswalked.


## M3 acceptance and separation of layers

The [M3 acceptance and promotion record](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L904-L939) supersedes the compact migration plan's pending-gate status. Rich card inline painting was moved to its actual shared owner, legacy Compact React renderer and adapter retired, References isolated in read-only CM6, sidebar and collection list/table receive readable strings. Core presentation owns the pure selected-block/read-only parser policy after M4a.3, not an upward import of feature rendering. Feature projection owns token/label presentation; do not reintroduce a duplicate parser or render all table cells when only one context is needed. Preserve literal description precedence, table-only Daily Note placeholder, first selected physical line, exact table-cell transport and tag context provenance. Historical intermittent block separator fixture failure was not reproduced in later broad and isolated runs; no proven root cause, do not claim fixed or suppress it. See [engineering](../engineering/README.md) for enforcement and [testing](../testing/README.md) for qualified acceptance evidence.
