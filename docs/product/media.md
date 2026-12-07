# Media, Assets library and references

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Catalog versus intentional library

[ADR-039](../adr/039-asset-catalog.md) defines derived catalog identities: local VaultResource id, remote exact URL; image/PDF kind and reference usage are distinct facts. [ADR-079](../adr/079-assets-library-catalog-contract.md) explicitly approves the narrower Assets page: local subset in the Assets move zone, direct entries/subfolders at each library level. Other local media remain indexed and resolvable; remote references remain catalog candidates subject to existing visibility/feature flags. No independent stored catalog, new entity type or additional identity owner.

[MembershipSelector](../../apps/app/src/core/application/membership/MembershipSelector.ts) and [AssetCatalogBuilder](../../apps/app/src/core/application/membership/AssetCatalogBuilder.ts) derive membership from canonical domain facts. Archived/hidden usage is not ordinary visible membership; safety/rewrite/retention checks must still protect applicable hidden/archived/live uses. A library image used as cover is not automatically moved into Attachments.

## Media ingress and ownership

[MediaImports.ts](../../apps/app/src/core/application/asset/MediaImports.ts) owns allocation, registration, remote-reference replacement; Application retains Space lifecycle admission/draining. Default explicit asset import and remote Save to vault use Assets. Pasted media and uploaded covers use lazily ensured Attachments unless explicit destination supplied. Current path references are vault-relative; preserve exact collision/conditional provider policies, no automatic migration of existing files. The [media plan](../archive/legacy/media-ownership-and-reference-plan.md) contains historical unimplemented proposals; its Attachments groundwork was subsequently accepted through ADR-079, but do not infer that every planned short-reference, promotion or cleanup feature shipped.

Media allocation reserves actual root scope for the space-wide naming/allocation scan. Ensure reserved destination before taking dependent lease. Recheck Space seal and captured destination identity, reject archived destination; perform import, then reconcileKnownPath using same admitted scope. Verify registered VaultResource before returning reference or rewriting any note. A physical file can exist after registration failure; report honestly, do not point notes at an unregistered resource or blindly delete a file whose ownership is uncertain. Release in finally. No competing allocation service.

Save remote image to vault coalesces concurrent same-URL promises; fetches before filesystem admission, may reuse byte-identical copy, verifies registered identity/path and archive state, then uses existing guarded PageOperations/FolderOperations body and metadata rewrites. A partial reference rewrite is reported (failed/skippedArchived/skippedHidden); saved file remains, no cross-note undo promise. Preserve photographer attribution and download reporting via [ADR-054](../adr/054-cover-credit-for-unsplash-covers.md) and [ADR-065](../adr/065-unsplash-requests-go-through-a-proxy-that-holds-the-key.md). Never put a secret key in the app.

## Relocation and cleanup

[ADR-049](../adr/049-move-zones.md) was amended: Templates movable; asset-outside-library policy per Space is opt-in with reference safeguards. [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md) authorizes guarded proven page/folder relocation reference facts, not arbitrary external resource identity guesses. Existing asset policy handles intentional moves; refusal before unsafe physical move and incomplete after-move reference results are distinct outcomes. Do not describe current multi-file moves as all-or-nothing.

The old media plan's stronger local promotion, short-name uniqueness, and destructive unused-attachment cleanup require explicit source/decision/verification evidence before becoming current contracts. This pass does not approve or implement them. Space avatar management belongs to SpaceProfileStore; inspect exact managed-avatar cleanup rules and protect old library assets. See [resource lifecycle](../architecture/resource-lifecycle.md), [persistence](../architecture/persistence.md), [settings](settings.md). No new runtime tests or media operations.

## Exact asset move policy amendments

[ADR-049](../adr/049-move-zones.md) contains both the superseded flat Templates rule and the two later amendments. Templates is ordinary workspace again; template kind follows location. Assets remains its own zone. The per-Space allowMovingAssetsToFolders preference defaults off; its setting visibility flag does not disable an already-saved enabled preference. Assets moves within/into Assets remain allowed; moves into workspace require opt-in. Ordinary folders cannot be moved back into Assets just because they once lived there. Picker candidates do not substitute for Gate validation (Daily Notes, archived destinations, self/descendant and root-file restrictions). Same-parent rename and moves wholly within Assets do not rewrite references under this asset policy.

The [AssetMovePolicy](../../apps/app/src/core/vault/persistence/AssetMovePolicy.ts) owns the interface, not reference discovery. The Application supplies the policy; [planMovedAssetReferences](../../apps/app/src/core/application/asset/rewriteMovedAssetReferences.ts) plans eligible reference updates before physical mutation. In resource dispatch, planning applies when the destination changes, the opt-in is on, and at least one endpoint is outside Assets. Thus moving back into Assets with the preference off is not an unconditional reference-maintenance guarantee. Folder moves map affected resources individually. Reference plans consider exact vault-relative WikiLink/Embed targets, Markdown images, note and folder covers and the Space avatar, including applicable archived notes and unsaved open editor text; an unsaved draft needing rewrite or an archived folder cover is a refusal, not an implicit promotion or permission override.

| Refusal reason | Boundary |
| --- | --- |
| unsupported-spelling | Recognized reference resolves by alternate spelling, such as ./ or encoded path; no speculative rewrite |
| changed-on-disk | A note needing rewrite changed externally; no overwrite |
| unsaved-draft | No persisted note to update; no forced promotion |
| archived-folder | Required folder cover change is not editable |
| unrepresentable-path | Reference syntax cannot safely carry destination |
| scan-failed | Completeness of required inspection is unknown |

AssetMoveRefusedError retains reason, subject and optional detail for diagnostics; user message is Unable to move followed by subject. Before-move refusal differs from post-move incomplete feedback. AssetMoveReferenceSummary carries moves (old/new vault-relative paths), updated count, failed entries (note/folder/avatar, id, path, text/cover/avatar usage and message), and complete. A follow-up runs after physical identity/scope release with ADR-083 current-target proof and expected cover/avatar values, so a newer edit is not overwritten and an obsolete move does not apply stale rewrites. No atomic multi-file transaction or automatic rollback; do not advertise the stronger local promotion guarantee from the historical media plan.

Representative existing [Application asset move cases](../../apps/app/src/core/application/Application.assetMove.test.ts) cover off/on isolation, picker/Gate parity, path restrictions, exact reference categories, archived and live notes, folder descendants, collision names, pre-move refusal, post-move incomplete results, newer cover/avatar and obsolete move races. [Reference planner tests](../../apps/app/src/core/application/asset/rewriteMovedAssetReferences.test.ts) and [Space preference tests](../../apps/app/src/core/application/space/SpaceProfileStore.assetMoves.test.ts) are located sources, not executed evidence.

### Original media-plan clause disposition

The [25 November media plan](../archive/legacy/media-ownership-and-reference-plan.md) distinguishes agreed direction and unimplemented proposals. Retain shared naming/collision retry groundwork and managed-avatar cleanup contract; preserve catalog/library distinction through ADR-079. Attachments storage and routing have later implementation evidence in MediaImports, but do not infer support for every proposed drop/icon path from that fact. Short-reference generation, full uniqueness-aware resolver migration, local Save to Assets promotion with stronger recovery guarantee, and manual unused-attachment deletion remain unapproved for treatment as shipped solely from this plan. No automatic migration of existing library assets or destructive cleanup. Existing exact-path references remain the current contract. The plan is historical evidence with individual active clauses, not a new implementation instruction.

## Deferred title icon image research

The [original title-icon image plan](../archive/legacy/page-title-icon-image-plan.md) was marked Deferred — not implemented at its recorded baseline. Keep the proposed shared picker, fallback and image ownership investigation available for any later separately approved task. This historical plan is not authorization for a new iconImage schema or runtime behavior and is not evidence of current support.


### Unsplash cover picker scroll ownership — 2026-12-07

The results grid remains the same mounted scroll element throughout loading, results, empty and error states. A replacement request (new effective search, Shuffle, or search orientation change) deliberately resets browsing to the top; loading retains the prior measured grid height to avoid collapsing the picker. Equivalent whitespace-only query edits do not restart requests. Thumbnail events, selection and unrelated parent renders do not reset scroll. Existing attribution, caching, request cancellation and failure semantics are retained. Shared Overlay positioning is intentionally unchanged pending native reproduction. Added focused DOM-lifecycle tests; execution and native WebKit verification pending.


## Page and folder image identity — authorised implementation (2026-12-07)

Owner approved mutual exclusion of emoji and image, a shared IconPicker, all existing note/folder identity consumers, 72px header and 20px compact thumbnail slots, page-coloured alpha-aware cutout, same testing branch and full regression at merge preparation. Tags retain emoji-only capability. No change to system icons, cover content, daily-note capabilities or existing asset ownership.

Checkpoint 1 (unverified): shared IconPicker owns the popover and reusable content; existing Space and emoji-only callers migrated, page More actions reuses content without nesting overlays. Existing Space upload, remove label, selection, emoji search, and no-vault-asset-browser behavior preserved. AppThumbnail exposes opt-in shape outline; one pixel reserved within the slot to avoid clipping by row ancestors. No file-extension test for the outline; current Space PNG policy retained separately. No metadata/persistence changes yet, so image selection is still enabled only in existing Space callers.

Architecture impact: UI/shared presentation only, callback capability gating, no new filesystem calls, aggregate writer, state index, Gate operation or session ownership change. Persistence Committed/Durable/Reconciled guarantees unchanged. Positive/negative checks: image-enabled picker upload/remove/tab behavior, emoji-only no image tab, existing menu swap, React/DOM shared outline class; no automated/native execution in this checkpoint. Next: owned frontmatter and facade normalization, effective-state and guarded asset reference handling, all identity consumers; do not expose note/folder image upload before the complete persistence and rendering path is wired.
