# Cross-subsystem sequences and specification amendments

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Contract summary

Sequence views explain how existing owners collaborate; they are not independent authority for APIs or policy. Startup, Save, Create, Draft promotion, Delete, Rename, Move, Archive and external change need to show the actual current owning contracts and admission boundaries. Task amendments describe managed Markdown source, list-only task collections and grouping. See [composition root](composition-root.md), [persistence](persistence.md), [application](application.md), [read models](read-models.md) and [sync](sync.md).

## Reconciliation before cutover

The preserved diagrams/prose reflect successive historical amendments and are not all current. Rebuild the final diagrams using verified startup options, lazy reserved resource materialization, exact conditional write/acknowledgement, draft rules, independent external observation and post-release reference maintenance. Preserve task Inbox recovery and date grouping amendments (ADR-074/076/077/078); move the current normative clauses into the appropriate subsystem/product owners after verification. The historical rationale about future CI enforcement is not evidence of configured CI or branch protection. Preserve original evidence in archive without copying historical predictions into the final contract.

## Current sequence correction index

These short sequences are ownership views over the source-checked contracts; the historical exact diagrams below remain traceable rather than a second current API.

| Sequence | Current contract owners and ordering |
| --- | --- |
| Startup | Application.bootstrap wires provider/scan/build/actual Gate and services; open starts watcher then restore or today's resolve/draft; recovery/session attach afterwards. See [composition root](composition-root.md). |
| Save | PageOperations commits/schedules; SaveCoordinator captures revision; Gate resolves current admitted path and dequeued base; Platform conditional native write; install and acknowledge exact revision/base; retain dirty newer edits. See [document lifecycle](document-lifecycle.md), [persistence](persistence.md), [durability](durability.md). |
| Metadata save | Existing scalar/property facade -> queued metadata transform over actual Page -> same Gate save, preserving latest body. No old captured body snapshot. |
| Create/draft | Existing PageOperations create or acquire single draft; first meaningful persistence uses existing create path and lazy reserved chain; registry id and durable identity reconciled. No startup scaffolding. See [application](application.md). |
| Delete | Existing aggregate policy, admitted dequeue-time archive proof; native Trash succeeds before domain removal. No hard-delete fallback. |
| Rename/move/archive | Facade flush/protect -> Gate complete path scope and proof -> physical mutation/install/reconciliation -> existing guarded reference follow-up where authorized; report partial failure separately. |
| External change | Watcher hint -> shared admission and current endpoint observation -> Sync install -> release -> confirmed relocation fact to existing Application reference owner; no duplicate ingress/recovery intent. See [sync](sync.md). |
| Task Inbox | Managed internal Markdown source; Tidy up receipts and exact guarded source/destination writes via existing broker; no second task store. See [tasks](../product/tasks.md). |

This table is not sufficient to retire original detailed sequences: exact calls, failure paths, state transitions and all embedded clauses need individual migration dispositions. Do not revive old unconditional startup creation, broad index rebuild, stale captured save, self-write suppression or old task tab routes.

## Existing specification extraction

The following preserves the original sections of the [frozen specification](../architecture-specification.md), including historical wording and examples, with relative decision links adjusted for this location. These are temporary working blocks; reconcile every API and clause before replacing the original.

## Sequence Specifications

Each sequence lists the exact call chain implementers should produce. `Gate` = Persistence Gate, `Ops` = `PageOperations`/`FolderOperations`.

### Startup

> Amended by [ADR-014](../adr/014-phase4-composition-root-and-navigation-cleanup.md): the version of this sequence below (a "minimal Gate" running before the Vault exists) was internally inconsistent with §5's own invariant that the Gate requires a `Vault` to construct. The sequence below is the corrected version — no minimal Gate, `attachVault()` called internally by `bootstrap()` rather than by `AppShell`.
>
> Further amended by [ADR-017](../adr/017-draft-page-lifecycle.md): `DailyNoteService.ensurePage()` (the step that created today's note through the Gate during `bootstrap()`) is retired. Navigation must never create durable knowledge — not even at boot — so resolving today's note moves entirely into `open()`, as a resolve-or-draft call.
>
> Further amended by [ADR-019](../adr/019-retire-boot-time-daily-note-scaffolding.md): `DailyNoteService.ensureDirectoryForToday()` (the disclosed, temporary directory-scaffolding step ADR-017 §9 retained) is retired now that Daily Note folder materialization happens entirely at persist time (`DailyNoteService.ensureFolderChain`, called from `PageOperations.persistDraft` — see §6). `bootstrap()` no longer does anything Daily-Notes-specific, and `open()` computes today's deterministic path itself at call time instead of reading a `todayNotePath` field `bootstrap()` used to precompute.
>
> Further amended by [ADR-030](../adr/030-lazy-reserved-resource-materialization.md): the `VaultInitializer.initialize(rootPath) [ensure reserved folders]` step this sequence previously listed here is removed — no file named `VaultInitializer` exists, and no reserved resource (any entry in `RESERVED_RESOURCES`: `.clutter`, `Daily Notes`, `Archive`, `Inbox`, `Templates`, or the two reserved files) is ever materialized eagerly at boot. This generalizes ADR-019's Daily-Notes-specific finding to a standing rule: **defined ≠ materialized** — a reserved resource being declared in `RESERVED_RESOURCES` never implies it exists on disk or in `Vault`. `bootstrap()`'s scan simply discovers whichever reserved resources happen to already exist, exactly like any other vault content; a missing one is an ordinary, unremarkable state, not an error condition to correct at boot. Each reserved resource is materialized only at the moment some feature actually requires it, through exactly one of two sanctioned primitives: `FolderOperations.ensureReservedFolder(id)` (Vault-domain reserved folders — Daily Notes, Archive, Inbox, Templates) or `ensureClutterDirectory` (`.clutter`, which is filesystem-only and never a Vault `Folder`). No other reserved-resource creation path is permitted anywhere in the codebase.

```
AppShell
  → Application.bootstrap(rootPath)
      → Platform: construct LocalFileSystem (atomic provider when enabled)
      → Ingest: VaultScanner.scan(rootPath) → VaultBuilder.build(scanResult) → Vault
          [no reserved-resource materialization step — see ADR-030 above]
      → Application.attachVault(vault)   [called internally here, not by AppShell —
        open() needs pageOperations constructed before its resolve-or-draft call]
          → construct full Gate, PageOperations, FolderOperations, NavigationRouter,
            Sync (Sync subscribes to the watcher here, not before — no events are
            meaningful before the Vault exists)
  → Application.open()
      → watcher.start(rootPath)
      → path = DailyNotePath.absoluteFrom(vault.root, today)   [computed here, not
        read from a bootstrap-time field]
      → vault.getPageByPath(path)
          → [found]      pageOperations.open(todayPage.id)
          → [not found]  pageOperations.openAtPath(path, { type: 'daily-note' })
              [opens an unpersisted draft — no Gate call, no Vault call. Title
              defaults to the filename (minus .md), folderId resolved from
              whatever the scan found for that month, if anything. Persists only
              on the first save(), through the ordinary draft-promotion path
              (§6), which materializes the year/month Folder chain at that point
              via DailyNoteService.ensureFolderChain — not before.]
  → AppLayout renders, PageHost shows today's note (real or draft)
```

### Save

```
MarkdownEditor.onBlur(content)
  → PageOperations.save(pageId, content)
      → vault.getPage(pageId) → [undefined] this is a draft's first save — see
        "Draft" sequence below, persistDraft() handles it instead of the rest
        of this sequence
      → DocumentSession.commit(new DocumentTransaction(content)) → DocumentRevision
      → SaveCoordinator.beginSave()
      → Gate.enqueue(pageId, { kind: 'save', content })
          → FrontmatterSerializer.serializeDocument
          → VaultFileSystem.writeFile
          → FrontmatterParser.parse (re-read)
          → PageRebuilder.rebuild
          → Vault.replacePage → notify()
      → SaveCoordinator.completeSave()
      → DocumentSession.markSaved(newRevision)
```

`shouldPromoteDraft`/`promoteDraftToActive`, named here in earlier revisions of this spec, were never built (ADR-012: no `'draft'` `PageStatus` existed to promote from). [ADR-017](../adr/017-draft-page-lifecycle.md) gives the underlying idea its real, shipped shape — not a status-promotion step inside `save()`, but the `vault.getPage(pageId)` branch above, dispatching to an entirely different Gate call.

### Create

```
UI "New Note" action
  → PageOperations.create({ folderId, title })
      → PagePathResolver.createNotePath(folderId, title)  [collision-free path]
      → PageCreator.create() → { id, content }
      → Gate.enqueue(newPageId, { kind: 'create', path, content })
          → VaultFileSystem.writeFile
          → FrontmatterParser.parse
          → PageBuilder.build
          → Vault.addPage → notify()
      → Workspace.openPage(newPageId)
  → returns newPageId to caller
```

Eager, immediate-persist entry point for non-interactive/programmatic callers ([ADR-017](../adr/017-draft-page-lifecycle.md) §6) — UI entry points ("New Note", "Today") use the Draft sequence below instead.

### Draft (open, then first save promotes it)

```
UI "New Note" action
  → PageOperations.openDraft({ folderId, title? })
      → PageCreator.generateId()   [no content built yet — nothing to build for]
      → DocumentRegistry.open(id, '')   [no Vault call, no Gate call]
      → Workspace.openPage(id)
  → returns draft id to caller

UI "Today" / Calendar date action
  → PageOperations.openAtPath(path, { type, title? })
      → vault.getPageByPath(path) → [found] PageOperations.open(existing.id), done
      → [not found] reuse the already-open draft for this exact path, if any
        (draftIdByDeterministicPath) — otherwise mint a new one, same as
        openDraft() above, with folderId resolved from path's directory and
        title defaulted to the filename (minus .md) if none given

MarkdownEditor.onBlur(content)   [first save for a draft id]
  → PageOperations.save(pageId, content)
      → vault.getPage(pageId) → undefined
      → DocumentSession.commit(...) → DocumentRevision
      → SaveCoordinator.beginSave()
      → persistDraft(pageId, revision.markdown)   [shared with create() — Rule 4]
          → PagePathResolver.createNotePath(...)   [or the draft's stored
            deterministic path, if opened via openAtPath — never both]
          → PageCreator.buildContent(id, type, body)   [same id the draft
            already had — never a new one]
          → Gate.enqueue(pageId, { kind: 'create', path, parentId, content })
              → runCreate's dequeue-time existence guard (§5) — normally a
                no-op here, since nothing raced this first persist
              → VaultFileSystem.writeFile → FrontmatterParser.parse →
                PageBuilder.build → Vault.addPage → notify()
      → SaveCoordinator.completeSave()
      → DocumentSession.markSaved(newRevision)
```

### Delete

```
UI "Delete" menu item
  → PageOperations.delete(pageId)
      → Gate.enqueue(pageId, { kind: 'delete' })   [admitted edit hold during physical delete]
      → DocumentRegistry.close(pageId)   [only after successful removal or missing-draft abandonment]
          → [pageId resolves in Vault]  VaultFileSystem.trashFile (ADR-072: to the OS Trash) →
            Vault.removePage → notify()
          → [pageId does not resolve]  abandoned — no disk write, no error
            surfaced to the caller (ADR-017 §5/§7): a delete for a draft
            that was never persisted is indistinguishable, from here, from
            deleting an already-gone real page, and both are harmless no-ops
      → Workspace.closePage(pageId)   [restores a previously-open page if
        one exists — Workspace's own navigation-history job, unchanged]
      → [Workspace.activeView is still null after that]
          → the Composition-Root-injected openFallbackPage callback
            (ADR-025) — PageOperations never decides what the fallback
            page is, only that one must be opened when deleting left none
```

### Rename

```
UI title edit, onCommit(newTitle)
  → PageOperations.rename(pageId, newTitle)
      → Gate.enqueue(pageId, { kind: 'rename', title: newTitle })
          → FrontmatterSerializer.serializeDocument (frontmatter title field only,
            content and path unchanged)
          → VaultFileSystem.writeFile
          → FrontmatterParser.parse → PageRebuilder.rebuild
          → Vault.replacePage → notify()
```

### Move

```
UI "Move to…" action, destinationFolderId
  → PageOperations.move(pageId, destinationFolderId)
      → Gate.enqueue(pageId, { kind: 'move', destinationFolderId })
          → MoveService.movePage(current, computed-destination)
              → VaultFileSystem.createDirectory (if needed)
              → VaultFileSystem.moveFile
          → Vault.updatePagePath → notify()
```

### Archive

```
UI "Archive" action
  → PageOperations.archive(pageId)
      → Gate.enqueue(pageId, { kind: 'archive' })
          → MoveService.movePage(current, Archive/...)
          → Vault.updatePagePath
          → FrontmatterSerializer.serializeDocument (status: archived)
          → VaultFileSystem.writeFile
          → FrontmatterParser.parse → PageRebuilder.rebuild
          → Vault.replacePage → notify()
```

### External file change

```
OS file event → notify (Rust) → vault_watcher.rs classify + rename-pair
  → Tauri emit('vault:file-change')
  → LocalFileSystemWatcher → VaultSyncService (admit and inspect actual disk state)
      → VaultSyncCoordinator.enqueue(path, handler)
          → [created]  Ingest.build → Vault.addPage
          → [changed]  writeParseRebuildReplace-equivalent read path:
                       Ingest.parse → PageRebuilder.rebuild → Vault.replacePage
          → [deleted]  tracked page's file gone: look for the same frontmatter id at an untracked path
                       → found: Vault.updatePagePath (entry, tab and session kept); not found: Vault.removePage
          → [moved]    Vault.updatePagePath (validated destination; refusal reconciles both endpoints)
          → reconcileArchiveMetadata (if the move crossed the Archive/ boundary)
          → reconcileTemplateMetadata (if the page is in/out of Templates/ — ADR-041; also after a rebuild and at startup)
      → Vault.notify() → React re-renders
```


---

## Why This Stays Coherent After 300 More Features and 1,000 More Commits

**Every new feature answers "where does this go?" in one step, not several.** There are exactly two kinds of new work: a new verb on an existing aggregate (goes on `PageOperations`/`FolderOperations`, backed by a new `PersistenceOperation` kind if it writes) or a new aggregate entirely (Templates, Attachments, whatever the product grows into — gets its own `*Operations` facade following the identical shape: open/create/mutate/delete, backed by the same Gate). There is no third option, which is exactly what prevents the six-way fragmentation this project already lived through once from recurring — a contributor under deadline pressure has nowhere convenient to bolt on a bypass, because the "convenient" path (add a method to the facade they already have open) is also the correct one.

**The concurrency guarantee is centralized, so correctness doesn't degrade as surface area grows.** Today's actual bug risk was three independently-reasoned write paths. In this spec there is exactly one queue (§5) that every write funnels through, regardless of which of the 300 future features triggered it. Adding a feature must retain the same identity ordering and ADR-083 shared path-scope admission before domain-affecting disk work; per-id queues alone are insufficient for overlapping subtrees and Gate/Sync interleavings.

**Layers only point downward, and that's mechanically checkable, not just documented.** The dependency diagram in the target document has one direction. An ESLint boundary rule (already precedented in this project's own git history) can enforce "nothing outside `vault/persistence` and `vault/sync` imports `Vault`'s mutation methods" and "nothing outside `application/` imports a concrete `PagePersistenceCoordinator`." That turns architectural drift from something a code reviewer has to notice into something CI rejects — the single biggest reason the current six-service fragmentation was able to happen unnoticed for months.

**Speculative work is contained, not eliminated, by an explicit rule rather than vigilance.** The knowledge graph, embeds, and aliases are allowed to exist ahead of their UI — that's not forbidden — but Coding Rule 4 makes "no new unconsumed machinery" a review-time question with a yes/no answer, rather than a judgment call that erodes gradually. 300 features from now, there will likely still be some ahead-of-need code; the rule keeps it bounded to deliberate, named exceptions instead of an accumulating pattern.

**The parts that were already correctly scoped don't move, so the surface area that could regress is smaller than it looks.** Platform, Vault Ingest's parsing rules, `Vault`'s core mutation methods, and `Workspace` are unchanged by this specification. A design that touches everything to fix a fragmented sixth of the codebase would spend the next year re-earning trust in parts that already worked; this one spends its migration budget exactly where the review found the actual problem and leaves the rest alone, which is also why five out of six months of the migration plan in the target document are additive (ship Move, ship Delete, ship Restore) rather than corrective.

**The specification is falsifiable, not aspirational.** Every invariant above names its enforcement mechanism (a lint rule, a specific test, or an explicit code-review checklist item) rather than stating a hope. A specification whose rules can't be checked decays the same way the current `NavigationService` decayed from "the future API" into "half of it throws" — nobody was ever forced to notice the gap opening. This one is designed so the gap between spec and code shows up in CI before it shows up in a review document a year from now.

---

## Task Inbox amendment (ADR-074)

[ADR-074](../adr/074-task-inbox-and-default-task-location.md) adds one managed Markdown source at `.clutter/inbox.md` to the existing Page/task pipeline, without making `.clutter` a Folder or another task store. It defines source visibility, scanner/Sync exceptions, creation preferences, and recoverable transfer metadata.

PageOperations additionally exposes `mutateBodyAndSave(pageId: string, transform: (markdown: string) => string): Promise<void>`: the existing body broker plus a verified Durable boundary that rejects when the expected content has not been persisted. Closed-document body transformations use an optional `transform: (markdown: string, source: PageSource) => string` on the existing Gate save operation, evaluated against the latest source at dequeue time; open-session edits retain synchronous commit behavior. Concurrent `ensureAtPath` calls for the same path share one promise. TaskOperations adds `tidyInbox(vaultRoot: string, inboxPageId: string): Promise<void>`; it owns transfer policy, uses the existing extractor/insertion semantics and only writes through PageOperations. No new PersistenceOperation kind or filesystem writer is added.

`PageOperations.isTaskInbox(pageId: string): boolean` classifies the managed source for TaskOperations; it reads source identity only, never body content. The pending-transfer edit guard applies exclusively to that source, so ordinary notes containing example recovery-comment text keep their existing behavior.

---

## Task collection date grouping (ADR-076)

[ADR-076](../adr/076-task-collections-group-by-due-date.md) extends the existing collection presentation contract: `CollectionViewConfig.groupBy?: 'none' | 'dueDate'` is persisted by `CollectionViewConfigStore.update` in its existing metadata key. The resolver exposes grouping only for tasks, defaulting to None. List and Table consume one shared due-date grouping calculation; the generic table accepts optional `{ id, header, rows }` groups without importing task or sidebar code. Task membership, identity, editing and persistence APIs are unchanged.

`ResolvedCollectionView.disabled?: readonly PropertyId[]` describes properties temporarily unavailable in a view. Grouping tasks by Due date excludes `dueDate` from `visible` and disables its unchecked Properties option, preserving the stored visibility choice for ungrouped layouts. Properties, Group by and Display reuse the existing replacement-submenu mechanism, in that order above Sort by.

---

## List-only task collections amendment (ADR-076, 2026-11-15)

Tasks and Inbox support only List. The existing collection resolver falls back from obsolete saved layouts without changing persisted preferences. Optional `configurableProperties` on collection definitions and resolved views defaults to enabled; Tasks and Inbox disable the Properties menu. Layout choices are hidden for a single supported layout. Group by and Display use flat menu sections above Sort by, superseding the task submenu policy above. Due-date grouping still suppresses the row due date without overwriting its saved visibility. Other collection layouts and task storage APIs are unchanged.
