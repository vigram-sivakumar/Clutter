import type { MembershipSelector } from '@core/application/membership/MembershipSelector';
import type { ResourceOperations } from '@core/application/resource/ResourceOperations';
import type { FolderOperations } from '@core/application/folder/FolderOperations';
import type { Vault } from '@core/vault/models/Vault';
import type { ToastApi } from '@components/toast/ToastProvider';
import { getSystemLocationPresentation } from '@core/presentation/systemPresentation';
import { buildMoveDestinationItems } from '../helpers/buildMoveDestinationItems';
import { createFolderInZone } from './createFolderInZone';
import { reportMoveFailure } from './reportMoveFailure';

// A presentation-only row for the lazy managed library; never pass it to the Gate.
const MISSING_ASSETS_DESTINATION = '__embed-assets-root__';

/** Shared inline and expanded media Move preparation. The picker stays passive;
 * only an explicit destination selection or folder creation materializes Assets.
 * ResourceOperations and FolderOperations remain the sole mutation owners. */
export function createAssetMoveActions(
  membershipSelector: MembershipSelector,
  vault: Pick<Vault, 'getResource' | 'isResourceEffectivelyArchived'>,
  resourceOperations: Pick<ResourceOperations, 'ensureAssetsStorageFolder' | 'moveResource'>,
  folderOperations: Pick<FolderOperations, 'create'>,
  toast: ToastApi,
) {
  const destinations = buildMoveDestinationItems(membershipSelector, undefined, 'assets');
  if (!membershipSelector.getAssetsStorageFolder()) {
    const { label, icon } = getSystemLocationPresentation('assets');
    destinations.unshift({ id: MISSING_ASSETS_DESTINATION, title: label, icon, isRoot: true, level: 0, parentId: null });
  }

  const canMoveResource = (id: string) => {
    const resource = vault.getResource(id);
    return !!resource && !vault.isResourceEffectivelyArchived(resource);
  };

  const moveResource = (id: string, destinationId: string | null) => {
    if (!canMoveResource(id) || destinationId === null) return;
    void (async () => {
      const destination = destinationId === MISSING_ASSETS_DESTINATION
        ? (await resourceOperations.ensureAssetsStorageFolder()).id : destinationId;
      if (canMoveResource(id)) await resourceOperations.moveResource(id, destination);
    })().catch((error: unknown) => reportMoveFailure(toast, 'file', error));
  };

  const createFolder = createFolderInZone(folderOperations, membershipSelector, 'assets') ??
    (async (name: string) => folderOperations.create(name, (await resourceOperations.ensureAssetsStorageFolder()).id));

  return { destinations, canMoveResource, moveResource, createFolder };
}
