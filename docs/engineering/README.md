# Engineering and governance

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The existing rulebook, decisions and review gates remain binding. No new approval or release is inferred.

## Binding workflow

The [implementation rulebook](../implementation-rules.md), [architecture rules](../../ARCHITECTURE_RULES.md), [compliance checklist](../architecture-compliance-checklist.md) and root [AGENTS.md](../../AGENTS.md) remain the mandatory reading path. [CLAUDE.md](../../CLAUDE.md) adds permanent constraints applying to every agent. [Naming conventions](../naming-conventions.md) remains binding while obsolete examples and owner names are reconciled.

The existing rulebook is not reduced to a summary: preserve all preflight, postflight, escalation, mandatory regression and isolated-candidate provisions. No spot fixes, parallel owners, bypassed tests or inferred approval. Separate exact runtime evidence from source inspection. Documentation-only checkpoints require scope/diff and consistency review; promotion requirements and any stricter programme-specific gates remain.

## Architecture enforcement

[Architecture collector](../../apps/app/scripts/audit-architecture.mjs) reads tracked files and refuses a dirty tracked checkout; it emits JSONL with the exact revision. The opt-in gates below are supported by source:

```bash
node apps/app/scripts/audit-architecture.mjs --check-core-ui --check-native-owners --check-cycles --check-source-owners > /tmp/clutter-architecture-audit.jsonl
node --test apps/app/scripts/audit-architecture-policy.test.mjs apps/app/scripts/audit-architecture-resolution.test.mjs
```

The first command fails on read/parse/config diagnostics and selected violations. The guarded source and native checks are narrow syntactic checks; computed names, arbitrary data flow and full authorisation are not proven. Candidate counts are evidence to review, not automatically violations. Do not claim CI enforcement from policy prose: the pinned .github directory contains Copilot instructions but no workflows. See [architecture simplification ledger](../architecture-simplification-progress.md) for historical results and limitations.

[Testing](../testing/README.md) defines execution evidence. [Distribution](../distribution/README.md) defines separate packaging and publication gates. Full governance relocation and enforcement-reference migration remain pending.

## Staged full-fidelity governance candidates

- [Implementation workflow](implementation-workflow.md): complete rulebook text, including §7 and operational contract.
- [Architecture compliance](architecture-compliance.md): complete review checklist.
- [Naming](naming.md): complete conventions and historical examples pending reconciliation.
- [Governance preservation](governance-preservation.md): exact-text comparison and cutover prerequisites.

Original paths remain binding; these staged copies are not independent authorities.

## Documentation cutover preparation

- [File-level migration map](documentation-migration.md)
- [Agent governance and discovery](agent-governance.md)

These drafts do not replace the existing root instructions or rulebook.
