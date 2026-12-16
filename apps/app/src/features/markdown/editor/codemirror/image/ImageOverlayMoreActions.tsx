import { useRef, useState } from 'react';

import { Button } from '@components/button/Button';
import { OverflowMenuBody } from '@components/menu/OverflowMenu';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { Overlay } from '@components/overlay/Overlay';
import { MoveDestinationPicker } from '@components/move-destination-picker/MoveDestinationPicker';
import { useMoveDestinationTrigger } from '@components/move-destination-picker/useMoveDestinationTrigger';
import type { PickerListItem } from '@components/picker-list/PickerList.types';
import { AppIcon } from '@shared/icon';
import { buildAssetActionMenu } from '@core/presentation/resource-actions/buildResourceActionMenu';
import '@components/button/ButtonGroup.css';
import { buildAssetMenuHandlers, buildImageAssetMenu, buildRemoteImageMenuHandlers, type RemoteImageActions } from '@features/notes/commands/buildAssetMenuHandlers';
import type { LocationPathFormat } from '@core/presentation/getLocationPathRepresentations';

export interface ImageOverlayMoreActionsProps {
  /** A vault file's id — the resource menu. Exactly one of `resourceId` and `remote` is given. */
  resourceId?: string;
  safeOnly?: boolean;
  /** A remote image — the same menu, adapted to a URL with no file behind it. */
  remote?: { readonly url: string; readonly actions: RemoteImageActions };
  onArchiveResource?: (resourceId: string) => void;
  onRevealResourceInFinder?: (resourceId: string) => void;
  onRevealResourceInClutter?: (resourceId: string) => void;
  onCopyResourcePath?: (resourceId: string, format: LocationPathFormat) => void;
  onDownloadResource?: (resourceId: string) => void;
  resourceMoveDestinations?: PickerListItem[];
  onMoveResource?: (
    resourceId: string,
    destinationFolderId: string | null
  ) => void;
  onCreateFolder?: (name: string) => Promise<string>;
  /** See ImageOverlayProps's own matching doc comment. */
  onSetCoverImage?: () => void;
  onCopyImage?: () => void;
  /**
   * The file is archived (opened from the Archive): its menu is the archived one — Download, Restore and
   * Delete — by the canonical asset actions' own rule, with `onRestoreResource`/`onDeleteResource` behind
   * the last two.
   */
  archived?: boolean;
  onRestoreResource?: (resourceId: string) => void;
  onDeleteResource?: (resourceId: string) => void;
}

/**
 * `ImageOverlay`'s own floating three-dot control — the exact same Resource
 * menu (the canonical asset actions on the overlay surface, which omit `rename` — no home in
 * this context yet — a deliberate product decision, not an oversight; see
 * this file's own PR description) the Sidebar's own resource row menu
 * shows, dispatched against `resourceId` instead of whichever row happened
 * to render it.
 *
 * Built directly on `Overlay` + `OverflowMenuBody` (the piece `OverflowMenu`
 * itself extracts its own menu/submenu/keyboard behavior into) rather than
 * `OverflowMenu` as a whole, so this component owns its own trigger element
 * instead of `OverflowMenu`'s built-in one — but that trigger is now the
 * project's own generic `Button` (`size="small" variant="ghost"
 * interaction="subtle" isIconOnly`), the *exact* props `OverflowMenu.tsx`'s
 * own "⋯" trigger already renders with. This control is a top-right-of-
 * screen overlay affordance, not an inline Markdown-image control
 * (`.cm-media-control`, CM6's raw-DOM widget) — the two now render with
 * independent placement CSS, not separate visual chrome.
 * The shared raised ButtonGroup and Button own the same surface,
 * padding, radius, hover and icon sizing as inline embed controls. `OverflowMenuBody` keeps every bit of the
 * menu/submenu/keyboard/focus behavior identical to `OverflowMenu`'s own —
 * nothing about Copy path's submenu, arrow-key ownership, or Escape
 * scoping is reimplemented here.
 *
 * Move-to is handled exactly the way `Resource.tsx`/`ResourceTopBarActions.tsx`
 * already handle it for every other Move entry point:
 * `useMoveDestinationTrigger` intercepts the `move-to` selection before it
 * ever reaches this component's own dispatch, opening the shared
 * `MoveDestinationPicker` anchored on this same trigger button.
 */
export function ImageOverlayMoreActions({
  resourceId,
  safeOnly,
  remote,
  onArchiveResource,
  onRevealResourceInFinder,
  onRevealResourceInClutter,
  onCopyResourcePath,
  onDownloadResource,
  resourceMoveDestinations,
  onMoveResource,
  onCreateFolder,
  onSetCoverImage,
  onCopyImage,
  archived = false,
  onRestoreResource,
  onDeleteResource,
}: ImageOverlayMoreActionsProps) {
  const actions = { onArchiveResource, onRevealResourceInClutter, onRevealResourceInFinder, onCopyResourcePath, onDownloadResource, onRestoreResource, onDeleteResource };
  const canMove = !remote && !archived && !safeOnly && !!onMoveResource &&
    resourceMoveDestinations !== undefined && (resourceMoveDestinations.length > 0 || !!onCreateFolder);
  const admittedItems: OverflowMenuItemConfig[] = buildImageAssetMenu({
    remote: Boolean(remote), archived, actions, canMove,
    canSetAsCover: Boolean(onSetCoverImage),
    canCopyImage: Boolean(onCopyImage),
    safeOnly,
  });
  const menuItems = archived ? admittedItems : buildAssetActionMenu(admittedItems);
  const [open, setOpen] = useState(false);
  const moveTrigger = useMoveDestinationTrigger(canMove ? resourceMoveDestinations : undefined);
  const suppressReturnFocusRef = useRef(false);

  function handleSelect(id: string) {
    if (!admittedItems.some(item => !item.disabled && (item.id === id || item.submenu?.some(leaf => leaf.id === id)))) return;
    moveTrigger.handleSelect(id, (id) => {
      if (id === 'copy-image') {
        onCopyImage?.();
      } else if (id === 'set-as-cover-image') {
        onSetCoverImage?.();
      } else if (remote) {
        buildRemoteImageMenuHandlers(remote)[id]?.();
      } else if (resourceId !== undefined) {
        buildAssetMenuHandlers(actions, resourceId)[id]?.();
      }
    });
  }

  if (!menuItems.length) return null;

  return (
    <div className="image-overlay__control button-group--raised">
      <Button
        className="image-overlay__control-button"
        ref={moveTrigger.triggerRef}
        size="small"
        variant="ghost"
        interaction="subtle"
        isIconOnly
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(!open);
        }}
      >
        <AppIcon icon="moreHorizontal" />
      </Button>
      <Overlay
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={moveTrigger.triggerRef}
        side="bottom"
        alignment="end"
      >
        <OverflowMenuBody
          items={menuItems}
          size="medium"
          onSelect={handleSelect}
          onOpenChange={setOpen}
          suppressReturnFocusRef={suppressReturnFocusRef}
        />
      </Overlay>
      {canMove && resourceId !== undefined && resourceMoveDestinations !== undefined && (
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
    </div>
  );
}
