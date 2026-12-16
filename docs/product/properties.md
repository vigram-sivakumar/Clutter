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

UI commit/cancel/error and naming controls remain with the existing property-list owners. The approved Phase 4 refinements below qualify the generic Enter/blur/Escape description; exact remaining scalar/list cases still require consumer reconciliation. Located [property lines](../../apps/app/src/core/vault/ingest/frontmatter/propertyLines.test.ts), [properties integration](../../apps/app/src/app/layouts/page/properties/properties.integration.test.tsx), [reorder integration](../../apps/app/src/app/layouts/page/properties/properties.reorder.integration.test.tsx), [alias integration](../../apps/app/src/app/layouts/page/properties/aliasProperty.integration.test.tsx) and [date resolver](../../apps/app/src/core/vault/models/effectivePageDates.test.ts) tests. No runtime changes or fresh test execution.


## Phase 4 accepted editing and menu policy

[useValidatedPropertyDraft.ts](../../apps/app/src/components/property-list/useValidatedPropertyDraft.ts) shares Number/URL draft lifecycle only; type-specific parsing and display remain separate. Enter commits valid or empty (null) changed values; invalid Enter shakes and retains draft. Blur commits valid/empty values and discards invalid draft without persistence. Escape discards and blurs, suppressing subsequent blur commit. IME composition declines key handling. The later Date Escape decision specifically resets typed/preview draft before dismissing calendar, retains input focus rather than copying Number/URL blur behavior; text, date and pill interactions remain specialized. Do not unify them by removing meaningful differences.

[PropertyMenu.tsx](../../apps/app/src/components/property-list/PropertyMenu.tsx) offers Move up/down where reorderable, disabled at boundary, Clear when callback supplied, Delete when callback supplied; one unified delete action with danger variant and conditional separators. The final [Phase 4 wording refinement and acceptance](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L151-L165) changes Clear value to **Clear**, Delete property to **Delete**, Delete all properties to **Delete all**. Hide properties and explicit bulk confirmation title "Delete all properties?" remain. Management and add-property picker separate; two adjacent icon-only ghost footer buttons, accessible names, no tooltip addition in that milestone. The 2026-12-01 ADR-036 amendment authorises the row menu trigger as the sole drag start (click still opens the menu), retires the separate drag handle and aligns the medium footer buttons with the xs row menu/type icon using existing tokens. Runtime acceptance remains pending. Preserve system/custom grouping and first-property title entry. The 2026-12-02 ADR-036 amendment specifies Enter/forward Tab after accepted new-property naming as a one-shot focus transfer to the materialised value; existing renaming, blur, rejection and Escape semantics are preserved. Pending creation focus is cancelled when the user moves on. Runtime acceptance remains pending. Property deletion undo is deferred, not an implemented feature. This preserves approval from the ledger and exact verified Number/URL and row-menu source; remaining management/date/collection UI source and tests still need mapping.
