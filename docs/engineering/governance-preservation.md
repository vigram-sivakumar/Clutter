# Governance migration preservation and cutover gate

> **Review draft — not authoritative.** Pinned baseline `3768345ac2af63ced653088d256f192f3f714501`. Original requirements govern until coordinated cutover.

## Full-text preservation

The four candidate documents retain their source texts in full (excluding added review banner and relocation of the checklist's Markdown links). The copy was verified by reversing these changes and comparing exact fetched strings. The original copies were preserved in the archive and the four canonical governance documents have been activated on the isolated branch. No summary replaces a mandatory checklist or gate. Do not retain two normative copies after cutover.

| Original | Candidate | Original line count |
| --- | --- | --- |
| [implementation-rules.md](../archive/legacy/implementation-rules.md) | [engineering/implementation-workflow.md](../engineering/implementation-workflow.md) | 198 |
| [architecture-compliance-checklist.md](../archive/legacy/architecture-compliance-checklist.md) | [engineering/architecture-compliance.md](../engineering/architecture-compliance.md) | 115 |
| [naming-conventions.md](../archive/legacy/naming-conventions.md) | [engineering/naming.md](../engineering/naming.md) | 400 |
| [writing-principles.md](../archive/legacy/writing-principles.md) | [design-system/writing-and-feedback.md](../design-system/writing-and-feedback.md) | 150 |

The [root architecture rules](../../ARCHITECTURE_RULES.md) remain at their discovery path, preserving all 14 rules including exceptions, rationale, enforcement and regression signatures. Rule numbers remain stable. The rulebook and checklist path references have switched to the canonical governance documents without changing any rule. Original line positions:

| Rule | Original line |
| --- | --- |
| 1. Every capability has exactly one owning facade | 9 |
| 2. Every page or folder write flows through the Persistence Gate | 25 |
| 3. Vault is the sole authoritative in-memory domain model | 39 |
| 4. Platform owns all OS-level filesystem and watcher interaction | 51 |
| 5. Business rules live inside capability facades, not their infrastructure | 63 |
| 6. UI never constructs application-layer services | 77 |
| 7. Dependencies point downward only | 89 |
| 8. Derived data is disposable | 101 |
| 9. Facades never forward unconditionally | 113 |
| 10. Path semantics are confined to one place outside Platform | 125 |
| 11. The Composition Root is the only place concrete implementations are wired | 137 |
| 12. No capability may have more than one write path | 149 |
| 13. Every page-list UI reads through `EffectivePageState`, not `VaultQuery`/`Vault` directly | 161 |
| 14. Every implementation preserves verified architecture and behaviour | 173 |

## Compliance coverage

The original checklist's 66 unchecked review items remain in the candidate, including must-be-YES polarity and multi-subsystem scope. Preserve the distinction between policy review and mechanical audit checks. Original sections:

| Section | Original lines | Checkbox items |
| --- | --- | --- |
| Dependency Rules | 11–19 | 6 |
| Ownership Rules | 20–27 | 5 |
| Persistence Rules | 28–42 | 10 |
| Application Layer Rules | 43–52 | 7 |
| UI Rules | 53–62 | 7 |
| Domain Rules | 63–72 | 7 |
| Composition Root Rules | 73–80 | 5 |
| Mandatory implementation gate (all agents and contributors) | 81–92 | 7 |
| Testing Rules | 93–101 | 6 |
| Migration Rules | 102–115 | 6 |

## Original cutover prerequisites and remaining checks

- Replace only obsolete authority references after destination sections and anchors exist. Preserve historical provenance when a citation describes the old implementation. Rulebook §7, risk-based cadence, isolated testing exception, table/editor matrix, operational contract and approval rules must survive unchanged in substance.
- Reconcile obsolete examples in naming and checklist (e.g. old PageApplicationService name, prior architecture-target diagrams) against pinned code without renaming runtime modules. Keep writing conventions, all state/surface rules and known deviations; revalidate dated implementation claims rather than marking unresolved UX done.
- Re-read every root instruction clause and prepare one universal mandatory AGENTS entry with stable Claude/Copilot discovery wrappers. Preserve the permanent margin, collection scroll, strike and personal project attribution/commit requirements; no weaker workflow for any tool. See [agent governance](agent-governance.md).
- Exhaustively scan all tracked text and anchor references, including embedded code comments and source/test assertions; validate discovery, no cycles, no dangling active references, and exact runtime tree equivalence. Existing mandatory instructions cannot be dropped just because a new wiki index exists. The documentation-only gate permits reuse of actual verified runtime evidence only with exact runtime tree proof; any runtime change requires its own applicable checks.

This step verifies full-text retention, not the final authority switch, code-comment migration or all normative claims against implementation. No original document moved, deleted or modified; no runtime tests executed.

## Governance activation evidence

Re-read all four originals and staged copies. Removing the draft banner and reversing the checklist's relocated Markdown links reproduced all four exact original texts. The four activated files differ from those originals only by relocated document links/path references; all 66 compliance checkboxes and all rulebook sections, including §7 and the Operational Contract, remain. Root AGENTS retains its exact non-negotiable workflow and the original permanent Claude sections, with the single rulebook path substitution. The root architecture rules change only the rulebook and compliance path references. Claude and Copilot are thin wrappers. No frozen architecture or editor decision authority is replaced in this step; their mandatory original paths remain live. No naming or writing policy change is inferred.
