# Asset and embed refinements — temporary handover

Branch: `testing/asset-embed-refinements`. Accepted base and reviewed source: `b311a19d4f6a8300c1f05828c16ff6e47ae32af1` (owner acceptance of CSS/UX batch; previous scoped verification exception is not a standing exception). See AGENTS.md, implementation-workflow §§1–7, frozen specification §§3, 5–7, 12, ADR-048, ADR-049, ADR-079 and ADR-084.

## Scope and status

Owner requested backlog completion one by one; this branch is limited to related asset/embed refinements:
- [x] Assets collection vs standalone asset viewer action parity, distinguishing Markdown occurrence actions (candidate, tests pending).
- [x] Move to for eligible local assets, including Attachments promotion; existing shared path reviewed, missing-root opt-in destination edge corrected (candidate, tests pending).
- [x] Local path vs remote URL copy wording; canonical media menus reviewed, remote cover URL wording aligned (candidate, tests pending).
- [x] Invalid embed CSS, missing-note control wrapper and right-edge alignment; existing accepted implementation, owner confirmed complete.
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

## Menu parity checkpoint — owner approved separation

Asset collection and expanded viewers use the neutral asset projection in the canonical builder; inline Markdown retains its occurrence projection using the same file groups. Image admission and URL handlers moved from the editor component into the existing asset handler helper; collection grants real image copy/cover, Reveal and PDF export. Preserve collection-only Rename and existing locked/archived/embed-origin grants. Owner subsequently approved omitting Reveal in Clutter from both the Assets collection menu and viewers opened from that collection (13 December 2026); keep it in Markdown embeds and their viewers when granted, and preserve other opening contexts. Added collection parity and capability tests; no execution or acceptance claimed. No new UI primitive or mutation path. Existing asset picker/batch bindings unchanged.

## Reveal in Clutter checkpoint (owner approved)

Reviewed source at `88628c3027384ade5874355ce6cc0c723b12741f`; restored baseline collection omission because the asset is already visible there. ADR-048 surface profile owns the omission, independent of Rename availability; PageHost no longer supplies the redundant grant. Existing handler/definition, Reveal in Finder, viewer and inline admission, move/persistence and archive/lock policies remain unchanged. Impact: collection image/PDF menus hide Reveal in Clutter with or without Rename, while viewers retain their executable grant; portable collection and canonical-builder assertions cover both sides, preserving shared action dispatch coverage. Self-reviewed source changes; tests not executed, final batch gate pending.

## Asset-origin viewer Reveal checkpoint (owner clarified)

Reviewed `8549ab47b774aa81c2d9438899c29ceaf5c32719`. The collection click now passes its opening context through the existing AppLayout-owned overlay state; both local image and PDF viewer grants omit Reveal in Clutter when opened from an asset collection. Search, sidebar, save feedback, Markdown occurrence and existing lock/archive restrictions retain their current grants. No changes to shared action definitions, viewers, rename exception or persistence. Added real AppLayout collection-to-viewer menu assertions for image/PDF (Reveal absent, Finder/Move/archive present); existing PageHost.pdfEmbedExpand tests retain positive Markdown viewer/inline Reveal and hidden attachment assertions. Self-reviewed; portable and native execution pending final batch gate.

## Move destination checkpoint — owner approved

Reviewed `8a1df36fedf151af2c3383f4d3b6941433ed2bfa`. PageHost and AppLayout already use createAssetMoveActions for inline and expanded media; useBlockResourceMove revalidates the occurrence and live grants, and the existing Gate owns reference-safe moves (including Attachments promotion, collision handling and refusal/incomplete feedback). Real library collection assets have an Assets root; existing collection and batch bindings stay unchanged. ADR-049's opt-in workspace destinations were accidentally skipped when the physical Assets root was absent: the shared buildMoveDestinationItems returned before its existing workspace walk. Skip only the absent subtree instead. Impact: with the preference enabled, ordinary destinations (including nested ones) remain visible without creating Assets; disabled preference, reserved/hidden/archived exclusions, file root prohibition, existing Assets-first ordering and passive lazy root behavior remain unchanged. The existing media helper still prepends its lazy Assets row and resolves it only on explicit selection; no sentinel enters batch or Gate. Added real MembershipSelector builder assertions for absent/present root and preference toggling. Existing PageHost.pdfEmbedPosition, PageHost.archivedControls and Application.assetMove cover lazy creation/cancellation, restrictions and reference maintenance. Source self-review only; execution pending final batch gate.

## Copy path / Copy URL checkpoint

Reviewed `46267508c985071ecd5c7041eccb66cc3514f875`. Collection, overlay and PDF inline menus already bind local Copy path to createResourceLocationActions → createLocationActions and the existing From vault / Full path / As Markdown formats; the inline image intentionally copies the stored occurrence reference directly (embed-block-boundaries decision, 13 December). Remote asset surfaces already copy the original URL via the shared remote handlers; inline uses the same clipboard owner with live occurrence validation. Remote covers alone still used Copy image address / Image address copied. Align both cover triggers with the existing Copy URL label and remote URL handler; retain the existing cover-only remote admission, no new local cover action, no changes to bitmap copying, path representations or stored references. Tests updated for both cover menus, exact URL query preservation, feedback and local omission; canonical definitions share one URL label. Source self-review; tests not executed.

## Invalid embed checkpoint — existing implementation retained

Owner confirmed this task was already completed. Source at `ae3fdb61a85b0a3b1d637e721ad3d1e92cb4b688` confirms invalidEmbedCard.ts uses the shared controls wrapper and primaryAction instead of More actions for a creatable missing note; NoteEmbedWidget supplies Create through that path. invalidEmbedCard.css owns the row padding, flex alignment and right-edge geometry. Existing accepted implementation retained without CSS or editor changes. No fresh native visual or regression execution claimed.

## Next action

Review the complete branch against the accepted base, reconcile permanent decisions/evidence, retire the temporary ledger as prescribed, and prepare the exact final candidate for manual portable/native verification and owner approval. No merge authorised.
