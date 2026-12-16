# Resource actions and interaction surfaces

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

[ADR-048](../adr/048-canonical-resource-actions.md) establishes one canonical action definition per applicable resource with explicit per-surface policy. [resourceActionDefinitions.ts](../../apps/app/src/core/presentation/resource-actions/resourceActionDefinitions.ts) declares labels/icons, action id, availability, groups/order and optional panel/submenu/variant. [resourceActionTypes.ts](../../apps/app/src/core/presentation/resource-actions/resourceActionTypes.ts) defines groups in order identity, organize, view, location, lifecycle, destructive. Context supplies facts, not domain behavior; handlers delegate to existing facade or presentation owner.

[buildResourceActionMenu.ts](../../apps/app/src/core/presentation/resource-actions/buildResourceActionMenu.ts) applies surface omissions, drops hidden and optionally unavailable actions, orders group then order, and inserts separator only at each surviving group transition. A menu does not re-derive ordering or business rules. Unavailable means disabled where the profile says disable; hidden is always omitted.

| Surface | Current profile |
| --- | --- |
| Sidebar and Favorites | Same profile, omit toggle-references and archived-only restore/delete for normal resources; Tags/Tasks retain their own Delete; unavailable hidden |
| Top bar | Omit Rename/Change icon (inline controls), Sort by and tag Pin; Reveal in Finder only ordinary active non-template note; unavailable disabled |
| Collection context | Top-bar profile with Rename/Change icon restored and toggle-references omitted; Sort by/Pin omitted |
| Asset overlay | Omit Rename; allow applicable archived Restore/Delete; unavailable disabled |
| Assets collection context | Asset overlay profile without Rename omission |

These are the source-defined profiles in [resourceActionSurfaces.ts](../../apps/app/src/core/presentation/resource-actions/resourceActionSurfaces.ts); actual resource definition availability and supplied context still apply. Do not restore obsolete Favorites-only Rename omission from older ADR examples. The resource kinds are note, daily-note, folder, asset, tag, task, tag-line and cover-image. Task actions must have supplied executable handlers; no inert controls. Selection actions and sort panel use existing shared builders, not a second action registry.

Resource Delete Permanently is Archive-scoped and moves to macOS Trash (ADR-072); Tag/Task Delete removes the respective definition/occurrence per their own contracts. Restore individual direct Archive entries, ask for destination when original unknown, preserve conflict outcomes. Reference Show/Hide names the action it will do, not a separate visibility store. Note Duplicate only, not folder duplication.

Exact per-kind availability/handler matrix, labels and UI keyboard/selection tests still need review. This crosswalk does not authorize changed actions or terminology.
