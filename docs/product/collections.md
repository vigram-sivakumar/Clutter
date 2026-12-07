# Collections, sidebar ordering and membership

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## One collection framework

[collectionDefinitions.ts](../../apps/app/src/core/presentation/collection/collectionDefinitions.ts) declares kind, allowed/default layout, offered/default/required properties, grouping and sort capabilities, actions and named behaviors. [collectionProperties.ts](../../apps/app/src/core/properties/collectionProperties.ts) owns global property labels/types/order; definition membership order is not rendered property order. [resolveCollectionView.ts](../../apps/app/src/core/presentation/collection/resolveCollectionView.ts) resolves stored settings against capabilities; [CollectionViewConfigStore.ts](../../apps/app/src/core/application/collection/CollectionViewConfigStore.ts) owns persisted presentation choices. Membership is separate from sort, layout and property display. No task-specific parallel collection configuration.

| Collection | Source-verified defaults / constraints |
| --- | --- |
| Ordinary folder / Workspace | List, Table, Card; Table default; title required; create note/folder/from-template |
| Note Inbox | Note-shaped collection, notes only, create note/from-template; not the managed Task Inbox |
| Templates | Note-shaped layouts, create notes/folders, no From template |
| Daily Notes | Calendar-generated root/year/month behaviors, no arbitrary creation actions |
| Favorites | Query view, no create; not a synthetic folder |
| Archive | List/Table, Table default; name/archived default Table, name default List; no create |
| Tag | Shared note properties plus Source; List title only; create note in context |
| Assets | List/Table/Card, Card default with media, name and file size; name required except Card; explicit library membership |
| Tasks | List-only, no layout/property configuration; per-view grouping and sorting; see [Tasks](tasks.md) |

For the base note collection, Table defaults to name, description, cover and last edited, List name only, Card name/cover/last edited. Created is offered but off by default. Asset Table and Card default to name/size, List name. Exact definitions and required fields remain in the source, not independently duplicated in UI. Archive membership and individual restore follow actual hierarchy. Workspace/Favorites are query aggregations, not persisted folder ids. Hidden and archived membership follows the existing MembershipSelector, not the chosen layout.

## Sidebar sort and Manual ordering

[ADR-055](../adr/055-manual-sidebar-order.md) and [ADR-066](../adr/066-folder-collection-page-shares-the-sidebar-sort.md) share ordinary folder collection and sidebar sort/order via the same store level key. [sidebarSort.ts](../../apps/app/src/core/properties/sidebarSort.ts) defines Name, Created, Last edited and Manual options; retired kind key is not offered. Default Name A–Z; new date key defaults newest first; re-picking a nonmanual active key reverses direction. Manual has no direction. Missing stored manual order is seeded from displayed order; choosing another sort retains saved arrangement. Notes/folders are one sibling sequence; files follow and are not manual-order identities. Kind-prefixed f:/n: ids prevent collisions; normalization discards invalid/duplicate entries. Positional successful drop switches the destination level to Manual; plain move leaves destination sort unchanged, cross-parent source sort untouched. Existing [sidebarOrderActions.ts](../../apps/app/src/features/notes/sidebar/sidebarOrderActions.ts) owns write intent, not a separate collection sort engine.

The permanent collection-scroll rule is .page__content as vertical scroller and exactly one shared trailing spacer outside conditional content; see [agent governance crosswalk](../engineering/agent-governance.md). Located [definition](../../apps/app/src/core/presentation/collection/collectionDefinitions.test.ts), [view resolver](../../apps/app/src/core/presentation/collection/resolveCollectionView.test.ts), [property architecture](../../apps/app/src/core/properties/collectionPropertyArchitecture.test.ts) and [rendering integration](../../apps/app/src/app/layouts/page/body/collectionPropertyRendering.test.tsx) tests. Exact current per-surface layout/sort/menu action and selection contracts still require consumer review; no tests executed.

Single-item note reorder in an ordinary folder's Card/List/Table collection is available under any sort, using the same sidebar positional write and automatic transition to Manual. Multi-item reorder still requires Manual; folder cards remain move-into destinations. See the 2026-12-06 addendum to ADR-066.


### Collection table header sorting (2026-12-06)

Only supported column labels and their visible direction indicator form an intrinsic-width native button; surrounding grid padding is inert, typography and spacing unchanged. The default table has no arrow until a sort choice is saved. Clicking the effectively sorted column reverses its direction (default Name A–Z → Z–A); choosing another supported property starts in its normal default direction. The existing host configuration writer owns all updates; ordinary folders use the shared sidebar level controller and only Name, Created and Last edited are sortable there. Manual order is retained. Independent collection tables use their existing property eligibility and persisted sort; their Configure menu retains its existing explicit-choice presentation and first-pick convention. No editor Markdown table changes. Source review and tests authored; runtime, typecheck and regression pending on testing/css-refinements.

### Deferred asset Last edited property (2026-12-07)

`core/featureFlags.ts` declares `assetEditedDate: false`. The Assets definition temporarily hides `updated` from the shared resolved Properties and Sort by availability in every layout, including nested Assets folders. Existing visibility and sort intent, legacy migration, filesystem `modifiedAt`, property registry, formatting and sorting implementation remain intact. A stored edited-date sort falls back to the default while hidden; the stored choice is not rewritten merely by resolving the view. Set the flag to `true` to restore the original option and retained preferences. Note properties and sidebar sorting are unchanged. Added flag-off/on source assertions; automated and native verification pending.

### Asset card default properties (2026-12-07)

Asset cards default to Name and File size (with the filename-derived format); Created remains opt-in and Last edited remains feature-flagged off. The shared collection definition owns the defaults, including Assets subfolders. Explicit saved visibility overrides are honoured; both properties remain optional in Card layout. Table and List defaults and legacy snapshot migration are unchanged. Updated source assertions; automated and visual verification pending.

### Card creation affordance amendment (owner approved, 7 December 2026)

Baseline `e373dab4ae94bfb17980157674a6d2e7ec397a40`. Card grids display existing notes, folders, templates and assets only. Remove trailing Add/Upload cards without replacing them with another control. Header New/Upload, Add options (including New folder and From template), empty-state action, List/Table trailing creation rows, capabilities and existing creation handlers stay unchanged. CollectionBody and AssetsCollectionBody no longer receive the folder creation handler (the header still owns it). Retire CreateCard, the CollectionCard isEmpty variant and its CSS. Existing card geometry, selection, drag/drop, context menus, sorting, membership and persisted views are unchanged. The default-template menu row also uses AppIcon with the existing image identity, matching the manually accepted picker contract. UI/Features only; rules 4, 6, 7, ADR-048; no domain, Gate, indexing or durability changes.

| Contract | Evidence required | Status |
| --- | --- | --- |
| Real items only in card grids | Note/template/asset card counts, no trailing controls; real folder count in every layout | Source-reviewed tests, unexecuted |
| Creation retained | Header New/Upload and New folder, List/Table rows, empty state action use original handlers | Existing integration and component coverage retained, amended only for removed cards; unexecuted |
| Ordinary card interactions | Selection, drag/drop, context menu, normal ring and media layout unchanged | Existing tests retained; native verification outstanding |
| Shared template identity | Same AppIcon resolver and fallback as other template rows | Source reviewed; runtime pending |

Isolated candidate on existing owner-approved testing branch; no full regression or runtime checks executed. Previous manual acceptance covered the image-picker checkpoint only, not this card amendment. Before merge: portable checks, applicable native and manual verification of the new candidate. No main integration.
