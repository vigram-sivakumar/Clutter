# Application facades

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Current facade contract crosswalk — pinned source

The source signatures below correct older API descriptions in the temporary extraction further down. They are not proposed new APIs. Preserve the full extraction until all remaining methods, dependency boundaries and callers are reconciled.

### Page lifecycle and identity

[PageOperations.ts](../../apps/app/src/core/application/page/PageOperations.ts) is the UI/application mutation broker; no caller should bypass it to implement another body, property or title write.

| Method | Current boundary |
| --- | --- |
| open(pageId, options?) | Promise<void>; recordHistory optional; a persisted Task Inbox identity routes to its filtered view, not a normal editor |
| openDraft(options) | Promise<string>; folderId may be null, optional type/title/tags; acquires the existing draft slot |
| openAtPath(path, options) | Promise<string>; opens existing deterministic path or acquires draft |
| ensureAtPath(path, options) | Promise<string>; non-activating resolve/create, coalesces simultaneous calls by path |
| getDraft(pageId) | DraftInfo or undefined; folderId, type, title?, tags?, deterministicPath? |
| create(options) | Promise<string>; eager create; activation may be disabled |
| createFromSource(source) | Promise<CreateFromSourceOutcome>; branded shipped content only |
| duplicate(pageId) | Promise<string>; note-only, provider-owned ingress and reconciliation |
| close(pageId), flushActivePage() | Existing navigation/flush owners, not independent saves |
| move(pageId, destinationFolderId) | Promise<ReferenceRewriteSummary>; null destination means root |
| rename(pageId, title) | Promise<ReferenceRewriteSummary>; returns rewrite outcome, not merely completion |
| archive(pageId) | Promise<void>; flush/protect structural targets |
| delete(pageId, options?) | Promise<void>; normally archived only, allowActive is narrow explicit replacement exception |
| restore(pageId, options?) | Promise<RestoreOutcome>; onConflict inbox/replace; destinationFolderId optional, null means root |

RestoreOutcome is a union: restored with movedToInbox boolean; conflict with existingPageId; needs-destination when no recorded original location. Folder/resource restore instead rejects with RestoreNeedsDestinationError when an explicit location is needed. Do not flatten the difference into a common void API.

### Body, scalar channels and guarded writes

- mutateBody(pageId, transform, options?) returns Promise<void>. Transform receives actual Markdown, DocumentRevision or PageSource, and optional proven opened-from PageSource. For ordinary open-session edits, commitEdit owns the mutation and scheduling. Closed body transforms use the existing Gate against the dequeued source. Guarded maintenance uses ADR-084's distinct proof/publication path within the same save kind.
- getOpenedFromSource only returns the durable source if the actual session is initial, not disposed, its recorded source is still the Vault's identical source object, and text agrees. It is not an equality-based substitute for provenance.
- getBodyForMutation reads current editable body; mutateBodyAndSave routes through the broker, requests persistence and verifies the intended durable result. These methods support guarded multi-document work, including Inbox transfer, not a second ordinary save path.
- commitEdit, requestSave, save, commitTitle/requestTitleSave/cancelTitleEdit and commitDescription/requestDescriptionSave/cancelDescriptionEdit retain their separate channels. Save and updateMetadata both take EditOptions (allowArchived?, referenceGuard?, expectedCover?). These are narrow internal permissions/proofs, not a UI override to edit archived notes.
- saveFailureStatus, saveFailureKind, failedSavePageIds, subscribeSaveFailures, saveFailureSnapshot, retrySave and saveUnsavedAsNewNote are the existing failure/recovery boundary. subscribeUnsaved, unsavedPageIds/count, recoverableState, hasUnsavedWork and flushAll expose shutdown/recovery evidence; UI classifies failures through the exported facade helpers, not atomic writer internals.
- updateMetadata and all property methods use the existing save operation. Metadata-only property transformation reads the actual dequeued Page, rechecks archive eligibility and returns null for no change. See [Properties](../product/properties.md); the old properties.visible/properties.show examples below are superseded by ADR-058.

### Folder, resource and feature facades

[FolderOperations.ts](../../apps/app/src/core/application/folder/FolderOperations.ts): open with optional recordHistory; create(name,parentId), createFromSource, ensureReservedFolder, delete(folderId,{allowActive?}), rename, move, archive, restore, updateMetadata; separate name and description commit/request/cancel, flushActiveFolder, hasUnsavedWork, flushAll. Both create parentId and move destinationFolderId accept null. Rename returns ReferenceRewriteSummary or undefined; move returns AssetMoveReferenceSummary or undefined, with separate page-reference feedback. Restore takes optional destinationFolderId and returns void on success. Folder rename is the Gate's move-folder variant, not a separate operation.

[ResourceOperations.ts](../../apps/app/src/core/application/resource/ResourceOperations.ts): renameResource, archiveResource, restoreResource, deleteResource, moveResource. Restore accepts explicit destination; missing provenance without a destination refuses, while a recorded but missing original parent falls back to Assets. Delete requires effective archive membership at Gate execution (the facade's UI-only comment is stale). Move returns AssetMoveReferenceSummary or undefined and reports/refuses unsafe asset relocation. See the [resource operation matrix](resource-lifecycle.md#resource-operation-contract-and-failure-matrix). The existing thin facade translates Gate outcomes; no new owner or generic resource CRUD framework.

[TagOperations.ts](../../apps/app/src/core/application/tags/TagOperations.ts): canRename/isNameTaken, rename(oldName,newName,{merge?}), restyle, checkNewTagName, declare(name,{icon?}), removeFromNotes, countUnusedTags, deleteUnusedTags, runAutomaticCleanup, deleteDefinition, deleteTag, updateMetadata. See [Tags](../product/tags.md) for batch/result and cleanup semantics.

[TaskOperations.ts](../../apps/app/src/core/application/task/TaskOperations.ts): create(pageId,title,dueDate?), tidyInbox(vaultRoot,inboxPageId), and selected-occurrence delete, duplicate, update(task,{title,dueDate}), toggleComplete, setDueDate, removeDueDate, setDate, clearDate, updateMetadata. Every selected action takes SourcedTask. All return Promise<void>. No alternate line lookup or persistent task record. See [Tasks](../product/tasks.md).

### Source and regression inventory

Representative existing suites: [draft lifecycle](../../apps/app/src/core/application/page/PageOperations.draftLifecycle.test.ts), [atomic saves](../../apps/app/src/core/application/page/PageOperations.atomicSave.test.ts), [body mutation](../../apps/app/src/core/application/page/PageOperations.mutateBody.test.ts), [rename references](../../apps/app/src/core/application/page/PageOperations.renameReferences.test.ts), [folder reference rewrite](../../apps/app/src/core/application/folder/FolderOperations.referenceRewrite.test.ts), [task provenance](../../apps/app/src/core/application/task/TaskOperations.test.ts), [tag batch](../../apps/app/src/core/application/tags/TagOperations.batch.test.ts). These are located at the pinned revision, not executed in this pass. The complete facade options, dependency/consumer map and per-clause acceptance still need review; the preserved original extraction is not an independent new contract.


## Contract summary

Application facades own capability policy, validation and lifecycle orchestration. PageOperations brokers live and closed body mutations, committed field channels, draft promotion and page actions; FolderOperations owns folder actions and field lifecycle. ResourceOperations and TagOperations own their respective policy boundaries; task actions consume sourced occurrences rather than independently locating lookalikes. WelcomeContentService provisions through approved create-only facade paths and the existing known-path ingress reconciliation. Persistence and admission stay with the existing owners, not facades or UI. See [document lifecycle](document-lifecycle.md), [persistence](persistence.md), [resource lifecycle](resource-lifecycle.md) and [read models](read-models.md).

## Reconciliation before cutover

[PageOperations](../../apps/app/src/core/application/page/PageOperations.ts) exposes committed-field observation, draft and deterministic-path opening, edit/flush lifecycle and mutation operations; title timing constants are 4,000/60,000 ms. [FolderOperations](../../apps/app/src/core/application/folder/FolderOperations.ts) exposes create, createFromSource, ensureReservedFolder, delete, rename, move, archive, restore, metadata and name/description lifecycle APIs; the original no-application-caller wording about folder move is stale. [ResourceOperations](../../apps/app/src/core/application/resource/ResourceOperations.ts), [TagOperations](../../apps/app/src/core/application/tags/TagOperations.ts), [TaskOperations](../../apps/app/src/core/application/task/TaskOperations.ts) and [WelcomeContentService](../../apps/app/src/core/application/welcome-content/WelcomeContentService.ts) are separate owners or collaborators, not bypasses. Preserve explicit domain distinctions and error reporting; assess the thin ResourceOperations forwarding surface against Rule 9 without silently changing it. Welcome installation approval and verification status must be reconciled separately from implemented source. Original per-page queue description is incomplete without ADR-083 scope admission. Complete facade signatures and dependency/test inventory remain open.

## Existing specification extraction

The following preserves the original sections of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

## 6. Application Layer — `PageOperations`

### Responsibilities
Own the entire lifecycle of a page as a single capability surface: the one file every caller (UI, shortcuts, future plugin/automation/API surfaces) calls for anything page-related — including, since [ADR-017](../adr/017-draft-page-lifecycle.md), the earliest phase of that lifecycle: an unpersisted draft that exists only as a `DocumentSession`, before it has a real `Vault` page.

### Public API

```ts
+ class PageOperations {
    open(pageId: string): Promise<void>;
    openDraft(options: CreatePageOptions & { type?: PageType }): Promise<string>;   // returns new draft id; no Gate/Vault call
    openAtPath(path: string, options: { type: PageType; title?: string }): Promise<string>;
    ensureAtPath(path: string, options: { type: PageType; title?: string }): Promise<string>; // non-activating resolve-or-create — ADR-044
      // resolve-or-draft for a known target path (Daily Notes' "Today", a future Calendar date)
    getDraft(pageId: string): DraftInfo | undefined;   // { folderId, type, title? } — undefined for a real page or an unknown id
    close(pageId: string): void;
    create(options: CreatePageOptions): Promise<string>;   // eager, immediate-persist — returns new pageId
    createFromSource(source: ShippedPageSource): Promise<CreateFromSourceOutcome>;
      // ADR-067 — the one narrow, system-triggered verbatim create (first-run welcome content). Enqueues exactly one
      // Gate 'create' with source.content unchanged; the page's id is the frontmatter id in source.content.
    save(pageId: string, markdown: string): Promise<void>;
    archive(pageId: string): Promise<void>;
    restore(pageId: string, options?: { onConflict?: 'inbox' | 'replace' }): Promise<RestoreOutcome>;
      // ADR-042: a taken original path returns { status: 'conflict' } instead of rejecting
    delete(pageId: string): Promise<void>;
    move(pageId: string, destinationFolderId: string): Promise<void>;
    rename(pageId: string, title: string): Promise<void>;
    getSession(pageId: string): DocumentSession | undefined;
    getLiveTitle(pageId: string): string | undefined; // ADR-081: dirty committed title only
    getLiveDescription(pageId: string): string | null | undefined; // ADR-081: null is intentional clear, undefined no override
    subscribeCommittedFields(listener: () => void): () => void; // ADR-081: synchronous committed-field observation
    mutateBody(pageId: string, transform: (markdown: string, source: DocumentRevision | PageSource, openedFrom?: PageSource) => string, options?: EditOptions): Promise<void>;
    getOpenedFromSource(pageId: string): PageSource | undefined;
    updateMetadata(pageId: string, patch: Partial<EditablePageMetadata>): Promise<void>;
      // description, icon, cover*, favorite, tags, aliases — Gate 'save' + metadata patch; may promote a draft (ADR-017)
    renameCustomProperty(pageId: string, key: string, name: string): Promise<void>;
      // ADR-036 — renames one custom frontmatter key on this page only
    removeCustomPropertyItem(pageId: string, key: string, index: number, value: string): Promise<void>;
      // ADR-036 — removes one item from a list custom property on this page only
    setCustomPropertyList(pageId: string, key: string, value: readonly string[]): Promise<void>;
      // ADR-036 — replaces a list custom property's whole value; an empty list is `key: []`, never a removed property
    setCustomPropertyValue(pageId: string, key: string, type: CustomScalarType, value: CustomScalarValue | null): Promise<void>;
      // ADR-036 amendment — sets (or, with null, clears while keeping its type) one scalar custom property on this page only
    addCustomProperty(pageId: string, name: string, property: NewCustomProperty): Promise<void>;
      // ADR-036 amendment — appends one typed custom property (empty or with a value) to this page's frontmatter only, (an entry after the existing ones, before the `properties` block, which is written last)
    addSystemProperty(pageId: string, key: PageSystemPropertyKey): Promise<void>;
      // ADR-036 — lists a system key in properties.visible (and lifts an explicit hide); its entry is where it is in the file — one is appended, as an empty list, only when the file has none; the value is never touched
    reorderProperties(pageId: string, keys: readonly string[], movedKey?: string): Promise<void>;
      // ADR-036 amendment (property ordering) — moves the property's whole frontmatter entry (a nested mapping with its key line) to its new place in one save; the physical order of the entries is the Properties list's order, properties.visible is untouched; an order that changes nothing writes nothing
    removeSystemProperty(pageId: string, key: PageSystemPropertyKey): Promise<void>;
      // ADR-036 — unlists a system key only; the value is preserved; the last thing to show returns the note to the never-configured state
    setPropertiesSectionHidden(pageId: string, hidden: boolean): Promise<void>;
      // ADR-036 — hiding writes only `properties.show: false`; showing removes the override; `show: true` is never written
    deleteCustomProperty(pageId: string, key: string): Promise<void>;
      // ADR-036 — removes the custom property's frontmatter key and value in one save; system properties cannot be deleted
    deleteAllProperties(pageId: string): Promise<void>;
      // ADR-036 — deletes every custom property and the whole `properties:` block in one save; system values untouched
  }
```

[ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `mutateBody()` is the one canonical, sanctioned entry point for **every** app-initiated body mutation — task completion/reopening, formatting commands, template insertion, bulk transforms, AI-assisted edits, and any future capability with the same shape. Page-not-found and archived-page checks run first, before either branch below, mirroring `save()`'s own check ordering and message text exactly — archived status is a `Vault`-domain fact, checked regardless of whether a session happens to be open. For ordinary edits (subject to ADR-084's narrow guarded maintenance exception below), dispatch then proceeds on whether a `DocumentSession` is currently open for `pageId`: if `documentRegistry.get(pageId)` returns a session, `transform` is applied to `session.currentRevision.markdown` and the result is committed via **`this.commitEdit(pageId, result)`** — never `session.commit()` directly. `commitEdit()` both commits the transaction and arms the existing `SaveCoordinator` autosave timer; calling `session.commit()` directly would commit the mutation but schedule no persistence for it, silently stranding it until an unrelated trigger happened to save the session later. `Vault`/the Gate are not touched by this branch — persistence follows the session's own existing save lifecycle (autosave or explicit save) from that point on, exactly as a keystroke-originated `commitEdit()` call already does. If no session is open, `transform` is applied to `vault.getPage(pageId).source.markdown` and the result is enqueued through the Gate's existing `'save'` kind directly (`PageOperations.save()` itself cannot be reused here — it requires an open session) — the same pattern this replaces at its one current call site (`TaskOperations.mutate()`). No feature facade (`TaskOperations`, or any future body-mutating facade) may read `Vault`/`DocumentRegistry`/`DocumentSession` directly to perform a body mutation — all such mutations go through this method.
[ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md): PageOperations owns the shared per-source relocation reference rewrite executor for internal and confirmed external page/folder moves. Reuse existing parser, exact-target mapping, session text, mutateBody, save and incomplete-result reporting. Existing asset reference policy owns asset-specific metadata; unproven resource identities do not authorise rewrites. Retain archive/restore eligibility and Markdown grammar. ADR-084 B2: a guarded reference body transform enters the existing Gate save kind with its complete reference guard and admitted source/base proof. For an open source, sample the live revision at dequeue and publish only the acknowledged installed revision through the existing session/save owners. No speculative ordinary autosave or retry. Concurrent source revisions/session replacement or competing saves refuse publication without discarding user text or advancing its stale base; report incomplete. Ordinary edits remain on the existing commitEdit/autosave path. Heading and asset/remote-image maintenance use this same guarded body path, never another page's requestSave loop.

[ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md): `createFromSource()` (here and on `FolderOperations`, §7) is the one narrow, singular, system-triggered, fixed-target workflow `ARCHITECTURE_RULES.md` rule 1's amendment allows to enqueue directly through the Gate — it is not a general-purpose creator, and it is not a bypass of the Gate. Its input, `ShippedPageSource`, is an opaque branded value that only the welcome-content folder (`core/application/welcome-content/`) can mint (enforced by `ShippedSource.test.ts`); its outcome is:

```ts
type CreateFromSourceOutcome =
  | { status: 'created'; id: string }
  | { status: 'skipped'; reason: 'id-exists' | 'path-exists' | 'parent-unknown' };
```

`rename()` is implemented (post-delete-navigation/rename consistency milestone), backed by the Gate's `'rename'` kind — same-parent path change only, mirroring `FolderOperations.rename()`'s shape exactly (ADR-024's interim `'rename-folder'` kind). Destination resolution lives in `MoveService.resolveRenameDestination` (Persistence Gate layer), not `PagePathResolver` (application layer) — the Gate must never depend upward on the application layer (rule 7), and every other page-destination resolver it already uses (`resolveArchiveDestination`, `resolveRestoreDestination`, `resolveMoveDestination`) lives in `MoveService` for the same reason.

[ADR-081](../adr/081-coherent-committed-page-reads.md): PageOperations owns the existing title and description edit channels, not Vault or Workspace. EffectivePageState reconciles their dirty values with durable fields, subscribes to settled committed-field changes, and exposes `getSnapshot(): number` (stable until its next notification) alongside `subscribe(listener: () => void): () => void`. The projection remains disposable, does not mutate either owner and does not change persisted path identity. ADR-081 M1b read contract: `BodySnapshot = Readonly<{ pageId: string; source: DocumentRevision | PageSource; markdown: string }>`; `EffectivePageState.getBodySnapshot(pageId: string): BodySnapshot | undefined`; `getBodyAnalysis(snapshot: BodySnapshot): Omit<PageAnalysis, 'aliases'>`. The source object identifies one immutable body. Analysis is lazily memoised by that object, using existing saved analysis for equivalent body text where available; aliases remain durable metadata. `MarkdownAnalyzer.scan<K extends keyof ScannedPageAnalysis>(kind: K, content: string): ScannedPageAnalysis[K]` selects the same extractor used by `analyze`; no new recognition semantics. Tasks, search and subsequent tag/reference consumers use the snapshot/analysis pair; action validation remains at the existing mutation/reveal boundary. Search ranking retains the exact candidate associated with each confirmed hit; page result mapping rejects obsolete source/metadata rather than combining it with a newer candidate. Product eligibility follows the accepted ADR. ADR-081 tag action safety: `EffectivePageState.getOpenTagUses(): readonly OpenTagUse[]`, where `OpenTagUse = Readonly<{ pageId: string; isDraft: boolean; names: readonly string[] }>`; current registry sessions (including non-view sessions for conservative safety) contribute current recognized inline spellings plus applicable durable frontmatter/draft descriptor tags. This is a disposable per-call read, not an index. `TagOperations` receives that existing projection as a required collaborator. Duplicate preflight and cleanup use durable facts plus current use; saved-note batch discovery retains archived pages and durable occurrences. A batch requiring draft rewriting returns an explicit incomplete result (`TagBatchSkipReason` includes `'unpersisted-draft'`, with empty path because no file exists) without forcing promotion, and callers must not navigate as if completed. Revalidate draft participation after awaited saved rewrites before moving/deleting definitions. This does not change the ADR-017 promotion contract or the existing semantic mutation entrypoint. Broader operation admission/concurrent definition changes remain M2. ADR-081 live tag read: `EffectivePageState.tags(): readonly Tag[]`, `getTagByName(name: string): Tag | undefined`, existing `getPagesByTag(name: string): EffectivePage[]` and `hasDraftForTag(name: string): boolean`, plus `getTagChildren(name: string): readonly TagChild[]` (note, source snapshot, independent frontmatter membership and grouped line contexts). A disposable per-projection-version overlay of durable index contributions and eligible session replacements supplies membership and unique-note counts including visible drafts; empty contributions remove saved membership. Archived pages and the managed Task Inbox are excluded from presentation; templates retain existing tag eligibility. Durable definition and first spelling preserved while eligible; safety reads stay conservative. No persistent index or new parser. `EffectivePageState.isBodySnapshotCurrent(snapshot: BodySnapshot): boolean` validates exact source identity or a proven unchanged initial durable-to-session opening. Tag reveal requests carry originating body snapshot; exact revision or unchanged durable-to-open source and matching editor text are required before applying a positional reveal. Semantic whole-tag requests may recompute current ranges at activation. ADR-081 completion of positional navigation: SearchResult carries optional snapshot: BodySnapshot (required by the producer for page/draft results, absent for folders/assets). Heading activation reads a current BodySnapshot, not raw Markdown alone. PendingEditorReveal requires the originating snapshot for every application request; optional rangeSpace: 'editor' marks search's already-normalized coordinates, otherwise raw source coordinates. The existing PageHost reveal boundary maps raw CRLF offsets to editor coordinates and validates exact source/initial-open identity and normalized editor text, refusing stale or malformed requests. Editor-local reveal API and history ownership remain unchanged. ADR-081 display completion: current committed fields supply resolved link/embed titles, suggestion labels, cover picker names and archive feedback without changing durable target matching, alias/local-label precedence, filename-style fallback or daily-note identity. The existing editor's tag-only invalidation input is generalized to presentationRevision, supplied by the current EffectivePageState version to the root editor and reference previews. The same refreshInlinePresentation effect updates inline, WikiLink, embed and existing table projections and mounted read-only note embeds parent-first. No document edit or new editor owner; measure coarse invalidation performance in M4.

[ADR-081 action provenance amendment, accepted 2026-11-29]: the existing body transform receives the actual immutable current `DocumentRevision` in the session branch or the `PageSource` of the actual dequeued Page in the Gate branch. `PageOperations.getOpenedFromSource(pageId: string): PageSource | undefined` exposes only the proven initial durable source of a session opened by that facade, while that exact durable source still exists and the initial revision remains unchanged. A weak identity association in the existing opening owner, not a new registry or state authority, supports this compatibility bridge. No equality-only or revision-number equivalence. `SourcedTask = Readonly<TaskOccurrence & { snapshot: BodySnapshot }>` is an Application read DTO; `EffectivePageState.getTasks(): readonly SourcedTask[]` and existing reference task rows carry their originating snapshots, not additional durable fields. All selected-occurrence TaskOperations methods (`delete`, `duplicate`, `update`, `toggleComplete`, `setDueDate`, `removeDueDate`, `setDate`, `clearDate`, `updateMetadata`) take `SourcedTask` in place of `TaskOccurrence`, preserving other parameters and return contracts. The existing resolver validates recognized original range/raw text/source page via TaskExtractor; exact source (or proven bridge) permits position, otherwise only a uniquely recognized matching task in both original and current source may relocate. No raw-line fallback or stale positional shortcut. Sidebar task and durable reference reveals carry their originating snapshots through the shared guarded reveal pipeline; group/collection navigation policy, editor transaction ownership, create, Tidy up and `mutateBodyAndSave` are unchanged.

ADR-081 current references: `ReferenceSource = { readonly snapshot: BodySnapshot; readonly edges: readonly GraphEdge[] }`; `EffectivePageState.getIncomingReferences(pageId: string): readonly ReferenceSource[]` reconciles eligible persisted open-view source contributions against the durable graph, including explicit empty replacements, and validates page-resolved fragment candidates against current target body analysis. Retained non-view sessions retain durable source eligibility in line with the existing task projection; no draft backlink linkability. The existing LinkResolver and retained durable PageIndex resolve target identity; current fragment recognition reuses the existing analyzer/matcher. Disposable resolution memo keyed by graph and source object, never a new authority, no graph rebuild on typing. Reference row classification, excerpt, source ranges and task action provenance come from the same snapshot; daily-note due associations use the existing effective task dataset filtered to persisted sources, and labels use the existing current page display rule. Existing resolved graph and durable write/rewrite policy unchanged.

### Internal collaborators
`- PagePersistenceCoordinator` (all writes), `- DocumentSession`/`- DocumentRegistry`/`- SaveCoordinator` (editing lifecycle, §9), `- PagePathResolver`, `- PageCreator` (id generation + document construction, shared between eager `create()` and a draft's first-persist), a private `- drafts` map (id → `DraftInfo`, ADR-017's non-Vault descriptor) and `- draftIdByDeterministicPath` map (path → id, so a second "open Today" reuses the already-open draft instead of minting a second one), `Vault` (read-only queries), `Workspace` (post-operation state updates, e.g. closing a deleted page), a Composition-Root-injected `- openFallbackPage: () => void` callback (ADR-025) — the same constructor-injected-hook shape as `FolderOperations`'s `prepareNavigation`, invoked only when `delete()` leaves `Workspace` with no active page/folder, so `PageOperations` can ask for a fallback page without knowing what it is.

### Lifecycle
Constructed once at the Composition Root. No internal state of its own beyond its collaborators — `DocumentRegistry` holds the actual per-page session state, and `PageOperations`'s own `drafts` map holds the non-Vault descriptor a draft needs before it has one.

### Invariants
- Every method that changes disk state calls exactly one `PagePersistenceCoordinator.enqueue`.
- `openDraft()`/`openAtPath()` never call the Gate or mutate `Vault` — [ADR-017](../adr/017-draft-page-lifecycle.md)'s Governing Principle ("navigation must never create durable knowledge") applies to every entry point, not just these two.
- `save()`, `updateDraftTitle()`, and `updateMetadata()` can each promote a draft to a real page — any committed, persistent, user-owned change (body, title, or an editable metadata field) does, per [ADR-017](../adr/017-draft-page-lifecycle.md)'s amendment — all three check `vault.getPage(pageId)`/`this.drafts.has(pageId)` and dispatch through the same private helper (`persistDraft`, extended with an optional metadata patch) `create()` uses, never a duplicated "resolve path, enqueue create" implementation. Each check is an optimistic guess about which Gate call to make, not a correctness guarantee — see §5's `create` invariant for where correctness against a racing second draft-promotion actually lives. Daily Note drafts (`deterministicPath` set) participate via `save()`'s body trigger and, per [ADR-017](../adr/017-draft-page-lifecycle.md)'s second amendment (Cover Image milestone), `updateMetadata()`'s trigger too, on a genuine committed metadata change — only `updateDraftTitle()` remains excluded, since a Daily Note's title is derived from its date and is never user-committed.
- `delete()`/`close()` have no existence check of their own ([ADR-017](../adr/017-draft-page-lifecycle.md) §5/§7): `delete()` enqueues `{kind:'delete'}` unconditionally, relying on the Gate's own abandon-if-missing guard, so a delete for a draft that was never persisted resolves harmlessly instead of racing an in-flight, not-yet-executed `create` for the same id.
- `delete()` uses ADR-083 admitted edit protection; the facade closes the session only after successful deletion or missing-draft abandonment. A refused deletion preserves surviving sessions and committed edit state.
- No method here ever calls `VaultFileSystem` directly.
- [ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md): `createFromSource()` writes `source.content` exactly as given (no `PageCreator`), enqueues exactly one Gate `create`, and refuses — returning `skipped`, never throwing, never enqueuing — when the id (read from the content's frontmatter) already resolves in the `Vault`, the path already resolves in the `Vault`, or `parentId` is not a live, non-archived `Vault` folder. The reads and the `enqueue` call share one synchronous turn (Vault mutation is synchronous), and the write runs under a queue slot that is never a page id (`shippedSourceQueueKey`), so the Gate's existing-id branch (a `create` for an id the `Vault` holds is dispatched as a save, §5) can never be taken, whatever changes after the checks; the write itself is create-only, so a file that appeared at the path meanwhile refuses it and is left unchanged. It never opens a draft or `DocumentSession`, never touches `Workspace`, and is not reachable from a UI control.
- [ADR-036](../adr/036-frontmatter-properties-aliases-and-custom-keys.md): `renameCustomProperty()` changes only the renamed key's text in this page's preserved frontmatter — its value lines and every other line stay byte-identical, and no other page is read or written. It rejects, with no write, an empty name, a canonical system key in any letter case (`OWNED_FRONTMATTER_KEYS`), a name the frontmatter reader can't read back as a key, or another key on the same page **ignoring letter case** (`Priority` and `priority` cannot coexist; a property may change only its own case) — the same `validateCustomPropertyName` rule the Properties UI checks for feedback, and the one rule `addCustomProperty()` uses. Aliases are never unique-checked anywhere. `removeCustomPropertyItem()` likewise changes only that one list item's text (a block-list line, or the flow list rewritten from its remaining items as written), and writes nothing when the item at `index` no longer has `value`. `setCustomPropertyList()`, `setCustomPropertyValue()` and `addCustomProperty()` follow the same shape (ADR-036 amendment): only that property's own lines change (an added property is appended after every existing line), every other line is byte-identical, no other page is read or written, and all five custom-property methods share one private `saveCustomFrontmatter` — the archived/unknown-page guard, then one Gate `'save'` with a metadata patch. A value is written only if it reads back as the declared type; an emptied number, date or url keeps its type as a `# type` comment on the key line (`due: # date`), an emptied list is `key: []`, and an emptied text value is `key:`, so clearing a value never changes a property's type. Removing a list's last item empties the list; it does not remove the property. The Properties model (ADR-036, final amendment): a system property (`tags`, `aliases`, `created`, `modified`) is displayed when its canonical key is listed in `properties.visible` — system keys only, matched ignoring letter case, rendered in the one canonical order — and listing or unlisting it never touches its value; a custom property is displayed because its frontmatter key exists and has no visibility of its own; the section is hidden only by an explicit `properties.show: false` (`show: true` is never written). All of it is kept as preserved raw lines under the reserved raw key `properties` (not an owned key, so the flat parser is unchanged), read and written only by `propertyVisibility.ts`, and every write to the block ends in `normalizePropertiesConfig`, which migrates an older block (a legacy `show: true`, `visible: []`, or custom entries in `visible`). With nothing to show the note is in the never-configured state — no `properties:` block. The operations are `addSystemProperty()`, `removeSystemProperty()` (unlists only), `setPropertiesSectionHidden()`, `deleteCustomProperty()` and `deleteAllProperties()`, each one Gate save built from the pure functions in `propertyLines.ts`; removing or deleting the last thing to show resets the listing in the same save. A `url` value is stored as an absolute `http(s)` URL — the one form the reader infers as `url` — and the URL editor and the write share that rule (ADR-036, "one URL rule").
- [ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `mutateBody()` never writes to `Vault`/the Gate when a `DocumentSession` is open for `pageId` — a `DocumentSession`, while open, is the exclusive owner of that page's current content, and every app-initiated body mutation must resolve through it rather than around it.

### Concurrency model
`PageOperations` itself holds no locks — all serialization is delegated to the Persistence Gate. Calling `save(id, a)` and `move(id, b)` concurrently from the UI is safe *because* both end up enqueued on the same per-page queue, not because `PageOperations` does anything special. `mutateBody()`'s session branch inherits `DocumentSession.commit()`'s own concurrency guarantees (§9) rather than the Gate's — no new concurrency primitive is introduced.

### Ownership
Owns page-lifecycle business rules (draft promotion, validation, session cleanup on delete). Must never own write-ordering (Gate), parsing (Ingest), or vault-wide state (`Vault`). [ADR-031](../adr/031-app-initiated-body-mutation-routing.md): `PageOperations` is also the sole owning broker for app-initiated body mutations — the decision of whether a given mutation targets the open `DocumentSession` or `Vault`/the Gate belongs here, in the same way every other "whether and how" decision for a page already does, and nowhere else (not `TaskOperations`, not any future body-mutating facade).

### Extension points
A new page-level capability (e.g., `duplicate`) is a new method here plus a new `PersistenceOperation` kind in the Gate — never a new standalone service file.

### Testing strategy
One test suite per method, plus integration tests that exercise a realistic sequence (create → save → archive → restore → delete) against the in-memory Platform double, asserting `Vault` state and `Workspace` state after each step.

### Example
```ts
const id = await pageOperations.create({ folderId, title: 'Untitled' });
await pageOperations.save(id, '# Hello');
await pageOperations.archive(id);

// ADR-017: navigation-triggered entry points open a draft instead —
// nothing exists in Vault or on disk until the first save.
const draftId = await pageOperations.openDraft({ folderId: null });
await pageOperations.save(draftId, '# My new note');   // first save persists it
```


---

## 6a. Application Layer — `WelcomeContentService`

### Responsibilities
Install the bundled welcome content into a completely empty Space opened from the Welcome Screen, and finish an interrupted install of it ([ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md)). It owns the workflow only — order, the per-Space ledger, resume, the outcome the failure toast is chosen from — and no capability: every page and folder write is made by `PageOperations.createFromSource` / `FolderOperations.createFromSource` / `FolderOperations.ensureReservedFolder`, each of which enqueues through the Gate. It enqueues nothing itself.

### Public API

```ts
+ class WelcomeContentService {
    install(): Promise<WelcomeInstallResult>;          // first-run install; starts only in an empty Vault with no ledger
    resumeIfNeeded(): Promise<WelcomeInstallResult | null>;   // null when the Space has no interrupted install
    verifyInstall(): Promise<WelcomeVerification | null>;     // null when there is no finished install to check
    markShown(): Promise<void>;                               // the Space is now visible: the ledger's `shown` becomes true
  }

type WelcomeInstallResult =
  | { status: 'installed' }
  | { status: 'skipped'; reason: 'not-empty' | 'already-started' }
  | { status: 'failed'; retry: 'scheduled' | 'none' | 'unknown' };

type WelcomeVerification =
  | { ok: true; checked: number }
  | { ok: false; checked: number; missing: readonly string[] };
```

### Internal collaborators
`PageOperations`, `FolderOperations`, `VaultSyncService.reconcileKnownPath` ([ADR-040](../adr/040-caller-triggered-reconciliation-for-app-created-files.md), for the image), `VaultFileSystem` (exclusive directory creation, the create-only image write and the ledger), the bundled manifest (`welcomeContentManifest.ts`, the one module that owns the glob), and the ledger (`WelcomeInstallLedger.ts`, the `welcomeInstall` key of `.clutter/workspace.json`, written through `mergeAndWriteWorkspaceStateFile`).

### Lifecycle
Constructed once by the Composition Root in `attachVault()`, after `PageOperations`, `FolderOperations` and `Sync`. Called by `AppShell` through `prepareWelcomeSpace` (`app/spaces`) **before** a Space chosen or created in the Welcome dialog is handed to the UI or remembered: the Application is open (the running Gate and Sync make the writes) but not shown, and the Welcome dialog stays up with Create disabled. The gate asks the service to install for every Welcome Screen open ([ADR-070](../adr/070-welcome-content-is-provisioned-by-the-welcome-screen-entry-point.md)): a completely empty Space is populated, a Space holding anything is left untouched, and a Space whose own ledger says an install ever started is never populated again. It resumes an interrupted install from that ledger, and opens the Space only when the install it made is complete and `verifyInstall` confirms every manifest entry (25 for the shipped content today). A failure closes the gate: the Application is discarded, the registry is put back, the dialog shows the reason and its Create/open is the retry. A Space opened outside the Welcome dialog (sidebar selector, startup restore, recovery, switching) never installs or resumes anything.

### Invariants
- Every write is create-only: the Gate's create-only `create`/`create-folder`, exclusive directory creation, the never-replacing binary write. No replace code path exists. Nothing is ever overwritten, and an entry whose destination exists ends there (a refusal classified by type — `AtomicNotCommittedError.reason === 'destinationExists'` or a facade `skipped` — never by message or an `exists()` check).
- An entry is started at most once. The ledger's `completed` counter and `inFlight` flag mean a resume never writes an entry that is finished. For a Space the user has seen (`shown` true or absent) it also never writes the entry that was in flight at an interruption: it cannot tell never-written from deleted-since, and resolves that toward not writing, so a file the user deleted is never recreated (at most one note can then be missing). For a Space that has never been shown (`shown: false`, which only the first-run gate leaves) nobody can have deleted anything, so that entry is attempted again with the same create-only write. `markShown` sets `shown` when the gate opens the Space.
- A resume never continues against different bundled content (`plan`, a digest of every path and byte, must match) and never exceeds three attempts in total, the first install included.
- A retry is reported as `scheduled` only after the ledger recording it was written; a failed ledger write is `unknown`.
- `verifyInstall` checks every manifest entry (directories exist, `Templates` is the Vault's reserved folder, marker folders and notes are in the Vault under their shipped ids, the image has exactly its shipped bytes). A failed check is recorded as an abandoned install and never hidden.
- A `create`/`create-folder` the Gate abandons after writing (the Vault refused the entry, usually because Sync registered the same path first) is reported as `WrittenButNotRegisteredError`, with the path, the kind and the Gate's own reason, distinct from a write that failed.
- Folder entries are created only after an exclusive directory create succeeded for that path, so a `.folder.md` is only ever written into a directory this install created. A marker's text is loaded **before** that directory exists, so nothing yields between the exclusive create and the Gate write that would let the OS watcher have Sync register the folder first. `Templates/` is made only by `ensureReservedFolder` ([ADR-030](../adr/030-lazy-reserved-resource-materialization.md)).

### Concurrency model
Sequential and awaited, one entry at a time; two calls to the service never overlap. Gate writes inherit the Gate's own per-slot serialization.

### Ownership
Owns the install workflow and its ledger. Must never own page or folder persistence (the Gate), the decision of whether a page or folder may be created (the facades), or the decision to start an install (`app/spaces`: only the Welcome Screen's open sequence).

### Testing strategy
Against the real Gate, `Vault` and Sync over the production write stack with the in-memory atomic writer (create-only enforced), installing the actual shipped files: byte-identical content and ids, every guarantee of the recovery contract, every crash point, the notice mapping, and the source contracts (`ShippedSource.test.ts`, `welcomeContentTriggers.contract.test.ts`).


---

## 7. Application Layer — `FolderOperations`

### Responsibilities
The same lifecycle ownership as `PageOperations`, scoped to folders.

### Public API

```ts
+ class FolderOperations {
    open(folderId: string): Promise<void>;
    create(name: string, parentId: string | null): Promise<string>;
    createFromSource(source: ShippedFolderSource): Promise<CreateFromSourceOutcome>;
      // ADR-067 — enqueues exactly one Gate 'create-folder' with source.content as the folder's .folder.md, unchanged
    move(folderId: string, destinationFolderId: string): Promise<void>;
    rename(folderId: string, name: string): Promise<void>;
    delete(folderId: string): Promise<void>;
    archive(folderId: string): Promise<void>;
    restore(folderId: string): Promise<void>;
  }
```

`delete()` (ADR-024) is implemented, mirroring `PageOperations`'s equivalent one aggregate over. Folders have no `duplicate()` — unlike Notes, a Folder is never duplicable (product decision); `PageOperations.duplicate()` and the shared `VaultEntryDuplicator`/`VaultFileSystem.duplicate()` provider primitive remain Note-only consumers of ADR-028/ADR-029's duplicate mechanism. `archive()` (ADR-026) is implemented as of the folder-archive milestone: relocates the folder's entire subtree as a single directory move into the vault's reserved `Archive/` folder, mirroring `PageOperations.archive()`'s metadata-patch shape (`status`/`archivedAt`/`originalPath`/`originalParentId`) but reusing `Vault.moveFolder()`'s cascade instead of flattening, since a folder is a container, not a leaf (ADR-026 §2). Only the archived folder's own metadata changes; descendant folders/pages keep their own `status` untouched but are archived because they now sit inside `Archive/` — archived state is physical location, not `status` (ADR-026, final Archive-state amendment); `MembershipSelector.isEffectivelyArchived()` delegates to the Vault's path predicate. `restore()` is specified by ADR-026 but **not yet implemented** — its Gate kind, `Vault.restoreFolder()`, and `FolderPathResolver.resolveRestoreDestination` do not exist yet (ADR-026's implementation-sequencing amendment defers it to a follow-up milestone, mirroring how `move()` itself was deferred by ADR-024 until its own prerequisite UI existed).

[ADR-067](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md): `createFromSource()` follows §6's `createFromSource()` invariants for folders: `source.content` is written unchanged as the `.folder.md`, exactly one Gate `create-folder` is enqueued under a queue slot that is never a folder id, and it refuses (`skipped`) when the id already resolves in the `Vault` or `parentId` is not a live, non-archived `Vault` folder. `ShippedFolderSource` is only minted after the caller created the folder's directory exclusively, because the Gate's `create-folder` itself creates the directory non-exclusively and would otherwise add a `.folder.md` to a directory that was already there. `ensureReservedFolder('templates')` is unchanged and remains the only way `Templates/` is created.

`create()`'s `parentId` is nullable (null means the vault root), matching `Folder.parentId`'s own type (§3) and `PageOperations.create()`'s equivalent `folderId: string | null` (§6) — a folder facade that couldn't create at the root would be unable to express a state the domain model already allows. This was corrected here after implementation (see the `architecture-migration` branch's folder-creation work) found the original text disagreed with the domain model; a documentation correction, not a design change — no alternative was considered or rejected.

### Internal collaborators
`PagePersistenceCoordinator` (folder-scoped operations reuse the same Gate, keyed by folder id instead of page id), `Vault`, `Workspace`.

### Lifecycle, invariants, concurrency, ownership, extension points, testing
Identical pattern to `PageOperations` (§6), scoped to folders. Notably: `Vault.moveFolder`'s existing cascade logic (updating every descendant page's path) is invoked from here, through the Gate, not called directly by any UI code — today it's fully implemented but has no application-layer caller; this specification is what gives it one.

### Example
```ts
await folderOperations.create('Projects', null); // vault root
await folderOperations.create('Q1', projectsFolderId); // nested
await folderOperations.move(folderId, newParentId);
```


## Page and folder archive/delete orchestration

PageOperations.archive coalesces simultaneous requests for one page and removes the promise when settled. Capture structural target ids before flushing; request body, title and description saves for persisted targets, then assert no dirty, Saving or SaveError channel. FolderOperations.archive captures the root and descendant folder/page/resource ids; flush all affected persisted page channels (including closed-page fields), plus each folder name and description channel. The final synchronous assertReady is supplied to the Gate, not replaced by an earlier successful flush. Folder archive/restore allow abandoned result; PageOperations reports abandoned archive/restore as missing page.

Page restore returns a conflict without modification when the original target is occupied; Move to Inbox ensures Inbox and uses collision-free Move resolution. Replace explicitly trashes the occupying page via delete(allowActive: true), then issues restore again. These are separate operations; a later restore failure does not undo the occupant's Trash move. Missing original provenance maps to needs-destination; folder/resource facade rejects RestoreNeedsDestinationError instead. Explicit null is a root destination request subject to existing move rules. Archived Daily Note title/type stays derived until restored, with the ADR-042 consumer amendments preserved.

Delete is not archive preflush: it carries expected target identities, normally requireArchived, and intentionally discards remaining edits only when removal succeeds. On Page deletion, if result is not deleted and the page survives, return without cleanup. Ordered abandonment for a never-persisted draft still closes it, cancels timers and clears draft/field state. Successful delete clears derived state and navigation through existing owners. Folder deletion closes descendant sessions and emits deletion callbacks only for folder-deleted; navigation and field cleanup follow actual missing identities, not assumed subtree disappearance. Preserve active surviving views. The allowActive option is not a general user-facing permission; the page restore replacement is the explicitly approved use. See [Gate matrix](persistence.md#page-and-folder-mutation-matrix) and [structural edit protection](document-lifecycle.md#structural-edit-protection).

For normal page Move/Rename, capture referencing ids and old path under admitted resolution, and use the actual installed destination (including possible race-time suffix) in guarded follow-up; Move also reconciles kind: template through metadata-only intent. Explicit sibling collision preflight raises NameTakenError; it does not establish immunity to later disk collisions. The older description of all title collisions as general save errors is superseded by the channel-specific NameTakenError treatment. Folder rename shares move-folder, not a separate writer. Retain [page archive/restore](../../apps/app/src/core/application/page/PageOperations.archiveRestore.test.ts), [atomic save](../../apps/app/src/core/application/page/PageOperations.atomicSave.test.ts), [duplicate](../../apps/app/src/core/application/page/PageOperations.duplicate.test.ts), [folder operations](../../apps/app/src/core/application/folder/FolderOperations.test.ts) and [folder references](../../apps/app/src/core/application/folder/FolderOperations.referenceRewrite.test.ts) as existing regression sources; no execution in this preparation pass.

## Confirmed external relocation reference maintenance

[ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md) and the [Sync receipt proof](sync.md#external-reference-receipt-proof-adr-084) distinguish physical fact from application write intent. Application captures PageOperations.captureExternalRelocationReferences before a proven transition; it snapshots saved page candidates and current session text for source discovery, not as a later write payload. After scope/lane release the composition seam registers continuation in existing trackWrite synchronously, then asserts no root loss or sealed Space before executing. An already-admitted observation may finish during quiescing; close drains Sync, registered work and Gate together. No detached writer or additional queue.

Use existing mapping/rewrite helpers and exact current identity/path. Unrepresentable targets are excluded and their affected sources reported unsupported-title; no broad text substitution or second parser. External guard uses root footprint, synchronous lifecycle/model checks and validateAdmitted that independently proves actual endpoints/identity. It enables convergeIdentical only for conditional provider proof of the full serialized intended document. Do not infer identical convergence from matching body alone. Sources are transformed from current live text or actual dequeued durable source, not stale baseline. A missing reference is no-op. Existing internal page/folder/heading/asset guards share the durable mutation boundary; no speculative editor commit followed by ordinary unguarded autosave.

The B2 amendment specifies publication only after proven installation, while exact captured session/revision/base are still current and no competing direct save intervened. A concurrent edit or replaced/disposed session can leave disk installed but local publication incomplete: retain newer local content and old inspected base, do not merge or retry blindly. The source mutation guard revalidates at actual admitted write. A failed/uncertain replacement must not publish a speculative maintenance revision. ReferenceRewriteSummary reports rewritten ids, skipped and failed sources and complete; post-move failure cannot roll back external physical change. Existing feedback is reused. Preserve actual source and parser eligibility, aliases/labels/fragments and code/literal exclusions; no expansion of grammar.

[Application.externalRelocationReferences.test.ts](../../apps/app/src/core/application/Application.externalRelocationReferences.test.ts) has located cases for dirty live source, compound folder paths, internal echo, unsupported targets, close/drain/root-loss boundaries, two conditional-provider compositions, full-byte metadata mismatch and unsupported external binary identity. Independent simulated conditional providers prove intent and outcome accounting, not native cross-process lock or power-loss safety. [Page reference helper](../../apps/app/src/core/application/page/pageReferenceRewrite.test.ts) and [folder reference suite](../../apps/app/src/core/application/folder/FolderOperations.referenceRewrite.test.ts) are adjacent coverage. No new runtime or packaged test execution. Do not claim every rapid move, native watcher event, or reference form verified by this crosswalk.
