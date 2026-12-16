import { useLayoutEffect, useRef, type MutableRefObject } from 'react';
import type { BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import { MenuPointAnchor } from '@components/menu/MenuAnchor';
import { MoveDestinationPicker } from '@components/move-destination-picker/MoveDestinationPicker';
import { useMoveDestinationTrigger } from '@components/move-destination-picker/useMoveDestinationTrigger';
import type { PickerListItem } from '@components/picker-list/PickerList.types';

interface Options {
  anchor: BlockMenuAnchor | null;
  resourceId: string | null;
  destinations?: PickerListItem[];
  onMoveResource?: (resourceId: string, destinationFolderId: string | null) => void;
  onCreateFolder?: (name: string) => Promise<string>;
  canMoveResource?: (resourceId: string) => boolean;
  canStart?: () => boolean;
}

/** One continuation per root editor. Menu close retires only the open
 * menu request, not the accepted resource/geometry for its successor. */
export function useBlockResourceMove({
  anchor, resourceId, destinations, onMoveResource, onCreateFolder, canMoveResource, canStart,
}: Options) {
  const pendingMove = useRef<{ resourceId: string; anchor: BlockMenuAnchor; widget: HTMLElement | null } | null>(null);
  function clearPendingMove() {
    pendingMove.current?.widget?.removeAttribute('data-move-picker-open');
    pendingMove.current = null;
  }
  const movePointRef = useRef<HTMLSpanElement>(null);
  const moveReturnRef = useRef<HTMLElement | null>(null);
  const suppressReturnFocusRef = useRef(false);
  const hasGrant = !!onMoveResource && destinations !== undefined &&
    (destinations.length > 0 || !!onCreateFolder);
  const permitted = (id: string) => hasGrant && (canMoveResource?.(id) ?? true);
  const canMove = resourceId !== null && permitted(resourceId);
  const latest = useRef({ permitted, onMoveResource });
  latest.current = { permitted, onMoveResource };
  const moveTrigger = useMoveDestinationTrigger(destinations, () => {
    if (!canMove || !resourceId || !anchor?.current.isConnected || (canStart && !canStart())) return false;
    clearPendingMove();
    const widget = anchor.current.closest<HTMLElement>('.cm-image-container, .cm-pdf-embed-container');
    // Keep the live trigger visible before the old menu clears data-menu-open.
    widget?.setAttribute('data-move-picker-open', 'true');
    pendingMove.current = { resourceId, anchor, widget };
    (moveTrigger.triggerRef as MutableRefObject<HTMLButtonElement | null>).current = anchor.current as HTMLButtonElement;
    moveReturnRef.current = anchor.returnTarget ?? anchor.current;
    suppressReturnFocusRef.current = true;
    return true;
  });
  const moveRequest = pendingMove.current;
  const pendingAllowed = moveRequest !== null && moveRequest.anchor.current.isConnected && permitted(moveRequest.resourceId);

  function closeMove() {
    clearPendingMove();
    moveTrigger.close();
  }

  useLayoutEffect(() => {
    if (moveRequest && (!moveTrigger.open || !pendingAllowed)) closeMove();
  }, [moveRequest, pendingAllowed, moveTrigger.open, moveTrigger.close]);
  useLayoutEffect(() => () => { clearPendingMove(); }, []);

  return {
    onMove: canMove ? () => moveTrigger.handleSelect('move-to', () => {}) : undefined,
    suppressReturnFocusRef,
    picker: <>
      {moveTrigger.open && moveRequest?.anchor.point && (
        <MenuPointAnchor point={moveRequest.anchor.point} anchorRef={movePointRef} />
      )}
      {destinations !== undefined && (
        <MoveDestinationPicker
          anchorRef={moveRequest?.anchor.point ? movePointRef : moveTrigger.triggerRef}
          returnFocusRef={moveReturnRef}
          open={moveTrigger.open && pendingAllowed}
          onClose={closeMove}
          items={destinations}
          onSelect={destinationFolderId => {
            if (!moveRequest || pendingMove.current !== moveRequest) return;
            closeMove();
            if (moveRequest.anchor.current.isConnected && latest.current.permitted(moveRequest.resourceId)) {
              latest.current.onMoveResource?.(moveRequest.resourceId, destinationFolderId);
            }
          }}
          onCreateFolder={onCreateFolder}
          side="bottom"
          alignment={moveRequest?.anchor.point ? 'start' : 'end'}
        />
      )}
    </>,
  };
}
