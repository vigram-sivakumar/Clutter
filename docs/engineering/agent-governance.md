# Agent discovery and governance consolidation — cutover draft

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing authority remains in force. Proposed destinations are a migration plan, not permission to discard evidence or silently resolve substantive decisions.

## One discovery hierarchy

The root [AGENTS.md](../../AGENTS.md) is the universal mandatory entry for every coding agent. Preserve it. [CLAUDE.md](../../CLAUDE.md) and [Copilot instructions](../../.github/copilot-instructions.md) are required discovery entrypoints, not separate architecture authorities. At cutover, keep the actual discovery filenames; route each to the same canonical rules and relevant owning contracts. The pinned repository has no tracked agent SKILL.md definitions; no new tool-specific skill or configuration is implied by this documentation task.

The current [implementation rulebook](../implementation-rules.md), [architecture rules](../../ARCHITECTURE_RULES.md), [compliance checklist](../architecture-compliance-checklist.md), [frozen spec](../architecture-specification.md), and applicable editor/decision records remain mandatory. Proposed wiki navigation does not weaken them. [Migration map](documentation-migration.md) covers their planned owners. A new document becomes authority only after complete clause, source and reference reconciliation and coordinated cutover.

## Permanent clause preservation register

| Existing instruction | Candidate governing owner / preservation |
| --- | --- |
| AGENTS: read rules, frozen specification, compliance, CLAUDE and applicable editor/table decisions before implementation | Universal discovery plus engineering workflow and relevant subsystem; keep mandatory scope and reading order |
| AGENTS: root cause, baseline, owner, interaction dependencies, invariant and non-change inventory; migrate all consumers together | Engineering workflow; no spot fixes, parallel owners or independent undocumented writes |
| AGENTS / CLAUDE: verification cadence, full affected test suites, required full/native gates, no weakened tests, no bypasses | Existing implementation rulebook §§1–7 and operational contract; preserve complete text and semantics through cutover |
| AGENTS / CLAUDE / Copilot: testing branch exception only | Exact isolated testing candidate constraints, missing evidence disclosure, no unverified shared promotion |
| CLAUDE: architecture frozen; consult ADR rationale and historical assessment, escalate contradictions before implementation | Architecture wiki and decision catalogue; accepted amendment required for changed contract, source is evidence not approval |
| CLAUDE: Committed/Durable/Reconciled | Architecture durability and persistence; preserve distinctions and explicit limits |
| CLAUDE: read editor decisions even during editor architecture Q&A | Editor wiki and decision catalogue; preserve Locked/Recommended/Open/Superseded distinctions |
| CLAUDE: table baseline and ledger | Editor tables and testing; do not restart closed rewrite or enhance without verified current stability; maintain evidence and acceptance |
| CLAUDE: no margin on any CM6-managed line/block wrapper | Editor inline preview and geometry; preserve prohibition, tested reason and safe padding alternatives |
| CLAUDE: collection scroll contract | UI features / design system; .page__content only vertical container, standard PageBody and collection__content, exactly one collection__bottom-spacer outside conditional branches; preserve [source enforcement test](../../apps/app/src/app/layouts/page/body/collectionScrollContract.test.ts) |
| CLAUDE: mandatory strikethrough ownership | [Colocated contract](../../apps/app/src/features/markdown/editor/codemirror/highlight/STRIKETHROUGH.md); no nested tok-strike, fix protected range ownership, preserve styling independence and regression matrix |
| CLAUDE: project ownership | Universal discovery; personal proprietary project, © 2026 Vigram Sivakumar, never attribute to an employer; keep restrictions on repository text, metadata and commit authorship attribution |
| CLAUDE: Git milestone verification and reporting | Engineering workflow; coherent verified commits, report exact evidence and SHA, no force, separate main and release approval |
| Copilot: no weaker gate | Same universal mandatory entry, including CSS, small changes and unverified candidate exception |

This is a crosswalk, not replacement agent instructions. Before modifying root discovery files, compare every original clause with the complete replacement; include rulebook §7 verbatim or an equivalently binding complete contract, not a shortened checklist. Confirm actual tool discovery/links and relevant native acceptance criteria. Agent skill templates outside the repository are not part of this migration unless separately identified. No root discovery file, rulebook, source or tool configuration is modified in preparation.

## Full-fidelity governance candidates

The [governance preservation check](governance-preservation.md) records exact text preservation of the staged rulebook, checklist, naming and writing documents and retains all original rules. Root discovery remains unchanged until the final reference and authority cutover. No shortened rule summary is used as a replacement.
