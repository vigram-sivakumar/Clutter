# Media, Assets library and references

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Catalog versus intentional library

[ADR-039](../adr/039-asset-catalog.md) defines derived catalog identities: local VaultResource id, remote exact URL; image/PDF kind and reference usage are distinct facts. [ADR-079](../adr/079-assets-library-catalog-contract.md) explicitly approves the narrower Assets page: local subset in the Assets move zone, direct entries/subfolders at each library level. Other local media remain indexed and resolvable; remote references remain catalog candidates subject to existing visibility/feature flags. No independent stored catalog, new entity type or additional identity owner.

[MembershipSelector](../../apps/app/src/core/application/membership/MembershipSelector.ts) and [AssetCatalogBuilder](../../apps/app/src/core/application/membership/AssetCatalogBuilder.ts) derive membership from canonical domain facts. Archived/hidden usage is not ordinary visible membership; safety/rewrite/retention checks must still protect applicable hidden/archived/live uses. A library image used as cover is not automatically moved into Attachments.

## Media ingress and ownership

[MediaImports.ts](../../apps/app/src/core/application/asset/MediaImports.ts) owns allocation, registration, remote-reference replacement; Application retains Space lifecycle admission/draining. Default explicit asset import and remote Save to vault use Assets. Pasted media and uploaded covers use lazily ensured Attachments unless explicit destination supplied. Current path references are vault-relative; preserve exact collision/conditional provider policies, no automatic migration of existing files. The [media plan](../media-ownership-and-reference-plan.md) contains historical unimplemented proposals; its Attachments groundwork was subsequently accepted through ADR-079, but do not infer that every planned short-reference, promotion or cleanup feature shipped.

Media allocation reserves actual root scope for the space-wide naming/allocation scan. Ensure reserved destination before taking dependent lease. Recheck Space seal and captured destination identity, reject archived destination; perform import, then reconcileKnownPath using same admitted scope. Verify registered VaultResource before returning reference or rewriting any note. A physical file can exist after registration failure; report honestly, do not point notes at an unregistered resource or blindly delete a file whose ownership is uncertain. Release in finally. No competing allocation service.

Save remote image to vault coalesces concurrent same-URL promises; fetches before filesystem admission, may reuse byte-identical copy, verifies registered identity/path and archive state, then uses existing guarded PageOperations/FolderOperations body and metadata rewrites. A partial reference rewrite is reported (failed/skippedArchived/skippedHidden); saved file remains, no cross-note undo promise. Preserve photographer attribution and download reporting via [ADR-054](../adr/054-cover-credit-for-unsplash-covers.md) and [ADR-065](../adr/065-unsplash-requests-go-through-a-proxy-that-holds-the-key.md). Never put a secret key in the app.

## Relocation and cleanup

[ADR-049](../adr/049-move-zones.md) was amended: Templates movable; asset-outside-library policy per Space is opt-in with reference safeguards. [ADR-084](../adr/084-confirmed-relocation-reference-maintenance.md) authorizes guarded proven page/folder relocation reference facts, not arbitrary external resource identity guesses. Existing asset policy handles intentional moves; refusal before unsafe physical move and incomplete after-move reference results are distinct outcomes. Do not describe current multi-file moves as all-or-nothing.

The old media plan's stronger local promotion, short-name uniqueness, and destructive unused-attachment cleanup require explicit source/decision/verification evidence before becoming current contracts. This pass does not approve or implement them. Space avatar management belongs to SpaceProfileStore; inspect exact managed-avatar cleanup rules and protect old library assets. See [resource lifecycle](../architecture/resource-lifecycle.md), [persistence](../architecture/persistence.md), [settings](settings.md). No new runtime tests or media operations.
