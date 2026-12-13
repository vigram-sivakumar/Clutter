# Asset and embed refinements — temporary handover

Branch: `testing/asset-embed-refinements`. Accepted base and reviewed source: `b311a19d4f6a8300c1f05828c16ff6e47ae32af1` (owner acceptance of CSS/UX batch; previous scoped verification exception is not a standing exception). See AGENTS.md, implementation-workflow §§1–7, frozen specification §§3, 5–7, 12, ADR-048, ADR-049, ADR-079 and ADR-084.

## Scope and status

Owner requested backlog completion one by one; this branch is limited to related asset/embed refinements:
- [ ] Assets collection vs standalone asset viewer action parity, distinguishing Markdown occurrence actions.
- [ ] Move to for eligible local assets, including Attachments promotion; verify existing shared move path before changing.
- [ ] Local path vs remote URL copy wording; check all live media surfaces.
- [ ] Invalid embed CSS, missing-note control wrapper and right-edge alignment; no margins on CM-managed lines/wrappers.
- [ ] Final source review, permanent decision/evidence update, ledger retirement, manual acceptance gate and owner approval.

Separate later branches: shared UI (tooltips, shortcuts, submenu Escape and collection preferences), upload/Markdown import, Markdown paste/Shift+Enter/syntax audit, font size and Unsplash spinner. Completed task reveal is out of scope; first-open Edit source scroll jump previously deferred and remains out of scope. No merge/release authorised.

## Discovery checkpoint (source only)

- PageHost.tsx passes local asset menu actions into buildAssetItemMenu in app/layouts/page/body/buildCollectionItemMenu.ts, and opens the same resource via AppLayout.openVaultResourceOverlay. Collection currently calls buildResourceActionMenu with assets-collection profile and a fixed active context: no executable image copy, reveal or PDF export grant and no local cover grant. AppLayout passes those actual grants to the opened viewer.
- ImageOverlayMoreActions.buildImageAssetMenu and PdfViewerMoreActions use buildLocalMediaAssetActionMenu (features/notes/helpers/buildAssetMenuHandlers.ts) for capability admission, then buildMediaActionMenu for active expanded viewers. That second layout also serves Markdown inline controls; it reorders Set as cover image/Copy image ahead of Move and separates Move. Collection bypasses it. Remote collection builder likewise bypasses the second layout.
- resourceActionSurfaces.ts and ResourceContextMenu.rename.test.tsx explicitly establish the approved collection-only Rename exception. Do not remove an existing capability or silently add rename to embed viewers. Preserve it unless owner expressly approves an amendment. Literal parity including Rename is therefore open.
- AppLayout resourceOverlay.fromEmbed already distinguishes occurrence-opened viewers; archive grant is withheld there. Preserve occurrence vs standalone semantics, locked-media safe grants, archived image/PDF distinctions, exact item/handler admission and shared canonical wording. No Markdown source edits, new persistence methods, domain policy, new history or duplicate action registry.
- createAssetMoveActions already prepares Assets destination including lazy root and uses ResourceOperations/FolderOperations. Gate/asset-reference maintenance remains authoritative. Collection currently builds its own picker binding with buildMoveDestinationItems/createFolderInZone and batch selection has separate awaitable domain calls; do not pass lazy UI sentinel into batch Gate.
- Canonical Copy URL/Copy path labels already exist in resourceActionDefinitions; inspect any remaining labels before changing.
- Existing invalidEmbedCard.ts/invalidEmbedCard.css own broken-media controls; inspect missing-note construction and CM6 boundary before alignment correction.
- Prior Shift+Enter decision is deliberate (2026-12-03, docs/editor/keyboard-and-folding.md, markdownEnterKeymap.ts). Defer to Markdown branch, do not treat as a bug or alter without scoped approval.

## Next action

Implement first menu parity checkpoint by extending existing capability admission and canonical resource action presentation rather than creating another menu. Keep the standalone resource menu distinct from Markdown-specific controls and preserve collection-only Rename, unless separately amended. Trace live image/PDF/remote grants and handlers, test ordering/dividers, action targets, unavailable cases, selection and locked/archived/occurrence exclusions. Compare against existing ImageOverlay/PdfViewer and collection tests. No actual runtime reproduction, build or regression executed; source review only, independent review not performed. All candidate checks pending; run full portable/native/advisory and manual/hosted final gate on exact clean candidate unless owner explicitly approves a scoped exception.
