# Markdown editor

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

- [Parser and source ownership](parser.md)
- [Presentation and contextual projections](presentation.md)
- [Keyboard, indentation and folding](keyboard-and-folding.md)
- [Detailed list-item contract and decision history](list-item-contract.md)
- [Production table engine](tables.md)
- [Table selection and clipboard decision record](table-selection-and-clipboard.md)
- [Inline live preview](inline-preview.md)
- [DOM structure and geometry](dom-geometry.md)
- [Semantic tokens and completion](semantic-tokens.md)
- [Fenced code](fenced-code.md)
- [Media widgets and note embeds](media-widgets.md)
- [Editor session and history](session-and-history.md)

Existing authorities: [editor decisions](../editor-architecture-decisions.md), [DOM structure agreement](dom-geometry.md), [feature matrix](../editor-feature-matrix.md), [table rewrite ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/archive/legacy/table-rewrite-progress.md) and [table selection/clipboard contract](table-selection-and-clipboard.md). Earlier entries may be superseded by later decisions; preserve their evidence.

First-pass contracts span these editor areas; full clause-level, consumer, native and regression evidence reconciliation remains outstanding.

## Research and decision evidence

The semantic-inline, keyboard and live-preview investigations are now preserved in the [historical research archive](../archive/legacy/editor-research/README.md), with the [last reconciled research index](https://github.com/vigram-sivakumar/Clutter/blob/df521d50398cbe045bd8e54b55e0459a32c11b76/docs/editor-research/README.md) retaining their ordering and amendment notes. See the [ODR register](../decisions/odr-register.md) for accepted and superseded clauses; the old research directory is not an independent current specification. The caret ODR and its native limitations are routed in [keyboard and folding](keyboard-and-folding.md#caret-odr-decision-disposition). Engine-specific observations and reproduction corpus live under [native WebKit evidence](../testing/native-webkit.md).
