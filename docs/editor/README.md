# Markdown editor

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

- [Markdown structure and integrity — authoritative contract](markdown-structure-and-integrity.md) — owner-approved current whitespace, indentation, transition and separator rules; implementation migration pending.
- [Parser and source ownership](parser.md)
- [Adding a Markdown block — integration guide](adding-markdown-block.md)
- [Deferred Markdown features and editor UX backlog](deferred-markdown-features.md)
- [Presentation and contextual projections](presentation.md)
- [Keyboard, indentation and folding](keyboard-and-folding.md)
- [Detailed list-item contract and decision history](list-item-contract.md)
- [Production table engine](tables.md)
- [Table axis-range selection — implementation contract and readiness](table-axis-range-selection.md)
- [Table selection and clipboard decision record](table-selection-and-clipboard.md)
- [Global clipboard architecture investigation and implementation ledger](clipboard-architecture.md)
- [Inline live preview](inline-preview.md)
- [DOM structure and geometry](dom-geometry.md)
- [Semantic tokens and completion](semantic-tokens.md)
- [Fenced code](fenced-code.md)
- [Media widgets and note embeds](media-widgets.md)
- [Editor session and history](session-and-history.md)

For structural editing and whitespace, the [unified contract](markdown-structure-and-integrity.md) governs conflicting older clauses. Binding records otherwise retain their applicable authority: [editor decision log](../decisions/editor-decision-log.md), accepted [DOM structure agreement](dom-geometry.md), [list-item contract](list-item-contract.md) and [table selection/clipboard contract](table-selection-and-clipboard.md), subject to later accepted amendments. The [historical feature matrix](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-feature-matrix.md) and [closed table rewrite ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-rewrite-progress.md) are historical evidence, not new implementation authority. Earlier entries may be superseded by later decisions; preserve their evidence.

First-pass contracts span these editor areas; full clause-level, consumer, native and regression evidence reconciliation remains outstanding.

## Research and decision evidence

- [Semantic block selection implementation ledger](semantic-block-selection.md) — isolated editable-root and atomic-widget migration, scope and verification gaps.
- [CodeMirror 6 capability research and adoption guide](cm6-capability-research.md) — version-pinned public API map, current editor ownership, semantic block-selection proposal, adoption priorities and verification requirements (research only, 2026-12-06).

The semantic-inline, keyboard and live-preview investigations are now preserved in the [historical research archive](../archive/legacy/editor-research/README.md), with the [last reconciled research index](https://github.com/vigram-sivakumar/Clutter/blob/df521d50398cbe045bd8e54b55e0459a32c11b76/docs/editor-research/README.md) retaining their ordering and amendment notes. See the [ODR register](../decisions/odr-register.md) for accepted and superseded clauses; the old research directory is not an independent current specification. The caret ODR and its native limitations are routed in [keyboard and folding](keyboard-and-folding.md#caret-odr-decision-disposition). Engine-specific observations and reproduction corpus live under [native WebKit evidence](../testing/native-webkit.md).

## Feature inventory and historical comparison

The [September feature matrix](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-feature-matrix.md) remains immutable historical evidence, not a current roadmap. Its 49 feature rows (22 inline, 20 block, seven interaction) and competitor comparison are preserved. For current supported behavior and ownership, use the feature areas above and the actual grammar/wiring/tests. In particular production tables shipped, standard indented code returned, list/paragraph folding retired, and semantic rendering/geometry was amended. Do not revive the former table rewrite, mention/property or callout implementation sequence from the historical matrix; unsupported/unapproved proposals require separate product decisions. Old task and nesting gaps must be checked against subsequent accepted evidence rather than treated as current defects. No competitor claims have been refreshed and no new test run is implied.
