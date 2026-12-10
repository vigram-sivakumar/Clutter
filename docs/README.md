# Clutter documentation

Clutter is a Markdown-native, local-first notes application for macOS. This is the documentation navigation entrypoint. Navigation does not confer decision authority: the relocated binding records and accepted amendments govern, while topical source crosswalks remain under review.

## Mandatory reading

Start with [AGENTS.md](../AGENTS.md), [the implementation workflow](engineering/implementation-workflow.md), [architecture rules](../ARCHITECTURE_RULES.md), [architecture compliance](engineering/architecture-compliance.md) and the relevant [frozen architecture specification](architecture/frozen-specification.md). [CLAUDE.md](../CLAUDE.md) and [Copilot instructions](../.github/copilot-instructions.md) delegate to AGENTS. All mandatory regression and promotion gates remain unchanged.

## AI chat prompts

[Start a new AI chat or continue an existing task](engineering/agent-prompts.md) — reusable prompts for Clutter, with repository-based handover and recovery.

## Documentation wiki

| Area | Contents |
| --- | --- |
| [Architecture](architecture/README.md) | Binding frozen specification, durability guarantees and subsystem source crosswalks |
| [Product and UX](product/README.md) | Note, collection, task, tag, settings and other product contracts under reconciliation |
| [Markdown editor](editor/README.md) | Parser, editing interactions, geometry, tables and accepted editor records |
| [Design system](design-system/README.md) | Existing tokens, shared UI and binding writing principles |
| [Engineering](engineering/README.md) | Mandatory workflow, compliance, naming and agent discovery |
| [Testing](testing/README.md) | Verification commands, regression gates and historical acceptance evidence |
| [Distribution](distribution/README.md) | Build, updates, publication, privacy and App Store requirements |
| [Decisions](decisions/README.md) | Complete ADR register, ODR register, binding editor decision log and amendment history |
| [Historical archive](archive/README.md) | Original snapshots and immutable source context |

## Authority and change control

- Follow the [frozen specification](architecture/frozen-specification.md), [durability contract](architecture/durability-contract.md), [accepted ADRs](adr/README.md), applicable [editor decision log](decisions/editor-decision-log.md) and other accepted decision records, subject to their later approved amendments.
- Follow the mandatory engineering rules, including [naming](engineering/naming.md) and [writing principles](design-system/writing-and-feedback.md). Do not change runtime to resolve a documentation discrepancy; escalate substantive conflicts under the implementation workflow.
- A source observation, review draft, research proposal, historical implementation example or test inventory is not a new decision or a passing verification result.

## Migration evidence

All 67 inventoried original full records have been relocated or archived, with three approved old-path compatibility pointers. The [migration register](engineering/documentation-migration.md) preserves the original 161-file inventory, blob identities and dispositions. The [agent governance record](engineering/agent-governance.md) explains discovery and authority; the [review ledger](documentation-restructure-review.md) records actual checkpoints, unresolved reconciliation and verification.

The structural documentation relocation is complete. The [acceptance procedure and evidence](engineering/documentation-acceptance.md) record the reference audit, remaining historical decision discrepancies and exact tested revision. Relocated binding records retain their original authority; topical crosswalks remain review material until individually reconciled. Future substantive contract changes follow normal change control, not a continuation of the relocation. No release is authorised by this documentation work.
