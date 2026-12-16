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

[createAndOpenFolder.ts](../../apps/app/src/features/notes/commands/createAndOpenFolder.ts) validates prohibited characters and leading period before resolving a lazy parent, then FolderOperations.create, optional updateMetadata, and open. FolderOperations.create itself only persists and returns identity; UI workflow owns activation. Cancel creates nothing. This records the actual pinned implementation and the ledger's approved create-and-open contract, not a new navigation decision. Recovered owner context from 28 November 2026 also supports opening the created folder collection and retaining the contextual Move-picker exception; this is a recovered summary, not a new decision transcript. Earlier tests/notes mentioning only dialog closure do not prove that activation is forbidden; if an alternative no-navigation rule is intended, reconcile its precise later approval rather than silently editing behavior. Preserve invalid-name/collision feedback and no success indication for failed writes.

The accepted Phase 2 record also removed the unused FolderTree VaultQuery prop: MembershipSelector supplies membership, EffectivePageState supplies committed/durable reconciliation. Manual ordering and move feedback stay with the existing owner. Full folder/dialog consumer and native matrix still pending.

### Cell-specific reference context and navigation (2026-12-07)

Owner approved matching the Tags context contract: one entry per recognised header/body table cell, repeated occurrences in one cell grouped, distinct cells never merged even if their text matches. Ordinary lines, task references, grouping, ordering and provenance are unchanged. The shared core tableCellForRange resolver reads the authoritative ingest syntax tree for Tags and References. Reference cell previews use the existing table inline painter in an inert read-only CM6 shell, retaining table transport syntax and embed-as-WikiLink policy rather than rendering a whole row. The 1,500 character preview work limit remains.

The existing PendingEditorReveal request still carries exact raw occurrence positions and a BodySnapshot; the common normalized-editor boundary remains the sole provenance check. The shared reveal state resolves projected cell addresses against the table engine's canonical source map, deduplicates by table/row/column, and uses the existing visible/fade/clear lifecycle (2,500ms + 400ms). Only the exact cell receives paint, without source, history, selection or activation changes. Ordinary lines keep their existing reveal decoration. Navigation scrolls the first target into view in both the page and table scrollport, including a bounded, stale-request-guarded materialisation path for offscreen tables. Unsupported/nonprojectable table syntax retains ordinary line fallback. All three callers use their existing requests; no new sidebar/collection reveal pipeline.

Added source, preview and cell-lifecycle assertions. Native verification remains required for header/body cells, duplicate references, multiple cells on one row, far-offscreen and horizontally overflowing tables, tag collection/sidebar and References click navigation, selection preservation and fade. No build or regression suite run in this chat.

### Local regression reconciliation — 2026-12-07

The reported local Vitest run had 35 failures. Reconcile behaviour against the already-approved contracts rather than changing production appearance to match stale tests.

- Table creation, including the shortcut, explicit grid insertion and native Markdown insertion, records selection ownership in the existing root history bookmark. History replay bypasses transaction filters. The root-owned semanticBlockHistory extension resolves the admitted creation address against the current syntax tree, re-admits the exact canonical block range through a non-history selection transaction, and refuses invalid/protected ranges without grid fallback. The table controller only relinquishes its grid intent before root restoration; it neither resolves nor dispatches the restored semantic range. Existing cell-edit history keeps its own grid intent. Tests cover redo after dismissal, repeated replay, native paste and a single document-history entry.
- Card header exposes a slot stacking layer via a CSS custom property, consumed by the entry's own action stylesheet. No foreign component selector or architecture-test exception. The app's approved surface, radius, opacity and spacing remain unchanged. Owner deferred the public-site implementation review: the site theme is restored byte-for-byte to its pre-reconciliation revision, and palette/elevation tests preserve each surface's independent baseline. No site migration or parity requirement is introduced.
- Collection tests preserve mount-local selection-scope identity, check actual folder card titles and default Name sort, honour the asset property feature gate, and distinguish a same-parent reorder insertion beside a note from moving into a folder. No change to move eligibility or persisted sorting. Reference previews retain unresolved WikiLink text, stripping only embed syntax and rendering the aliased resolved display; no separate parser.

These changes address the identified failure contracts at source level only. A new local regression run, type/build checks and native visual verification remain required. CI is intentionally skipped and main has not been merged.

#### Regression follow-up — 2026-12-07

The owner ran the portable suite on `46a5920`: 1,010 passing files, 1 failed assertion, 1 suite blocked at transform, 19,044 passing executed tests. All reported table history cases passed at that revision. Corrected the theme test title's invalid apostrophe and moved the fenced-code radius assertion from physical text lines to the existing measured block background painter, while explicitly retaining unrounded base/physical code lines. No app or website theme edits.

Owner approved the further history separation before promotion. Root replay is now independent of the table controller and projection; added a controller-free editor regression with caret dismissal, repeated undo/redo and exact source/selection/history-depth checks. The existing table bookmarks carry only the admitted creation owner/address, with one root document history. The root restoration still uses a non-history selection transaction because CM6's replay bypasses filters; there is no second undo stack or delayed focus task. The prior passing result predates this refinement and the corrected theme suite must execute. Local targeted verification, full portable/native verification and manual acceptance remain required. No CI or main promotion.

Targeted local verification on `8ffcd10`: 355 of 356 tests passed, including all 199 table live-wiring cases and all 67 colour-token assertions. The new controller-free replay test failed before undo/redo because its fixture encoded literal backslash-n sequences instead of Markdown line breaks. Corrected the fixture to use actual line breaks at runtime (`ca3840e`); production history implementation and assertions remain unchanged. Rerun the semantic live-wiring suite before full verification.
