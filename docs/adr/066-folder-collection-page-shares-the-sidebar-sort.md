# ADR-066: A folder's collection page shares the sidebar's sort and manual order

**Status:** Accepted (product decision, Vigram, 2026-10-31). Amends [ADR-055](./055-manual-sidebar-order.md), which kept a folder's sidebar sort and manual order independent of its collection-page sort.

## Context

A folder was ordered twice: its sidebar level by `sidebarSort` / `sidebarOrder`, and its collection page by `sort` (a property and a direction). Changing Manual to Name in the sidebar left the page unchanged, and the two menus offered different choices. ADR-055 chose this on purpose ("a folder's manual order is not shown on its collection page"); the product decision is now that a folder has **one** sort.

## Decision

1. **For an ordinary folder (`collectionDefinition.kind === 'folder'`), `sidebarSort` and `sidebarOrder` in `CollectionViewConfigStore` are the only sort.** Nothing new is stored and no key changes: the page and the sidebar level already read the same `folder:<id>` entry. The page no longer reads that entry's `sort` for such a folder (it is left in the file, unread).
2. **The choices are defined once** — `SIDEBAR_SORT_OPTIONS` (Name, Created time, Last edited, Manual) and the pick rule `pickSidebarSort` (re-picking flips the direction; another key starts in its default; Manual has no direction) in `core/properties/sidebarSort.ts`. The folder page's Configure → Sort by lists these rows (`CollectionViewMenu`'s `levelSort`), with the same tick and arrow as the sidebar's.
3. **One write** — `setLevelSort` (`features/notes/sidebar/sidebarOrderActions.ts`) is called by the sidebar's Sort by and the page's. Choosing Manual restores the saved order (seeding it from what is drawn only when none exists); leaving Manual never touches it.
4. **One ordering algorithm** — the page asks `levelEntries` (the sidebar's `sortLevelEntries`) for the level's order and draws its folders and notes by it (`CollectionBody`'s `entryOrder`). Notes and folders are one interleaved sequence in the sidebar; a page draws folders (grid) and notes (list) separately, so **each kind keeps its relative order from that sequence**.
5. **Live sync** — `PageHost` subscribes to the store and re-reads its entry, so a change made in the sidebar shows on the open page without reopening it (the sidebar already subscribed).

## Unchanged

Every other collection (Inbox, Templates, Daily Notes, Archive, Assets, Tasks, Favorites, tags, and the vault-root Workspace page) keeps its own property sort. The root's sidebar order stays under `sidebar:root` and still never reaches `view:workspace`. Reordering by drag stays in the sidebar; the page offers no insertion positions (ADR-055 addendum).

## Consequences

- A folder page's former property sort (Description, Cover image, …) is no longer offered for that folder. A saved one is ignored and, after the folder's next sort change, remains in the file unread.
- The page's Created time / Last edited follow the sidebar's rules: a folder has no dates, so under those two folders sort after dated notes, by name.

## Addendum: reordering from the page (2026-10-31)

ADR-055's "no manual ordering outside the sidebar" is lifted for one case: **a folder in Manual order, shown as a List or Table** offers positions before and after each of its note rows to a drag that began in that folder. A drag of several checked items (`DragItem.items`) places them together at the position (`placeManyInOrder`: they keep the relative order they already have, the anchor is found once they are out, everything else keeps its order) through the same write a sidebar drop uses (`placeSiblingInLevel` → `setOrder`). Several items are only ever reordered in place and only in a Manual level — a position in another folder, or in a level sorted by anything else, is not offered and is refused again at the drop; they are never moved and placed in one go. A single item keeps the sidebar's rule (a position is offered in a level sorted any way). Folder cards (and the Card layout) remain places to move INTO only. A failed move inside a multi-item drop is skipped silently, with no toast.

## Addendum: consistent sort defaults (2026-11-28)

Phase 4C owner-approved UX update: the shared choices use **Name, Created, Last edited, Manual**. Newly selecting Created starts newest first (`down`), matching other date sorts. Existing saved directions retain their meaning, and re-picking still flips the active direction. All shared ordering, manual-order retention and sidebar/page synchronisation rules above remain unchanged.

## Addendum: Reset view (2026-11-28)

The collection page's View options → Reset view clears layout, property visibility, grouping and sorting preferences through one existing CollectionViewConfigStore update. For an ordinary folder this clears the shared sidebarSort as well: both surfaces immediately use the default Name order. The stored sidebarOrder is deliberately retained, so selecting Manual again restores the user's arrangement. Other collections' independent sidebar state is unaffected. No content write, new persistence key or second ordering owner is introduced.


## Addendum: single-item reorder parity (2026-12-06)

Owner-approved correction to the earlier Manual-only page eligibility: ordinary writable folder collection notes in Card, List and Table expose same-folder positional targets in every sort, matching the sidebar's single-item policy. The existing resolver's `canJoin` still requires Manual for multi-item positional drops; the shared executor revalidates that restriction. A successful single positional drop uses the existing `placeSiblingInLevel` write to seed from the active displayed order and switch both surfaces to Manual atomically. Hover/cancel/invalid drops do not write. Folder cards remain move-into destinations; other collection types, cross-parent page positions, plain moves, storage and ghost presentation unchanged. The October Card-layout exclusion above was superseded by commit `52649ec7` (grid note positions). Baseline `f35194db305f06064afb0a2044a5a7a735f3017c`. PageHost removes only the sort gate; existing shared resolver/executor and ordering store remain authoritative. Update previously Manual-only marker assertions, retain multi-item no-line/no-write assertions, add single-item automatic-sort integration coverage for list and card. Source review only; targeted integration, build/typecheck, native interactions and full promotion regression remain pending. Isolated testing candidate under workflow §7; no main merge.


## Addendum: effective Name sort toggles on first click (2026-12-06)

Owner-approved UX correction: an unsaved folder/root sort already draws Name A–Z, so Name is its effective active choice. The first Name click reverses to Z–A; subsequent clicks alternate. Both shared folder sort menus show the effective Name tick and direction even without a persisted preference, including after Reset view. The retired Kind alias keeps its displayed name direction. Selecting a different key still starts with its existing default; Manual retention and persistence keys are unchanged. Independent collection sorts are outside this change. Tests updated; not executed on the isolated testing/css-refinements candidate.
