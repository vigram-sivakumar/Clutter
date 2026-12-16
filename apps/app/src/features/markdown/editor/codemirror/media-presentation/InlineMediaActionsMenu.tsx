import { BlockMenuOverlay, type BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import { OverflowMenuBody, type OverflowMenuItemConfig } from '@components/menu/OverflowMenu';
import { useRef, type MutableRefObject } from 'react';
import type { SystemIcon } from '@shared/icon';
import { buildInlineMediaFileMenu, buildMediaActionMenu } from '@core/presentation/resource-actions/buildResourceActionMenu';
import type { ResourceActionHandlers } from '@core/presentation/resource-actions/resourceActionTypes';

import type { ImageDisplayMode } from '../image/imageUiState';
import type { MediaAlignment } from './mediaPresentationModel';
import { buildMediaAlignmentMenuItems, MEDIA_ALIGNMENT_ITEMS } from './mediaAlignmentItems';
import { REMOVE_BLOCK_ACTION, editSourceAction } from '../blockActionItems';


export type InlineMediaActionsMenuAnchor = BlockMenuAnchor;

export interface InlineMediaActionsMenuProps {
  readonly anchor: InlineMediaActionsMenuAnchor | null;
  readonly kind: 'image' | 'pdf';
  readonly currentMode?: ImageDisplayMode;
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
  /** Original-file export via the host's existing image/PDF download capability. */
  readonly onDownload?: () => void;
  /** Removes this occurrence from the current note only — never the underlying resource. */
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
export function InlineMediaActionsMenu({
  anchor, kind, currentMode, currentAlignment, onClose, onSelectMode, onSelectAlignment, editSourceLabel, onEditSource,
  isRemoteReference, onMove, moveSuppressReturnFocusRef, onCopyLink, onCopyImage, onSaveToVault, onSetCoverImage, onDownload, onRemove, onRevealInFinder, onRevealInClutter,
}: InlineMediaActionsMenuProps) {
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
  const resourceItems = buildInlineMediaFileMenu(Object.keys(handlers).filter(id => typeof handlers[id] === 'function'), kind, isRemoteReference);
  const presentationItems: OverflowMenuItemConfig[] = [
    ...(kind === 'image' && onSelectMode ? [{
      id: 'media-size', label: 'Size', icon: MODE_ITEMS.find(item => item.mode === currentMode)?.icon ?? 'widthFill',
      trailing: MODE_ITEMS.find(item => item.mode === currentMode)?.label,
      panel: { title: 'Size', closeOnSelect: true, items: MODE_ITEMS.map(({ mode, label, icon }) => ({
        id: `mode-${mode}`, label, icon, selected: mode === currentMode,
      })) },
    } satisfies OverflowMenuItemConfig] : []),
    ...(onSelectAlignment ? buildMediaAlignmentMenuItems(currentAlignment) : []),
  ];
  const items = buildMediaActionMenu(resourceItems, {
    presentation: presentationItems,
    editSource: onEditSource && editSourceLabel ? editSourceAction(editSourceLabel) : undefined,
    remove: onRemove ? REMOVE_BLOCK_ACTION : undefined,
  });
  function handleSelect(id: string) {
    if (id === 'edit-source') { onEditSource?.(); return; }
    const mode = kind === 'image' ? MODE_ITEMS.find(item => `mode-${item.mode}` === id)?.mode : undefined;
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
