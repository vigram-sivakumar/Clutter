# Editor and operational decision inventory

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The original records remain binding according to their approved status. An index entry is not proof of implementation or verification.

Decision records are not limited to files named ADR or ODR. The [editor decision log](../editor-architecture-decisions.md) has dated Locked, Recommended, Superseded and Open entries, including multiple reversals. Do not treat the entire log as one decision. Preserve each dated clause and its later amendment. The records below are source candidates, not a complete status audit.

| Record | Required treatment |
| --- | --- |
| [Canonical keyboard ODR v1](../editor-research/canonical-keyboard-odr-v1.md) | Compare with v2 and later list/fold decisions; retain historical rationale |
| [Canonical keyboard ODR v2](../editor-research/canonical-keyboard-odr-v2.md) | Reconcile active keyboard clauses and exact test matrix |
| [Inline live-preview region ODR](../editor-research/inline-live-preview-region-odr-v1.md) | Reconcile engagement, nested rendering and range ownership |
| [Keyboard caret behaviour ODR](../editor-research/keyboard-caret-behavior-odr-v1.md) | Reconcile caret ownership and native evidence |
| [List item architecture ODR](../list-item-architecture-odr.md) | Reconcile later soft-break and fold decisions |
| [Distribution ODR](../sparkle-updater-and-beta-distribution-odr.md) | Preserve approved channel differences, release gates and subsequent amendments |
| [DOM structure agreement](../markdown-dom-structure-agreement.md) | Extract binding geometry/source rules; distinguish proposed migrations |
| [Table selection and clipboard](../table-range-selection-clipboard-ux-contract.md) | Reconcile against production engine acceptance and later ledger |
| [Table rewrite ledger](../table-rewrite-progress.md) | Extract current contracts; preserve historical milestones, failures and owner approvals |
| [Compact Markdown migration](../compact-markdown-implementation-plan.md) | Preserve accepted single-string and read-only Reference decisions |
| [Lezer fragment boundary](../lezer-markdown-fragment-boundary.md) | Preserve accepted parser correction and removal criteria |
| [Editor research index](../editor-research/README.md) | Review every linked research file and embedded decision; retain empirical evidence |
| [Architecture simplification ledger](../architecture-simplification-progress.md) | Preserve implementation/verification provenance for later ADRs and owner-approved UX decisions |

No ODR is newly declared superseded or binding by this inventory. Full per-clause review and exact authoritative destination mapping remain pending.
