# ADR-036: Frontmatter Properties — Owned `aliases`, Derived Custom Properties, and `renameCustomProperty()`

**Status:** Accepted (implemented on `main`: `76c4db4`, `7f28734`, `3f28d86`, `3882d55`)

## Context

The page Properties panel (`components/property-list/`, fed by `app/layouts/page/properties/buildPageProperties.ts`) grew from read-only display into editing, one Property at a time. Two of those steps changed what the Vault Ingest and `PageOperations` contracts must cover, and neither was reflected in `docs/architecture/frozen-specification.md`:

1. **Aliases became editable.** `aliases` was parsed for link resolution (`Page.analysis.aliases`) but was *not* one of the keys Clutter writes: `FrontmatterParser` captured its raw lines into `PageFrontmatter.unownedLines` and `FrontmatterSerializer` wrote them back verbatim (`PageMetadata.unownedFrontmatter`). Editing aliases on top of that would have produced two writers of the same key — an edited list plus the verbatim old lines — or, if the verbatim lines were dropped, lost every alias written in a form the edit path didn't parse.

2. **Custom properties became visible and renamable.** Every frontmatter key Clutter doesn't own is preserved only as opaque raw lines. The user asked for custom properties' names to be editable inline, renaming one key in the current note's frontmatter only (`priority: high` → `importance: high`), keeping its value and type, never touching other notes, and rejecting names that collide — case-insensitively — with the canonical system keys.

Separately, §6's `PageOperations` Public API listing does not include `updateMetadata()`, although it has existed (and been referenced by §6's own Invariants) since the Cover Image / Description milestones. The new rename capability is a second metadata-shaped write the listing would also omit.

## Decision

### 1. `aliases` is an owned frontmatter key

- `aliases` joins `OWNED_FRONTMATTER_KEYS`. `FrontmatterParser` reads every form other tools write — block list, one-line flow list (`[a, "b, c"]`), a single scalar, quoted values — into `PageFrontmatter.aliases`; it is no longer captured into `unownedLines`.
- `PageMetadata.aliases?: readonly string[]` is the editable value. `PageBuilder`/`PageRebuilder` (via `resolvePageMetadata`) take it **from the parsed file** — an absent key is an empty list, so an external removal is never resurrected (unlike `tags`, which preserves the previous value on an absent key).
- `FrontmatterSerializer` writes it as a block list after `tags`, omitted while empty, quoting only values a plain YAML scalar would misread (shared quote/unquote rules: `ingest/frontmatter/frontmatterStringValue.ts`).
- `Page.analysis.aliases` stays — derived from the same parsed key, for link resolution — so the two can't disagree after any rebuild.
- `EditablePageMetadata` gains `aliases`; it is written through `updateMetadata()` like `tags`. Aliases are **not unique**: no uniqueness rule exists anywhere (a decision made after a short-lived guard was implemented and then removed).

### 2. `OWNED_FRONTMATTER_KEYS` is the one canonical system-key set

Moved to `ingest/frontmatter/ownedFrontmatterKeys.ts`. `FrontmatterParser` uses it to decide parse-vs-preserve; custom-property validation uses it as the reserved-name set. System Properties' user-facing labels ("Created", "Aliases") are presentation only, defined in `buildPageProperties`; identity is always the canonical key.

### 3. Custom properties are derived, never stored

`ingest/frontmatter/customFrontmatter.ts` holds pure functions over the preserved raw lines:

- `readCustomProperties(lines)` → `{ key, type, value }[]` in file order, the type inferred from how the value is written (number, `true`/`false`, ISO date/timestamp, `http(s)://` URL, block or flow list, else text; quoted values are text). Nothing is persisted about a custom property beyond its raw lines.
- `validateCustomPropertyName(lines, key, name, otherNames?)` → `'empty' | 'reserved' | 'unsupported' | 'taken' | null`. Names are trimmed (the parser's own key normalization). `reserved` is a case-insensitive match against `OWNED_FRONTMATTER_KEYS`. `unsupported` covers names that cannot be one key line — a line break (amended: a `:`, a leading `#` or `-` and quotes are supported, written as quoted keys — see "Amendment — quoted custom-property names"). `taken` is another key on the same page — compared ignoring letter case (amended: see "Amendment — adding custom properties"; `Priority` and `priority` cannot coexist), the property's own key never conflicting with itself, with an optional `otherNames` for names held only in the UI.
- `renameCustomProperty(lines, key, name)` rewrites only the key text of that key's line; its value lines and every other line stay byte-identical.

### 4. `PageOperations.renameCustomProperty(pageId, key, name)`

A dedicated facade method, not a widening of `updateMetadata()`:

- Validates with `validateCustomPropertyName` (the authoritative guard; the Properties UI calls the same function first only to give reject feedback). Rejects — with no write — on any problem, an archived page, or an unknown page; an unchanged name is a no-op.
- Writes through the Gate's existing `'save'` kind with a metadata patch `{ unownedFrontmatter: renamed }` — exactly the shape `updateMetadata()` already uses. No new `PersistenceOperation` kind; no other page is read or written.

### 5. §6's Public API listing records both metadata writes

`updateMetadata(pageId, patch: Partial<EditablePageMetadata>)` and `renameCustomProperty(pageId, key, name)` are added to the listing, with an invariant for the rename.

## Alternatives Considered

- **Keep `aliases` unowned and edit its raw lines.** Rejected: every consumer would need to parse and re-emit raw YAML, and the editable value would have no domain representation — the exact "projection is the only place a value lives" shape `ARCHITECTURE_RULES.md` rule 8 forbids in reverse.
- **Store custom properties in a new `PageMetadata.customProperties` field.** Rejected: a second representation of data the raw lines already hold, which must then be kept in sync on every parse, external edit and save. Deriving on demand keeps one source of truth and makes "a rename keeps the value byte-identical" true by construction.
- **Rename via `updateMetadata({ unownedFrontmatter })`.** Rejected: it would let any caller replace a page's preserved frontmatter wholesale, and leave the reserved-name rule to each caller — a business rule outside its facade (rule 5).
- **Validate reserved names against UI labels.** Rejected per the request: labels are presentation and can change; the canonical keys are what would actually collide on disk.
- **A vault-wide property schema (Obsidian-style `types.json`) for custom-property types.** Deferred: inference from the written value is enough for read-only display and rename. A typed schema is a separate decision for when custom property *values* become editable.

## Consequences

- An existing note's first save after this change moves `aliases` after `tags` and may re-quote values; alias values themselves are unchanged.
- Custom-property values remain read-only; nested mappings display as text. Editing values, adding properties, and typed schemas are future work that will need their own decision (likely including a schema ADR).
- `renameCustomProperty` enforces `taken` and `unsupported` in addition to the requested `empty`/`reserved` rules. `unsupported` prevents data loss in YAML; `taken` began as the same (exact match) and became product policy (case-insensitive) in the amendment below.
- §6's Public API listing still omits other existing methods (`updateDraftTitle`, `duplicate`, `commitEdit`, `flushAll`, `canRename`, the title/description edit-lifecycle methods, …). This ADR deliberately amends only the two metadata writes it concerns; reconciling the rest of the listing is a separate, documentation-only task.

## Why the chosen approach is preferred

It adds no new subsystem, no new `PersistenceOperation` kind, and no second representation of any frontmatter data. Every write still lands through the one Gate (`'save'` + metadata patch), every business rule sits in `PageOperations` with the UI only previewing it, and the one shared reserved-key set guarantees that "what the parser owns" and "what a custom property may not be renamed to" can never disagree.

## Amendment — case-insensitive system keys, preserved until edited

Frontmatter written outside Clutter often capitalizes keys (`Aliases:`, `Created:`). These are now recognized as the system property they name, with three distinct pieces of state:

1. **Identity** — `matchSystemKey(rawKey)` (`ownedFrontmatterKeys.ts`) maps a key to its canonical system key by an exact normalized comparison: trimmed, case-insensitive (`Aliases`, `ALIASES`, `aLiAsEs` → `aliases`). Never fuzzy or semantic: `Date Created` stays a custom property. The parser handles the key under its canonical name, so it is never surfaced as a custom property, and differently-cased aliases take part in link resolution. One exception: the retired `type` key matches only exactly, because the parser recognizes it solely to drop it — a user's own `Type:` stays a preserved custom key rather than being deleted on save.
2. **Original spelling** — `PageMetadata.frontmatterKeySpellings` (canonical key → the file's spelling, only for keys spelled differently), taken from the reparsed file like `unownedFrontmatter`. `FrontmatterSerializer.serializePage` writes each system key under that spelling, so opening a note or saving an unrelated change never rewrites it.
3. **Edited** — `PageOperations.updateMetadata()` drops the spelling entries for exactly the properties in its patch, so the first intentional edit of a property writes its canonical key; other properties keep their spelling.

Reserved custom-property names use the same registry, case-insensitively (`isReservedPropertyName`). Clutter has no `lastEdited` key — its system key for that is `modified`.

## Amendment — dismissable list pills

Every list Property's pills are dismissable, like Aliases': the system Tags (removing that tag from frontmatter `tags` through `updateMetadata()`; Tags gains no add), and list custom properties through `PageOperations.removeCustomPropertyItem(pageId, key, index, value)`. That method follows `renameCustomProperty()`'s shape — `removeCustomListItem` (`customFrontmatter.ts`) removes only that item's text, every other line byte-identical; the Gate's `'save'` with a metadata patch; this page only — and refuses, with no write, when the item at `index` no longer has `value` (the file changed since it was shown). Custom property values otherwise stay read-only (superseded: see "Amendment — adding custom properties").

## Amendment — Tags is editable

Supersedes "Tags gains no add" above. The system Tags Property is fully editable (add and remove) whenever the host supplies `onCommitTags` and the page isn't archived: `buildPageProperties` marks it `editable: true`, and the existing `TagPropertyValue` editor commits the page's complete frontmatter `tags` through `PageOperations.updateMetadata(pageId, { tags })` — the same Gate-backed write the dismiss button already used, so there is no new write path. Autocomplete is the editor's own `createTagSuggester`. Only frontmatter `tags` change; inline `#tags` in the body are never touched. Editability remains an explicit adapter decision, not inferred from the `tag` type.

## Amendment — adding custom properties

Users can add a custom property from the Properties section's "+ Add a property" button (see "Amendment — the Properties model (final)" below), and every custom value is editable. All of it extends the existing custom-property infrastructure; no schema, store or write path is added.

**Typed empties.** A custom property's type is still never stored — it is inferred from how its value is written. An empty value has nothing to infer from, so the types that can be empty and are not text carry theirs as a trailing YAML comment on the key line: `due: # date`, `estimate: # number`, `site: # url` (a null to every other YAML reader, and kept byte-identical on later saves). An empty list is `key: []` and reads as an empty list (so removing the last list item empties the list rather than removing the property), an empty text value is `key:`, and a boolean has no empty state (unchecked is `false`). Clearing a typed scalar therefore never turns it into text. A comment that is not one of these three hints is just text, as before. This is the smallest representation that keeps the type without a parallel definition system: the key line is still the one source of truth.

**Writes.** `PageOperations` gains `addCustomProperty(pageId, name, property)` (appends one property after every existing line, validated, written so it reads back as exactly its type) and `setCustomPropertyValue(pageId, key, type, value)` (replaces one scalar's value; `null` clears it keeping its type), beside the existing `setCustomPropertyList`, `renameCustomProperty` and `removeCustomPropertyItem`. All five share one private `saveCustomFrontmatter`: the archived/unknown-page guard, then the Gate's `'save'` with a metadata patch carrying this page's new preserved frontmatter lines — this page only, every other line byte-identical, no new Gate kind. Values are spelled by `formatCustomScalar` and refused unless they read back as the declared type; a text value that would read as another type (`42`, a date, a URL) is double-quoted to stay text, and a URL is stored as an absolute `http(s)` URL (`toCustomUrl`: a bare domain gains `https://`, anything else — an email, `mailto:` — is not storable as a URL).

**One name rule, case-insensitive.** `validateCustomPropertyName` is the single rule for adding and renaming: non-empty, not a system key in any case, readable as a key, and unique among the page's custom keys **ignoring letter case**. A property may change only its own letter case. Existing files that already hold two keys differing only by case are left alone; the rule applies to names being added or changed.

**Draft rows.** Choosing a type in the property picker adds an unnamed row to the Properties list — transient UI state (`useCustomPropertyDrafts`), dropped when the page changes, never persisted. Its name field takes focus; a valid, unique name persists the property at once through `addCustomProperty` (empty and typed, as above); Escape, an empty name, or a rejected name when focus leaves removes the row. The type is chosen first and never asked for again. The list (`AddPropertyMenu`) shows the custom types from the property type registry (`label`/`custom` on each definition) and any system properties the host reports as available; it holds no list of its own. The item is offered whenever the host supplies `onAddCustomProperty` (not for an archived page), and unlike Emoji, Cover image and Description it is never used up. Which system properties can be available — per-note hiding and showing — is not part of this amendment and is the next design step.

**Editability stays explicit.** Custom text, number, boolean, date and URL values are editable only when the host supplies `onSetScalarValue` and the page is not archived; lists when it supplies `onCommitListValue`; a type never implies editability.

## Amendment — system property terminology and stored identity

User-facing terminology for the system timestamps is **Created**, **Last edited** and **Last opened**; the older wording ("Modified", "Updated", "Date created", "Date updated") is retired everywhere it was shown. Internal names are unchanged: the frontmatter key stays `modified` (and `created`), the model field stays `updatedAt`, and the collection views keep persisting `lastOpened` / `created` / `updated`.

The labels are defined once, in the system property definitions (`core/properties/systemProperties.ts`, `systemPropertyDefinitions` / `systemPropertyLabel`), keyed by the canonical internal key (`tags`, `aliases`, `created`, `modified`, `lastOpened`). Every user-facing place reads from there rather than writing its own string: `buildPageProperties` (the Properties list rows), the property picker (which is handed system properties labelled from the same definitions), and the collection views (`collectionFieldLabel`, which says that the collection's `updated` field is the `modified` Property) for the Table headers and the Properties and Sort by menus.

**Stored identity is the key, never the label.** Anything persisted about a system property — including which system properties a note lists (`properties.visible`) — must store the canonical key (`modified`), not its display wording ("Last edited"), so that changing UI copy can never invalidate stored configuration. `Last opened` is defined but not yet a Property on the page's Properties list.

## Amendment — the Properties model (final)

> Superseded in part by [Amendment — property ordering](#amendment--property-ordering) below: the Properties list is in the **physical order of the note's frontmatter entries**, and `properties.visible` only says which system properties show. Where this section says a fixed canonical order, "no operation reorders anything", or "rows no longer follow insertion order", read that amendment.

This amendment replaces the earlier, iterated descriptions of which properties a note shows, how they are hidden, removed and added, and how the title control behaves. It describes what the code does.

### What exists, and what is displayed

- **System properties** — `tags`, `aliases`, `created`, `modified` (labelled Tags, Aliases, Created, Last edited; `lastOpened` is a collection-view field, never a page property, and is excluded by the page-only key type `PageSystemPropertyKey`) — conceptually always exist. A note displays one only when its **canonical key** is listed in `properties.visible`. Listing or unlisting a key never touches the property's value. There is no per-property hidden state.
- **Custom properties** exist when their frontmatter key exists, and are displayed automatically. There is no visibility representation for them and no hidden-custom state; a legacy custom entry in `visible` is ignored when reading and dropped the next time the block is written.
- **Order.** Rows are in the physical order of the frontmatter entries (see the property-ordering amendment); a note whose entry order is not recorded (a page not read from a file) shows its listed system properties in the canonical order — Tags, Aliases, Created, Last edited (`PAGE_SYSTEM_PROPERTY_KEYS`) — then its custom properties in frontmatter order; a property being added comes last.

### Storage: preserved raw lines, never a second representation

```yaml
properties:
  show: false      # only ever written as false
  visible:
    - tags
    - created
```

`properties` is a *reserved raw key* (`RESERVED_RAW_FRONTMATTER_KEYS`), deliberately **not** in `OWNED_FRONTMATTER_KEYS`: the flat, line-based `FrontmatterParser` gains no nested-YAML support and keeps capturing its lines, which `FrontmatterSerializer` writes back byte-identical like every other preserved line. `propertyVisibility.ts` is the only code that reads or writes the block, from `PageMetadata.unownedFrontmatter` — derived on demand, the same as custom properties. Anything else under `properties:` is preserved untouched. `properties` is never listed as a custom property and cannot be a custom property name, in any letter case.

- **`visible`** lists system keys only, matched ignoring letter case (`Tags`, `ALIASES`), canonicalized when the block is next written.
- **`properties.show`** is only an explicit section-level override: `show: false` hides the section while everything stays configured. A missing `show` is the normal state, **`show: true` is never written**, and a legacy `show: true` reads as "not hidden" and is dropped the next time the block is written.
- **Normalization on write.** Every change to the block ends in `normalizePropertiesConfig`: a `show` that isn't `false` is dropped, `visible` keeps only system keys (once each) and an empty `visible` (`visible: []`) goes, and the block goes when nothing is left in it. An older note is therefore migrated the first time its configuration is edited — with no second parser and no migration pass — and unrelated edits (a value, a rename) never rewrite the block.
- **The zero-property state.** With nothing to show (no listed system property and no custom property) the note is in the never-configured state: no `properties:` block at all (`removePropertiesListing`). Removing the last property, or Delete all, returns the note to exactly that state.

### Operations (all through `saveCustomFrontmatter` — one Gate `'save'` with a metadata patch, this page only, an archived page refused)

The pure frontmatter change for each lives in `propertyLines.ts`; `PageOperations` writes the result, and the UI integration tests drive the same functions.

- `addSystemProperty(pageId, key)` — lists the key and lifts an explicit hide, so choosing a property makes the section appear; the value is untouched, so a removed property returns with it. Refuses any non-page-system key.
- `removeSystemProperty(pageId, key)` — **unlists only**: the value (tags, aliases, the note's timestamps) is preserved and body `#tags` are untouched. Not listed is a no-op.
- `addCustomProperty` — appends the typed property, lifts an explicit hide, and lists nothing (one save). `renameCustomProperty` changes only the key and never reads or writes `visible`.
- `deleteCustomProperty` — removes the actual frontmatter key and its value.
- `setPropertiesSectionHidden(pageId, hidden)` — hiding writes only `show: false` (every property, value and `visible` stay); showing removes the override. Setting what it already is writes nothing.
- `deleteAllProperties` — deletes every custom property and removes the whole `properties:` block (no `show`, no `visible: []`), in one save; system values are untouched.
- The last two removals above — `removeSystemProperty` / `deleteCustomProperty` of the last thing to show — end in the zero-property state in the same save.
- Reordering is `reorderProperties` (property-ordering amendment); there is no per-property hide and no hidden-custom concept: `hideProperty`, `showProperty` (the hidden-custom variant) and `setPropertiesSectionVisibility` no longer exist.

### The UI

- **One derived state** — `derivePropertiesSectionState` (`propertiesSectionState.ts`) — gives `{ isDisplayed, showsAddRow, hasProperties, control }` from the frontmatter plus the transient `hasDraft` / `isStarting`; the title menu, the section and its add button all read it.
- **Title (page header More actions):** **Add a property** (menu item "Properties", `info` icon) when there is nothing to show and the section isn't on screen; **Show properties** only when the section was explicitly hidden while properties still exist; no item at all while the section is displayed. Hide properties is never in the title.
- **The section.** Rendered only when there is something to show (or an add is under way); with zero properties neither the section nor its "+ Add a property" button renders. The button, in a wrapper as tall as a property row, turns into an empty property row (an `info` icon, "New property", an empty inert value) with the picker open; dismissing restores it and writes nothing. The title's Add a property starts the same row. Choosing a system property lists it; choosing a type starts a focused draft (named → `addCustomProperty`; Escape or an empty/rejected name abandons it).
- **The picker** is one flat list under a single "Type" title — the system properties not currently in `visible` (canonical order; a removed one is offered again), then the six custom types from the property type registry — followed by a divider and, when the note has properties, **Hide Properties** and **Delete all** (the latter behind a confirmation). There is no "Hidden" group.
- **A property's menu** (hover the name): **Clear** (custom properties, Tags, Aliases — empties the value, keeps the row; a typed empty keeps its type, a boolean becomes `false`), then after a divider **Remove** (system properties — unlist only) or **Delete** (custom — gone for good). Created and Last edited offer only Remove. There is no per-property Hide.

### One URL rule

A `url` custom property is stored as an **absolute `http(s)` URL**, the only spelling the frontmatter reader infers as `url` (`isWebUrl`; a bare domain or `mailto:` stays text). The URL editor and the write share that rule: `parseUrlPropertyInput` accepts what the Markdown grammar links (or an explicit `http(s)://` URL such as `localhost:3000`), returns the **stored** form — a bare domain gets `https://` — and gates on `isWebUrl`. `mailto:`/`xmpp:` links and email addresses are rejected with the editor's reject shake instead of being accepted and silently dropped. The adapter has no URL rule of its own, and `setCustomPropertyValue` still refuses a value that would not read back as a `url`.

### Consequences

The model is smaller: one set (`visible`, system keys only), one override (`show: false`), one derived UI state and one pure module of frontmatter changes. Notes written under the earlier models keep working and are normalized on the first write to their `properties:` block. Behavior that changed from the earlier amendments: Tags/Aliases Remove no longer clears the value; a custom property no longer needs listing; rows followed the canonical order (the property-ordering amendment changes that: they follow the file's entries); `show: true` is never written.

## Amendment — property ordering

Users can reorder the Properties list — system and custom properties together — by dragging a row's menu trigger (originally a separate handle; superseded by the amendment below), or with Move up / Move down in its menu. **The frontmatter is the single source of truth**: the order of the list is the **physical order of the note's top-level frontmatter entries**, and reordering moves an entry in the file. There is no ordering list and no separate store. (An earlier iteration kept the order in a `properties.order` list; it was removed in favour of this model — see "Leftover `order`" below.)

### The architecture

- **`properties.visible`** says which **system** properties show (`tags`, `aliases`, `created`, `modified`, canonical keys). It is a set — its own order means nothing — and it never orders anything. Hiding a system property removes it from `visible` and neither deletes nor moves its entry; showing it adds the key to `visible`, again without moving the entry. When the entry already exists it is never duplicated; when it does not (`tags` on a note that has none), one is appended after the existing entries as an empty list (`tags: []`) and then listed.
- **Custom properties** show when their frontmatter key exists — no listing, whatever their name or type. `Name` is an ordinary custom text property, not the note title and not a system property.
- **Order.** The list shows, in file order, every entry that is a listed system property or a custom property. Everything else is not a row: a hidden system property, `id`, `favorite`, `icon`, `status`, the cover fields, `kind: template`, and the `properties` configuration — wherever it sits among the entries. A listed system property that has no entry yet shows after the entries; draft rows (properties still being named) are last, have no key to reorder by and are never persisted.
- **Reordering moves the complete entry.** The property's key line and everything that belongs to it — a nested mapping, a block list, comments — move together; every other entry, hidden ones included, keeps its place. The entry is placed immediately before the property that now follows it (or after the one that now precedes it, at the end). A drop in the original position, or an order that changes nothing, writes nothing.
- **Adding** a custom property appends its entry after the existing ones. **Renaming** keeps the entry in place. **Deleting** removes the whole entry, so a recreated property goes last.

### Why this needed the page model to keep order

`FrontmatterSerializer.serializePage` used to write the owned keys (`id`, `created`, `modified`, `favorite`, `status`, …, then `tags`, `aliases`) in one fixed order on every save, then all custom lines — so a system key's position in the file was neither read nor kept. Now `FrontmatterParser` records `entryOrder` — every top-level entry once, system keys by canonical name, the rest as written (a quoted key as the name it denotes) — which `PageMetadata.frontmatterEntryOrder` carries (like `frontmatterKeySpellings`, always from the re-parsed file: the Gate parses what it wrote and rebuilds the page). The serializer writes the entries back in that order, whole custom entries verbatim (`splitEntryBlocks`), so **every save — not only a property change — keeps each entry where the file had it**, and a note that is only read is never rewritten. A page with no recorded order (a new page) is written in the old default order. What the order does not mention — an entry Clutter just added, or one the file lacked (`favorite`, `status`) — follows the last entry, before a trailing `properties` block. An entry that is an empty list in the file stays (`tags: []`); with no such entry no empty `tags:` is invented. Because parser output changed, `PARSER_VERSION` is 3 (ADR-053), invalidating existing parsed-note caches.

### The configuration block

`properties` is a reserved raw entry, not a property. It may be **anywhere** among the entries, and nothing relocates it on read or on a plain save. The write convention is that **a write that changes the configuration or adds or removes an entry** (list/unlist a system property, hide/show the section, add/delete a custom property, delete all, reorder) writes it **last, as one complete entry**, after the actual property entries — a serialization convention, never an ordering mechanism. Other settings under `properties` (`show`, anything else) move with it, untouched; the nothing-to-show state still removes the block. A rename or a value edit does not touch the configuration, so does not move it.

### Safe entry reordering in the line-based layer

The preserved frontmatter stays raw lines, edited by pure functions (`propertyLines.ts`) over `{ lines, order }` — `lines` the preserved entries of the keys Clutter does not own, `order` the physical order of all entries. `splitEntryBlocks` (beside `splitKeyBlocks`, using `readKeyLine`, so a quoted key such as `"Project: Name"` is one entry) turns the lines into complete entries; a reorder changes `order` and re-sequences those blocks to match. Nothing is rebuilt from parsed objects, so unknown metadata and formatting survive, and a system key's value stays model-owned (written from the page, in the position the order gives it).

### Leftover `order`

Clutter has no external users, so there is no permanent compatibility layer. A note an earlier build wrote with `properties.order` is handled narrowly: while it has no `visible` list, the system keys `order` named still show (read only — nothing is rewritten on read). The first write that touches the configuration adopts it: with a `visible` list, that list stays and `order` is dropped; without one, the system keys `order` named become `visible` — so what the note showed is kept — and `order` is dropped. The custom properties' positions from that list are not carried over; the file's own entry order is. Everything else under `properties:` is preserved. There is no bulk migration and no write on read.

### The UI

`buildPageProperties` returns the rows in `readPropertySequence` order, each with a stable `id` (`system:<key>`, `custom:<name>`, `draft:<n>`) — its React key and drag identity — and an `orderKey`. `PropertyList` takes `onReorder(orderKeys, movedKey)`: a row is dragged by its **drag handle** — a six-dot `dragHandle` icon (`AppIcon`) at the left of the row's type icon, outside the row, shown only while the row is hovered (opacity, so moving the pointer to it keeps the row hovered); only the handle starts a drag, never the label, a value or the menu button — using the existing `usePointerDrag` threshold, with the existing ghost, insertion line and edge auto-scroll; Escape cancels, a drop in place writes nothing, and the click after a drag is swallowed. `PropertyMenu` adds Move up / Move down (disabled at the ends), which call the same reorder. `PageHost` passes `reorderProperties` unless the page is archived.

## Amendment — property icon alignment and shared menu/drag trigger (2026-12-01)

Owner-approved change to the preceding **The UI** clause only: retire the separate six-dot handle. The horizontal-dots property menu replaces the type icon on label hover, keyboard focus or while open. A click opens its existing menu; only a reorderable row's menu button starts a pointer drag, using the existing 4px threshold and release-click suppression. The row remains the drag source; ghost, insertion line, auto-scroll, Escape cancellation, no-op drop and Move up/down remain unchanged. The label text, value, other controls, drafts and archived rows cannot initiate reorder. Keep the same facade and frontmatter write contract (as further amended by ADR-058 and ADR-082).

The type icon and xs menu use the existing 20px icon slot/button token with a 16px SVG. Keep both footer ghost buttons medium (28px). Align the plus centre with the property icon centre using `margin-inline-start: calc((var(--icon-wrapper-sm) - var(--height-md)) / 2)` (currently -4px) instead of the hardcoded -6px. Preserve the 32px row height and the footer/picker/management semantics. No new design tokens or shared-component changes.

Verification: migrated reorder integration cases and added release-click suppression and subsequent menu activation; footer tests assert medium button classes. Native layout, keyboard/pointer behaviour, build and regression suite require execution on the isolated candidate before acceptance.

## Amendment — keyboard-first custom property creation (2026-12-02)

Owner approved advancing from the new property's name to its value with Enter or unmodified forward Tab. This qualifies the unnamed-draft UI clause only. An accepted name is committed through the existing creation path; when its real editable row replaces the named draft, focus its own input (text, number, URL, date, multi-select) or checkbox without toggling it. The existing date picker opens through its normal focus behaviour. Use the same explicit-submit validation for Tab as Enter; rejection retains the draft and shake, empty unchanged submission abandons it, Escape abandons it without a write. Ordinary blur, Shift+Tab, IME composition and existing property rename retain their previous semantics. No auto-focus on mouse-driven naming. The pending focus request is one-shot, scoped to the page's property list and the accepted draft/key/type; drop it on refusal, removal, user interaction or unmount. No new persistence owner, value write or draft lifecycle.

Verification scope: EditableText submit opt-in/default/rejection/IME tests and Properties integration for every type, both keys, first property, delayed success/refusal, intervening focus/pointer/key input, validation, ordinary blur and existing rename. Build, full affected suites and native WebKit focus/keyboard acceptance pending on the isolated candidate.

## Amendment — quoted custom-property names

A custom property's name may contain a `:`, quotes, a leading `#` or `-`, or other characters a plain YAML key cannot carry — only a line break is refused (`validateCustomPropertyName`). Such a name is **written as a quoted key** and **read back as the name it denotes**: `"Project: Name": Clutter` is the property `Project: Name` everywhere — the model, the Properties list, edits, renames, deletion and reordering (an entry is found and moved by the name it denotes, never by its quoted spelling). Quoting is only the spelling.

- **One reader.** `readKeyLine` (`frontmatterStringValue.ts`, beside the other string-value rules) splits a key line at its separator: a `"double"` or `'single'` quoted key up to its closing quote (a `:` inside it is part of the name), else the first `:` as before. `FrontmatterParser` and `splitKeyBlocks` use it, and so does every writer that keeps a key's text (`separatorOf` in `customFrontmatter.ts`), so a quoted key is never split inside its quotes.
- **One writer.** `quoteFrontmatterKey` (same file) quotes a key only where a plain key could not carry it — a `:`, a leading indicator or quote or space, a trailing space, ` #` — with the escapes `quoteFrontmatterString` uses. `true`, `2026`, `Due date` and every other ordinary name are written exactly as before. `addCustomProperty` and `renameCustomProperty` write the key through it; values, continuation lines and every other line are untouched.
- **Unchanged.** A quoted spelling of a system key (`"tags":`) is still that system key; custom lines are still preserved verbatim; a colon in a value or URL is not a key separator.

## Amendment — Aliases autocomplete suggests aliases, not pages

The Aliases editor's autocomplete (`createAliasSuggester`, `aliasSuggestions.ts`) offers the **aliases that already exist in the vault**, the counterpart to Tags' autocomplete of existing tags. It had been reusing WikiLink's page discovery (`findPageMatches`: page titles, then aliases), which suggested note titles for an Aliases value; that is a different concern and the two sources are intentionally separate.

- **Source:** `Vault.pages()` and each page's `metadata.aliases` — the value the property shows and edits — flattened and trimmed, empty values dropped. No second index or scanner, no new Vault API, and nothing about alias storage changes.
- **Suggestions are values, not relationships.** A row is the alias text alone (no page is named); another note having `Dashboard` only makes `Dashboard` a known alias, and picking it adds that text through the existing Aliases commit (`updateMetadata`) and links nothing.
- **Deduplicated case-insensitively** into one suggestion, in the spelling used most across the vault (ties: natural order, then exact text), so the display is stable. Aliases already on the current page (any letter case) are not offered again.
- **Matching** is case-insensitive by word start — the alias, or any word in it, begins with the typed text (`h` finds "Heyo" and "Hello world" but not "UI architecture"); no fuzzy matching; an empty query suggests nothing; results are in natural, case-insensitive order.
- **Unchanged:** WikiLink autocomplete still searches titles, paths and aliases exactly as before (`wikiLinkSuggestions.ts`), and the pill add/remove behavior is untouched.

