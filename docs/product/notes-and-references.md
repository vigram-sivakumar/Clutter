# Notes and References

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Drafts

[ADR-017](../adr/017-draft-page-lifecycle.md), [ADR-037](../adr/037-single-global-draft.md) and [ADR-059](../adr/059-empty-daily-note-draft-is-temporary.md) govern the single draft and promotion path. Today's empty Daily Note remains available. An abandoned empty draft for another date is discarded even when navigation history refers to it, subject to active, save-error and content guards. History skips stale entries instead of recreating them. See [document lifecycle](../architecture/document-lifecycle.md).

## References

[ADR-060](../adr/060-show-references-automatically-setting.md) amends the historical hidden-by-default amendment in [ADR-052](../adr/052-references-display-preferences.md). The app-wide automatic setting defaults on; explicit Show displays the section even when empty, explicit Hide hides it, and otherwise the setting and reference count decide. Expansion is independent. Saved choices are not rewritten by the app-wide preference.

The [compact/reference migration ledger](../archive/legacy/compact-markdown-implementation-plan.md) records the owner-approved read-only CodeMirror References surface, with actual Embed nodes represented as WikiLinks and no source mutation. Sidebar and collection list/table rows receive readable text; rich cards retain separate rendering. Daily Note descriptions are literal; selected body previews retain the first physical line of their selected block. Ordinary tag contexts are physical lines; actual table cells are identified by original source bounds, not equal display strings. See [projection evidence](../editor/presentation.md).

Draft and reference visibility implementation, note/folder actions, properties and tag interactions require full source/test reconciliation. Do not silently replace the observed first-line policy with a new sentence segmentation algorithm.


## Standalone folder creation

The later [Phase 2 scope amendment](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/architecture-simplification-progress.md#L21-L33) and final acceptance supersede the earlier inline Folders-row proposal. [NewFolderDialog.tsx](../../apps/app/src/features/notes/shortcuts/NewFolderDialog.tsx) supplies one shared standalone dialog and existing NewFolderContent. Folders-section plus expands its section and opens the dialog; per-folder plus still creates a note draft. Contextual Move picker creation remains its separate destination-selection exception, not a standalone dialog navigation.

[createAndOpenFolder.ts](../../apps/app/src/features/notes/helpers/createAndOpenFolder.ts) validates prohibited characters and leading period before resolving a lazy parent, then FolderOperations.create, optional updateMetadata, and open. FolderOperations.create itself only persists and returns identity; UI workflow owns activation. Cancel creates nothing. This records the actual pinned implementation and the ledger's approved create-and-open contract, not a new navigation decision. Recovered owner context from 28 November 2026 also supports opening the created folder collection and retaining the contextual Move-picker exception; this is a recovered summary, not a new decision transcript. Earlier tests/notes mentioning only dialog closure do not prove that activation is forbidden; if an alternative no-navigation rule is intended, reconcile its precise later approval rather than silently editing behavior. Preserve invalid-name/collision feedback and no success indication for failed writes.

The accepted Phase 2 record also removed the unused FolderTree VaultQuery prop: MembershipSelector supplies membership, EffectivePageState supplies committed/durable reconciliation. Manual ordering and move feedback stay with the existing owner. Full folder/dialog consumer and native matrix still pending.
