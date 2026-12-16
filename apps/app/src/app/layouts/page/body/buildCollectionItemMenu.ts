import { buildSelectionBatchItem } from './selectionBatchFeedback';
import type { Application } from '@core/application/Application';
import type { CollectionEntryModel } from '@features/collection/page/CollectionEntryModel';

import { buildMenuFromDefinitions, buildAssetActionMenu } from '@core/presentation/resource-actions/buildResourceActionMenu';
import { RESOURCE_ACTIONS } from '@core/presentation/resource-actions/resourceActionDefinitions';
import type { VaultResource } from '@core/vault/models/VaultResource';
import { PAGE_DELETE_CONFIRMATION_MESSAGE } from '@features/notes/helpers/folderActionConfirmation';
import type { Asset } from '@core/vault/models/Asset';
import {
  buildImageAssetMenu,
  buildRemoteImageMenuHandlers,
  type RemoteImageActions,
  buildAssetMenuHandlers,
  buildLocalMediaAssetActionMenu,
  type AssetMenuActions,
} from '@features/notes/commands/buildAssetMenuHandlers';
import { VaultPath } from '@core/vault/ingest/VaultPath';
import { getResourceDisplayName } from '@core/presentation/getResourceDisplayName';
import { buildMoveDestinationItems } from '@features/notes/helpers/buildMoveDestinationItems';
import { createFolderInZone } from '@features/notes/commands/createFolderInZone';
import { buildTagLineMenu } from '@features/tags/helpers/buildTagLineMenu';
import { buildResourceContextMenu } from '../topbar/buildTopBarActions';
import { buildResourceMenuOptions, type ResourceMenuOps } from '../topbar/buildResourceMenuOptions';
import type { ResourceTopBarActionsProps } from '../topbar/ResourceTopBarActions';

/**
 * The right-click menu for one Collection View entry: that entry's resource's topbar menu — same
 * definitions, options and handlers (`buildResourceMenuOptions` + `buildResourceContextMenu`) — only
 * anchored at the pointer. The target is resolved from the entry itself (a Tag collection's
 * matching-line entry acts on its source note), looked up live in the vault, so the menu always reflects
 * the item's current state (favorite, archived) and `null` for one that is gone or not yet saved.
 */
export function buildCollectionItemMenu(
  application: Application,
  ops: ResourceMenuOps,
  entry: CollectionEntryModel
): ResourceTopBarActionsProps | null {
  // A tag's matching line is a reference into a note, not the note: its menu is its own (Show in note — the
  // entry's own opener, which opens the note and lands on the line), never the source note's menu.
  if (entry.tagLine !== undefined) {
    const { menu, handlers } = buildTagLineMenu(entry.onClick);
    return { menu, handlers };
  }

  const id = entry.noteId ?? entry.id;
  const resource =
    entry.type === 'folder' ? application.vault.getFolder(id) : application.vault.getPage(id);

  if (!resource) return null;
  const menu = buildResourceContextMenu(resource, buildResourceMenuOptions(application, resource, ops));
  return menu ? { ...menu, batch: buildSelectionBatchItem(application, entry.type === 'folder' ? 'folder' : 'page', id) } : null;
}

/**
 * The right-click menu for one asset card, row or table row: the asset's More actions, bound to the same
 * handlers as the asset's viewer. A vault file gets the file menu (`buildAssetMenuHandlers`, the same
 * Assets-rooted Move picker as the sidebar row); a remote image gets exactly the image overlay's remote
 * menu (`buildImageAssetMenu` + `buildRemoteImageMenuHandlers`), acting on that asset's URL — with Set as
 * cover image enabled, as in the overlay opened from this collection. A vault file's menu also has Rename (the shared
 * name dialog, name only) but omits Reveal in Clutter because the file is already visible here; a remote image has none, as in its overlay. `null` when there is nothing to run it with (a remote asset without its actions, a remote PDF).
 */
export function buildAssetItemMenu(
  application: Application,
  actions: AssetMenuActions & {
    /** The image overlay's remote-image actions (absent where nothing supplies them). */
    remoteImage?: RemoteImageActions;
    /** Picks a note to set the image as cover of — what opening the remote image's overlay offers. */
    onSetRemoteAsCover?(url: string): void;
    onSetLocalAsCover?(reference: string): void;
    onCopyImage?(reference: string): void;
    /** Moves a vault file; a move that fails is reported by whoever supplies this, which owns the toast. */
    onMoveResource?(resourceId: string, destinationFolderId: string | null): void;
    /** Renames a vault file (`ResourceOperations.renameResource`); a rejection is shown in the Rename dialog. */
    onRenameResource?(resourceId: string, name: string): Promise<void>;
  },
  asset: Asset
): ResourceTopBarActionsProps | null {
  if (asset.source === 'remote') {
    const { remoteImage, onSetRemoteAsCover, onCopyImage } = actions;
    if (asset.kind !== 'image' || !remoteImage) {
      return null;
    }
    return {
      menu: buildAssetActionMenu(buildImageAssetMenu({ remote: true, canSetAsCover: Boolean(onSetRemoteAsCover), canCopyImage: Boolean(onCopyImage) })),
      handlers: {
        ...buildRemoteImageMenuHandlers({ url: asset.url, actions: remoteImage }),
        'set-as-cover-image': () => onSetRemoteAsCover?.(asset.url),
        'copy-image': () => onCopyImage?.(asset.url),
      },
    };
  }

  const { membershipSelector, folderOperations } = application;
  const id = asset.resource.id;
  const moveDestinations = buildMoveDestinationItems(membershipSelector, undefined, 'assets');
  const onCreateFolder = createFolderInZone(folderOperations, membershipSelector, 'assets');
  const canMove = Boolean(actions.onMoveResource) && (moveDestinations.length > 0 || Boolean(onCreateFolder));
  const liveImageReference = () => {
    const resource = application.vault.getResource(id);
    return resource?.kind === 'image' && !application.vault.isResourceEffectivelyArchived(resource)
      ? VaultPath.relativeTo(resource.path, application.vault.root) : undefined;
  };
  const imageAction = (action?: (reference: string) => void) => () => {
    const reference = liveImageReference();
    if (reference !== undefined) action?.(reference);
  };

  return {
    menu: buildAssetActionMenu(buildLocalMediaAssetActionMenu(actions, {
      assetKind: asset.kind, surface: 'assets-collection', canMove, canRename: Boolean(actions.onRenameResource),
      canSetAsCover: asset.kind === 'image' && Boolean(actions.onSetLocalAsCover),
      canCopyImage: asset.kind === 'image' && Boolean(actions.onCopyImage),
    })),
    // A file has a name and nothing else the dialog could edit — no description, no emoji.
    rename: actions.onRenameResource
      ? {
          noun: 'file',
          name: getResourceDisplayName(asset),
          withDescription: false,
          withIcon: false,
          onSubmit: (name) => (name === getResourceDisplayName(asset) ? Promise.resolve() : actions.onRenameResource!(id, name)),
        }
      : undefined,
    handlers: {
      ...buildAssetMenuHandlers(actions, id),
      'set-as-cover-image': imageAction(actions.onSetLocalAsCover),
      'copy-image': imageAction(actions.onCopyImage),
    },
    resourceId: id,
    isArchived: () => {
      const live = application.vault.getResource(id);
      return live !== undefined && application.vault.isResourceEffectivelyArchived(live);
    },
    batch: buildSelectionBatchItem(application, 'asset', id),
    moveDestinations,
    onMove: (destinationFolderId) => actions.onMoveResource?.(id, destinationFolderId),
    onCreateFolder,
  };
}

/** What the Archive's right-click menu can do for an archived file: the operations a file's viewer already has for it. */
export interface ArchivedResourceMenuActions {
  /** Returns the file to where it was (the host reports a failure, or asks where it should go). */
  onRestoreResource(resourceId: string): void;
  /** Deletes the file for good — the menu's confirmation has already been answered. */
  onDeleteResource(resourceId: string): void;
}

/**
 * The right-click menu for one file in the Archive: Restore and Delete permanently, from the same canonical asset
 * actions the file's viewer uses (so wording, icons and grouping are theirs) — and nothing else, since everything
 * else an asset can do (rename, move, download, reveal…) is for a file that is not archived. Restore is offered
 * only for a file that sits directly in the Archive (it has a recorded original place); one inside an archived
 * folder can only be deleted, as in the viewer. Delete asks the shared confirmation before it runs.
 */
export function buildArchivedResourceItemMenu(
  application: Application,
  actions: ArchivedResourceMenuActions,
  resource: VaultResource
): ResourceTopBarActionsProps | null {
  const { vault } = application;
  const archiveFolder = vault.getReservedFolder('archive');
  const canRestore = archiveFolder !== undefined && resource.parentId === archiveFolder.id;
  const offered = ['restore', 'delete'];
  const menu = buildMenuFromDefinitions(
    RESOURCE_ACTIONS.asset.filter((definition) => offered.includes(definition.id)),
    {
      assetKind: resource.kind === 'pdf' ? 'pdf' : 'image',
      status: canRestore ? 'archived' : 'active',
      isEffectivelyArchived: true,
      isDeletable: true,
    },
    'context',
    'asset'
  );

  return {
    menu,
    handlers: {
      restore: () => actions.onRestoreResource(resource.id),
      delete: () => actions.onDeleteResource(resource.id),
    },
    deleteConfirmationMessage: PAGE_DELETE_CONFIRMATION_MESSAGE,
    resourceId: resource.id,
    batch: buildSelectionBatchItem(application, 'asset', resource.id),
    // Read live: a file restored or deleted since the selection was made is no longer in the archive.
    isArchived: () => {
      const live = vault.getResource(resource.id);
      return live !== undefined && vault.isResourceEffectivelyArchived(live);
    },
  };
}
