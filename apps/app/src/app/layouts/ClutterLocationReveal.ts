import type { ClutterRevealTarget } from '@core/presentation/resource-actions/resourceActionTypes';
import type { Application } from '@core/application/Application';
import type { ActiveView } from '@core/workspace/Workspace';
import { planTreeReveal } from '@features/notes/sidebar/treeVisibility';

export type AssetLibraryReveal = {
  readonly destination: 'assets';
  readonly resourceId: string;
  /** null identifies the top-level Assets collection, not the workspace root. */
  readonly folderId: string | null;
};
export type ClutterLocationReveal =
  | { readonly destination: 'sidebar'; readonly target: ClutterRevealTarget }
  | AssetLibraryReveal;

/** Resolve only actual destinations. The library is the ADR-079 subset,
 * not the broad asset catalog; attachments never gain a presentation row. */
export function resolveClutterLocation(application: Application, target: ClutterRevealTarget, showAssets: boolean): ClutterLocationReveal | null {
  const { membershipSelector, vault, query } = application;
  if (planTreeReveal({
    membershipSelector, showAssets, folderItemLimit: 0, expandedFolders: [], dragRevealedCaps: [],
  }, vault, query, target)) return { destination: 'sidebar', target };
  if (target.kind !== 'resource') return null;
  const resource = vault.getResource(target.id);
  const parent = resource?.parentId ? vault.getFolder(resource.parentId) : undefined;
  // No catalog construction for a hidden attachment or ordinary file.
  if (!resource || !parent || !membershipSelector.isAssetsFolder(parent)) return null;
  // Library membership alone does not make a dot-hidden containing folder
  // navigable. Honour the existing folder visibility policy at every depth.
  if (query.getFolderAndAncestorIds(parent.id).some(id => {
    const folder = vault.getFolder(id);
    return !folder || !membershipSelector.isVisibleFolder(folder);
  })) return null;
  if (!membershipSelector.getAssetLibrary().some(asset => asset.source === 'local' && asset.resource.id === target.id)) return null;
  return { destination: 'assets', resourceId: resource.id,
    folderId: membershipSelector.isInAssetsSubfolder(resource) ? parent.id : null };
}

export function isAssetRevealDestination(request: AssetLibraryReveal, view: ActiveView | null): boolean {
  return request.folderId === null
    ? view?.type === 'filtered-view' && view.view.kind === 'assets'
    : view?.type === 'folder' && view.id === request.folderId;
}
