# Notes and References

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Drafts

[ADR-017](../adr/017-draft-page-lifecycle.md), [ADR-037](../adr/037-single-global-draft.md) and [ADR-059](../adr/059-empty-daily-note-draft-is-temporary.md) govern the single draft and promotion path. Today's empty Daily Note remains available. An abandoned empty draft for another date is discarded even when navigation history refers to it, subject to active, save-error and content guards. History skips stale entries instead of recreating them. See [document lifecycle](../architecture/document-lifecycle.md).

## References

[ADR-060](../adr/060-show-references-automatically-setting.md) amends the historical hidden-by-default amendment in [ADR-052](../adr/052-references-display-preferences.md). The app-wide automatic setting defaults on; explicit Show displays the section even when empty, explicit Hide hides it, and otherwise the setting and reference count decide. Expansion is independent. Saved choices are not rewritten by the app-wide preference.

The [compact/reference migration ledger](../compact-markdown-implementation-plan.md) records the owner-approved read-only CodeMirror References surface, with actual Embed nodes represented as WikiLinks and no source mutation. Sidebar and collection list/table rows receive readable text; rich cards retain separate rendering. Daily Note descriptions are literal; selected body previews retain the first physical line of their selected block. Ordinary tag contexts are physical lines; actual table cells are identified by original source bounds, not equal display strings. See [projection evidence](../editor/presentation.md).

Draft and reference visibility implementation, note/folder actions, properties and tag interactions require full source/test reconciliation. Do not silently replace the observed first-line policy with a new sentence segmentation algorithm.
