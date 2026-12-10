# Engineering and governance

> **Governance is active; architecture contract migration remains in review.** The implementation workflow, compliance checklist, naming and writing rules have their canonical locations. No new rule, decision, verification result or release is inferred.

## AI chat prompts

[Copy-and-paste prompts for starting and resuming work](agent-prompts.md). The [temporary handover ledger](implementation-workflow.md#temporary-handover-ledger) preserves continuity across sessions.

## Binding workflow

The [implementation rulebook](implementation-workflow.md), [architecture rules](../../ARCHITECTURE_RULES.md), [compliance checklist](architecture-compliance.md) and root [AGENTS.md](../../AGENTS.md) remain the mandatory reading path. Permanent constraints are in [AGENTS.md](../../AGENTS.md); [CLAUDE.md](../../CLAUDE.md) is a discovery wrapper. [Naming conventions](naming.md) remains binding while obsolete examples and owner names are reconciled.

The existing rulebook is not reduced to a summary: preserve all preflight, postflight, escalation, mandatory regression and isolated-candidate provisions. No spot fixes, parallel owners, bypassed tests or inferred approval. Separate exact runtime evidence from source inspection. Documentation-only checkpoints require scope/diff and consistency review; promotion requirements and any stricter programme-specific gates remain.

## Architecture enforcement

[Architecture collector](../../apps/app/scripts/audit-architecture.mjs) reads tracked files and refuses a dirty tracked checkout; it emits JSONL with the exact revision. The opt-in gates below are supported by source:

```bash
node apps/app/scripts/audit-architecture.mjs --check-core-ui --check-native-owners --check-cycles --check-source-owners > /tmp/clutter-architecture-audit.jsonl
node --test apps/app/scripts/audit-architecture-policy.test.mjs apps/app/scripts/audit-architecture-resolution.test.mjs
```

The first command fails on read/parse/config diagnostics and selected violations. The guarded source and native checks are narrow syntactic checks; computed names, arbitrary data flow and full authorisation are not proven. Candidate counts are evidence to review, not automatically violations. Do not claim CI enforcement from policy prose: the pinned .github directory contains Copilot instructions but no workflows. See [architecture simplification ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md) for historical results and limitations.

[Testing](../testing/README.md) defines execution evidence. [Distribution](../distribution/README.md) defines separate packaging and publication gates. Final architecture-authority and historical reference migration remain pending.

## Canonical governance

- [Implementation workflow](implementation-workflow.md): complete rulebook text, including §7 and operational contract.
- [Architecture compliance](architecture-compliance.md): complete review checklist.
- [Naming](naming.md): complete conventions and historical examples pending reconciliation.
- [Writing principles](../design-system/writing-and-feedback.md): complete writing and feedback policy.

These four full-fidelity documents replace the old locations. [Governance preservation](governance-preservation.md) records the exact-text comparison and cutover prerequisites; it is evidence, not a second rulebook. The exact historical originals are archived; they are not competing authorities.

## Documentation cutover preparation

- [File-level migration map](documentation-migration.md)
- [Agent governance and discovery](agent-governance.md)
- [Documentation acceptance procedure](documentation-acceptance.md)

The agent governance crosswalk records the activated discovery files; other architecture contracts remain governed by the frozen specification and approved amendments until their own cutover.


## Closed architecture programme and historical audit evidence

The original [assessment](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-assessment.md), [target design](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-target.md), [evolution roadmap](../archive/legacy/architecture-evolution-roadmap.md), [invariant audit](../archive/legacy/architecture-invariant-audit.md) and [simplification ledger](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md) are successive historical records. They are not independent current specs. Preserve the root-cause and all-consumer audit requirement, I01–I08 and R01–R59 identifiers, rejected alternatives, explicit deferrals and actual acceptance evidence. Early audit entries and implementation plans precede ADR-080–084 and M1–M5 closure; they must not re-open accepted milestones by their stale headings. A source-confirmed risk, proposed contract question, positive safeguard and reproduced defect are distinct dispositions.

M4a added four opt-in enforcement gates and existing compiler/AST-based audits, with actual type-only exceptions and one intentional recursive editor-construction cycle. [audit-architecture-policy.mjs](../../apps/app/scripts/audit-architecture-policy.mjs) owns these specific predicates. Do not convert them into a blanket ban on every feature→app or component→feature dependency or a claim of complete compiler/data-flow/native authorization proof. Retain owner-approved exceptions and all-consumer review. Historical M4a.8 gate: 18,361/972 passing; four flags green, 2,835 tracked paths, 5,480 imports, 21 native and 13 source ownership references. Those counts belong to the measured candidate, not a current expected constant.

The M5.6 architecture programme was accepted at runtime `61f76a5c7a3d33536065ae82ab1119be59d4d339`. It is not identical to the current documentation baseline: a subsequent 19-commit comparison to pinned main includes the accepted Lezer fragment correction, indentation style/fixture changes, package lifecycle and benchmark script. Retain both evidence chains, see [testing](../testing/README.md). Final documentation migration has not inherited a newly executed gate.
