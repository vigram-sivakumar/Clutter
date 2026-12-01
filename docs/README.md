# Clutter documentation

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not use this draft to resolve a disagreement by changing runtime behaviour.

Clutter is a Markdown-native, local-first notes application for macOS. This entry point is being prepared as the human and agent navigation layer; it is not a replacement for the existing mandatory reading path yet.

## Mandatory reading today

Start with [AGENTS.md](../AGENTS.md), [the implementation rulebook](implementation-rules.md), [architecture rules](../ARCHITECTURE_RULES.md), [compliance checklist](architecture-compliance-checklist.md) and the relevant [frozen architecture specification](architecture-specification.md). Read [CLAUDE.md](../CLAUDE.md) for permanent constraints regardless of agent. The existing regression gate applies unchanged.

## Wiki preparation

- [Architecture](architecture/README.md): first review drafts covering persistence, synchronisation, document lifecycle, read models and durability.
- [Product and UX](product/README.md), [Markdown editor](editor/README.md), [Design system](design-system/README.md): initial drafts; existing [editor decisions](editor-architecture-decisions.md), [table baseline](table-rewrite-progress.md), [feature matrix](editor-feature-matrix.md) and [writing principles](writing-principles.md) until their replacements are ready.
- [Engineering](engineering/README.md), [Testing](testing/README.md) and [Distribution](distribution/README.md): initial drafts; existing [implementation rulebook](implementation-rules.md), [application testing guide](../apps/app/TESTING.md), [build and distribution guide](building-and-distribution.md) and [release security audit](archive/legacy/release-architecture-security-audit.md).
- [Decisions](decisions/README.md): initial ADR and ODR inventories; the [existing ADR index](adr/README.md) remains in place.
- [File-level migration map](engineering/documentation-migration.md) and [agent governance crosswalk](engineering/agent-governance.md): proposed destinations, not cutover approval.
- [Preparation ledger](documentation-restructure-review.md): scope, evidence, unresolved discrepancies and retirement gate.

The [exact proposed physical disposition](engineering/documentation-migration.md#exact-proposed-physical-disposition--pinned-blob-manifest) records all 161 original blob identities, proposed archive destinations and the reference-audit procedure. The [candidate agent instructions](engineering/agent-governance.md#proposed-final-root-discovery-text-inactive-until-cutover) remain inactive pending approval and final cutover.

Planned destination families are architecture, product, editor, design-system, engineering, testing, distribution, decisions and archive. Only existing paths are linked here. No existing entry point is retired or redirected during preparation.
