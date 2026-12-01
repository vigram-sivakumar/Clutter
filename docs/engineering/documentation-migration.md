# Repository documentation migration map — file-level inventory

> **Migration evidence — not an implementation authority.** Inventory and earlier checkpoint sections describe the pinned baseline `3768345ac2af63ced653088d256f192f3f714501` and historical plans. All 67 original full records have since been relocated or archived, with three approved compatibility pointers; see the final relocation checkpoint and [review ledger](../documentation-restructure-review.md). Binding relocated records and accepted amendments remain in force. No final authority transition or promotion is inferred.

## Scope and authority

Complete file-path inventory from the untruncated recursive tree of main at the pinned baseline (3,165 tree entries). All 161 existing files under docs/ are included, including 83 numbered ADRs and 18 editor-research files. Also 13 repository Markdown documentation/discovery paths outside docs/ (excluding bundled welcome Markdown and font notices). The 25 bundled welcome Markdown files, their associated media and font notices remain protected at existing paths; no runtime/product-content migration. The pinned repository has no tracked SKILL.md or nested AGENTS.md/CLAUDE.md beyond root. .claude/launch.json and .cursor/settings.json are tool configuration, not agent skill definitions.

This is the **file-level proposed destination map**, not the complete clause/anchor/source-reference map or approval to retire anything. Target names below are relative to docs/ unless a repository path is explicit. A target directory denotes multiple owners awaiting exact allocation, not a single replacement file. Existing target files may be incomplete review drafts; planned targets are not yet links. At the initial inventory checkpoint, all source files remained in place; original-path inventory rows retain that baseline meaning. ADR identifiers stay stable; the candidate approach intentionally avoids needless ADR path churn. Historical documents may move as intact snapshots only after extracting all binding clauses and repairing every inbound/outbound reference. Choose final archive paths at the coordinated cutover; preserve original path/SHA, decision links and historical evidence. A compatibility pointer, where needed, must identify the new authority, not retain competing normative prose.

## Existing docs files

| Original path | Candidate treatment | Candidate destination | Retention / review requirement |
| --- | --- | --- | --- |
| [adr/001-single-persistence-gate.md](../adr/001-single-persistence-gate.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/002-capability-facades.md](../adr/002-capability-facades.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/003-vault-authoritative-model.md](../adr/003-vault-authoritative-model.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/004-lazy-projections.md](../adr/004-lazy-projections.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/005-navigation-router-scope.md](../adr/005-navigation-router-scope.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/006-workspace-separation.md](../adr/006-workspace-separation.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/007-platform-abstraction-scope.md](../adr/007-platform-abstraction-scope.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/008-composition-root-two-phase.md](../adr/008-composition-root-two-phase.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/009-delete-orphaned-packages.md](../adr/009-delete-orphaned-packages.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/010-retain-document-editing-engine.md](../adr/010-retain-document-editing-engine.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/011-phase1-persistence-gate-rescoping.md](../adr/011-phase1-persistence-gate-rescoping.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/012-phase2-application-layer-consolidation.md](../adr/012-phase2-application-layer-consolidation.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/013-phase3-move-backend-and-presentational-dedup.md](../adr/013-phase3-move-backend-and-presentational-dedup.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/014-phase4-composition-root-and-navigation-cleanup.md](../adr/014-phase4-composition-root-and-navigation-cleanup.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/015-phase5-ingest-merge-and-vaultpath.md](../adr/015-phase5-ingest-merge-and-vaultpath.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/016-phase6-cleanup-and-migration-close.md](../adr/016-phase6-cleanup-and-migration-close.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/017-draft-page-lifecycle.md](../adr/017-draft-page-lifecycle.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/018-document-editing-identity-decoupling.md](../adr/018-document-editing-identity-decoupling.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/019-retire-boot-time-daily-note-scaffolding.md](../adr/019-retire-boot-time-daily-note-scaffolding.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/020-effective-page-state-projection.md](../adr/020-effective-page-state-projection.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/021-ui-chrome-state.md](../adr/021-ui-chrome-state.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/022-workspace-favorites-active-view.md](../adr/022-workspace-favorites-active-view.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/023-membership-selector-layer.md](../adr/023-membership-selector-layer.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/024-folder-aggregate-lifecycle.md](../adr/024-folder-aggregate-lifecycle.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/025-fallback-page-on-delete.md](../adr/025-fallback-page-on-delete.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/026-folder-archive-lifecycle.md](../adr/026-folder-archive-lifecycle.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/027-navigation-history.md](../adr/027-navigation-history.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/028-duplicate-via-filesystem-copy.md](../adr/028-duplicate-via-filesystem-copy.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/029-provider-owned-duplicate-naming.md](../adr/029-provider-owned-duplicate-naming.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/030-lazy-reserved-resource-materialization.md](../adr/030-lazy-reserved-resource-materialization.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/031-app-initiated-body-mutation-routing.md](../adr/031-app-initiated-body-mutation-routing.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/032-shared-heading-extraction-semantics.md](../adr/032-shared-heading-extraction-semantics.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/033-fold-state-persistence.md](../adr/033-fold-state-persistence.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/034-table-architecture-html-projection-active-cell-editor.md](../adr/034-table-architecture-html-projection-active-cell-editor.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/035-persist-workspace-session-state.md](../adr/035-persist-workspace-session-state.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/036-frontmatter-properties-aliases-and-custom-keys.md](../adr/036-frontmatter-properties-aliases-and-custom-keys.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/037-single-global-draft.md](../adr/037-single-global-draft.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/038-resource-filesystem-metadata.md](../adr/038-resource-filesystem-metadata.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/039-asset-catalog.md](../adr/039-asset-catalog.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/040-caller-triggered-reconciliation-for-app-created-files.md](../adr/040-caller-triggered-reconciliation-for-app-created-files.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/041-template-marker-reconciliation.md](../adr/041-template-marker-reconciliation.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/042-archived-daily-note-identity-and-restore-conflict.md](../adr/042-archived-daily-note-identity-and-restore-conflict.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/043-sync-never-trusts-a-paired-rename-destination.md](../adr/043-sync-never-trusts-a-paired-rename-destination.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/044-task-due-date-is-explicit-never-implied-by-its-note.md](../adr/044-task-due-date-is-explicit-never-implied-by-its-note.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/045-all-tasks-is-a-configurable-collection.md](../adr/045-all-tasks-is-a-configurable-collection.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/046-task-views-are-datasets-of-one-task-collection.md](../adr/046-task-views-are-datasets-of-one-task-collection.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/047-tag-restyle-is-a-casing-only-one-time-operation.md](../adr/047-tag-restyle-is-a-casing-only-one-time-operation.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/048-canonical-resource-actions.md](../adr/048-canonical-resource-actions.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/049-move-zones.md](../adr/049-move-zones.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/050-remove-unreachable-task-views.md](../adr/050-remove-unreachable-task-views.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/051-tasks-page-tabs-select-the-dataset.md](../adr/051-tasks-page-tabs-select-the-dataset.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/052-references-display-preferences.md](../adr/052-references-display-preferences.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/053-persistent-parsed-note-cache.md](../adr/053-persistent-parsed-note-cache.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/054-cover-credit-for-unsplash-covers.md](../adr/054-cover-credit-for-unsplash-covers.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/055-manual-sidebar-order.md](../adr/055-manual-sidebar-order.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/056-spaces-are-application-level-and-switching-reopens-the-application.md](../adr/056-spaces-are-application-level-and-switching-reopens-the-application.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/057-filesystem-first-created-and-last-edited.md](../adr/057-filesystem-first-created-and-last-edited.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/058-properties-are-declared-by-frontmatter-keys.md](../adr/058-properties-are-declared-by-frontmatter-keys.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/059-empty-daily-note-draft-is-temporary.md](../adr/059-empty-daily-note-draft-is-temporary.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/060-show-references-automatically-setting.md](../adr/060-show-references-automatically-setting.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/061-search-is-a-read-only-in-memory-scan-in-the-application-layer.md](../adr/061-search-is-a-read-only-in-memory-scan-in-the-application-layer.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/062-crash-recovery-snapshots.md](../adr/062-crash-recovery-snapshots.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/063-atomic-vault-saves.md](../adr/063-atomic-vault-saves.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/064-inactive-space-profile-writer.md](../adr/064-inactive-space-profile-writer.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/065-unsplash-requests-go-through-a-proxy-that-holds-the-key.md](../adr/065-unsplash-requests-go-through-a-proxy-that-holds-the-key.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/066-folder-collection-page-shares-the-sidebar-sort.md](../adr/066-folder-collection-page-shares-the-sidebar-sort.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md](../adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/068-tasks-page-gets-an-overdue-tab.md](../adr/068-tasks-page-gets-an-overdue-tab.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/069-volume-type-is-read-without-a-disk-space-api.md](../adr/069-volume-type-is-read-without-a-disk-space-api.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/070-welcome-content-is-provisioned-by-the-welcome-screen-entry-point.md](../adr/070-welcome-content-is-provisioned-by-the-welcome-screen-entry-point.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/071-cross-instance-note-moves-relocate-by-page-id.md](../adr/071-cross-instance-note-moves-relocate-by-page-id.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/072-delete-permanently-moves-the-item-to-the-macos-trash.md](../adr/072-delete-permanently-moves-the-item-to-the-macos-trash.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/073-multiple-windows-preferences-belong-to-clutter-navigation-belongs-to-windows.md](../adr/073-multiple-windows-preferences-belong-to-clutter-navigation-belongs-to-windows.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/074-task-inbox-and-default-task-location.md](../adr/074-task-inbox-and-default-task-location.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/076-task-collections-group-by-due-date.md](../adr/076-task-collections-group-by-due-date.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/077-completed-tasks-have-a-dedicated-view.md](../adr/077-completed-tasks-have-a-dedicated-view.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/078-tasks-page-uses-four-action-oriented-tabs.md](../adr/078-tasks-page-uses-four-action-oriented-tabs.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/079-assets-library-catalog-contract.md](../adr/079-assets-library-catalog-contract.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/080-rebuildable-indexes-and-session-lifecycle.md](../adr/080-rebuildable-indexes-and-session-lifecycle.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/081-coherent-committed-page-reads.md](../adr/081-coherent-committed-page-reads.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/082-queued-page-write-intent-and-session-base.md](../adr/082-queued-page-write-intent-and-session-base.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/083-overlapping-path-operation-admission.md](../adr/083-overlapping-path-operation-admission.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/084-confirmed-relocation-reference-maintenance.md](../adr/084-confirmed-relocation-reference-maintenance.md) | Retain original ID and record at stable path | decisions/adr-register.md; owning contract in register | Original rationale, exact status/amendments and evidence; current contract separate. |
| [adr/README.md](../adr/README.md) | Consolidate navigation, retain compatibility until audit | decisions/README.md; decisions/adr-register.md | Existing index incomplete/stale; all original ADRs retained. |
| [architecture-assessment.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-assessment.md) | Archive after extraction | architecture/README.md; engineering/README.md; decisions/ | Original audit and evidence for governing rules. |
| [architecture-compliance-checklist.md](../archive/legacy/architecture-compliance-checklist.md) | Consolidate / keep until enforcement crosswalk | engineering/architecture-compliance.md | All checklist items and exceptions; exact anchors and enforcement links. |
| [architecture-evolution-roadmap.md](../archive/legacy/architecture-evolution-roadmap.md) | Archive after extraction | architecture/; engineering/ | Separate completed phases, accepted deferrals, open scope and historical plans. |
| [architecture-invariant-audit.md](../archive/legacy/architecture-invariant-audit.md) | Archive after extraction | architecture/; engineering/; testing/ | Preserve R-numbered findings, disposition and source evidence. |
| [architecture-simplification-progress.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md) | Archive after extraction | architecture/; decisions/; testing/; engineering/ | Preserve accepted changes, exact SHAs/test counts, residual gates and evidence. |
| [architecture-specification.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md) | Consolidate; retire old authority only after cutover | architecture/ | All numbered sections, exact contracts, invariants, examples, sequence and amendments. |
| [architecture-target.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-target.md) | Archive after extraction | architecture/; engineering/; decisions/ | Original capability map, dependency design, phases and rationale; check against current source. |
| [autosave-execution-model.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-execution-model.md) | Consolidate + historical evidence | architecture/document-lifecycle.md; architecture/persistence.md; architecture/durability.md | Scheduling, exact state transitions and failure cases. |
| [autosave-implementation-roadmap.md](../archive/legacy/autosave-implementation-roadmap.md) | Archive after extraction | architecture/document-lifecycle.md; testing/ | Separate approved contracts from obsolete planned work. |
| [autosave-ownership.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-ownership.md) | Consolidate + historical evidence | architecture/document-lifecycle.md; architecture/persistence.md | Owner boundaries, channel and lifecycle rules. |
| [autosave-strategy-analysis.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-strategy-analysis.md) | Archive after extraction | architecture/document-lifecycle.md; decisions/ | Preserve alternatives, evidence and accepted choices. |
| [autosave-validation-review.md](../archive/legacy/autosave-validation-review.md) | Archive after extraction | testing/; architecture/durability.md | Preserve validation evidence and unverified limitations. |
| [building-and-distribution.md](../building-and-distribution.md) | Consolidate + historical evidence | distribution/release.md; distribution/security-and-privacy.md | Current release provenance and channel paths; keep historical sandbox evidence. |
| [cm6-native-concealment-research.md](../archive/legacy/cm6-native-concealment-research.md) | Archive after extraction | editor/inline-preview.md; editor/keyboard-and-folding.md | Empirical concealment and native geometry evidence; distinguish rejected mechanisms. |
| [compact-markdown-implementation-plan.md](../archive/legacy/compact-markdown-implementation-plan.md) | Archive after extraction | editor/presentation.md; product/notes-and-references.md | Current string projections, read-only references and rich cards; preserve migration evidence. |
| [durability-model.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/durability-model.md) | Consolidate + historical evidence | architecture/durability.md | Committed/Durable/Reconciled guarantees, recovery and deletion amendments. |
| [editor-architecture-decisions.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-architecture-decisions.md) | Consolidate + historical evidence | editor/; decisions/ | Every dated decision needs status, destination and later amendment; not a wholesale summary. |
| [editor-feature-matrix.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-feature-matrix.md) | Consolidate | editor/; testing/ | All supported behaviour and coverage; distinguish old TODOs. |
| [editor-research/README.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/README.md) | Archive after clause review | editor/README.md; decisions/odr-register.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/backspace-indentation-investigation.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/backspace-indentation-investigation.md) | Archive after clause review | editor/keyboard-and-folding.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/canonical-keyboard-odr-v1.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/canonical-keyboard-odr-v1.md) | Archive after clause review | editor/keyboard-and-folding.md; decisions/odr-register.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/canonical-keyboard-odr-v2.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/canonical-keyboard-odr-v2.md) | Archive after clause review | editor/keyboard-and-folding.md; decisions/odr-register.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-parser-architecture.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-parser-architecture.md) | Archive after clause review | editor/parser.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-precedence-validation.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-precedence-validation.md) | Archive after clause review | editor/parser.md; testing/ | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-relative-date-semantics.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-relative-date-semantics.md) | Archive after clause review | editor/semantic-tokens.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-semantic-resolution-model.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-semantic-resolution-model.md) | Archive after clause review | editor/semantic-tokens.md; architecture/read-models.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-semantic-tokens-audit.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-semantic-tokens-audit.md) | Archive after clause review | editor/semantic-tokens.md; editor/inline-preview.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-shared-semantic-inline-model.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-shared-semantic-inline-model.md) | Archive after clause review | editor/semantic-tokens.md; editor/inline-preview.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-shared-token-interaction-contract.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-shared-token-interaction-contract.md) | Archive after clause review | editor/semantic-tokens.md; editor/inline-preview.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-wikilink-grammar-corrections.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-wikilink-grammar-corrections.md) | Archive after clause review | editor/parser.md; editor/semantic-tokens.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/clutter-editor-wikilink-grammar.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-wikilink-grammar.md) | Archive after clause review | editor/parser.md; editor/semantic-tokens.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/cm6-live-preview-rendering-architecture.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/cm6-live-preview-rendering-architecture.md) | Archive after clause review | editor/inline-preview.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/inline-live-preview-region-odr-v1.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/inline-live-preview-region-odr-v1.md) | Archive after clause review | editor/inline-preview.md; decisions/odr-register.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/keyboard-caret-behavior-odr-v1.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/keyboard-caret-behavior-odr-v1.md) | Archive after clause review | editor/keyboard-and-folding.md; decisions/odr-register.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/keyboard-odr-test-matrix.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/keyboard-odr-test-matrix.md) | Archive after clause review | editor/keyboard-and-folding.md; testing/ | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [editor-research/legacy-editor-keyboard-behavior-recovery.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/legacy-editor-keyboard-behavior-recovery.md) | Archive after clause review | editor/keyboard-and-folding.md; decisions/odr-register.md | Preserve complete research/ODR source and evidence; distinguish accepted decisions and hypotheses. |
| [implementation-rules.md](../archive/legacy/implementation-rules.md) | Consolidate only with identical gate | engineering/implementation-workflow.md | Preserve §§1–7, mandatory cadence, exception, escalation and operational contract in full. |
| [lezer-markdown-fragment-boundary.md](../lezer-markdown-fragment-boundary.md) | Retain evidence; extract active rule | editor/parser.md; testing/ | Exact guarded patch and upstream removal gate. |
| [list-item-architecture-odr.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/list-item-architecture-odr.md) | Consolidate + historical evidence | editor/keyboard-and-folding.md; decisions/ | Full list/keyboard contracts and evidence; retain exact numbering/caret decisions. |
| [list-soft-break-progress.md](../archive/legacy/list-soft-break-progress.md) | Archive after extraction | editor/keyboard-and-folding.md; testing/ | Preserve hard-break and fold retirement acceptance and structural helper recovery. |
| [mac-app-store-release-checklist.md](https://github.com/vigram-sivakumar/Clutter/blob/490b9063f63121d2bfef8d4d2fb8613f0768b8e7/docs/mac-app-store-release-checklist.md) | Consolidate | distribution/app-store-checklist.md | Do not mark deferred signing, credentials, Intel or external validation as passed. |
| [markdown-dom-structure-agreement.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/markdown-dom-structure-agreement.md) | Consolidate | editor/inline-preview.md; editor/keyboard-and-folding.md | Core invariants, marker/content boundaries, approved exceptions and geometry evidence. |
| [media-ownership-and-reference-plan.md](../archive/legacy/media-ownership-and-reference-plan.md) | Consolidate | architecture/resource-lifecycle.md; product/media.md | Reconcile accepted current media owner and ingress admission. |
| [naming-conventions.md](../archive/legacy/naming-conventions.md) | Consolidate | engineering/naming.md | Retain conventions; reconcile stale architecture examples, no file renames in runtime. |
| [native-settings-subscription-progress.md](../archive/legacy/native-settings-subscription-progress.md) | Archive after extraction | architecture/ui-features.md; product/settings.md | Accepted ownership and subscription evidence. |
| [obsidian-vs-clutter-editor-audit.md](../archive/legacy/obsidian-vs-clutter-editor-audit.md) | Archive after extraction | editor/; decisions/ | Competitor comparison is evidence, not product authority. |
| [page-title-icon-image-plan.md](../archive/legacy/page-title-icon-image-plan.md) | Consolidate + historical evidence | product/notes-and-references.md; product/media.md | Separate title/icon/cover choices, owner and exact behaviour. |
| [privacy-and-app-store.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/privacy-and-app-store.md) | Consolidate + historical evidence | distribution/security-and-privacy.md; distribution/app-store-checklist.md | Preserve privacy manifest, encryption and external review state. |
| [privacy-audit-2026-11-06.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/privacy-audit-2026-11-06.md) | Archive after extraction | distribution/security-and-privacy.md | Historical audit findings with exact scope and date. |
| [privacy-policy.md](../privacy-policy.md) | Protected — retain exact path/content | privacy-policy.md | Published legal text; not rewritten by documentation restructure. |
| [privacy-release.md](../privacy-release.md) | Consolidate + historical evidence | distribution/security-and-privacy.md | Preserve current publication, owner dashboard evidence, unknown retention and Apple answers. |
| [public-site/contact/index.html](../public-site/contact/index.html) | Protected — retain exact path/content | public-site/contact/index.html | Public deployment content. |
| [public-site/index.html](../public-site/index.html) | Protected — retain exact path/content | public-site/index.html | Public deployment content. |
| [public-site/privacy/index.html](../public-site/privacy/index.html) | Protected — retain exact path/content | public-site/privacy/index.html | Published legal HTML. |
| [release-architecture-security-audit.md](../archive/legacy/release-architecture-security-audit.md) | Archive after extraction | distribution/security-and-privacy.md; distribution/release.md; testing/ | Exact dated findings, remediations, deferred gates and independent evidence. |
| [sidebar-final-integration-progress.md](../archive/legacy/sidebar-final-integration-progress.md) | Archive after extraction | architecture/ui-features.md; product/collections.md | Accepted final shell scope and evidence. |
| [sidebar-search-action-progress.md](../archive/legacy/sidebar-search-action-progress.md) | Archive after extraction | product/search.md; architecture/ui-features.md | Search/Create placement, no historical tab revival. |
| [sidebar-shell-integration-progress.md](../archive/legacy/sidebar-shell-integration-progress.md) | Archive after extraction | architecture/ui-features.md | Shared shell state/ownership and acceptance. |
| [sidebar-sort-invalidation-progress.md](../archive/legacy/sidebar-sort-invalidation-progress.md) | Archive after extraction | product/collections.md; architecture/read-models.md | One sort invalidation owner and source evidence. |
| [sidebar-startup-simplification-progress.md](../archive/legacy/sidebar-startup-simplification-progress.md) | Archive after extraction | architecture/spaces-and-workspace.md; product/settings.md | Retired fixed startup preference and current session rules. |
| [sparkle-signing-key-recovery.md](../sparkle-signing-key-recovery.md) | Protected operational runbook — retain path | sparkle-signing-key-recovery.md | Signing recovery procedure and exact evidence; no key material or credential action. |
| [sparkle-updater-and-beta-distribution-odr.md](../sparkle-updater-and-beta-distribution-odr.md) | Consolidate + historical decision evidence | distribution/release.md; distribution/security-and-privacy.md; decisions/ | Preserve channel choice, signing, rejected Tauri updater, prepare/publish and current direct permissions. |
| [support.md](../support.md) | Protected — retain exact path/content | support.md | Public support copy; stale guidance recorded separately. |
| [table-final-source-audit.md](../archive/legacy/table-final-source-audit.md) | Archive after extraction | editor/tables.md; editor/inline-preview.md; testing/ | Dated audit and parity evidence, reconcile later acceptance. |
| [table-implementation-plan.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-implementation-plan.md) | Archive after extraction | editor/tables.md; testing/ | Historical plan; production engine retired legacy fallback. |
| [table-range-selection-clipboard-ux-contract.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-range-selection-clipboard-ux-contract.md) | Consolidate + historical evidence | editor/tables.md | Earlier anchor/typing/paste/Tab rules amended by validated implementation; preserve exact final interactions. |
| [table-rewrite-progress.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/table-rewrite-progress.md) | Archive after extraction | editor/tables.md; editor/inline-preview.md; testing/ | All acceptance and exact history; no old staged renderer or resize revived. |
| [tag-architecture-research.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/tag-architecture-research.md) | Consolidate + historical evidence | product/tags.md; architecture/read-models.md; editor/semantic-tokens.md | Separate syntax and catalogue/membership, owner-approved and investigated decisions. |
| [tasks-tab-state-consolidation-progress.md](../archive/legacy/tasks-tab-state-consolidation-progress.md) | Archive after extraction | product/tasks.md; architecture/spaces-and-workspace.md | Store-controlled selected tab, native and automated evidence. |
| [tauri-webkit-editor-issues.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/tauri-webkit-editor-issues.md) | Archive after extraction | editor/; testing/ | Native empirical issues, workarounds and limits; do not generalise outdated defects. |
| [test-performance-progress.md](../archive/legacy/test-performance-progress.md) | Archive after extraction | testing/README.md | Forks/eight workers, timezone reason and exact evidence. |
| [testing/asset-drag-drop.md](../testing/asset-drag-drop.md) | Retain pending consolidation | testing/asset-drag-drop.md | Preserve native and automated acceptance matrix. |
| [third-party-dependency-inventory.json](../third-party-dependency-inventory.json) | Protected machine-readable input — retain exact path/content | third-party-dependency-inventory.json | Do not move or modify until build consumers independently audited. |
| [third-party-dependency-licenses.md](../third-party-dependency-licenses.md) | Retain licence evidence; link | third-party-dependency-licenses.md; distribution/security-and-privacy.md | Exact package/asset licence rationale and refresh process. |
| [title-autosave-engine-vs-policy-investigation.md](../archive/legacy/title-autosave-engine-vs-policy-investigation.md) | Archive after extraction | architecture/document-lifecycle.md; architecture/durability.md | Separate scalar edit channel and save policy; preserve alternatives. |
| [title-body-persistence-consistency-investigation.md](../archive/legacy/title-body-persistence-consistency-investigation.md) | Archive after extraction | architecture/document-lifecycle.md; architecture/persistence.md | Exact body/title consistency and failure evidence. |
| [writing-principles.md](../archive/legacy/writing-principles.md) | Consolidate with all conventions preserved | design-system/writing-and-feedback.md | All copy conventions and surface policy, distinguish remaining deviations. |

## Repository documentation and discovery outside docs/

| Original path | Candidate treatment | Destination / governing relationship |
| --- | --- | --- |
| [.github/copilot-instructions.md](../../.github/copilot-instructions.md) | Retain discovery path; reduce duplicate instructions only at cutover | AGENTS.md; docs/engineering/agent-governance.md |
| [AGENTS.md](../../AGENTS.md) | Retain discovery path; universal instruction entry | AGENTS.md; docs/engineering/agent-governance.md |
| [ARCHITECTURE_RULES.md](../../ARCHITECTURE_RULES.md) | Retain root path unless complete reference audit authorises move | ARCHITECTURE_RULES.md; docs/engineering/architecture-compliance.md |
| [CLAUDE.md](../../CLAUDE.md) | Retain discovery path; migrate every permanent clause before reducing duplication | AGENTS.md; docs/engineering/agent-governance.md |
| [apps/app/TESTING.md](../../apps/app/TESTING.md) | Retain package discovery path, reconcile stale claims | docs/testing/README.md; packages/automation/AUTOMATION.md |
| [apps/app/src/core/vault/ingest/README.md](../../apps/app/src/core/vault/ingest/README.md) | Retain colocated discovery path; reconcile actual exports | docs/architecture/ingest.md |
| [apps/app/src/features/markdown/editor/codemirror/highlight/STRIKETHROUGH.md](../../apps/app/src/features/markdown/editor/codemirror/highlight/STRIKETHROUGH.md) | Retain binding colocated contract until semantic crosswalk | docs/editor/inline-preview.md |
| [apps/app/src/features/markdown/editor/codemirror/table/PASTE_TEST_MATRIX.md](../../apps/app/src/features/markdown/editor/codemirror/table/PASTE_TEST_MATRIX.md) | Retain colocated test matrix | docs/editor/tables.md; docs/testing/README.md |
| [packages/automation/AUTOMATION.md](../../packages/automation/AUTOMATION.md) | Retain package runbook; reconcile proof-of-concept wording | docs/testing/README.md |
| [packages/automation/atomic-test/README.md](../../packages/automation/atomic-test/README.md) | Retain native suite instructions | docs/testing/README.md |
| [packages/automation/sandbox-test/README.md](../../packages/automation/sandbox-test/README.md) | Retain native suite instructions | docs/testing/README.md |
| [workers/unsplash-proxy/README.md](../../workers/unsplash-proxy/README.md) | Retain deployment runbook; do not change service | docs/distribution/security-and-privacy.md |
| [workers/updates/README.md](../../workers/updates/README.md) | Retain deployment runbook; do not change service | docs/distribution/release.md |

## Reference audit — observed candidates, not exhaustive

GitHub default-branch code search found references to the frozen spec and old editor decision log in actual source (e.g. [resolveDuplicateId.ts](../../apps/app/src/core/vault/ingest/identity/resolveDuplicateId.ts), [VaultBuilder.ts](../../apps/app/src/core/vault/ingest/VaultBuilder.ts), [embedSyntax.ts](../../apps/app/src/core/vault/ingest/grammar/embedSyntax.ts), [resolveTag.ts](../../apps/app/src/app/layouts/page/resolveTag.ts)). Results were capped at 20 and cannot establish completeness or absence. The rulebook also has source references, root-agent paths and an exact §7 anchor; published site, licence inputs and release scripts require separate consumer review. Do not globally replace basenames: distinguish relative Markdown links, code comments, test fixture strings, build/public paths, historical citations and external GitHub links. A historical citation should retain its original provenance, not silently point to a changed contract.

Before cutover, enumerate every original heading/anchor and clause (including embedded decisions), assign an exact accepted destination, record supersession and preserve unresolved discrepancies. Scan all tracked text files against the old paths, file basenames, decision IDs and referenced anchors using a complete checkout or equivalent exhaustive tree/blob read; classify each hit and migrate live consumers or retain justified historical citations. Validate Markdown links including relative paths, anchors, wiki-style links and generated/public outputs. Review root instruction discovery and exact rule preservation. Build and run required architecture checks and final regression on the candidate under the agreed programme. No deletion, redirect, relocation, governance rewrite, merge or release until its applicable gate.

## Frozen architecture specification — exact section preservation

Verified all 18 top-level section bodies against the pinned original `docs/architecture-specification.md`. The existing draft extractions contain all original body text after normalizing relocated ADR links, trimming boundary whitespace and omitting a trailing horizontal section separator. The preamble remains in the unchanged original. This is a content-retention check, **not** a proof of active-clause correctness. No original file retired. These working copies were subsequently replaced by direct section links to the relocated, still-binding full specification (checkpoint `61c25e922cdfbe4e3ef2253ee38242371a1c285d`). All 18 bodies remain intact in that specification and its exact original archive; removal of duplicate presentation does not prove current-clause reconciliation.

| Original section | Pinned lines (including heading) | Existing extraction destination | Preservation |
| --- | --- | --- | --- |
| [1](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L9-L76) | 9–76 | [platform](../architecture/platform.md) | Body matched |
| [2](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L77-L183) | 77–183 | [ingest](../architecture/ingest.md) | Body matched |
| [3](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L184-L307) | 184–307 | [domain-model](../architecture/domain-model.md) | Body matched |
| [4](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L308-L359) | 308–359 | [sync](../architecture/sync.md) | Body matched |
| [5](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L360-L424) | 360–424 | [persistence](../architecture/persistence.md) | Body matched |
| [6](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L425-L546) | 425–546 | [application](../architecture/application.md) | Body matched |
| [6a](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L547-L597) | 547–597 | [application](../architecture/application.md) | Body matched |
| [7](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L598-L639) | 598–639 | [application](../architecture/application.md) | Body matched |
| [8](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L640-L696) | 640–696 | [navigation](../architecture/navigation.md) | Body matched |
| [9](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L697-L765) | 697–765 | [document-lifecycle](../architecture/document-lifecycle.md) | Body matched |
| [10](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L766-L834) | 766–834 | [spaces-and-workspace](../architecture/spaces-and-workspace.md) | Body matched |
| [11](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L835-L880) | 835–880 | [composition-root](../architecture/composition-root.md) | Body matched |
| [12](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L881-L911) | 881–911 | [ui-features](../architecture/ui-features.md) | Body matched |
| [Sequences](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L912-L1109) | 912–1109 | [sequences](../architecture/sequences.md) | Body matched |
| [Rationale](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L1110-L1123) | 1110–1123 | [sequences](../architecture/sequences.md) | Body matched |
| [ADR-074 amendment](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L1124-L1131) | 1124–1131 | [sequences](../architecture/sequences.md) | Body matched |
| [ADR-076 grouping](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L1132-L1137) | 1132–1137 | [sequences](../architecture/sequences.md) | Body matched |
| [ADR-076 list-only](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-specification.md#L1138-L1141) | 1138–1141 | [sequences](../architecture/sequences.md) | Body matched |

The current contract sections have been expanded in platform, ingest, navigation, workspace, lifecycle, composition and sequences. Continue clause-by-clause disposition against the exact preserved source before cutover; historical examples are not live API contracts. Do not erase an unreviewed clause to reduce duplication.


## Autosave and durability reconciliation boundaries

| Original record | Current destination and disposition |
| --- | --- |
| [durability-model.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/durability-model.md) | [Durability](../architecture/durability.md); preserve all stage guarantees and exclusions; old title-as-revision, no-undo and transitional suppression claims superseded |
| [autosave-ownership.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-ownership.md) | [Document lifecycle](../architecture/document-lifecycle.md); owner split remains, old implementation state is research evidence |
| [autosave-strategy-analysis.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-strategy-analysis.md) | Document lifecycle cadence; preserve alternatives and historical baseline; do not use competitor claims as current authority |
| [autosave-execution-model.md](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/autosave-execution-model.md) | Document lifecycle state/channel/queue rules; T1–T13 including T11a/b require exact disposition, old void requestSave and unreachable Disposed corrected |
| [autosave-validation-review.md](../archive/legacy/autosave-validation-review.md) | Document lifecycle and testing; five Important findings are historical implementation gaps, not new pending defects; self-write conclusion superseded; preserve evidence |
| [autosave-implementation-roadmap.md](../archive/legacy/autosave-implementation-roadmap.md) | Document lifecycle and testing; M1–M8 planning history, never restart roadmap without current defect |
| [title-body-persistence-consistency-investigation.md](../archive/legacy/title-body-persistence-consistency-investigation.md) | Document lifecycle scalar/body boundaries; shared dirty/timer sketch superseded by next investigation |
| [title-autosave-engine-vs-policy-investigation.md](../archive/legacy/title-autosave-engine-vs-policy-investigation.md) | Document lifecycle separate channel contract; retain ADR-018 rationale and no second writer |

Current source verification for registry/session/coordinator, scalar field state, facade channel loops and journal/record shape is documented. Exact transitions, all original clause dispositions and test/native evidence still block retirement. No original document has been moved.


## Architecture programme and earlier implementation ledgers

The original progress ledger remains the exact dated implementation/approval evidence. All 12 top-level headings are routed below. This is group-level evidence routing, not review of every nested milestone or clause. Lines are pinned to the original file; later acceptance supersedes earlier candidate status only for its accepted scope.

| Original top-level section | Original line range | Candidate owners |
| --- | --- | --- |
| Phase 1 — Shell and navigation (accepted) | [3–6](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L3-L6) | architecture/ui-features.md; product/settings.md; engineering/README.md |
| Phase 2 — Notes and folders (merged and accepted) | [7–20](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L7-L20) | product/notes-and-references.md; architecture/application.md |
| Phase 2 scope amendment — universal standalone folder creation (owner approved) | [21–34](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L21-L34) | product/notes-and-references.md; architecture/application.md |
| Phase 3 — Markdown editor (2026-11-28) | [35–76](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L35-L76) | editor/; decisions/editor-log-crosswalk.md |
| Phase 4 — Properties and collections (2026-11-28) | [77–166](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L77-L166) | product/properties.md; product/collections.md |
| Phase 5 — Tasks (2026-11-29) | [167–198](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L167-L198) | product/tasks.md; architecture/read-models.md |
| Phase 6 — Search and references (2026-11-29) | [199–228](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L199-L228) | product/search.md; editor/presentation.md |
| Phase 7 — Settings simplification (2026-11-29) | [229–244](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L229-L244) | architecture/ui-features.md; product/settings.md; engineering/README.md |
| Phase 8 — Core architecture, persistence and performance (2026-11-29) | [245–260](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L245-L260) | architecture/; testing/README.md; engineering/README.md |
| Phase 9 — architecture debt audit (2026-11-29) | [261–264](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L261-L264) | architecture/ui-features.md; product/settings.md; engineering/README.md |
| Phase 10 — redundancy elimination (2026-11-29) | [265–280](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L265-L280) | architecture/ui-features.md; product/settings.md; engineering/README.md |
| Phase 11 — indexing, projections and query performance (2026-11-29) | [281–1097](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L281-L1097) | architecture/; testing/README.md; engineering/README.md |

The invariant audit's original I01–I08 matrix and R01–R59 dispositions are retained by stable identifier. Primary groups from A7: positive R08/16/32/46/50/54; audit/tool/retirement R19–21/51–53/55–59; read/grammar R01–04/09/11–12/15/17–18/22–24/41–45; registry/lifecycle R05–06/10/14/25/36/39/49; write intent R13/26–29/31/35/38; structural/recovery R07/30/33–34/37/40; native bridge R47–48. These cover 59 findings once, as historical primary responsibility, not a claim of 59 defects or individually revalidated closure. Later acceptance: M1/M2 read/provenance, Gate/Sync admission and ADR-084; M3 projection ownership; M4 enforcement/performance; M5 native/composition/release provenance. Remaining justified exclusions and unknowns retain their exact qualifications. Do not start a new architecture implementation programme from old Stage A blockers.

| Original smaller ledger | Proposed treatment and current authority destination |
| --- | --- |
| [sidebar-startup-simplification-progress.md](../archive/legacy/sidebar-startup-simplification-progress.md) | Historical candidate/acceptance; workspace session and startup setting |
| [tasks-tab-state-consolidation-progress.md](../archive/legacy/tasks-tab-state-consolidation-progress.md) | Historical; Tasks store-controlled view |
| [sidebar-search-action-progress.md](../archive/legacy/sidebar-search-action-progress.md) | Historical icon alternatives and independent candidate; UI shell Search/Create |
| [sidebar-shell-integration-progress.md](../archive/legacy/sidebar-shell-integration-progress.md) | Historical combined acceptance; UI shell |
| [sidebar-sort-invalidation-progress.md](../archive/legacy/sidebar-sort-invalidation-progress.md) | Historical targeted regression correction; collections/shared sorting |
| [native-settings-subscription-progress.md](../archive/legacy/native-settings-subscription-progress.md) | Earlier pending candidate closed by combined acceptance; Settings |
| [sidebar-final-integration-progress.md](../archive/legacy/sidebar-final-integration-progress.md) | Historical final combined gate; UI shell/testing |
| [test-performance-progress.md](../archive/legacy/test-performance-progress.md) | Historical experiment and approved eight-fork configuration; testing |
| [compact-markdown-implementation-plan.md](../archive/legacy/compact-markdown-implementation-plan.md) | Accepted M3 direction, pending wording superseded; editor presentation/read provenance |

Preserve all original records and exact commit/evidence relationships until the individual binding clause and inbound reference migrations are complete.


## Exact proposed physical disposition — pinned blob manifest

This replaces the earlier unspecified archive location with a single deterministic candidate path per original file. The entire original inventory matches the original Git blobs at the current preparation checkpoint. All 161 paths have a unique proposed destination; no archive destination already exists. The archive layout preserves original relative hierarchy under `docs/archive/legacy/` (including editor-research), rather than flattening duplicate filenames. Stable ADR paths include the existing index; update its navigation/status on cutover without rewriting numbered decision records. Retain public inputs, legal/support, signing recovery, licence inventory/evidence, native asset test matrix and the live parser patch evidence in place. The current authority destination for each archived record is still the earlier file/section map, not the archive copy. Archive means a historical snapshot, not a second source of truth.

Proposed counts: 84 stable decision files (83 numbered plus index), 10 retained original paths, 67 archival candidates. **None of the archival candidates is cleared for retirement solely by this manifest.** Complete clause/anchor/consumer checks and owner migration-map approval first. No source file has moved. Original hash denotes the exact pre-relocation blob; if the eventual archive copy requires path-only link rebasing or a historical banner, retain the pinned original permalink/hash and record every difference rather than claiming byte identity.

| Original repository path | Original Git blob SHA | Disposition | Proposed exact path |
| --- | --- | --- | --- |
| `docs/adr/001-single-persistence-gate.md` | `97529abe2bfd84d6058fe29cdd67d7c982bea10f` | stable-decision | `docs/adr/001-single-persistence-gate.md` |
| `docs/adr/002-capability-facades.md` | `26f9eee17ec9194201ff7016095e5acf604e4a90` | stable-decision | `docs/adr/002-capability-facades.md` |
| `docs/adr/003-vault-authoritative-model.md` | `bc36b14eadf8e67394a5491ebf500583e159d67a` | stable-decision | `docs/adr/003-vault-authoritative-model.md` |
| `docs/adr/004-lazy-projections.md` | `d10fd69e2329facb13fab1b4e389e34deadb0d26` | stable-decision | `docs/adr/004-lazy-projections.md` |
| `docs/adr/005-navigation-router-scope.md` | `f485c2574b0c2f447d578a8870f335e68225411f` | stable-decision | `docs/adr/005-navigation-router-scope.md` |
| `docs/adr/006-workspace-separation.md` | `0764c7f8c5dcfab3e3591b9992fa30352a5429a2` | stable-decision | `docs/adr/006-workspace-separation.md` |
| `docs/adr/007-platform-abstraction-scope.md` | `096c4d2116d3e02cd53bc7f414d502d958b38fcd` | stable-decision | `docs/adr/007-platform-abstraction-scope.md` |
| `docs/adr/008-composition-root-two-phase.md` | `3f00ade9b6fc16be269c96e1f94503dea0999692` | stable-decision | `docs/adr/008-composition-root-two-phase.md` |
| `docs/adr/009-delete-orphaned-packages.md` | `d1c1490b1f9105438d7953d3d661b5610c072ec0` | stable-decision | `docs/adr/009-delete-orphaned-packages.md` |
| `docs/adr/010-retain-document-editing-engine.md` | `25c15bba4184fef5ca5d8f699c8a6f289432e498` | stable-decision | `docs/adr/010-retain-document-editing-engine.md` |
| `docs/adr/011-phase1-persistence-gate-rescoping.md` | `f6635a017ef340ccf3358626e04ac4afcc205a76` | stable-decision | `docs/adr/011-phase1-persistence-gate-rescoping.md` |
| `docs/adr/012-phase2-application-layer-consolidation.md` | `28eaad233fa2089e5077c143326d30a1b553cd0c` | stable-decision | `docs/adr/012-phase2-application-layer-consolidation.md` |
| `docs/adr/013-phase3-move-backend-and-presentational-dedup.md` | `1c03f17db18a7ba88a86f04e8a7c5615aec40c3b` | stable-decision | `docs/adr/013-phase3-move-backend-and-presentational-dedup.md` |
| `docs/adr/014-phase4-composition-root-and-navigation-cleanup.md` | `7c8f4071d0a0d3179531c9421914597cbc0f3735` | stable-decision | `docs/adr/014-phase4-composition-root-and-navigation-cleanup.md` |
| `docs/adr/015-phase5-ingest-merge-and-vaultpath.md` | `fb77f250378f8f22bb54d8a9e972350e0d238661` | stable-decision | `docs/adr/015-phase5-ingest-merge-and-vaultpath.md` |
| `docs/adr/016-phase6-cleanup-and-migration-close.md` | `aee1c5f255f9c998a16cd134c7aff7e83f1396d4` | stable-decision | `docs/adr/016-phase6-cleanup-and-migration-close.md` |
| `docs/adr/017-draft-page-lifecycle.md` | `3c865ddb9ddb076d2c4ea5a6335b5f06445ee186` | stable-decision | `docs/adr/017-draft-page-lifecycle.md` |
| `docs/adr/018-document-editing-identity-decoupling.md` | `2ba8eef3ec225ef45f5c2c20348ba8580a969fc9` | stable-decision | `docs/adr/018-document-editing-identity-decoupling.md` |
| `docs/adr/019-retire-boot-time-daily-note-scaffolding.md` | `ddc1d99174425f6dcd87af23df7a783a35dc6d2a` | stable-decision | `docs/adr/019-retire-boot-time-daily-note-scaffolding.md` |
| `docs/adr/020-effective-page-state-projection.md` | `98733679b116adfc5e8fcb5d990a7a00e288bcfd` | stable-decision | `docs/adr/020-effective-page-state-projection.md` |
| `docs/adr/021-ui-chrome-state.md` | `be1b6364fc30da36a7dbd1f2cd16576264976923` | stable-decision | `docs/adr/021-ui-chrome-state.md` |
| `docs/adr/022-workspace-favorites-active-view.md` | `2b9ea738070cb599eec2a2ad700a9a5fdf45ae84` | stable-decision | `docs/adr/022-workspace-favorites-active-view.md` |
| `docs/adr/023-membership-selector-layer.md` | `aa55f16cb4b84e2de1bfe87ed5417fdcf1347105` | stable-decision | `docs/adr/023-membership-selector-layer.md` |
| `docs/adr/024-folder-aggregate-lifecycle.md` | `5649ff63f2ca7a693f3a227c5fef8f801edbf4c0` | stable-decision | `docs/adr/024-folder-aggregate-lifecycle.md` |
| `docs/adr/025-fallback-page-on-delete.md` | `f15ab53171709461877c58867628d58aafc5484a` | stable-decision | `docs/adr/025-fallback-page-on-delete.md` |
| `docs/adr/026-folder-archive-lifecycle.md` | `9f4c8e789f10f975d5995aff4552d6c143cc30d3` | stable-decision | `docs/adr/026-folder-archive-lifecycle.md` |
| `docs/adr/027-navigation-history.md` | `c4f9e8b9aa54e2e2be6527e7c2d96aa1da1bbb20` | stable-decision | `docs/adr/027-navigation-history.md` |
| `docs/adr/028-duplicate-via-filesystem-copy.md` | `58729ce3ec8573314ad595ff23e842c18d309f76` | stable-decision | `docs/adr/028-duplicate-via-filesystem-copy.md` |
| `docs/adr/029-provider-owned-duplicate-naming.md` | `93982a662081baf5f8a42160fea8dc5d52f57bb7` | stable-decision | `docs/adr/029-provider-owned-duplicate-naming.md` |
| `docs/adr/030-lazy-reserved-resource-materialization.md` | `d2732b1142f8cb85fe38b46d5528bae3ecc9e108` | stable-decision | `docs/adr/030-lazy-reserved-resource-materialization.md` |
| `docs/adr/031-app-initiated-body-mutation-routing.md` | `161a598877d33dc959b0206557639a19268fbb91` | stable-decision | `docs/adr/031-app-initiated-body-mutation-routing.md` |
| `docs/adr/032-shared-heading-extraction-semantics.md` | `dbef3987c8a5772a0ac4589ea768263e716b09df` | stable-decision | `docs/adr/032-shared-heading-extraction-semantics.md` |
| `docs/adr/033-fold-state-persistence.md` | `f933c2cb4f4407e144e54acdd5ce2ad322d641f6` | stable-decision | `docs/adr/033-fold-state-persistence.md` |
| `docs/adr/034-table-architecture-html-projection-active-cell-editor.md` | `f5f8a876a44afdb33f6b36271054199722558f9f` | stable-decision | `docs/adr/034-table-architecture-html-projection-active-cell-editor.md` |
| `docs/adr/035-persist-workspace-session-state.md` | `8cbcd0823c133f963a231347b540d896883b35d4` | stable-decision | `docs/adr/035-persist-workspace-session-state.md` |
| `docs/adr/036-frontmatter-properties-aliases-and-custom-keys.md` | `680ac8d73d1c17dc52d087d2344e8cf6c084dddf` | stable-decision | `docs/adr/036-frontmatter-properties-aliases-and-custom-keys.md` |
| `docs/adr/037-single-global-draft.md` | `117deed129ff028d312a1cfdad5bd2f1f0eacfa0` | stable-decision | `docs/adr/037-single-global-draft.md` |
| `docs/adr/038-resource-filesystem-metadata.md` | `8edf538c501202bca069203dc2bac63894c657b9` | stable-decision | `docs/adr/038-resource-filesystem-metadata.md` |
| `docs/adr/039-asset-catalog.md` | `36878cd58fad8cbbd9a2fd8def6f1f61ed017ddb` | stable-decision | `docs/adr/039-asset-catalog.md` |
| `docs/adr/040-caller-triggered-reconciliation-for-app-created-files.md` | `54bb526974372e002c1323d4c6b113bbdcaeb30c` | stable-decision | `docs/adr/040-caller-triggered-reconciliation-for-app-created-files.md` |
| `docs/adr/041-template-marker-reconciliation.md` | `cfe2526ea2d040b7f132573435c698f05076b4ac` | stable-decision | `docs/adr/041-template-marker-reconciliation.md` |
| `docs/adr/042-archived-daily-note-identity-and-restore-conflict.md` | `3b3df1751102e46fd1de8a3f0e59d0dbc64f4851` | stable-decision | `docs/adr/042-archived-daily-note-identity-and-restore-conflict.md` |
| `docs/adr/043-sync-never-trusts-a-paired-rename-destination.md` | `6c4c54a1284e523d0d6b5fb74710c0dcc0ef8eff` | stable-decision | `docs/adr/043-sync-never-trusts-a-paired-rename-destination.md` |
| `docs/adr/044-task-due-date-is-explicit-never-implied-by-its-note.md` | `cbfe79f766178f81c3dcde94939bb8b8126edbaa` | stable-decision | `docs/adr/044-task-due-date-is-explicit-never-implied-by-its-note.md` |
| `docs/adr/045-all-tasks-is-a-configurable-collection.md` | `748bd86e28a2d63a90b008e2105d5fd59fff4a46` | stable-decision | `docs/adr/045-all-tasks-is-a-configurable-collection.md` |
| `docs/adr/046-task-views-are-datasets-of-one-task-collection.md` | `747f080110bf6f3d2b35f1465bd5ae9a7d80fe1c` | stable-decision | `docs/adr/046-task-views-are-datasets-of-one-task-collection.md` |
| `docs/adr/047-tag-restyle-is-a-casing-only-one-time-operation.md` | `193065d9cd852346b5635e50a9416945b8545596` | stable-decision | `docs/adr/047-tag-restyle-is-a-casing-only-one-time-operation.md` |
| `docs/adr/048-canonical-resource-actions.md` | `3d8550362d745dfff021d83fc9e46a0438344cd3` | stable-decision | `docs/adr/048-canonical-resource-actions.md` |
| `docs/adr/049-move-zones.md` | `46a049742dad0cf9859028caf3f7cef08f03c9c2` | stable-decision | `docs/adr/049-move-zones.md` |
| `docs/adr/050-remove-unreachable-task-views.md` | `7fdeb72bd8e94502d8c4ce386e092443de5e36dc` | stable-decision | `docs/adr/050-remove-unreachable-task-views.md` |
| `docs/adr/051-tasks-page-tabs-select-the-dataset.md` | `4fc4c3ebfec2d8d920a7bd9ed2a6ce69b329ab27` | stable-decision | `docs/adr/051-tasks-page-tabs-select-the-dataset.md` |
| `docs/adr/052-references-display-preferences.md` | `d848d75ff2c313a590eb774f2440aa12879e0d4e` | stable-decision | `docs/adr/052-references-display-preferences.md` |
| `docs/adr/053-persistent-parsed-note-cache.md` | `694cb07f0673a04f035e7b9ec91c7575a741991a` | stable-decision | `docs/adr/053-persistent-parsed-note-cache.md` |
| `docs/adr/054-cover-credit-for-unsplash-covers.md` | `b87c90b4254eefcb346ffca3a62a690794ffc51d` | stable-decision | `docs/adr/054-cover-credit-for-unsplash-covers.md` |
| `docs/adr/055-manual-sidebar-order.md` | `a0551f5f6474734c4985a520b0bc508d765ba06d` | stable-decision | `docs/adr/055-manual-sidebar-order.md` |
| `docs/adr/056-spaces-are-application-level-and-switching-reopens-the-application.md` | `b9813489316856c0079bcbc56efb0adec3c7e37a` | stable-decision | `docs/adr/056-spaces-are-application-level-and-switching-reopens-the-application.md` |
| `docs/adr/057-filesystem-first-created-and-last-edited.md` | `b3e006db5af059261b3bc2c0279b6993e6ab411f` | stable-decision | `docs/adr/057-filesystem-first-created-and-last-edited.md` |
| `docs/adr/058-properties-are-declared-by-frontmatter-keys.md` | `5e4b9edb0ab4981d36b69eddae245f996a180461` | stable-decision | `docs/adr/058-properties-are-declared-by-frontmatter-keys.md` |
| `docs/adr/059-empty-daily-note-draft-is-temporary.md` | `c5f6cf338da82a5f407f22d7835eb534d4dc715f` | stable-decision | `docs/adr/059-empty-daily-note-draft-is-temporary.md` |
| `docs/adr/060-show-references-automatically-setting.md` | `22668f3452e631bbaff6871e89c6724bced9f233` | stable-decision | `docs/adr/060-show-references-automatically-setting.md` |
| `docs/adr/061-search-is-a-read-only-in-memory-scan-in-the-application-layer.md` | `6195d9a4d75c1e4f0534e24a78752b36d97da678` | stable-decision | `docs/adr/061-search-is-a-read-only-in-memory-scan-in-the-application-layer.md` |
| `docs/adr/062-crash-recovery-snapshots.md` | `21f332bc52e5727ca92312708cd512e7f0e4da45` | stable-decision | `docs/adr/062-crash-recovery-snapshots.md` |
| `docs/adr/063-atomic-vault-saves.md` | `e1c1644616d7e0d4b99d24ee4b62eb4476aa7664` | stable-decision | `docs/adr/063-atomic-vault-saves.md` |
| `docs/adr/064-inactive-space-profile-writer.md` | `0086dcec7327c17a3aaed82cb108a32d7a865abc` | stable-decision | `docs/adr/064-inactive-space-profile-writer.md` |
| `docs/adr/065-unsplash-requests-go-through-a-proxy-that-holds-the-key.md` | `6212cc34dc8c1b9a32554eb5d0a71458b363bee9` | stable-decision | `docs/adr/065-unsplash-requests-go-through-a-proxy-that-holds-the-key.md` |
| `docs/adr/066-folder-collection-page-shares-the-sidebar-sort.md` | `f89a4533c47c6701eee811310b3b4161b24f665f` | stable-decision | `docs/adr/066-folder-collection-page-shares-the-sidebar-sort.md` |
| `docs/adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md` | `40ae224858e681d1f72d55ae2c43a03e1c344a7f` | stable-decision | `docs/adr/067-first-run-welcome-content-is-installed-once-into-the-first-space.md` |
| `docs/adr/068-tasks-page-gets-an-overdue-tab.md` | `96523035ef81502abede8b759c0dcefe1078057e` | stable-decision | `docs/adr/068-tasks-page-gets-an-overdue-tab.md` |
| `docs/adr/069-volume-type-is-read-without-a-disk-space-api.md` | `258335d7dfbe606252b7590e29c15abb67b7407f` | stable-decision | `docs/adr/069-volume-type-is-read-without-a-disk-space-api.md` |
| `docs/adr/070-welcome-content-is-provisioned-by-the-welcome-screen-entry-point.md` | `9e0460121990b5de0f15a805828fc2f5a21f1dfe` | stable-decision | `docs/adr/070-welcome-content-is-provisioned-by-the-welcome-screen-entry-point.md` |
| `docs/adr/071-cross-instance-note-moves-relocate-by-page-id.md` | `fbc1c100348dc0d042b2d97a3b6a3397b70a0999` | stable-decision | `docs/adr/071-cross-instance-note-moves-relocate-by-page-id.md` |
| `docs/adr/072-delete-permanently-moves-the-item-to-the-macos-trash.md` | `664aa62357f0fd08797d7c9e6b4d740fe9c9f188` | stable-decision | `docs/adr/072-delete-permanently-moves-the-item-to-the-macos-trash.md` |
| `docs/adr/073-multiple-windows-preferences-belong-to-clutter-navigation-belongs-to-windows.md` | `fd34509d570bc86086aae732c5498c1118482f7a` | stable-decision | `docs/adr/073-multiple-windows-preferences-belong-to-clutter-navigation-belongs-to-windows.md` |
| `docs/adr/074-task-inbox-and-default-task-location.md` | `4c49267d0f94b3d9dedc4ad6d4727b32ec5ee2b5` | stable-decision | `docs/adr/074-task-inbox-and-default-task-location.md` |
| `docs/adr/076-task-collections-group-by-due-date.md` | `e1b94e160236cea639dd8ab03d6ca756f961f739` | stable-decision | `docs/adr/076-task-collections-group-by-due-date.md` |
| `docs/adr/077-completed-tasks-have-a-dedicated-view.md` | `5139d4b25c11943394ca9c9a488a294da69ae100` | stable-decision | `docs/adr/077-completed-tasks-have-a-dedicated-view.md` |
| `docs/adr/078-tasks-page-uses-four-action-oriented-tabs.md` | `803b4bd65f8befbfafd7c03bf7ce753f8744a0f4` | stable-decision | `docs/adr/078-tasks-page-uses-four-action-oriented-tabs.md` |
| `docs/adr/079-assets-library-catalog-contract.md` | `b55b844778655415c5582da2d3a5fc292d1735ad` | stable-decision | `docs/adr/079-assets-library-catalog-contract.md` |
| `docs/adr/080-rebuildable-indexes-and-session-lifecycle.md` | `b90b51c5d87af8b1f15d81e990438cbbf578cbe1` | stable-decision | `docs/adr/080-rebuildable-indexes-and-session-lifecycle.md` |
| `docs/adr/081-coherent-committed-page-reads.md` | `5c7fa541daee0c29e168fb0ebc91a7657c898cad` | stable-decision | `docs/adr/081-coherent-committed-page-reads.md` |
| `docs/adr/082-queued-page-write-intent-and-session-base.md` | `c65626c425a5ce93e1f7fb44b70cc3c6a766d792` | stable-decision | `docs/adr/082-queued-page-write-intent-and-session-base.md` |
| `docs/adr/083-overlapping-path-operation-admission.md` | `34772b4d2bb3706b52f10fc65ddf25d53fb241c0` | stable-decision | `docs/adr/083-overlapping-path-operation-admission.md` |
| `docs/adr/084-confirmed-relocation-reference-maintenance.md` | `68fffd92fd2aa48cda5020b1f85fa5f85f70f52d` | stable-decision | `docs/adr/084-confirmed-relocation-reference-maintenance.md` |
| `docs/adr/README.md` | `5940464fd5183d27985ececbb3cef827f9527d5e` | stable-decision | `docs/adr/README.md` |
| `docs/architecture-assessment.md` | `64e11ba65f4366dd6d24216730aedb9b88dd1248` | archive-after-gate | `docs/archive/legacy/architecture-assessment.md` |
| `docs/architecture-compliance-checklist.md` | `3df314a9f361667e7e90a0e555da911d238564e3` | archive-after-gate | `docs/archive/legacy/architecture-compliance-checklist.md` |
| `docs/architecture-evolution-roadmap.md` | `f0b6618842d20dc4135958d6774cdb008d1aa097` | archive-after-gate | `docs/archive/legacy/architecture-evolution-roadmap.md` |
| `docs/architecture-invariant-audit.md` | `24f2ef4bbfd1026ea4cfd2c1fab91cd26ec87009` | archive-after-gate | `docs/archive/legacy/architecture-invariant-audit.md` |
| `docs/architecture-simplification-progress.md` | `a3f948359c0b7d812b33e823edca112605151e2f` | archive-after-gate | `docs/archive/legacy/architecture-simplification-progress.md` |
| `docs/architecture-specification.md` | `8b99012a5e50e612e2faf7354235052fc203a251` | archive-after-gate | `docs/archive/legacy/architecture-specification.md` |
| `docs/architecture-target.md` | `0f8754152034d81eaeb5031ed938bb1b7459091d` | archive-after-gate | `docs/archive/legacy/architecture-target.md` |
| `docs/autosave-execution-model.md` | `90b26c06dfdb0c845c59489138eac82b58b2cac7` | archive-after-gate | `docs/archive/legacy/autosave-execution-model.md` |
| `docs/autosave-implementation-roadmap.md` | `b291f1c63f698a1e0a4e1c57f87c4946c9425b36` | archive-after-gate | `docs/archive/legacy/autosave-implementation-roadmap.md` |
| `docs/autosave-ownership.md` | `7a0c767c1be4f3c45482d9a8e7b7e8fe55fb9f97` | archive-after-gate | `docs/archive/legacy/autosave-ownership.md` |
| `docs/autosave-strategy-analysis.md` | `6572014baae3e0f83d8d115d6968a8666111d2f8` | archive-after-gate | `docs/archive/legacy/autosave-strategy-analysis.md` |
| `docs/autosave-validation-review.md` | `5a586c5d0a57336bb25acf2a848d8848ebf9fb5b` | archive-after-gate | `docs/archive/legacy/autosave-validation-review.md` |
| `docs/building-and-distribution.md` | `5773dd9c4a418af434004143266833a2c07b4104` | archive-after-gate | `docs/archive/legacy/building-and-distribution.md` |
| `docs/cm6-native-concealment-research.md` | `610986bc94027b71ebf32bb68f541796cb39268e` | archive-after-gate | `docs/archive/legacy/cm6-native-concealment-research.md` |
| `docs/compact-markdown-implementation-plan.md` | `622c2524accfba67eee707dec6ebbb26133b0da1` | archive-after-gate | `docs/archive/legacy/compact-markdown-implementation-plan.md` |
| `docs/durability-model.md` | `c445f8e02bbba1854e01f2fcf3d8f8234a82ff7c` | archive-after-gate | `docs/archive/legacy/durability-model.md` |
| `docs/editor-architecture-decisions.md` | `b9c6e7f6504de179803c0ed95bbf1ad14c401827` | archive-after-gate | `docs/archive/legacy/editor-architecture-decisions.md` |
| `docs/editor-feature-matrix.md` | `36dc73a63fdfbb7b46489a556f61ecb4a4023efd` | archive-after-gate | `docs/archive/legacy/editor-feature-matrix.md` |
| `docs/editor-research/README.md` | `fc05939173ff27fb8f7b2e69af9b3cb492d131fa` | archive-after-gate | `docs/archive/legacy/editor-research/README.md` |
| `docs/editor-research/backspace-indentation-investigation.md` | `ce39da8ef82571f7382ee71fefdbab7322a45ca6` | archive-after-gate | `docs/archive/legacy/editor-research/backspace-indentation-investigation.md` |
| `docs/editor-research/canonical-keyboard-odr-v1.md` | `9e99a8c085d74bb2caa5e79e0d7b832c7154ccda` | archive-after-gate | `docs/archive/legacy/editor-research/canonical-keyboard-odr-v1.md` |
| `docs/editor-research/canonical-keyboard-odr-v2.md` | `7a5bdea01b205c8e731cd2440c713f9dd7690ff4` | archive-after-gate | `docs/archive/legacy/editor-research/canonical-keyboard-odr-v2.md` |
| `docs/editor-research/clutter-editor-parser-architecture.md` | `e79220d934e9e94918f2caaa7d58d5d4c74a6a04` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-parser-architecture.md` |
| `docs/editor-research/clutter-editor-precedence-validation.md` | `ebc1e7b259ec02d107454e14cd506d63c6a94c42` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-precedence-validation.md` |
| `docs/editor-research/clutter-editor-relative-date-semantics.md` | `2abd7b8733111a18c2f4f1371994b1be89051626` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-relative-date-semantics.md` |
| `docs/editor-research/clutter-editor-semantic-resolution-model.md` | `2d2f1eda4e23a679cd2f11b55ecce732c7cc4cd5` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-semantic-resolution-model.md` |
| `docs/editor-research/clutter-editor-semantic-tokens-audit.md` | `e0e0122a0ea9d04992e703c9573345224e068abd` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-semantic-tokens-audit.md` |
| `docs/editor-research/clutter-editor-shared-semantic-inline-model.md` | `a2361758a578ce902bb295b0db3b8cbfb93a0bdb` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-shared-semantic-inline-model.md` |
| `docs/editor-research/clutter-editor-shared-token-interaction-contract.md` | `9499777fa9b5a4a156a271fb63ffb51e918ed5b3` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-shared-token-interaction-contract.md` |
| `docs/editor-research/clutter-editor-wikilink-grammar-corrections.md` | `1c6470db12056a69bf054e60e92212874000302f` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-wikilink-grammar-corrections.md` |
| `docs/editor-research/clutter-editor-wikilink-grammar.md` | `9fbbea094a99f0f302e3a5e8e94d50af95a252b9` | archive-after-gate | `docs/archive/legacy/editor-research/clutter-editor-wikilink-grammar.md` |
| `docs/editor-research/cm6-live-preview-rendering-architecture.md` | `56956b83099078c3a7844e6dc7555594a6a69dcf` | archive-after-gate | `docs/archive/legacy/editor-research/cm6-live-preview-rendering-architecture.md` |
| `docs/editor-research/inline-live-preview-region-odr-v1.md` | `aa2f08e8925cdd0271a7e5c31750aa332641fc21` | archive-after-gate | `docs/archive/legacy/editor-research/inline-live-preview-region-odr-v1.md` |
| `docs/editor-research/keyboard-caret-behavior-odr-v1.md` | `0a3e45d8b8831f52a937ac1a0ef8f6a404cf646f` | archive-after-gate | `docs/archive/legacy/editor-research/keyboard-caret-behavior-odr-v1.md` |
| `docs/editor-research/keyboard-odr-test-matrix.md` | `b97e1f2aa4d33da7bc609977b9c523575ae401e4` | archive-after-gate | `docs/archive/legacy/editor-research/keyboard-odr-test-matrix.md` |
| `docs/editor-research/legacy-editor-keyboard-behavior-recovery.md` | `d2f4d52f46206489a6cfd9bc24b8a7743863ad23` | archive-after-gate | `docs/archive/legacy/editor-research/legacy-editor-keyboard-behavior-recovery.md` |
| `docs/implementation-rules.md` | `4b9a07ff51f7d61ab98277837a908d126522e559` | archive-after-gate | `docs/archive/legacy/implementation-rules.md` |
| `docs/lezer-markdown-fragment-boundary.md` | `761999bd170feefeb4b9bc2c495e32062738572e` | retain | `docs/lezer-markdown-fragment-boundary.md` |
| `docs/list-item-architecture-odr.md` | `80160f95e78481cc4038906745fd1c325b5da366` | archive-after-gate | `docs/archive/legacy/list-item-architecture-odr.md` |
| `docs/list-soft-break-progress.md` | `577df46aaad4c6ec4ee07657955e196c8253f78a` | archive-after-gate | `docs/archive/legacy/list-soft-break-progress.md` |
| `docs/mac-app-store-release-checklist.md` | `f120918dea0c868c3763c3708f0c2e72678dbbbc` | archive-after-gate | `docs/archive/legacy/mac-app-store-release-checklist.md` |
| `docs/markdown-dom-structure-agreement.md` | `1fc284e425acc8e26330270a838218ac7406c16f` | archive-after-gate | `docs/archive/legacy/markdown-dom-structure-agreement.md` |
| `docs/media-ownership-and-reference-plan.md` | `c662eb03ca0bdcb5c288265bea5e8afc78de3a2c` | archive-after-gate | `docs/archive/legacy/media-ownership-and-reference-plan.md` |
| `docs/naming-conventions.md` | `d8f443bf34479664a21a49a6b3841adbbcdc5957` | archive-after-gate | `docs/archive/legacy/naming-conventions.md` |
| `docs/native-settings-subscription-progress.md` | `7daca93f7056b1bf200e61291b71754813bbc655` | archive-after-gate | `docs/archive/legacy/native-settings-subscription-progress.md` |
| `docs/obsidian-vs-clutter-editor-audit.md` | `386b8b5c5752413e52fedaec932dc575d6067ae8` | archive-after-gate | `docs/archive/legacy/obsidian-vs-clutter-editor-audit.md` |
| `docs/page-title-icon-image-plan.md` | `8c6c8a3f5dac90eb887f76d2d53c9f17d0972e0f` | archive-after-gate | `docs/archive/legacy/page-title-icon-image-plan.md` |
| `docs/privacy-and-app-store.md` | `4359f55fe8e723e21b98869a99783ae05ad169ce` | archive-after-gate | `docs/archive/legacy/privacy-and-app-store.md` |
| `docs/privacy-audit-2026-11-06.md` | `c32496eab765e78571be508dfdcd1813efc19e43` | archive-after-gate | `docs/archive/legacy/privacy-audit-2026-11-06.md` |
| `docs/privacy-policy.md` | `efecc1a3c32442d198bf61cc3bb3098ef97bdd71` | retain | `docs/privacy-policy.md` |
| `docs/privacy-release.md` | `38b00525084b6f80b49ff5aa669524b8b33c929e` | archive-after-gate | `docs/archive/legacy/privacy-release.md` |
| `docs/public-site/contact/index.html` | `91bb9880590cd229a6f684ed085455e3b6751f52` | retain | `docs/public-site/contact/index.html` |
| `docs/public-site/index.html` | `6c4aebdde05801b4728c2f8f948d2a7a088e0a00` | retain | `docs/public-site/index.html` |
| `docs/public-site/privacy/index.html` | `f332744b5a60623c733e344c71af26c8965fe40b` | retain | `docs/public-site/privacy/index.html` |
| `docs/release-architecture-security-audit.md` | `c648b8dda76d76fb934b925402f8a18559f9ec10` | archive-after-gate | `docs/archive/legacy/release-architecture-security-audit.md` |
| `docs/sidebar-final-integration-progress.md` | `48236905f3f806030f8f073a1dd72a363ebf41b0` | archive-after-gate | `docs/archive/legacy/sidebar-final-integration-progress.md` |
| `docs/sidebar-search-action-progress.md` | `57956068013e7f097df699a549d0e1db24d2aca7` | archive-after-gate | `docs/archive/legacy/sidebar-search-action-progress.md` |
| `docs/sidebar-shell-integration-progress.md` | `bbb67a46f0fc79025ac1529bef094865e1d0b2ac` | archive-after-gate | `docs/archive/legacy/sidebar-shell-integration-progress.md` |
| `docs/sidebar-sort-invalidation-progress.md` | `35702669ec7d4ff2470633214c25a82e570fd95e` | archive-after-gate | `docs/archive/legacy/sidebar-sort-invalidation-progress.md` |
| `docs/sidebar-startup-simplification-progress.md` | `bd048248d9eb9e67ea835f617f2dcb33e4aeab61` | archive-after-gate | `docs/archive/legacy/sidebar-startup-simplification-progress.md` |
| `docs/sparkle-signing-key-recovery.md` | `c47a142a6c45bb9c1544a4bb2363ba4d0106f530` | retain | `docs/sparkle-signing-key-recovery.md` |
| `docs/sparkle-updater-and-beta-distribution-odr.md` | `a1c687d817515fb9f0fe51a4ae8fb78c5b92a9fb` | archive-after-gate | `docs/archive/legacy/sparkle-updater-and-beta-distribution-odr.md` |
| `docs/support.md` | `4e197ae7d2e42a95f963f4010295f1a719697c28` | retain | `docs/support.md` |
| `docs/table-final-source-audit.md` | `aa26104d7bf7abc6806362d448b9bf07c019c056` | archive-after-gate | `docs/archive/legacy/table-final-source-audit.md` |
| `docs/table-implementation-plan.md` | `7cdadca9dfc3992f64615f809886bf364b8e837b` | archive-after-gate | `docs/archive/legacy/table-implementation-plan.md` |
| `docs/table-range-selection-clipboard-ux-contract.md` | `1aa348c7a2b6d288d083d2d6420859d89671aa96` | archive-after-gate | `docs/archive/legacy/table-range-selection-clipboard-ux-contract.md` |
| `docs/table-rewrite-progress.md` | `95e29cb02da256f72b1f6f11472e84191d2cc08e` | archive-after-gate | `docs/archive/legacy/table-rewrite-progress.md` |
| `docs/tag-architecture-research.md` | `da89bf14d24e05f7c3ce364f8b3e550a2be45fac` | archive-after-gate | `docs/archive/legacy/tag-architecture-research.md` |
| `docs/tasks-tab-state-consolidation-progress.md` | `3b4681ef6bf2ca38a6004ea6555c205e0711a864` | archive-after-gate | `docs/archive/legacy/tasks-tab-state-consolidation-progress.md` |
| `docs/tauri-webkit-editor-issues.md` | `40ad5d882f0ba95de09071bc6a37fb0619781eb1` | archive-after-gate | `docs/archive/legacy/tauri-webkit-editor-issues.md` |
| `docs/test-performance-progress.md` | `13b1e3bd6149605d772b78a932e587392de7335f` | archive-after-gate | `docs/archive/legacy/test-performance-progress.md` |
| `docs/testing/asset-drag-drop.md` | `8adacdb80db3fd100f512d9454b36187f8d77616` | retain | `docs/testing/asset-drag-drop.md` |
| `docs/third-party-dependency-inventory.json` | `c0d1c11a0abebea874cbaa18d2ad6855bbdf458a` | retain | `docs/third-party-dependency-inventory.json` |
| `docs/third-party-dependency-licenses.md` | `53959ac296a46da3e49defa9b1723a10b06d1555` | retain | `docs/third-party-dependency-licenses.md` |
| `docs/title-autosave-engine-vs-policy-investigation.md` | `7b9753913263ab7bda51c386021f739719c20385` | archive-after-gate | `docs/archive/legacy/title-autosave-engine-vs-policy-investigation.md` |
| `docs/title-body-persistence-consistency-investigation.md` | `0d8f251701fdc0da2b177901d5ff0096c35a6166` | archive-after-gate | `docs/archive/legacy/title-body-persistence-consistency-investigation.md` |
| `docs/writing-principles.md` | `235e5dc2b1c1e9523ab7d3164a7615429d307223` | archive-after-gate | `docs/archive/legacy/writing-principles.md` |

### Reference audit and cutover procedure

The old paths are still consumed beyond documentation: targeted default-branch search found root agent discovery and architecture rules; Ingest duplicate-id and Vault comments; editor semantic resolver/grammar comments; table PASTE_TEST_MATRIX; native release shell scripts (build-app-store.sh and verify-bundle.sh); pluginFsCapabilityAudit.test.ts; the sandbox automation and Unsplash runbooks. Search results cap at 20 and are not exhaustive. Examples distinguish present instruction links, source explanatory comments, historical ADR quotations and potentially executable references. Do not mechanically replace historical references with newer statements.

Run the following from a clean checkout of the exact candidate (requires Python 3 and Git). This is a proposed read-only audit procedure, not a command executed in this preparation session. It inventories literal references to every archive candidate's old path or basename throughout the **tracked** tree, including docs, comments, strings, scripts, tests and configuration. Reports every matching line and candidate path as JSONL; basename matches can be ambiguous, so human disposition is required. Reads actual tracked blobs at HEAD rather than ignored/untracked local data; non-UTF-8/NUL binary inputs are counted separately and require a dependency review where relevant. The manifest must still be present. Output to a file outside the repository; never commit the raw generated report as a new authority.

```bash
git rev-parse HEAD
git status --short
python3 - <<'PY' > /tmp/clutter-doc-reference-audit.jsonl
import json, pathlib, re, subprocess, sys

def git(*args):
    return subprocess.check_output(["git", *args])

if git("status", "--porcelain", "--untracked-files=no"):
    raise SystemExit("tracked checkout is dirty")
head = git("rev-parse", "HEAD").decode().strip()
manifest = git("show", "HEAD:docs/engineering/documentation-migration.md").decode()
rows = re.findall(r"^\| `(docs/[^|]+?)` \| `([0-9a-f]{40})` \| archive-after-gate \| `(docs/archive/legacy/[^|]+?)` \|$", manifest, re.M)
if len(rows) != 67 or len({r[0] for r in rows}) != len(rows):
    raise SystemExit("archive manifest is absent or has unexpected cardinality")
targets = {old: new for old, _, new in rows}
terms = {}
for old in targets:
    for term in {old, pathlib.PurePosixPath(old).name, old.removeprefix("docs/")}:
        terms.setdefault(term, set()).add(old)
pattern = re.compile("|".join(re.escape(t) for t in sorted(terms, key=len, reverse=True)))
entries = git("ls-tree", "-rz", "HEAD").split(b"\0")
counts = {"text": 0, "binary": 0, "non_blob": 0, "matches": 0}
print(json.dumps({"kind": "header", "head": head, "candidate_count": len(rows)}))
for entry in entries:
    if not entry:
        continue
    metadata, raw_path = entry.split(b"\t", 1)
    mode, kind, sha = metadata.decode().split()
    path = raw_path.decode("utf-8", errors="surrogateescape")
    if kind != "blob":
        counts["non_blob"] += 1
        print(json.dumps({"kind": "non_blob", "path": path, "type": kind}))
        continue
    blob = git("cat-file", "blob", sha)
    try:
        if b"\0" in blob:
            raise UnicodeError("binary")
        content = blob.decode("utf-8")
    except UnicodeError:
        counts["binary"] += 1
        print(json.dumps({"kind": "binary", "path": path}))
        continue
    counts["text"] += 1
    for line_no, line in enumerate(content.splitlines(), 1):
        hits = set()
        for match in pattern.finditer(line):
            hits.update(terms[match.group()])
        if hits:
            counts["matches"] += 1
            print(json.dumps({"kind": "reference", "path": path, "line": line_no,
                              "targets": sorted(hits), "text": line}))
print(json.dumps({"kind": "summary", **counts}))
PY
```

Classify every result as active authority (redirect to exact owning heading), historical evidence (pin original SHA or archive snapshot), executable input/test (verify required semantics before any path move), literal example/false positive, or protected consumer (do not change without scope review). The audit above does not resolve Markdown anchors, extensionless WikiLinks, dynamically composed paths, escaped/encoded paths, generated artifacts or external consumers. Separately check relative Markdown links and images, GitHub heading anchors with duplicate suffixes and explicit anchors, raw paths in code fences, source line references and external/deployed URLs. Record unresolved cases. Preserve original paths as narrow compatibility pointers only where an actual required external/legacy consumer cannot migrate; pointers must not retain obsolete normative prose.

Cutover ordering: (1) complete decision/contract coverage and resolve outstanding conflicts; (2) owner reviews exact archive/authority map and evidence; (3) atomically install current contracts, archive historical snapshots, migrate all active references and root discovery, remove temporary working extractions and duplicate governance bodies; (4) run link/anchor/reference, scope/diff and mandatory architecture/build/regression/native gates applicable to the final exact candidate; (5) report evidence and obtain explicit non-forced fast-forward approval. No publishing or runtime modification is authorized by this plan.

## Candidate wiki relative-file audit — checkpoint 21

At exact pre-checkpoint SHA 3586165e439847dc82e646b8222fa03b1cef5a2c, the GitHub recursive tree was complete (3,227 entries) and the main comparison contained 55 added Markdown files. All 55 candidate files were fetched in four bounded groups (15/15/15/10). A literal inline Markdown link target scan (relative paths, no whitespace, excluding URL schemes, including fenced examples) found 360 + 232 + 377 + 123 = 1,092 relative target occurrences, including 17 relative Markdown fragment occurrences. No file reads failed. 1,076 resolved to actual tree paths; 16 flagged targets were all in fenced proposed AGENTS/CLAUDE/Copilot text, where the candidate's current container directory is not the destination directory. Re-evaluated all 16 proposed instruction links relative to their intended destinations: 14 existing paths, 2 planned archive paths, no unexpected missing destination.

| Proposed future link | Required cutover action |
| --- | --- |
| docs/archive/legacy/editor-architecture-decisions.md | Install exact historical record at approved archive path or pin immutable evidence and revise root pointer |
| docs/archive/legacy/table-rewrite-progress.md | Install exact historical record at approved archive path or pin immutable evidence and revise root pointer |

This is a candidate-document literal path check, not a Markdown renderer or complete repository-wide audit. Fragment existence, reference-style links, encoded paths, quoted bare paths, dynamic references and historical/source line references are not validated by these counts. Original docs, source, tests, scripts, config and external consumers are not exhaustively scanned. The connector's per-call tool limit prevented a full-tree content scan in one operation; the complete checkout audit procedure above remains required. No raw report is committed as authority and no missing archive path is created by this checkpoint. Final authority and archive destinations remain proposals. Do not activate the candidate wrappers or retire original docs on these path counts alone.

## Candidate heading audit and authority-switch dependencies — checkpoint 22

At exact input SHA 1df784557ba4c07ee1c64f8ebd929086b8c9f17f, fetched all 55 candidate Markdown files in four groups (15/15/15/10). Found 21 relative inline Markdown heading-fragment occurrences (including the three fenced agent-instruction references resolved at their intended root/wrapper locations). Re-read the 13 destination files, generated basic GitHub-style ATX heading slugs (lowercase, punctuation removal, hyphenated spaces, duplicate suffixes), and matched all 15 unique destination headings. No unresolved occurrence. These are literal heading matches, not a rendered GitHub/extensionless/reference-style/dynamic link validator.

| Destination class | Exact headings and cutover disposition |
| --- | --- |
| Candidate migration map | exact-proposed-physical-disposition--pinned-blob-manifest; frozen-architecture-specification--exact-section-preservation — retain as historical migration evidence |
| Candidate agent governance | proposed-final-root-discovery-text-inactive-until-cutover — remove or revise draft-only navigation when actual wrappers activate; preserve original proposed text as history |
| Candidate architecture | resource-operation-contract-and-failure-matrix; page-and-folder-mutation-matrix; structural-edit-protection; external-reference-receipt-proof-adr-084; exact-native-outcome-and-retry-policy; recovery-record-lifecycle-and-adoption — retain current owners and heading paths |
| Stable ADR-083 | structural-edit-protection-amendment--accepted-by-owner-2026-11-29 — retain original record and heading |
| Original release documents | release-checklist-and-verification-baseline; current-submission-gates; owner-dashboard-confirmation--25-november-2026 — preserve original archived heading/pinned evidence; active release instructions must route to current distribution contract, not historical checklist |
| Original implementation rulebook | 7-mandatory-architecture-and-regression-gate-all-contributors-and-ai-agents — four active wiki references (editor keyboard/folding, tables, architecture compliance, testing) switch to candidate workflow at cutover |
| Candidate implementation workflow | same §7 slug — three proposed agent wrapper references matched, do not activate until dependencies exist |

### Coordinated transaction, not independent document deletions

The existing 161-row manifest is the exact proposed physical map (84 stable decisions/index, 10 retained public/evidence paths, 67 archive candidates). No decision-status promotion follows from the anchor audit. At cutover first verify baseline hashes, complete clause dispositions and classify actual inbound references; distinguish operational authority from historical proof and executable dependency. For each archive file preserve exact pinned original blob or immutable link, and rebase its links only with a recorded path-only diff. Do not delete an original file merely because its summary exists. Keep active implementation rulebook, compliance checklist, naming and writing text whole at their new locations. Retire temporary architecture extraction blocks only after every binding clause has a current owner or a retained exact binding reference. Keep unapproved research and decision status distinct. Rebase current authority links before moving history; do not treat all inbound citations as equivalent.

The three agent entrypoints and root ARCHITECTURE_RULES reference update must be part of the same transaction as the approved active contract paths and archive pointers. Retain all permanent clauses and §7, preserve the actual 10 protected paths, and leave runtime, release configuration, source/test behavior and public site inputs unchanged. If actual executable consumers require path changes, identify exact changes and verification impact rather than declaring the result documentation-only. Compare candidate vs main by Git blob/mode for every non-documentation input and record separately any permitted comment-only references. No merge or publication authorized by this audit.

### Remaining blocking evidence and local audit hand-off

A complete tracked-tree scan is still required before retiring original paths. The read-only script earlier in this document is ready to run against a clean exact candidate checkout, with JSONL output to /tmp/clutter-doc-reference-audit.jsonl. It does not change the repository. Review every reference, including self-references in the manifest, and identify protected consumers before the authority-switch commit. The full-tree scan was not executed in the connector; the candidate-file/heading checks are not a substitute. Require the report's header exact HEAD and summary, actual match rows, binary/nonblob exclusions and a clean status. An exact final-tree reference/anchor audit and original-to-archive preservation check follow the cutover, plus applicable runtime equivalence/verification and separate main approval. The original authority remains intact until these prerequisites and owner approval of the exact map are satisfied.

## Local tracked-tree audit evidence and migration disposition

Owner executed the read-only audit at exact SHA 5ac175b45a70a6c53899e4f493e43a62d0d0c99a in a detached temporary worktree and supplied the complete JSONL report. Header, summary and actual row counts agree: 67 archive targets, 2,868 UTF-8 text blobs, 37 binary blobs, zero non-blob entries, 2,905 total files, 1,187 matching lines in 281 files. All 67 targets occur. The binary rows are app/native-verify icon assets and bundled WOFF2 fonts; preserve every binary unchanged. This audit does not parse binary contents. The report is evidence for migration, not a new source of truth.

| Reference-origin partition | Matching lines | Required disposition |
| --- | ---: | --- |
| 67 proposed archival source paths | 349 | Historical snapshot links: preserve original SHA and context; rebase relative links or pin original evidence, not current policy |
| Stable ADR files/index | 128 | Preserve identifiers, status, rationale and heading anchors; update link paths only where required, record original SHA; distinguish binding decision from old implementation |
| Added candidate wiki documents | 452 | Current authority links switch to owning heading; historical citations and migration manifest retain provenance; not a blind replacement |
| Protected docs (support and signing recovery) | 2 | Preserve original protected bytes; resolve their actual referenced old paths before removal |
| Outside docs/ | 256 | Partition below; review actual consumer type |
| Total | 1187 | All matching lines assigned to an origin partition; individual semantic disposition still required before mutation |

Outside docs/, 141 files contain matching lines. Root discovery/rules: 19 lines across AGENTS.md, CLAUDE.md, ARCHITECTURE_RULES.md and .github/copilot-instructions.md, to switch together. Five runbook lines in the table PASTE_TEST_MATRIX, sandbox-test README and unsplash-proxy README require active vs historical routing. Two shell diagnostic strings refer to docs/building-and-distribution.md (build-app-store.sh:53 and verify-bundle.sh:159); these are output, not file-open operations. Two test description strings refer to writing-principles.md (WelcomeScreen.test.tsx:26) and autosave-execution-model.md (PageOperations.requestSave.test.ts:385); retain test names and behavior. Six README-only hits outside docs/ are false positives (three dependency package-lock URLs, atomic-test run.sh and wdio.atomic.conf.ts local README citations, unsplash-proxy wrangler.toml local README citation). Remaining 222 lines are apparent comment/config-comment citations including PrivacyInfo.xcprivacy; validate context and historical vs active meaning before edit. No file-open or executable dependency on an archived path was evident from the matched lines themselves; this is not proof that indirect/dynamic consumers do not exist. Do not modify package-lock, binary assets, shipped privacy manifest or executable behavior to fix a textual hit. The basename README.md match is intentionally over-inclusive (63 lines include this target, including unrelated wiki indexes); no global replacement.

### Proposed compatibility exceptions for owner approval

Preserve all 67 historical snapshots under their mapped archive paths, but permit a small number of old-path, non-normative navigation pointers where a verified protected consumer would otherwise break. Proposed explicit exceptions:

- docs/building-and-distribution.md: existing release-script diagnostics; point to distribution/release.md and original archived checklist, without modifying executable strings.
- docs/privacy-release.md: protected docs/support.md:3 link plus deployed-worker runbook references; point to current distribution/security-and-privacy.md and dated original evidence, without editing protected support content.
- docs/sparkle-updater-and-beta-distribution-odr.md: protected docs/sparkle-signing-key-recovery.md:116 link; point to exact original archive ODR and current distribution/release.md. Preserve key-recovery instructions exactly.

The three pointers are a proposed amendment to the earlier physical map, not approved or installed. Other source/test references still need an individual disposition: historical source comments may pin original evidence; active engineering instruction comments should identify the current owner; retain test names, protected bytes and actual runtime behavior. If changing source comments or test metadata is chosen, the final exact runtime blob comparison will not be identical; do not reuse prior test evidence without the applicable verification gate. Keep archive content and root authority unchanged until the coordinated map is approved and the remaining semantic/anchor/consumer dispositions are reviewed. No release, native execution or runtime modification authorized by this evidence.

Remaining work is the actual reference migration and authority/archive switch, not another full-tree input scan. The final tree needs fresh link/anchor and scope checks after any relocation; the initial audit is pinned to its input commit, not a future tree.

## Archive migration execution — approved scope, first physical relocation

Owner approved proceeding with the 67 archive destinations and the three compatibility exceptions following the full input audit. The complete original blob manifest was checked against 530e0463c6af02b4f35a3f00ddb3e33a362e7307: 67/67 exact hashes, no destination collisions. All 67 historical snapshots have been installed byte-for-byte in docs/archive/legacy with an [archive catalogue](../archive/README.md) linking to immutable original source context. This deliberately preserves snapshot-internal spelling, not current wiki link semantics; the catalogue's original links remain the historical navigation fallback. The archive itself is not a source of new binding policy.

The following 10 original paths are now retired (not pointer exceptions). The uploaded audit reported 31 matching lines for these ten targets, of which 27 were in the migration register and four were historical citations in the candidate wiki (ODR register, keyboard/folding, Tasks, testing). All actual relative citations in those five documents were changed to the archive location; original path strings in the pinned inventory remain evidence. No non-doc consumers were identified for these ten. The archived source headers and later acceptance/current-owner crosswalks were reviewed, and the deferred icon-image plan is explicitly retained as deferred research in the media candidate, not an implementation instruction.

- [cm6-native-concealment-research.md](../archive/legacy/cm6-native-concealment-research.md)
- [page-title-icon-image-plan.md](../archive/legacy/page-title-icon-image-plan.md)
- [native-settings-subscription-progress.md](../archive/legacy/native-settings-subscription-progress.md)
- [sidebar-search-action-progress.md](../archive/legacy/sidebar-search-action-progress.md)
- [sidebar-shell-integration-progress.md](../archive/legacy/sidebar-shell-integration-progress.md)
- [sidebar-sort-invalidation-progress.md](../archive/legacy/sidebar-sort-invalidation-progress.md)
- [sidebar-startup-simplification-progress.md](../archive/legacy/sidebar-startup-simplification-progress.md)
- [tasks-tab-state-consolidation-progress.md](../archive/legacy/tasks-tab-state-consolidation-progress.md)
- [test-performance-progress.md](../archive/legacy/test-performance-progress.md)
- [list-soft-break-progress.md](../archive/legacy/list-soft-break-progress.md)

The other 57 snapshots are staged copies while their original paths remain in force according to existing approval status. Do not remove those originals or activate the proposed agent wrappers simply because the snapshots now exist: binding clause extraction, active/legacy reference disposition and archive link navigation are not yet complete. This is an isolated testing-branch archival migration batch, not the completed coordinated authority switch. The three approved pointer exceptions are not installed until their original paths are actually retired. Existing root instructions, runtime, stable ADRs and ten protected source documents remain untouched. No runtime tests or release/merge requested by this archival batch; exact non-doc tree comparison and final cutover checks remain required.

## Second physical relocation — historical research, planning and acceptance evidence

Reviewed 62 audit hit lines for these 12 original targets and inspected the original source status and later crosswalks. All inbound live Markdown links and exact inline path citations in affected non-archive documents were routed to the original preserved snapshot. Stable ADR-021/022 and retained original records received reference-path-only edits; their original bytes remain retrievable at the pinned baseline. No decision status or policy is changed. The approved portions of the compact Markdown and media plans remain binding to the extent not superseded by later accepted decisions; relocation does not convert them into rejected proposals. Deferred features and security/native/external acceptance remain deferred. The dated architecture invariant and table/release audits remain evidence, not new implementation authorisation.

- [autosave-implementation-roadmap.md](../archive/legacy/autosave-implementation-roadmap.md)
- [autosave-validation-review.md](../archive/legacy/autosave-validation-review.md)
- [title-autosave-engine-vs-policy-investigation.md](../archive/legacy/title-autosave-engine-vs-policy-investigation.md)
- [title-body-persistence-consistency-investigation.md](../archive/legacy/title-body-persistence-consistency-investigation.md)
- [sidebar-final-integration-progress.md](../archive/legacy/sidebar-final-integration-progress.md)
- [architecture-evolution-roadmap.md](../archive/legacy/architecture-evolution-roadmap.md)
- [architecture-invariant-audit.md](../archive/legacy/architecture-invariant-audit.md)
- [compact-markdown-implementation-plan.md](../archive/legacy/compact-markdown-implementation-plan.md)
- [media-ownership-and-reference-plan.md](../archive/legacy/media-ownership-and-reference-plan.md)
- [obsidian-vs-clutter-editor-audit.md](../archive/legacy/obsidian-vs-clutter-editor-audit.md)
- [table-final-source-audit.md](../archive/legacy/table-final-source-audit.md)
- [release-architecture-security-audit.md](../archive/legacy/release-architecture-security-audit.md)

Total 22 original paths retired; 45 originals remain. All 67 baseline snapshots stay byte-identical. The archive's historical links retain original spelling, with pinned source context available through the catalogue; final navigation reconciliation is still required. This does not activate draft wiki authorities or retire governance, editor decision contracts or the frozen specification.

## Governance authority migration — approved scope

Owner's approved restructuring scope includes agent instruction consolidation. The four original governance files have been relocated to their canonical owners with original text retained in full. All four original blobs remain byte-identical in the historical archive; the old root-level docs copies are retired. All 66 compliance checks, original rulebook clauses, mandatory §7, naming and writing conventions are preserved. Only location references change.

- AGENTS.md is the sole universal mandatory root instruction owner. It retains the exact previous workflow and all permanent Claude sections. The actual root reading path still requires the original frozen spec, target/assessment, durability, editor decision log and table ledger until their own authority migration.
- CLAUDE.md and .github/copilot-instructions.md are discovery wrappers; root ARCHITECTURE_RULES.md retains all 14 rules and changes only two governance paths.
- Historical ADR and retained source-document path citations updated without decision-status changes; exact original history remains at the pinned baseline. Eleven matching source/test comment lines are location-only updates (no executable statement or test assertion changed); the WelcomeScreen test description intentionally retains its historical writing-principles citation so test identity remains unchanged. The archive manifest resolves that citation to the exact original.
- Four former originals are retired (26 of 67 total); 41 remain until their authority and reference dispositions are safe. No new compatibility pointers are approved beyond the prior three.

The source comment edits mean the exact non-documentation blob tree no longer matches main byte-for-byte. Verify the exact final candidate under the repository promotion gate; do not automatically reuse old runtime evidence solely on a comment-only assessment. No tests or native verification are executed by this migration. No main merge or release.

## Final original-path relocation checkpoint

All 67 inventoried original full records now have archive or relocated-record dispositions. The frozen specification is preserved in full at [architecture/frozen-specification.md](../architecture/frozen-specification.md) and remains binding with its accepted amendments. The three architecture history records are archived with original-context links. This does not certify final consumer/link integrity, nested-clause consolidation, authority transition or regression. The original migration map and blob hashes remain provenance, not a list of live paths. Complete the exact tracked-tree audit and reconcile all review drafts before requesting owner approval for the coordinated authority transition.

## Final source-reference scope and testing discovery reconciliation

At exact candidate 3f9a02530bb1044b78481da5869a2b95957f47e6, the 197 literal relative path occurrences in this migration register resolved to tracked destinations (fragments not checked). Compared the full untruncated Git tree with baseline 3768345ac2af63ced653088d256f192f3f714501: 128 changed paths outside docs/, four root/discovery Markdown files and 124 paths under apps/app/src/. No non-doc addition, deletion or mode change. The compare API returned all 124 app-source patches (verified against the complete tree, notwithstanding its overall 300-file response limit). All 215 removed/added line pairs matched after normalising only original and relocated documentation path spellings; 214 are source/test/CSS comment lines (including a CSS multiline comment continuation), one is PASTE_TEST_MATRIX.md. All 19 distinct new docs path targets exist. No executable source or test assertion change was found in these patches. This is exact diff review evidence, not a runtime blob equality claim, and not a replacement for the applicable promotion gate.

Reconciled the stale apps/app/TESTING.md discovery file with the canonical testing guide. The root package owns test:run; the app package owns Vitest test. Preserved the separate WebDriver workspace, selector ownership and devtools gates; no package scripts, test source, automation implementation or native behavior changed. The original package guide is pinned as historical evidence. Full tracked-text and anchor audit, residual decision/contract reconciliation and exact candidate regression remain open.
