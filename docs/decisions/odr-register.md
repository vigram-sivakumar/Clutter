# Editor and operational decision inventory

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The original records remain binding according to their approved status. An index entry is not proof of implementation or verification.

Decision records are not limited to files named ADR or ODR. The [editor decision log](editor-decision-log.md) has dated Locked, Recommended, Superseded and Open entries, including multiple reversals. Do not treat the entire log as one decision. Preserve each dated clause and its later amendment. The records below are source candidates, not a complete status audit.

| Record | Required treatment |
| --- | --- |
| [Reference autocomplete](reference-autocomplete.md) | Owner-approved 1 December 2026 decision; shared discovery and fixed grouping; corrected candidate regression and owner-reported manual acceptance passed; promotion pending |
| [Embed block boundaries](embed-block-boundaries.md) | Owner-approved standalone editable embed lines; candidate verification pending |
| [Canonical keyboard ODR v1](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/canonical-keyboard-odr-v1.md) | Superseded by v2; historical rationale retained |
| [Canonical keyboard ODR v2](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/canonical-keyboard-odr-v2.md) | Partially superseded by later List Item ODR; original matrix retained, current indentation in [keyboard contract](../editor/keyboard-and-folding.md) |
| [Inline live-preview region ODR](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/inline-live-preview-region-odr-v1.md) | Accepted clauses retained; region-wide visibility superseded; [clause disposition](../editor/inline-preview.md#inline-region-odr--binding-clauses-and-supersession) |
| [Keyboard caret behaviour ODR](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/keyboard-caret-behavior-odr-v1.md) | Nine resolved decisions, three product questions and six dated verification gaps routed to [caret contract](../editor/keyboard-and-folding.md#caret-odr-decision-disposition) |
| [List item architecture ODR](../editor/list-item-contract.md) | Relocated in full; later keyboard, soft-break and fold amendments take precedence |
| [Distribution ODR — original](https://github.com/vigram-sivakumar/Clutter/blob/210bca2d1df4a43857406215c4a5e5f191d52ad7/docs/sparkle-updater-and-beta-distribution-odr.md) | Approved channel differences, release gates and subsequent amendments; [current contract](../distribution/release.md#distribution-decision-provenance) |
| [DOM structure agreement](../editor/dom-geometry.md) | Binding invariants relocated with full original agreement and explicit historical-plan qualification |
| [Table selection and clipboard](../editor/table-selection-and-clipboard.md) | Full decision record relocated; production amendments explicitly take precedence |
| [Table rewrite ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-rewrite-progress.md) | Closed historical ledger; current contract in [tables](../editor/tables.md), full evidence retained |
| [Compact Markdown migration](../archive/legacy/compact-markdown-implementation-plan.md) | Preserve accepted single-string and read-only Reference decisions |
| [Lezer fragment boundary](../lezer-markdown-fragment-boundary.md) | Preserve accepted parser correction and removal criteria |
| [Editor research index — original](https://github.com/vigram-sivakumar/Clutter/blob/df521d50398cbe045bd8e54b55e0459a32c11b76/docs/editor-research/README.md) | Research sequence preserved; [editor evidence navigation](../editor/README.md#research-and-decision-evidence), archived originals and amendment routes retained |
| [Architecture simplification ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md) | Preserve implementation/verification provenance for later ADRs and owner-approved UX decisions |

No ODR is newly declared superseded or binding by this inventory. Full per-clause review and exact authoritative destination mapping remain pending.

## First verified amendment chains

- Keyboard v1 explicitly superseded itself in favour of v2. V2's three-space, list-only proposal-era contract cannot be used as the current keyboard specification: the later List Item ODR §22 and its final uniform per-line decision describe the four-space implementation. The pinned [markdownIndentContext.ts](../../apps/app/src/features/markdown/editor/codemirror/indent/markdownIndentContext.ts) defines INDENT_STEP_SPACES = 4 and derives INDENT_UNIT_STRING from it. Retain both earlier ODRs and the empirical test matrices; review each individual key contract and test, rather than mechanically replacing every number or discarding every earlier invariant.
- Inline live-preview region v1 was accepted but its whole-region visibility rule was superseded by the later 26 September locked correction in the editor decision log: a parent's engagement must not disable a child's own rendering. Do not present v1 as unamended authority.
- Caret behaviour v1 is investigation evidence with a specific synthetic non-character-key limitation, plus decisions in §16. The nine resolved decisions and six historical verification gaps are individually routed in the keyboard contract; later amendments and evidence take precedence.
- List and paragraph document folds were retired by the 28 November owner decision, recorded in [list/soft-break progress](../archive/legacy/list-soft-break-progress.md), ADR-033 and editor decisions. Pinned [foldSemantics.ts](../../apps/app/src/features/markdown/editor/codemirror/fold/foldSemantics.ts) positively admits headings and fenced code only, validates exact restorable ranges, and rejects list ownership. Whole note-embed collapse is a different widget mechanism. Earlier list/paragraph folding designs are historical, not approved future work.
- The later [architecture acceptance ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md) records the M5.6 owner evidence: 18,371/18,371 across 975 app test files, native atomic test and packaged acceptance at runtime tree 61f76a5c. This is retained historical evidence; no test was re-executed for this documentation work. Do not revive stale candidate status merely because older ADR headers precede acceptance.

This pass covers these amendment chains only. The full editor log, research files, table and list ledgers still require section-level extraction and source/test mapping.

## Editor log section register

[Section migration register](editor-log-crosswalk.md) enumerates all 77 original top-level sections with pinned line ranges and candidate owners, including explicit supersessions. Section-level routing only; preserve original records until embedded decisions and replacements are individually validated.

## Explicit disposition of the original Open section

The [original Open section](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-architecture-decisions.md#L335-L352) must not be treated as one unresolved decision or as an approved future feature list. This crosswalk keeps unresolved design items visible rather than silently settling them at migration.

| Original question | Disposition for migration |
| --- | --- |
| WikiLink case sensitivity | Existing resolver delegates to Vault path lookup; exact normalization/alias comparison evidence remains a separate check. Do not introduce new matching behavior from the original research question. |
| Folder path targets | Earlier recommended unresolved default is obsolete. Pinned [resolveWikiLink](../../apps/app/src/app/layouts/page/resolvers/resolveWikiLink.ts) and [non-page cases](../../apps/app/src/app/layouts/page/resolvers/resolveWikiLink.nonPage.test.ts) establish explicit trailing slash folder-only, bare root note then Inbox then aliases, non-page fallback, archived-origin fallback. Missing folder creates nothing; fragment is note-only. Document actual resolver, retain earlier recommendation as history. |
| Empty local alias | Original recommendation is not approval. Keep parser/serializer behavior and test evidence distinct from resolver's nullish label precedence; do not assume empty string and null are interchangeable. |
| Tag resolution entity model | Original question requires current Tags projection/activation contract, not a Page entity. Existing tagActivation delegates to injected ResolveTag or fallback; no editor-owned tag entity or new write path. |
| Unresolved person mentions | No approved person/entity implementation identified by this review. Preserve as open/out-of-scope, do not implement a create-on-click feature. |
| Deliberately-relative live template | Unapproved distinct syntax, retain as open/out-of-scope; ordinary date shorthand does not authorize it. |
| Relative @due keyword values | Original question is undecided, not a grammar extension approval; check current grammar before claiming support. |
| GFM @-family parser ordering | Original entry expressly resolved 18 Aug; retain implementation/verification evidence. |
| Semantic token under bold | Original entry expressly resolved by observed tree and regression; preserve grammar nesting evidence. |
| Engagement discoverability | Prototype/user experience question, not a new architectural requirement; no assumed closure. |
| Bare URL / Autolink rendering | Original question later explicitly resolved by 25 Aug Locked styling entry: shared tok-link convention and delimited Autolink vs unconcealed URL; retain subsequent inline/strikethrough amendments. |
| Link/URL click activation | Original later Locked entry resolves activation, not independent unresolved design. Current semantic activation and external URL owner must remain distinct from Vault-relative WikiLink. |
| Link/URL styling | Original later Locked entry resolves styling; current shared renderer ownership and later composition corrections take precedence over early investigation. |

This is disposition of every listed bullet in that historical section, not all 77 editor log sections' nested clauses. Existing folder/non-page tests were inspected by case name; no tests executed. Remaining explicitly open questions and detailed parser/tag semantics cannot be converted to new decisions just to finish the wiki.
