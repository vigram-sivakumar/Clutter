import type { MutableRefObject } from 'react';
import { useLayoutEffect, useRef } from 'react';

import { BlockMenuOverlay, type BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import { MenuPointAnchor } from '@components/menu/MenuAnchor';
import { OverflowMenuBody } from '@components/menu/OverflowMenu';
import type { OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { MoveDestinationPicker } from '@components/move-destination-picker/MoveDestinationPicker';
import { useMoveDestinationTrigger } from '@components/move-destination-picker/useMoveDestinationTrigger';
import type { PickerListItem } from '@components/picker-list/PickerList.types';
import { buildMediaAlignmentMenuItems, MEDIA_ALIGNMENT_ITEMS } from '../mediaPresentation/mediaAlignmentItems';
import type { MediaAlignment } from '../mediaPresentation/mediaPresentationModel';
import { buildAssetMenuHandlers, buildPdfAssetActionMenu } from '@features/notes/helpers/buildAssetMenuHandlers';
import { REMOVE_BLOCK_ACTION } from '../blockActionItems';
import type { LocationPathFormat } from '@core/presentation/getLocationPathRepresentations';

export type PdfEmbedMoreActionsAnchor = BlockMenuAnchor;

export interface PdfEmbedMoreActionsProps {
  /** Bridges `PdfEmbedWidget.ts`'s raw CM6 DOM trigger button into `Overlay`'s `anchorRef` contract — same shape/reasoning as `ImageOptionsMenu`'s own `anchor` prop. `null` when no PDF embed's More actions is currently open. */
  readonly anchor: PdfEmbedMoreActionsAnchor | null;
  readonly resourceId: string | null;
  readonly onClose: () => void;
  /**
   * Embed-level: removes this embed's own `![[...]]` Markdown from the
   * current note only — never the underlying resource. Deliberately a
   * distinct prop/menu item from every other action here, all of which
   * are real source-resource operations (Archive included) — see
   * `embedRemovalRange.ts`'s own doc comment for the Remove-vs-Archive
   * product rule this separation enforces.
   */
  readonly onRemoveEmbed?: () => void;
  /** The embed's current alignment — highlights its Position option. Omitted (with `onSelectAlignment`) leaves the Position section out. */
  readonly currentAlignment?: MediaAlignment;
  /** Persists a new alignment into this embed's own Markdown (`![[doc.pdf|…,center]]`) — never touches the PDF file. */
  readonly onSelectAlignment?: (alignment: MediaAlignment) => void;
  /**
   * Resource-level but non-mutating (the existing original-file export) —
   * unlike `onRemoveEmbed`, this reads the
   * resource, just never destructively. Absent omits the Download item
   * entirely, matching the canonical PDF action's explicit export capability.
   */
  readonly onDownloadResource?: () => void;
  readonly onArchiveResource?: (resourceId: string) => void;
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
}

/**
 * The inline Markdown PDF embed's own floating "More actions" control.
 * Position is followed by the canonical PDF resource actions (Move to…,
 * Reveal in Finder, Copy path, Download, Archive), then occurrence Remove —
 * with a real visual divider (`OverflowMenuItemConfig.separatorBefore`,
 * `Menu.css`'s `.menu__divider`) between them, not merely an ordering
 * convention:
 *
 * 1. **Source-resource** (`download` when supplied, plus
 *    the canonical asset actions on the overlay surface (no `rename`): Move to…, Reveal in
 *    Finder, Copy path ›, Archive): the exact same menu
 *    `PdfViewerMoreActions`/`ImageOverlayMoreActions`/the Sidebar's own
 *    row menu already show, dispatched against this embed's own
 *    `resourceId` (`embedPdfResolution.ts`'s
 *    `EmbedPdfResolution['pdf'].resourceId` — already resolved, no second
 *    lookup here). These affect the actual file, not just this note.
 * 2. **Embed-level** (`remove-embed`, last, below the divider): only ever
 *    edits this note's own Markdown, never the underlying resource — see
 *    `embedRemovalRange.ts`'s own doc comment for the Remove-vs-Archive
 *    product rule this separation enforces.
 *
 * Built the same way `ImageOptionsMenu.tsx` is, not the way
 * `ImageOverlayMoreActions.tsx` is: this control's own trigger button lives
 * inside `PdfEmbedWidget.ts`'s raw CM6 DOM, not a React tree, so this
 * component owns only the menu body (`Overlay` + `OverflowMenuBody`,
 * `OverflowMenu.tsx`'s own extracted body — reused unmodified, same
 * menu/submenu/keyboard/focus behavior as every other Resource menu in the
 * app), anchored to that externally-owned button via the same
 * `{current: HTMLElement}` bridging `ImageOptionsMenu`'s own `anchor` prop
 * establishes.
 *
 * Move is a continuation of the current request, not of the next menu's
 * props. Retain its resource identity and geometry until the existing picker
 * closes; the editor may clear its single open-menu request immediately.
 */
export function PdfEmbedMoreActions({
  anchor,
  resourceId,
  onClose,
  onRemoveEmbed,
  currentAlignment,
  onSelectAlignment,
  onDownloadResource,
  onArchiveResource,
  onRevealResourceInFinder,
  onRevealResourceInClutter,
  onCopyResourcePath,
  resourceMoveDestinations,
  onMoveResource,
  onCreateFolder,
}: PdfEmbedMoreActionsProps) {
  // Position first (how this embed sits on the page), then — after a divider — the resource's own
  // actions, then Remove. Titled and highlighted like the image embed's menu.
  const positionItems = onSelectAlignment ? buildMediaAlignmentMenuItems(currentAlignment) : [];
  const canMove = resourceMoveDestinations !== undefined && onMoveResource !== undefined;
  const resourceActions = { onArchiveResource, onRevealResourceInClutter, onRevealResourceInFinder, onCopyResourcePath, onDownloadResource };
  const resourceItems = buildPdfAssetActionMenu(resourceActions, { canMove });
  const menuItems: OverflowMenuItemConfig[] = [
    ...positionItems,
    ...resourceItems.map((item, index) =>
      index === 0 && positionItems.length > 0 ? { ...item, separatorBefore: true } : item
    ),
    // Embed-level, never a source-resource operation — visually separated
    // from every item above (all real resource actions, Archive included)
    // by `separatorBefore`, not merely by ordering. See
    // `embedRemovalRange.ts`'s own doc comment for the Remove-vs-Archive
    // product rule this separation enforces.
    ...(onRemoveEmbed ? [{ ...REMOVE_BLOCK_ACTION, separatorBefore: positionItems.length + resourceItems.length > 0 }] : []),
  ];
  // The picker has its own existing open state. Capture only the data that
  // would otherwise disappear when OverflowMenuBody closes the parent.
  const pendingMove = useRef<{ resourceId: string; anchor: BlockMenuAnchor } | null>(null);
  const movePointRef = useRef<HTMLSpanElement>(null);
  const moveReturnRef = useRef<HTMLElement | null>(null);
  const suppressReturnFocusRef = useRef(false);
  const latestMove = useRef(canMove ? onMoveResource : undefined);
  latestMove.current = canMove ? onMoveResource : undefined;
  const moveTrigger = useMoveDestinationTrigger(resourceMoveDestinations, () => {
    if (!canMove || !resourceId || !anchor?.current.isConnected) return false;
    pendingMove.current = { resourceId, anchor };
    (moveTrigger.triggerRef as MutableRefObject<HTMLButtonElement | null>).current =
      anchor.current as HTMLButtonElement;
    moveReturnRef.current = anchor.returnTarget ?? anchor.current;
    // The picker owns focus now; the closing menu must not compete with it.
    suppressReturnFocusRef.current = true;
    return true;
  });
  const moveRequest = pendingMove.current;

  function closeMove() {
    pendingMove.current = null;
    moveTrigger.close();
  }

  // Permission can disappear while a picker is open (e.g. archiving the
  // host note). A delayed Create completion must not revive that request.
  useLayoutEffect(() => {
    if (!canMove && moveTrigger.open) {
      pendingMove.current = null;
      moveTrigger.close();
    }
  }, [canMove, moveTrigger.open, moveTrigger.close]);
  useLayoutEffect(() => () => { pendingMove.current = null; }, []);

  function handleSelect(id: string) {
    // Embed-level — never needs `resourceId`, since it only ever edits
    // this note's own Markdown text.
    if (id === 'remove-embed') {
      onRemoveEmbed?.();
      return;
    }

    // Embed-level too — only rewrites this embed's own Markdown.
    const alignment = MEDIA_ALIGNMENT_ITEMS.find((item) => `align-${item.alignment}` === id)?.alignment;
    if (alignment) {
      onSelectAlignment?.(alignment);
      return;
    }

    if (!resourceId) {
      return;
    }
    moveTrigger.handleSelect(id, (id) =>
      buildAssetMenuHandlers(resourceActions, resourceId)[id]?.()
    );
  }

  return (
    <>
      <BlockMenuOverlay anchor={anchor} onClose={onClose} suppressReturnFocusRef={suppressReturnFocusRef}>
        <OverflowMenuBody
          items={menuItems}
          size="medium"
          onSelect={handleSelect}
          onOpenChange={(open) => {
            if (!open) {
              onClose();
            }
          }}
          suppressReturnFocusRef={suppressReturnFocusRef as MutableRefObject<boolean>}
        />
      </BlockMenuOverlay>
      {moveTrigger.open && moveRequest?.anchor.point && (
        <MenuPointAnchor point={moveRequest.anchor.point} anchorRef={movePointRef} />
      )}
      {resourceMoveDestinations !== undefined && (
        <MoveDestinationPicker
          anchorRef={moveRequest?.anchor.point ? movePointRef : moveTrigger.triggerRef}
          returnFocusRef={moveReturnRef}
          open={moveTrigger.open && moveRequest !== null && canMove}
          onClose={closeMove}
          items={resourceMoveDestinations}
          onSelect={(destinationFolderId) => {
            // A cancelled or replaced picker (including an async Create)
            // cannot act on either an old request or a newer menu's resource.
            if (!moveRequest || pendingMove.current !== moveRequest) return;
            closeMove();
            if (moveRequest.anchor.current.isConnected) {
              latestMove.current?.(moveRequest.resourceId, destinationFolderId);
            }
          }}
          onCreateFolder={onCreateFolder}
          side="bottom"
          alignment={moveRequest?.anchor.point ? 'start' : 'end'}
        />
      )}
    </>
  );
}
