# Clutter documentation

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. The governance documents and root agent entrypoints have been migrated. Existing frozen architecture specifications and applicable original decisions remain binding; the remaining wiki contracts are review drafts until verified. Do not use this draft to resolve a disagreement by changing runtime behaviour.

Clutter is a Markdown-native, local-first notes application for macOS. This entry point is being prepared as the human and agent navigation layer; it is not a replacement for the existing mandatory reading path yet.

## Mandatory reading today

Start with [AGENTS.md](../AGENTS.md), [the implementation rulebook](engineering/implementation-workflow.md), [architecture rules](../ARCHITECTURE_RULES.md), [compliance checklist](engineering/architecture-compliance.md) and the relevant [frozen architecture specification](architecture/frozen-specification.md). AGENTS.md contains the permanent constraints for every agent; [CLAUDE.md](../CLAUDE.md) and [Copilot instructions](../.github/copilot-instructions.md) delegate to it. The existing regression gate applies unchanged.

## Wiki preparation

- [Architecture](architecture/README.md): first review drafts covering persistence, synchronisation, document lifecycle, read models and durability.
- [Product and UX](product/README.md), [Markdown editor](editor/README.md), [Design system](design-system/README.md): initial drafts; existing [editor decisions](decisions/editor-decision-log.md), [table baseline](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-rewrite-progress.md), [historical feature matrix](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-feature-matrix.md) until their replacements are ready; [writing principles](design-system/writing-and-feedback.md) is now canonical.
- [Engineering](engineering/README.md), [Testing](testing/README.md) and [Distribution](distribution/README.md): initial drafts; existing [implementation rulebook](engineering/implementation-workflow.md), [application testing guide](../apps/app/TESTING.md), [build and distribution guide](distribution/release.md) and [release security audit](archive/legacy/release-architecture-security-audit.md).
- [Decisions](decisions/README.md): initial ADR and ODR inventories; the [existing ADR index](adr/README.md) remains in place.
- [File-level migration map](engineering/documentation-migration.md) and [agent governance crosswalk](engineering/agent-governance.md): proposed destinations, not cutover approval.
- [Preparation ledger](documentation-restructure-review.md): scope, evidence, unresolved discrepancies and retirement gate.

The [exact proposed physical disposition](engineering/documentation-migration.md#exact-proposed-physical-disposition--pinned-blob-manifest) records all 161 original blob identities, proposed archive destinations and the reference-audit procedure. See [agent governance](engineering/agent-governance.md) for the active discovery arrangement and the remaining architecture-authority gate.

Planned destination families are architecture, product, editor, design-system, engineering, testing, distribution, decisions and archive. Only existing paths are linked here. The archive catalogue tracks retired original paths; actual discovery filenames remain stable.
