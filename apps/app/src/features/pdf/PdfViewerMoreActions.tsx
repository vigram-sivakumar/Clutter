import { useState } from 'react';

import { OverflowMenu } from '@components/menu/OverflowMenu';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { MoveDestinationPicker } from '@components/move-destination-picker/MoveDestinationPicker';
import { useMoveDestinationTrigger } from '@components/move-destination-picker/useMoveDestinationTrigger';
import type { PickerListItem } from '@components/picker-list/PickerList.types';
import { buildAssetMenuHandlers, buildLocalMediaAssetActionMenu } from '@features/notes/commands/buildAssetMenuHandlers';
import type { LocationPathFormat } from '@core/presentation/getLocationPathRepresentations';
import { buildAssetActionMenu } from '@core/presentation/resource-actions/buildResourceActionMenu';

export interface PdfViewerMoreActionsProps {
  readonly resourceId: string;
  readonly onArchiveResource?: (resourceId: string) => void;
  readonly onDownloadResource?: (resourceId: string) => void;
  readonly onRevealResourceInFinder?: (resourceId: string) => void;
  readonly onRevealResourceInClutter?: (resourceId: string) => void;
  readonly onCopyResourcePath?: (
    resourceId: string,
    format: LocationPathFormat
  ) => void;
  readonly resourceMoveDestinations?: PickerListItem[];
  readonly onMoveResource?: (
    resourceId: string,
    destinationFolderId: string | null
  ) => void;
  readonly onCreateFolder?: (name: string) => Promise<string>;
  /** The file is archived (opened from the Archive): the menu is its archived one — Restore and Delete. */
  readonly archived?: boolean;
  readonly onRestoreResource?: (resourceId: string) => void;
  readonly onDeleteResource?: (resourceId: string) => void;
}

/**
 * `PdfViewer`'s toolbar "More actions" control — the same Resource menu
 * (the canonical asset actions on the overlay surface — no `rename`, no home in this context
 * yet — the exact reasoning `ImageOverlayMoreActions`'s own doc comment
 * already gives) dispatched against this open PDF's `resourceId`.
 *
 * Unlike `ImageOverlayMoreActions`, this sits as an ordinary docked
 * toolbar button — `PdfViewer` already has a real, always-visible toolbar
 * to put it in, so none of `ImageOverlayMoreActions`'s viewport-fixed
 * portal/positioning machinery (built specifically for floating over a
 * shrink-to-fit image with no toolbar of its own) applies or is reused
 * here. `OverflowMenu` is the closer-fitting existing abstraction for a
 * normal-flow trigger + anchored dropdown — the same one `Resource.tsx`'s
 * own row menu already uses — composed with `MoveDestinationPicker` +
 * `useMoveDestinationTrigger` the identical way `Resource.tsx` does.
 */
export function PdfViewerMoreActions({
  resourceId,
  onArchiveResource,
  onDownloadResource,
  onRevealResourceInFinder,
  onRevealResourceInClutter,
  onCopyResourcePath,
  resourceMoveDestinations,
  onMoveResource,
  onCreateFolder,
  archived = false,
  onRestoreResource,
  onDeleteResource,
}: PdfViewerMoreActionsProps) {
  const actions = { onArchiveResource, onRevealResourceInClutter, onRevealResourceInFinder, onCopyResourcePath, onDownloadResource, onRestoreResource, onDeleteResource };
  const canMove = !archived && !!onMoveResource && resourceMoveDestinations !== undefined &&
    (resourceMoveDestinations.length > 0 || !!onCreateFolder);
  const admittedItems: OverflowMenuItemConfig[] = buildLocalMediaAssetActionMenu(actions, {
    assetKind: 'pdf', archived, canMove,
  });
  const menuItems = archived ? admittedItems : buildAssetActionMenu(admittedItems);
  const [open, setOpen] = useState(false);
  const moveTrigger = useMoveDestinationTrigger(canMove ? resourceMoveDestinations : undefined);

  function handleSelect(id: string) {
    moveTrigger.handleSelect(id, (id) =>
      buildAssetMenuHandlers(
        actions,
        resourceId
      )[id]?.()
    );
  }

  if (!menuItems.length) return null;

  return (
    <>
      <OverflowMenu
        items={menuItems}
        size="medium"
        triggerRef={moveTrigger.triggerRef}
        open={open}
        onOpenChange={setOpen}
        onSelect={handleSelect}
        buttonSize="small"
        side="bottom"
        alignment="end"
        // Same accessible name ImageOverlayMoreActions' equivalent trigger
        // already has — OverflowMenu's own default trigger has no
        // aria-label of its own.
        buttonProps={{ 'aria-label': 'More actions' }}
      />
      {canMove && resourceMoveDestinations !== undefined && (
        <MoveDestinationPicker
          anchorRef={moveTrigger.triggerRef}
          open={moveTrigger.open}
          onClose={moveTrigger.close}
          items={resourceMoveDestinations}
          onSelect={(destinationFolderId) => {
            moveTrigger.close();
            onMoveResource?.(resourceId, destinationFolderId);
          }}
          onCreateFolder={onCreateFolder}
          side="bottom"
          alignment="end"
        />
      )}
    </>
  );
}
