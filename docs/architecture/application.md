# Application facades

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved specifications, decisions and mandatory governance remain in force until the owner approves the coordinated cutover. Do not change runtime behaviour to resolve a discrepancy in this draft.

## Current facade contract crosswalk — pinned source

The source signatures below correct older API descriptions in the linked binding frozen specification. They are not proposed new APIs. Retain the full original specification and accepted amendments until all remaining methods, dependency boundaries and callers are reconciled.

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

Representative existing suites: [draft lifecycle](../../apps/app/src/core/application/page/PageOperations.draftLifecycle.test.ts), [atomic saves](../../apps/app/src/core/application/page/PageOperations.atomicSave.test.ts), [body mutation](../../apps/app/src/core/application/page/PageOperations.mutateBody.test.ts), [rename references](../../apps/app/src/core/application/page/PageOperations.renameReferences.test.ts), [folder reference rewrite](../../apps/app/src/core/application/folder/FolderOperations.referenceRewrite.test.ts), [task provenance](../../apps/app/src/core/application/task/TaskOperations.test.ts), [tag batch](../../apps/app/src/core/application/tags/TagOperations.batch.test.ts). These are located at the pinned revision, not executed in this pass. The complete facade options, dependency/consumer map and per-clause acceptance still need review; the linked original specification retains its applicable binding clauses.


## Contract summary

Application facades own capability policy, validation and lifecycle orchestration. PageOperations brokers live and closed body mutations, committed field channels, draft promotion and page actions; FolderOperations owns folder actions and field lifecycle. ResourceOperations and TagOperations own their respective policy boundaries; task actions consume sourced occurrences rather than independently locating lookalikes. WelcomeContentService provisions through approved create-only facade paths and the existing known-path ingress reconciliation. Persistence and admission stay with the existing owners, not facades or UI. See [document lifecycle](document-lifecycle.md), [persistence](persistence.md), [resource lifecycle](resource-lifecycle.md) and [read models](read-models.md).

## Reconciliation before cutover

[PageOperations](../../apps/app/src/core/application/page/PageOperations.ts) exposes committed-field observation, draft and deterministic-path opening, edit/flush lifecycle and mutation operations; title timing constants are 4,000/60,000 ms. [FolderOperations](../../apps/app/src/core/application/folder/FolderOperations.ts) exposes create, createFromSource, ensureReservedFolder, delete, rename, move, archive, restore, metadata and name/description lifecycle APIs; the original no-application-caller wording about folder move is stale. [ResourceOperations](../../apps/app/src/core/application/resource/ResourceOperations.ts), [TagOperations](../../apps/app/src/core/application/tags/TagOperations.ts), [TaskOperations](../../apps/app/src/core/application/task/TaskOperations.ts) and [WelcomeContentService](../../apps/app/src/core/application/welcome-content/WelcomeContentService.ts) are separate owners or collaborators, not bypasses. Preserve explicit domain distinctions and error reporting; assess the thin ResourceOperations forwarding surface against Rule 9 without silently changing it. Welcome installation approval and verification status must be reconciled separately from implemented source. Original per-page queue description is incomplete without ADR-083 scope admission. Complete facade signatures and dependency/test inventory remain open.

## Existing specification extraction

The former temporary extraction is now a direct reference to the full relocated binding specification. All original clauses, diagrams, examples and applicable amendments remain there; the source crosswalk in this page does not supersede an accepted decision. Consult the original sections together with later accepted ADRs:

- [6. Application Layer — PageOperations](frozen-specification.md#6-application-layer--pageoperations)
- [6a. Application Layer — WelcomeContentService](frozen-specification.md#6a-application-layer--welcomecontentservice)
- [7. Application Layer — FolderOperations](frozen-specification.md#7-application-layer--folderoperations)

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
