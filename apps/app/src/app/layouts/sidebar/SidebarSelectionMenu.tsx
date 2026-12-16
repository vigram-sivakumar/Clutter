import type { ReactNode } from 'react';
import type { Application } from '@core/application/Application';
import type { ItemSelection } from '@components/selection/useItemSelection';
import type { SelectionMenuHandle } from '@components/selection/SelectionMenuHandle';
import { useToast, type ToastApi } from '@components/toast/ToastProvider';
import { buildResourceActionMenu } from '@core/presentation/resource-actions/buildResourceActionMenu';
import { moveZoneFor } from '@core/presentation/resource-actions/moveZoneFor';
import { buildMoveDestinationItems } from '@features/notes/helpers/buildMoveDestinationItems';
import { getFolderArchiveConfirmation } from '@features/notes/helpers/folderActionConfirmation';
import { createArchiveActions } from '@features/notes/commands/archiveWithUndo';
import { buildMoveDropActions } from '@features/notes/commands/buildMoveDropActions';
import { settleMove } from '@features/notes/sidebar/executeDrop';
import { reportMoveFailure } from '@features/notes/commands/reportMoveFailure';
import { buildSelectionBatchItem } from '../page/body/selectionBatchFeedback';
import { useCollectionSelectionMenu } from '../page/body/useCollectionSelectionMenu';
import type { ResourceTopBarActionsProps } from '../page/topbar/ResourceTopBarActions';

/** Sidebar-specific menu facts, using canonical definitions and the same archive/move and batch helpers.
 * Ordinary row menus are unchanged. The composition exposes only the actions selection supports.
 */
export function buildSidebarSelectionItemMenu(application: Application, toast: ToastApi, key: string): ResourceTopBarActionsProps | null {
  const { vault, query, membershipSelector, pageOperations, folderOperations, resourceOperations } = application;
  const separator = key.indexOf(':');
  const kind = key.slice(0, separator);
  const id = key.slice(separator + 1);
  if (kind !== 'note' && kind !== 'folder' && kind !== 'asset') return null;
  const read = () => kind === 'folder' ? vault.getFolder(id) : kind === 'note' ? vault.getPage(id) : vault.getResource(id);
  const entity = read();
  if (!entity) return null;
  const page = kind === 'note' ? vault.getPage(id) : undefined;
  const folder = kind === 'folder' ? vault.getFolder(id) : undefined;
  const asset = kind === 'asset' ? vault.getResource(id) : undefined;
  const isArchived = () => {
    if (kind === 'asset') {
      const current = vault.getResource(id);
      return current === undefined || vault.isResourceEffectivelyArchived(current);
    }
    const current = kind === 'note' ? vault.getPage(id) : vault.getFolder(id);
    return current === undefined || membershipSelector.isEntityEffectivelyArchived(current);
  };
  if (isArchived() || (folder && membershipSelector.isSystemFolder(folder))) return null;
  const isFavorite = page?.metadata.favorite ?? folder?.metadata.favorite ?? false;
  const menu = buildResourceActionMenu(kind, {
    status: 'active', isFavorite, isTemplate: page ? membershipSelector.isInTemplatesFolder(page.parentId) : undefined,
    assetKind: asset?.kind,
  }, 'sidebar');
  const archives = createArchiveActions({ ...application, toast });
  const archive = () => {
    if (kind === 'note') void archives.archivePage(id, { offerUndo: application.workspace.activePageId !== id });
    else if (kind === 'folder') void archives.archiveFolder(id, { offerUndo: application.workspace.activeFolderId !== id });
    else void archives.archiveResource(id);
  };
  const zone = kind === 'asset' ? 'assets' : folder ? moveZoneFor('folder', { moveZone: membershipSelector.getMoveZoneOfFolder(id) }) : undefined;
  const moves = buildMoveDropActions(application, toast);
  const onMove = (destination: string | null) => {
    if (kind === 'asset') {
      void resourceOperations.moveResource(id, destination).catch(error => reportMoveFailure(toast, 'file', error));
    } else {
      settleMove(kind === 'note' ? moves.onMoveNote(id, destination) : moves.onMoveFolder(id, destination));
    }
  };
  const confirmation = folder ? getFolderArchiveConfirmation(vault, id) : undefined;
  return {
    menu, resourceId: key, isFavorite, isArchived,
    ancestorResourceIds: () => {
      const current = read();
      return current ? query.getFolderAndAncestorIds(current.parentId).map(folderId => `folder:${folderId}`) : [];
    },
    batch: buildSelectionBatchItem(application, kind === 'note' ? 'page' : kind, id),
    handlers: {
      archive,
      ...(kind !== 'asset' ? {
        'toggle-favorite': () => {
          const next = !isFavorite;
          void (kind === 'note' ? pageOperations.updateMetadata(id, { favorite: next }) : folderOperations.updateMetadata(id, { favorite: next }));
        },
      } : {}),
    },
    archiveConfirmationMessage: confirmation?.hasDescendants ? confirmation.message : undefined,
    moveDestinations: buildMoveDestinationItems(membershipSelector, folder?.id, zone),
    onMove,
  };
}

/** The existing collection selection menu is mounted once for the Notes tree, not per row. */
export function SidebarSelectionMenu({ application, selection, render }: {
  application: Application;
  selection: ItemSelection;
  render(menu: SelectionMenuHandle): ReactNode;
}) {
  const toast = useToast();
  const menu = useCollectionSelectionMenu(selection, id => buildSidebarSelectionItemMenu(application, toast, id));
  return <>{render(menu)}{menu.overlay}</>;
}
