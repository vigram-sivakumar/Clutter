import type { Vault } from '../models/Vault';
import type { VaultResource } from '../models/VaultResource';
import { VaultPath } from '../ingest/VaultPath';
import { ASSETS_DIRECTORY_NAME } from '../initialize/ensureAssetsDirectory';
import type { ResourceArchiveMetadataEntry } from './ResourceArchiveMetadataStore';

/**
 * Computes where an archived resource should return to on Restore —
 * the VaultResource counterpart to MoveService.resolveRestoreDestination
 * and FolderPathResolver.resolveRestoreDestination. The caller supplies one
 * snapshot of the archive provenance store; the resolver does not read
 * disk, publish records or create folders. ADR-083: a missing Assets
 * fallback is an explicit Gate dependency, not a resolution side effect.
 *
 * Resolution rules (per the approved Resource Restore design):
 * - Case A: an archive record exists for `resource`'s current (archived)
 *   path, and its `originalPath`'s parent folder still exists (or
 *   `originalPath` was directly under the vault root, which always
 *   "exists") -> restore to `originalPath`, unchanged. Mirrors Page/
 *   Folder's own root-is-always-valid treatment exactly (MoveService.
 *   resolveRestoreDestination's `parentDirectory === vault.root` branch) —
 *   a root-level resource is already a fully valid, already-modeled state
 *   (VaultQuery.getRootResources()/VaultResource.parentId: string | null),
 *   so there is no reason to divert this sub-case through Assets/.
 * - Case B: a record exists but that parent folder is gone -> fall back to
 *   Assets/, not the vault root (the one deliberate divergence from Page/
 *   Folder Restore, per the approved design).
 * - Case C: no record exists at all (e.g. the app restarted between
 *   Archive and Restore, or the record was otherwise lost) -> same Assets/
 *   fallback as Case B — this function does not distinguish "record
 *   missing" from "record's folder missing," since both resolve to the
 *   same destination.
 *
 * No collision-free renaming at the resolved destination — Restore never
 * auto-renames, for Page/Folder or here; `Vault.updateResourcePath`'s own
 * collision guard is what makes an occupied destination fail loudly,
 * exactly like MoveService.movePage's collision guard already does for a
 * page/folder restore.
 */
export type ResourceRestoreDestination =
  | { readonly path: string; readonly parentId: string | null; readonly needsAssetsFolder?: never }
  | { readonly path: string; readonly needsAssetsFolder: true; readonly parentId?: never };

export function resolveResourceRestoreDestination(
  resource: VaultResource,
  vault: Vault,
  entries: ReadonlyMap<string, ResourceArchiveMetadataEntry>
): ResourceRestoreDestination {
  const originalPath = entries.get(resource.path)?.originalPath;

  if (originalPath !== undefined) {
    const parentDirectory = VaultPath.parentDirectory(originalPath);

    if (parentDirectory === vault.root) {
      return { path: originalPath, parentId: null };
    }

    const originalFolder = vault.getFolderByPath(parentDirectory);

    if (originalFolder) {
      return { path: originalPath, parentId: originalFolder.id };
    }
  }

  const assetsPath = `${vault.root}/${ASSETS_DIRECTORY_NAME}`;
  const assetsFolder = vault.getFolderByPath(assetsPath);
  const path = `${assetsPath}/${VaultPath.filename(resource.path)}`;

  return assetsFolder ? { path, parentId: assetsFolder.id } : { path, needsAssetsFolder: true };
}
