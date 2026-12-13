import { BlockMenuOverlay, type BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import { OverflowMenuBody, type OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { useRef, type MutableRefObject } from 'react';
import type { SystemIcon } from '@shared/icon';
import { buildInlineImageFileMenu } from '@core/presentation/resourceActions/buildResourceActionMenu';
import type { ResourceActionHandlers } from '@core/presentation/resourceActions/resourceActionTypes';

import type { ImageDisplayMode } from './imageUiState';
import type { MediaAlignment } from '../mediaPresentation/mediaPresentationModel';
import { buildMediaAlignmentMenuItems, MEDIA_ALIGNMENT_ITEMS } from '../mediaPresentation/mediaAlignmentItems';
import { mediaFileMenuPanel } from '../mediaPresentation/mediaFileMenuPanel';
import { REMOVE_BLOCK_ACTION, editSourceAction } from '../blockActionItems';


export type ImageOptionsMenuAnchor = BlockMenuAnchor;

export interface ImageOptionsMenuProps {
  readonly anchor: ImageOptionsMenuAnchor | null;
  readonly currentMode: ImageDisplayMode;
  readonly currentAlignment: MediaAlignment;
  readonly onClose: () => void;
  readonly editSourceLabel?: 'Edit source' | 'Hide source';
  readonly onEditSource?: () => void;
  readonly onSelectMode?: (mode: ImageDisplayMode) => void;
  readonly onSelectAlignment?: (alignment: MediaAlignment) => void;
  /** True when copying the original URL rather than a stored local path. */
  readonly isRemoteReference: boolean;
  readonly onCopyLink?: () => void;
  readonly onMove?: () => void;
  readonly moveSuppressReturnFocusRef?: MutableRefObject<boolean>;
  readonly onRevealInFinder?: () => void;
  readonly onRevealInClutter?: () => void;
  /** Original raster data, not its reference. Omitted without a clipboard capability. */
  readonly onCopyImage?: () => void;
  /** Offered only for a remote image: copies it into the vault ("Save to vault"), the same action the asset menu has. Absent omits the item. */
  readonly onSaveToVault?: () => void;
  /**
   * "Set as cover image" (2026-09-02 UX baseline, item 9) — present only
   * when the host has an actual cover-writing capability to offer (mirrors
   * `ResourceTopBarActions`'s own `onSetCoverImage?` capability-gating
   * shape, not a plain always-rendered callback): `MarkdownEditor.tsx`
   * only supplies this when its own `onSetCoverImage` prop was given,
   * which in turn is only ever `PageHost.tsx`'s existing
   * `PageOperations.updateMetadata({ cover })` closure — the single
   * existing owner of a page's cover, already used by the top bar's own
   * cover picker. This menu item is a second *entry point* into that same
   * one write path, never a second implementation of it.
   */
  readonly onSetCoverImage?: () => void;
  /**
   * Downloads a copy of this image (embedded local Resource or a plain
   * external URL alike) to a user-chosen destination via the native Save
   * dialog — always present, unlike `onSetCoverImage`'s capability-gating,
   * since every image the editor renders is a download candidate
   * regardless of whether it resolves to a local `VaultResource`
   * (`MarkdownEditor.tsx`'s `handleDownloadImage` picks between
   * `downloadResource.ts`/`downloadRemoteImage.ts` accordingly, at the app
   * layer — this menu itself has no opinion on which).
   */
  readonly onDownload?: () => void;
  /** Removes this image's Markdown from the current note only — never the underlying resource. See `embedRemovalRange.ts`'s own doc comment for the Remove-vs-Archive product rule. */
  readonly onRemove?: () => void;
}

const MODE_ITEMS: ReadonlyArray<{
  mode: ImageDisplayMode;
  label: string;
  icon: SystemIcon;
}> = [
  { mode: 'fit', label: 'Fit', icon: 'portrait' },
  { mode: 'fill', label: 'Fill', icon: 'widthFill' },
];

/** CM6 owns the trigger; the common menu body owns rendering and keyboard
 * interactions. Presentation actions remain occurrence-only; file actions
 * use the same definitions as asset/viewer menus. */
export function ImageOptionsMenu({
  anchor, currentMode, currentAlignment, onClose, onSelectMode, onSelectAlignment, editSourceLabel, onEditSource,
  isRemoteReference, onMove, moveSuppressReturnFocusRef, onCopyLink, onCopyImage, onSaveToVault, onSetCoverImage, onDownload, onRemove, onRevealInFinder, onRevealInClutter,
}: ImageOptionsMenuProps) {
  const ownSuppressReturnFocusRef = useRef(false);
  const suppressReturnFocusRef = moveSuppressReturnFocusRef ?? ownSuppressReturnFocusRef;
  const handlers: ResourceActionHandlers = {
    'move-to': isRemoteReference ? undefined : onMove,
    'copy-link': onCopyLink,
    'reveal-in-clutter': onRevealInClutter,
    'reveal-in-finder': onRevealInFinder,
    'copy-image': onCopyImage,
    'save-to-vault': onSaveToVault,
    'set-as-cover-image': onSetCoverImage,
    download: onDownload,
    'remove-embed': onRemove,
  };
  const resourceItems = buildInlineImageFileMenu(Object.keys(handlers).filter(id => typeof handlers[id] === 'function'), isRemoteReference);
  const presentationItems: OverflowMenuItemConfig[] = [
    ...(onSelectMode ? [{
      id: 'media-size', label: 'Size', icon: MODE_ITEMS.find(item => item.mode === currentMode)?.icon ?? 'widthFill',
      trailing: MODE_ITEMS.find(item => item.mode === currentMode)?.label,
      panel: { title: 'Size', closeOnSelect: true, items: MODE_ITEMS.map(({ mode, label, icon }) => ({
        id: `mode-${mode}`, label, icon, selected: mode === currentMode,
      })) },
    } satisfies OverflowMenuItemConfig] : []),
    ...(onSelectAlignment ? buildMediaAlignmentMenuItems(currentAlignment) : []),
  ];
  const directIds = ['set-as-cover-image', 'copy-image'];
  const directItems = directIds.flatMap(id => resourceItems.filter(item => item.id === id));
  const fileItems = mediaFileMenuPanel(resourceItems.filter(item => !directIds.includes(item.id)));
  const actions = [...directItems, ...fileItems];
  const items: OverflowMenuItemConfig[] = [
    ...presentationItems,
    ...actions.map((item, index) => ({ ...item, separatorBefore: index === 0 && presentationItems.length > 0 })),
    ...(onEditSource && editSourceLabel ? [{ ...editSourceAction(editSourceLabel), separatorBefore: presentationItems.length + actions.length > 0 }] : []),
    ...(onRemove ? [{ ...REMOVE_BLOCK_ACTION, separatorBefore: presentationItems.length + actions.length > 0 || !!onEditSource }] : []),
  ];
  function handleSelect(id: string) {
    if (id === 'edit-source') { onEditSource?.(); return; }
    const mode = MODE_ITEMS.find(item => `mode-${item.mode}` === id)?.mode;
    if (mode) { onSelectMode?.(mode); return; }
    const alignment = MEDIA_ALIGNMENT_ITEMS.find(item => `align-${item.alignment}` === id)?.alignment;
    if (alignment) { onSelectAlignment?.(alignment); return; }
    handlers[id]?.();
  }
  return (
    <BlockMenuOverlay anchor={anchor} onClose={onClose} suppressReturnFocusRef={suppressReturnFocusRef}>
      <OverflowMenuBody items={items} size="medium" onSelect={handleSelect}
        onOpenChange={open => { if (!open) onClose(); }} suppressReturnFocusRef={suppressReturnFocusRef} />
    </BlockMenuOverlay>
  );
}
