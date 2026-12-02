# ADR-035: Persist Workspace Session State — `WorkspaceSessionStore` Observes `Workspace`

**Status:** Accepted — implemented (see Implementation Record at the end)

## Context

Product now requires Clutter to restore the user's workspace when the app restarts: the last thing they were looking at, which sidebar tab was showing, whether the sidebar was hidden, and which folders/sections/Daily Notes ranges were open or closed.

None of that survives a restart today, and this is by design, not by accident:

- [ADR-006](./006-workspace-separation.md) kept `Workspace` a separate, zero-dependency, in-memory-only subsystem and explicitly declined to build `.clutter/workspace.json` persistence "until session-restore-on-reopen becomes an actual product requirement" — naming a future "deliberate, scoped addition" through `VaultFileSystem`, not something to half-build.
- [ADR-021](./021-ui-chrome-state.md) lifted `activeSidebarTab`, `collapsedSectionIds`, and `isSidebarVisible` into `Workspace` and stated "everything added here stays session-only," while noting that each field "becomes a natural, additive line" in a future serializer.
- [ADR-022](./022-workspace-favorites-active-view.md) replaced `activePageId`/`activeFolderId` with one `ActiveView` union — the single value that now identifies "what the main pane is showing."
- [ADR-033](./033-fold-state-persistence.md) made `.clutter/workspace.json` live (fold state), and explicitly declined to generalize into a `WorkspaceSnapshot`, deferring that to "a separate, later ADR" once a real requirement exists — naming two compatible extension shapes: a sibling top-level key, or a sibling store.
- [ADR-019](./019-retire-boot-time-daily-note-scaffolding.md)/[ADR-025](./025-fallback-page-on-delete.md) established `Application.open()` → `openFallbackPage()` (today's Daily Note) as the Composition Root's one documented seam for a future startup strategy ("Open Today's Note / Restore Last Session / Open Empty Workspace").

These decisions were correct for their time: they deliberately held a non-persistence boundary around `Workspace` until a concrete product requirement justified crossing it. That requirement now exists. This ADR is the "separate, later ADR" those decisions anticipated; it amends only their non-persistence stance, nothing else about them.

### Investigation findings (state as of this ADR)

`.clutter/workspace.json` already has four independent owners, each owning disjoint top-level keys through the shared `readWorkspaceStateFileText`/`mergeAndWriteWorkspaceStateFile` helpers (`core/vault/initialize/workspaceStateFile.ts`), each loaded once in `Application.bootstrap()`, in-memory-authoritative, fire-and-forget persisted, tolerant of missing/malformed content:

| Key(s) | Owner |
|---|---|
| `foldState`, `embedCollapse` | `FoldStateStore` (ADR-033) |
| `collectionViewConfig` | `CollectionViewConfigStore` |
| `tasksViewConfig` | `TasksViewConfigStore` |
| `tagExpansion` | `TagExpansionStore` |

The state this ADR concerns has no persistence owner:

| State | Runtime owner today |
|---|---|
| Active sidebar tab | `Workspace._activeSidebarTab` (default `'notes'`) |
| Active view | `Workspace._activeView` (`ActiveView` union) |
| Sidebar visibility | `Workspace._isSidebarVisible` |
| Notes folder expansion | `Workspace.expandedFolderIds` (stores *expanded* ids; default collapsed — see the amendment at the end) |
| Sidebar section collapse | `Workspace.collapsedSectionIds` (`'favorites'`, `'folders'`) |
| Daily Notes Earlier / Upcoming expanded | Component-local `useState` in `DailyNotesList.tsx` — resets on every sidebar-tab switch, since the panel unmounts |

Daily Notes month-section headers are not independently collapsible today (`DailyNotesList` renders `<Section hasHeader>` with no `onExpandedChange`), so Earlier/Upcoming are the only Daily Notes expansion state that exists to persist.

Sidebar width is already persisted, separately, via `localStorage` (`useSidebarWidth.ts`, key `clutter-sidebar-width`) — app-global, not per-vault.

Three adjacent issues surfaced and are recorded below as implementation requirements: `mergeAndWriteWorkspaceStateFile` has an unserialized read-modify-write race; no `.clutter/workspace.json` key has schema versioning; `TagOperations.rename()` migrates `collectionViewConfig` but not `tagExpansion`.

## Decision

### 1. Ownership: `Workspace` stays the runtime owner; `WorkspaceSessionStore` owns the persisted snapshot

- **`Workspace`** remains the sole runtime owner and mutator of every field listed below. It gains no filesystem, storage, or `Vault` dependency, no `load()`/`save()`, and no knowledge that persistence exists. ADR-006's zero-dependency invariant and ARCHITECTURE_RULES.md rule 7 are preserved exactly.
- **`WorkspaceSessionStore`** (new, `core/application/workspace/WorkspaceSessionStore.ts` or equivalent `core/application` location) owns the persisted snapshot of that state, end-to-end — one reader, one writer of the `workspaceSession` key — the same single-owner shape `FoldStateStore`/`TasksViewConfigStore`/`TagExpansionStore` already establish. It is constructed and loaded by the Composition Root, exposed as `application.workspaceSessionStore`, and:
  1. at boot, **seeds** its runtime owners — `Workspace` and `DailyNotesSidebarState` (§2) — through their own public setters; then
  2. after startup restoration completes, **observes** both via their `subscribe()` and persists one combined snapshot when the persisted subset changes.
- It is **not** Gate-backed: `.clutter/*` is application infrastructure, outside the Persistence Gate by ARCHITECTURE_RULES.md rule 2's own Scope paragraph — the same reasoning ADR-033 applied.

### 2. Persisted state (exactly this, nothing more)

**Navigation**
- `activeSidebarTab`
- `activeView` — the full `ActiveView` union (ADR-022), not only `activePageId`, so a user last viewing a folder, a tag, Favorites, or a Tasks collection is restored to it.

**Sidebar**
- `visible` — sidebar visibility
- `collapsedSections` — `Workspace.collapsedSectionIds`
- `notes.expandedFolderIds` — `Workspace.expandedFolderIds`
- `dailyNotes.earlierExpanded`, `dailyNotes.upcomingExpanded`

**Daily Notes runtime owner — deliberately *not* `Workspace`.** Earlier/Upcoming are Daily Notes sidebar UI state that now needs persistence, not workspace navigation state. **Invariant: a persistence requirement never by itself makes `Workspace` the runtime owner of unrelated UI state** — `Workspace` is not a catch-all UI-state container. These two flags therefore get their own small runtime owner, `DailyNotesSidebarState` (`core/application/daily-notes/DailyNotesSidebarState.ts`): an in-memory, zero-dependency `Observable` holding exactly `earlierExpanded`/`upcomingExpanded` (both default `false`), with exact-value setters and `subscribe()`, constructed by the Composition Root and exposed as `application.dailyNotesSidebarState`. It lives in `core` (not `features/`) only because `WorkspaceSessionStore` must be able to observe it without a `core → features` import (dependencies point downward). `DailyNotesList.tsx`'s two `useState`s are replaced by reads/writes against it, which also makes the flags survive sidebar-tab switches. `DailyNotesList`'s `scrollToDate` auto-expand writes through the same setters and is persisted like any other expansion change (the same way `setFolderExpanded` on reveal already behaves). `WorkspaceSessionStore` persists the complete session snapshot across both runtime owners; ownership of the *runtime* state and ownership of its *persistence* are separate concerns.

**Explicitly not persisted** (remain transient, component-local or runtime-only): menus, popovers, modals, hover, drag state, temporary reveal/highlight state (`pendingReveal`, sidebar note reveal), text selection/cursor/focus, pending navigation requests, loading state, notifications, editor history (`editorHistoryCache`), navigation history (back/forward stacks), open-pages list (`openPageIds`), and search query/results. Per-page editor state (e.g. scroll position) is a separate future concern and not part of this ADR.

### 3. Existing stores remain independent

`WorkspaceSessionStore` complements, never replaces, the four existing owners. No existing key moves, is renamed, or changes owner:

- `foldState`/`embedCollapse` → `FoldStateStore`
- `collectionViewConfig` → `CollectionViewConfigStore`
- `tasksViewConfig` → `TasksViewConfigStore` (already persists Tasks' *Show completed* / *Auto-sort completed* — the only user-controlled Tasks view configuration that exists)
- `tagExpansion` → `TagExpansionStore` (Tags sidebar expansion is already persisted; no second mechanism is introduced)

### 4. Persisted format

One new top-level key in `.clutter/workspace.json`, alongside the existing ones:

```jsonc
"workspaceSession": {
  "version": 1,
  "navigation": {
    "activeSidebarTab": "notes",
    "activeView": { "type": "page", "id": "<pageId>" }
    // or { "type": "folder", "id": "<folderId>" }
    // or { "type": "filtered-view", "view": { "kind": "tag", "tagName": "project" } }
  },
  "sidebar": {
    "visible": true,
    "collapsedSections": ["favorites"],
    "notes":      { "expandedFolderIds": ["<folderId>"] },
    "dailyNotes": { "earlierExpanded": false, "upcomingExpanded": true }
  }
}
```

- The shape mirrors actual state ownership (navigation vs. sidebar chrome), not a generic catch-all UI-state bag. A future persisted concern with its own owner (editor, search, collections) gets its own top-level key and its own store — not a new field here — unless it is genuinely `Workspace`-owned session state, evaluated against ADR-021's test.
- Set-valued fields are stored as arrays in the same polarity as their runtime owner (folders/sections as *collapsed*, matching `Workspace`), so an entity never seen before resolves to the runtime default with no special-casing.
- `activeView: null` / absent means "nothing to restore."

### 5. Versioning, migration, and field-level validation

- `workspaceSession.version` is a per-key integer schema version, starting at `1`. Load runs `raw → migrate(fromVersion → current) → validate/normalize`. A missing `version` on a present object is treated as `1`.
- A `version` *newer* than the running app understands (a downgrade) is treated as absent: defaults apply for the session and the next write replaces it. Accepted, documented loss for a rare scenario.
- Additive changes (a new optional field) do **not** bump `version` — field-level validation already defaults a missing field. Only a breaking reshape bumps it and adds a migration step.
- **Validation is field-level.** Each field is parsed independently against its own type; a malformed field falls back to its own default and never causes valid sibling fields to be discarded. Unknown fields are dropped. A malformed *whole file* or a non-object `workspaceSession` falls back to all defaults with `console.warn`, never thrown — the same never-block-boot posture every existing `.clutter/workspace.json` owner has.
- This per-key versioning convention is introduced by `workspaceSession`; it is **not** retrofitted onto the four existing keys by this ADR (they continue to be read as unversioned = their current shape).

### 6. Invalid / stale state

| Case | Behavior |
|---|---|
| Unknown or malformed `activeSidebarTab` | Use `Workspace`'s existing default (`'notes'`). Valid values are the sidebar's actual tab set. |
| `activeView.type === 'page'` whose id is not a current `Vault` page | Discard; use the existing fallback (§7). |
| `activeView.type === 'folder'` whose id is not a current `Vault` folder | Discard; use the existing fallback. |
| `activeView.type === 'filtered-view'` with an unknown `kind`, or `kind: 'tag'` whose tag no longer exists | Discard; use the existing fallback. |
| Draft page as the active view | **Never persisted.** A draft (ADR-017) has no `Vault` entry and does not survive restart; when the active view is a draft, the persisted `activeView` is written as `null` (nothing to restore → fallback), never the draft's id. |
| `expandedFolderIds` containing ids not in the current `Vault` | Ignored at seed time (only ids present in the booted `Vault` are applied to `Workspace`); since every write snapshots `Workspace`, unknown ids are pruned from disk on the next write. |
| `collapsedSections` containing unknown ids | Harmless (no entity to resolve); kept if strings, dropped if not. |
| Malformed `visible` / `earlierExpanded` / `upcomingExpanded` | That field's default (`true` / `false` / `false`). |

### 7. Startup and restore lifecycle (mandatory order)

```text
Application.bootstrap()
  1. scan + build Vault                                   (unchanged)
  2. load existing stores                                 (unchanged)
  3. WorkspaceSessionStore.load()  — parse → migrate → field-level validate; never throws
  4. construct Application, attachVault()                 (unchanged)
  5. seed Workspace chrome from the snapshot:
       activeSidebarTab, sidebar visibility, collapsedSections,
       expandedFolderIds (filtered to ids present in Vault),
       DailyNotesSidebarState earlier/upcoming
     — pure in-memory setter calls; no persistence subscription yet
Application.open()
  6. start watcher                                        (unchanged)
  7. startup strategy (the ADR-019/025 seam):
       if the saved activeView validates against the current Vault → restore it
       else → openFallbackPage()  (today's Daily Note, unchanged)
  8. only after 7 has completed: WorkspaceSessionStore subscribes to Workspace
     and DailyNotesSidebarState
     and begins persisting
AppShell renders
```

- **Ordering is mandatory.** Subscribing before step 7 completes would let seeding, default state, or the fallback navigation overwrite the saved session before it is restored.
- **Restoration records no navigation history.** It goes through the existing entry point for that `ActiveView` variant (`PageOperations.open`, `FolderOperations.open`, or the filtered-view navigation entry point) with `recordHistory: false` where the entry point supports it; `activeView` being `null` at boot is the backstop (ADR-027's "no current view to remember" guard), not the mechanism relied on.
- **Scope of the strategy change:** only *boot* gains a restore branch. `openFallbackPage()` itself is unchanged and remains the delete-time fallback (ADR-025): deleting the active page mid-session still falls back to today's Daily Note, never to a "restored" view.
- The user-facing contract: **on successful restart, restore the last valid active view; if it is no longer valid, fall back to the existing startup behavior.** This is "restore last session," not "always open today's Daily Note." A user whose last view was yesterday's Daily Note is returned to yesterday's Daily Note.

### 8. Write behavior

- `Workspace.notify()` fires for many changes `WorkspaceSessionStore` does not persist (open pages, history stacks, draft-title `refresh()`). The store compares the persisted subset against its last written snapshot and writes only when it changed.
- Writes are debounced (short trailing delay, order of a few hundred ms) and flushed from `Application.close()`. Fire-and-forget, best-effort: a lost final write on abrupt process termination is accepted, the same posture every existing `.clutter/*` writer documents.
- **Durability stage:** this is application infrastructure state, not Vault content — it does not pass through the Committed → Durable → Reconciled pipeline in `docs/architecture/durability-contract.md`, and this ADR changes no guarantee of any of those stages.

### 9. Implementation requirements recorded by this ADR

1. **Serialize `.clutter/workspace.json` writes.** `mergeAndWriteWorkspaceStateFile` currently reads, merges, then writes with no in-process serialization; two owners persisting concurrently can each read the same base, and the later write reinstates the other's stale key. `WorkspaceSessionStore` adds the most frequent writer to this file, so all mutations of it must go through a single in-process write queue (inside the shared helper, so every existing owner benefits without changing its API). Atomic write-then-rename and any broader durability redesign remain **out of scope** (`docs/architecture/durability-contract.md`).
2. **Tag rename must migrate `tagExpansion`.** `TagOperations.rename()` already calls `CollectionViewConfigStore.renameKey()`; it must equally move the old name's membership in `TagExpansionStore` to the new name. This is an adjacent correctness fix to already-persisted state, delivered with this work, not a change to `TagExpansionStore`'s ownership.
3. **`Workspace` public API additions** limited to what seeding requires — idempotent exact-value setters (e.g. a sidebar-visibility setter alongside `toggleSidebarVisible()`) — all in-memory, all notifying through the existing `notify()`. No new *kind* of state is added to `Workspace`; Daily Notes earlier/upcoming live in `DailyNotesSidebarState` (§2).

### 10. Folder identity limitation (accepted)

Folder collapse is keyed by existing folder ids — the existing identity mechanism (`IdentityResolver`: frontmatter id when a `.folder.md` carries one, otherwise path-derived) is the source of truth. When a folder's id is path-derived and the folder is renamed or moved such that its id changes, its previous collapse state does not follow it; the folder returns to its default (expanded). This ADR does not introduce a new persistent folder identity system (consistent with the project's ID/path identity decision: no new ids without a concrete driver).

### 11. Sidebar width — explicitly out of scope

Sidebar width stays where it is (`localStorage`, `useSidebarWidth.ts`) and is **not** part of `workspaceSession`. Moving it into `.clutter/workspace.json` would change its semantics from **app-global** to **per-vault** — a product decision, not an architectural default. ADR-021's reason for keeping geometry out of `Workspace` (continuous, high-frequency drag updates vs. `Workspace`'s coarse `notify()` channel) also still holds. If width is later moved, that is a separate, explicitly-approved decision (likely its own sibling key with a one-time import from `clutter-sidebar-width`), not an implicit consequence of this ADR.

## Alternatives Considered

1. **Keep `Workspace` state session-only (status quo).** Rejected: the product now requires session continuity — the exact trigger ADR-006 and ADR-021 said would justify persistence.
2. **Add filesystem persistence directly inside `Workspace`** (`load()`/`save()` on the class). Rejected: couples the runtime state owner to I/O, breaking `Workspace`'s zero-dependency invariant (ADR-006, rule 7) — the same reason ADR-033 rejected it for fold state.
3. **One consolidated workspace-state store owning every `.clutter/workspace.json` key.** Rejected: the four existing stores already have clear, single ownership and working consumers; consolidating them yields no product or architectural benefit, adds a data migration, and would turn one store into a cross-domain dumping ground (fold state is editor content state; collection/tasks config is presentation state; neither is `Workspace` state).
4. **`WorkspaceSessionStore` as a sibling store that seeds and observes `Workspace`.** **Chosen.** Reuses the established `.clutter/workspace.json` infrastructure and the established one-owner-per-key pattern; keeps `Workspace` a pure runtime owner; scales to additional `Workspace`-owned session state by adding fields here, and to non-`Workspace` state by adding sibling stores, without ever turning `Workspace` into a persistence service.

Also considered: **persisting `activePageId` only** — rejected, since `ActiveView` (ADR-022) is already the single serializable value for what the main pane shows, and a page-only field would silently drop folder/filtered-view sessions. **Persisting `openPageIds` and navigation history** — not required by the product requirement; deferred.

## Relationship to Previous ADRs

- **ADR-006** — amended in one respect only: `Workspace`'s tracked state is no longer categorically non-persisted. Everything else stands: `Workspace` remains separate from `Vault`, zero-dependency, and in-memory as an object; persistence is a sibling concern, exactly the "deliberate, scoped addition… through `VaultFileSystem`" ADR-006 named.
- **ADR-021** — its "everything added here stays session-only" clause is amended for `activeSidebarTab`, `collapsedSectionIds`, and `isSidebarVisible`; its ownership test, its boundary list, and its layout-geometry decision are unchanged (and are why Daily Notes earlier/upcoming get their own `DailyNotesSidebarState` owner rather than being added to `Workspace`).
- **ADR-022** — unchanged; its `ActiveView` union is the persisted navigation value.
- **ADR-033** — unchanged; this ADR takes the "sibling top-level key + sibling store" extension shape ADR-033 named, and does not generalize `FoldStateStore`.
- **ADR-019 / ADR-025** — the startup seam they named gains its first non-default branch (restore last valid view); `openFallbackPage()`'s policy and its delete-time use are unchanged.
- **ADR-027** — restoration is not a recorded navigation; history stacks are not persisted.

## Consequences

- `docs/architecture/frozen-specification.md` §10 is amended: `Workspace` itself remains in-memory, but its session state is persisted by `WorkspaceSessionStore`, outside `Workspace`.
- `.clutter/workspace.json` gains a fifth owner and a fifth top-level key (`workspaceSession`), and the first per-key schema version.
- A new, tiny runtime owner, `DailyNotesSidebarState`, replaces `DailyNotesList`'s two local `useState`s.
- Boot gains one load step (bootstrap), one seed step (bootstrap), one restore branch (`open()`), and one deferred subscription (end of `open()`).
- Three implementation requirements ride with this work: write serialization for `.clutter/workspace.json`, `tagExpansion` migration on tag rename, and minimal in-memory `Workspace` setter additions.
- Known accepted limitations: path-derived folder ids lose collapse state across rename/move; a downgrade discards a newer `workspaceSession`; a final write can be lost on abrupt termination; non-atomic writes remain out of scope.

## Why This Approach Is Preferred

It crosses the non-persistence boundary ADR-006 and ADR-021 deliberately held, at exactly the point and in exactly the shape they anticipated — a separate persistence owner through `VaultFileSystem`, a sibling key in the file ADR-033 already brought to life — while changing nothing about what `Workspace` is. Every mechanism it relies on (the shared workspace-state helpers, single-owner stores, tolerant boot-time loading, the startup seam, `ActiveView`, `Workspace.subscribe()`) already exists and is proven; the only genuinely new contracts are the restore ordering, field-level versioned validation, and serialized writes, each scoped to the state this requirement actually needs.

## Implementation Record

Implemented in four commits after approval: write queue + tag-rename fix (`b69cb967`), `DailyNotesSidebarState` (`9342d23a`), `WorkspaceSessionStore` + `NavigationRouter.restore()` (`d61cbb8d`), Composition Root wiring (`312f3520`). The following implementation choices go slightly beyond what this ADR's text spells out; none changes its contract:

- **Restore lives on `NavigationRouter.restore(view)`**, not inline in `Application.open()`. It reuses the router's existing `commit()` reactivation path (the one `back()`/`forward()` use, now returning a promise) instead of duplicating "which facade opens which `ActiveView` variant." Its validity check is stricter than history's `stillExists()`: drafts are never restorable, and a tag view requires `vault.getTagByName(tagName)` to resolve.
- **`Workspace` gained two read-only accessors**, `collapsedFolders`/`collapsedSections` (copies of its existing sets), in addition to §9.3's `setSidebarVisible()`. The store needs the whole set to snapshot it; no new state or behavior was added to `Workspace`.
- **The restorable sidebar-tab list (`SIDEBAR_TABS`) lives in `WorkspaceSessionStore.ts`**, and `Sidebar.tsx` types its tab values as `SidebarTab`, so a tab added to the sidebar without being accepted as restorable fails to compile.
- **`openFallbackPage()` now awaits its own `open`/`openAtPath` call**, so `open()` can attach the store only once the fallback is active (§7's mandatory order). Its delete-time callers (ADR-025) still invoke it fire-and-forget, unchanged. A failure while restoring or falling back is logged and boot continues, matching the previous unawaited behavior.
- **Writes are change-only and the snapshot is taken at write time**, so a draft promoted by `close()`'s page flush is persisted as restorable even though promotion fires no `Workspace` notification.

Verification: unit tests for the write queue (shown to fail without it), `TagExpansionStore.renameTag`/`TagOperations.rename`, `DailyNotesSidebarState`, `NavigationRouter.restore`, `WorkspaceSessionStore` (load/validation/migration, seeding, debounced persistence, flush, round trip), and `Application` boot-restore-close integration. In the web runtime (in-memory vault, so no cross-reload persistence by design) Earlier expansion was confirmed to survive a sidebar-tab switch. Cross-restart behavior in the Tauri desktop app is covered by the integration tests but was not exercised against a real vault.

## Amendment: folders start collapsed

Notes folders now start collapsed instead of expanded. `Workspace` stores the folders the user has *expanded* (`expandedFolderIds`, with `expandedFolders` replacing `collapsedFolders`), and the persisted key `sidebar.notes.collapsedFolderIds` is now `sidebar.notes.expandedFolderIds`. The schema version is unchanged: a session saved under the old key simply has no expanded folders, so every folder opens collapsed once, and the next write stores the new key. Sidebar sections keep their expanded-by-default behavior (`collapsedSections` is unchanged).


## Amendment (2026-11-28): retire fixed sidebar startup preference

Owner approved removing the Default tab dropdown and both app-wide startup-tab keys. The selected sidebar section is remembered navigation, not a separate preference. Every Application.open restores the valid tab already seeded by WorkspaceSessionStore (Notes for absent, invalid or legacy Search values), independently of the retained startup note/view preference. Space switches and rollback use the same existing session restoration path. Remove the optional sidebarTab startup override; Workspace and workspaceSession schema/ownership stay unchanged. Previously stored fixed choices no longer influence startup; old keys are ignored on upgrade and discarded by explicit Reset settings. No new boot migration, storage owner or write path. ADR-073's proposed window-specific navigation model remains future work, without a global default-tab preference.

### Earlier disclosure presentation — 2026-12-02

Owner approved a presentation-only refinement of the Daily Notes sidebar's **Show earlier / Hide earlier** control. Earlier months remain above the current month, with their existing ordering. Reuse the existing Entry content slot for a flexible decorative divider, and the trailing slot for the registered upward arrow plus Show earlier or downward arrow plus Hide earlier. No leading content. Keep the entire Entry keyboard/pointer-activatable and expose its existing expansion state through aria-expanded. Do not change Upcoming, shared Entry styles or the state/persistence owner.

Post-migration UI/Features (§12); architecture rules 6, 7, 13, 14 and implementation workflow §7. No new application API, service, storage, write path, projection or navigation logic. Verified base `018fab663a869a4fd4136d7d714cbd29e841819e` (18,604 app tests and 9 audit tests passed; native acceptance). Presentation contract / DailyNotesList + Entry: preserve conditional visibility, month ordering, click and Enter/Space activation; verify content/trailing slots, registered direction reversal, collapse, and no change to upcoming row. ADR-035 §2 / DailyNotesSidebarState: preserve exact setters, calendar-driven expansion, remount and persisted restoration; existing integration and owner tests retained. Source and test-diff review only; local build, affected tests, native appearance and full batch acceptance remain outstanding on testing/css-refinements. No release.

#### Owner refinement — same day

Supersedes only the direction-reversal and whole-row activation clauses of the preceding Earlier disclosure presentation decision. The registered upward arrow denotes timeline direction in both Show earlier and Hide earlier states. The Entry is now inert; its trailing slot contains the existing native Button, with the expansion attribute and unchanged setter on that button alone. The decorative content divider and row background do not activate or highlight the disclosure. Scoped ghost/subtle styling transitions from tertiary to secondary foreground over 160ms on action hover, with keyboard focus retained. No change to shared Button/Entry or Upcoming styling. The amended integration assertion checks native button semantics, focus, stable upward icon, inert divider/row in both expansion states, state reversal and independence from Upcoming. Native Enter/Space activation and visual hover/focus require manual verification; jsdom click and focus assertions are not evidence of actual keyboard delivery. All prior persistence, calendar reveal, month ordering and remount contracts remain binding. Exact candidate checks still outstanding.

#### Hover-only colour — owner refinement, 2026-12-02

The Earlier action transitions only its colour (`transition: color 220ms ease;`) from tertiary at rest to secondary on hover. Focus alone must not retain the hover colour; preserve the keyboard focus outline and native button activation. The previous 160ms duration is superseded. No shared CSS, state, event or Upcoming changes. Source regression checks the resting and hover-only colours, transition and focus outline; native pointer-leave, click and keyboard verification and the batch acceptance gate remain outstanding. This is the same isolated CSS refinement batch, not a new runtime feature.

#### WebKit relocating disclosure hover reset — owner-approved, 2026-12-02

The owner reproduced a delayed hover reset after Earlier expansion/collapse even with transitions explicitly disabled; moving the cursor immediately cleared it. This supports a native stale hit-test/hover state, not a colour transition defect. On pointer-generated activation of Earlier only, record the click coordinates in transient component state before invoking the unchanged expansion setter. While suppressed, its scoped hover colour is tertiary. A mouse move over the same action with different client coordinates clears suppression; same-coordinate layout events do not. Keyboard-generated clicks do not initiate suppression; preserve focus, the native button, the fixed upward arrow and the 220ms colour transition. No timers, global listeners, pointer capture, forced blur, shared component edits or persisted hover state. Upcoming, calendar reveal, ordering, membership and ADR-035 expansion persistence remain unchanged.

Post-migration UI/Features only (frozen spec §12; architecture rules 6, 7, 13, 14; workflow §7). Same isolated CSS refinement batch, verified runtime base `018fab663a869a4fd4136d7d714cbd29e841819e`; previous unverified candidate `5e015d9125879a2ebd357960dce2695e6c891b7f`. Impact review: Earlier Button click/hover/focus — preserve existing activation and accessible focus, suppress stale hover on expand/collapse, restore on genuine coordinate change, no keyboard suppression; integration test covers both directions and same-coordinate events, CSS source test covers scoped override and unchanged transition. Existing ordering, visibility, calendar reveal, remount, state-owner and Upcoming assertions remain intact. Source review only; targeted tests/build, actual native stationary-pointer and keyboard verification, full gate before promotion outstanding. No release.

#### Shared transition reuse — owner refinement and verification correction (2026-12-02)

The owner removed the redundant local transition because the existing subtle Button already defines `transition: color 160ms ease;`. Adopt that approved simplification in the Earlier stylesheet; it supersedes only the local 220ms duration. Keep hover suppression, focus and all existing interaction and persistence contracts. The source regression now explicitly narrows both regular-expression captures (strict indexed access reported TS18048 in the owner's build of `d093be600f45a688abe84ed567a6bb8dc15a6b02`) and verifies the absence of a local override together with the existing shared subtle Button transition. All colour and focus assertions remain. No shared Button CSS changes. The reported production build failed before the regression/audit gate could run; Vite development startup also reported a missing optimised dependency chunk. The latter is a separate local cache diagnostic, not evidence of a source fix. Source-reviewed correction only; build, regression and native acceptance remain outstanding. No release.
