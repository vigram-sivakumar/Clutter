# Note properties and metadata

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Storage and identity

[ADR-036](../adr/036-frontmatter-properties-aliases-and-custom-keys.md), as amended by [ADR-057](../adr/057-filesystem-first-created-and-last-edited.md), [ADR-058](../adr/058-properties-are-declared-by-frontmatter-keys.md) and [ADR-082](../adr/082-queued-page-write-intent-and-session-base.md), is the decision chain. A property is declared by its top-level frontmatter key; entry order is the displayed order. No second properties mapping or compatibility reader for the retired properties.visible/properties.show configuration. Custom properties are derived from preserved raw frontmatter lines, not copied into another store. Canonical owned keys and case-insensitive system-key recognition retain their existing parse/serialize rules.

[systemProperties.ts](../../apps/app/src/core/properties/systemProperties.ts) is the sole system label/type registry: tags (Tags, tag), aliases (Aliases, multi-select), created (Created, date), modified (Last edited, date). Labels do not change stored identity. Created/Last edited values derive only from file birth/mtime through [effectivePageDates.ts](../../apps/app/src/core/vault/models/effectivePageDates.ts), null when absent; created: true/modified: true declare rows, never store those values. A tags or aliases key with an empty list still declares the property.

## Existing mutation contract

| Action | Source effect |
| --- | --- |
| Add system property | Declare the selected key; draft materialisation follows existing lifecycle |
| Delete system property | Remove its key and value, not merely hide a row; inline body tags independent |
| Set custom scalar / clear value | Change typed value, or clear while retaining type; missing/list/invalid value refused |
| Set custom list | Replace whole list; empty list remains a declared key |
| Remove list item | Existing indexed/value-validated item removal |
| Rename custom property | Rename current key via existing raw-line editing; preserve unrelated entries |
| Reorder | Move the complete frontmatter entry, including nested list/mapping, not a second order setting |
| Hide section | Write only showProperties: false; showing removes override; true is not written |
| Delete custom | Remove that custom key and its whole value/entry |
| Delete all | Delete all custom entries, retract listed system keys and values, clear showProperties override; preserve other frontmatter |

[PageOperations.ts](../../apps/app/src/core/application/page/PageOperations.ts) routes these through saveFrontmatterState/saveCustomFrontmatter and a metadata-only queued transform; it rechecks archive eligibility at dequeue, preserves latest body, returns null for no-op and rebuilds from serialized file. The actual [propertyLines.ts](../../apps/app/src/core/vault/ingest/frontmatter/propertyLines.ts) is the transformation owner. The actual deleteAllPropertiesLines retracts all listed system keys; systemValuePatch clears tags/aliases, while date keys only declare rows and need no metadata value patch. The stale deleteAllProperties comment referring to a properties block and untouched system values is superseded by ADR-058 and this source.

UI commit/cancel/error and naming controls remain with the existing property-list owners. Preserve the user's accepted Enter/blur commit, Escape restore and invalid-input refusal policies; exact scalar/list editor matrix and menu wording remain to be checked against source before cutover. Located [property lines](../../apps/app/src/core/vault/ingest/frontmatter/propertyLines.test.ts), [properties integration](../../apps/app/src/app/layouts/page/properties.integration.test.tsx), [reorder integration](../../apps/app/src/app/layouts/page/properties.reorder.integration.test.tsx), [alias integration](../../apps/app/src/app/layouts/page/aliasProperty.integration.test.tsx) and [date resolver](../../apps/app/src/core/vault/models/effectivePageDates.test.ts) tests. No runtime changes or fresh test execution.
