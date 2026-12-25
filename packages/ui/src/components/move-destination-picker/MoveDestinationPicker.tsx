import React from 'react';
import { useMemo } from 'react';
import type { RefObject, ReactNode } from 'react';
import { MoveSpaceSelector } from './MoveSpaceSelector';
import type { MoveSpaceOption } from './MoveSpaceSelector';
import { SpaceAvatar } from '../space-avatar/SpaceAvatar';

import { Overlay } from '../overlay/Overlay';
import { Popover } from '../popover/Popover';
import { PickerCard } from '../picker-card/PickerCard';
import {
  ROOT_DESTINATION_ID,
  type PickerListItem,
  type PickerListProps,
} from '../picker-list/PickerList.types';
import type {
  OverlayAlignment,
  OverlaySide,
} from '../overlay/Overlay.types';

export interface MoveDestinationPickerProps {
  /** Most recently used folder IDs first, scoped to the destination Space. */
  recentDestinationIds?: readonly string[];
  footer?: ReactNode;
  spaces?: readonly MoveSpaceOption[];
  spaceId?: string;
  onSpaceChange?: (id: string) => void;
  /** Caller-owned feedback, including preview, loading or errors. */
  status?: ReactNode;
  /** Omit the anchor for a centered picker when the triggering surface disappears. */
  anchorRef?: RefObject<HTMLElement>;
  /** Separate focus origin when the geometry anchor is not a control. */
  returnFocusRef?: RefObject<HTMLElement>;
  open: boolean;
  onClose: () => void;
  onEscape?: () => void;
  /** The header's Dismiss button; defaults to `onClose`. A picker opened from a menu steps back to it here, as on Escape. */
  onDismiss?: () => void;
  items: PickerListItem[];
  /** Defaults to true: no row is highlighted on open and a search highlights its first result. False requires the user to explicitly highlight or choose a destination. */
  autoHighlightFirst?: boolean;
  /** `null` when the selected item is the Space root (ROOT_DESTINATION_ID). */
  onSelect: (destinationFolderId: string | null) => void;
  /** Optional request to open the caller's existing New folder dialog. */
  onCreate?: (name: string) => void;
  /** Space identity for the header when no Space selector is supplied. */
  rootAvatar?: PickerListProps['rootAvatar'];
  side?: OverlaySide;
  alignment?: OverlayAlignment;
  /** The gap to the anchor; defaults to the Overlay's. */
  offset?: number;
  /** The picker's accessible name (default "Move to"). Another list reusing it (the templates picker) names itself here. */
  label?: string;
  /** The search box's placeholder (default "Search folders"). */
  placeholder?: string;
  /** The header when there is no Space selector or Space label (default "Choose a destination"). */
  title?: ReactNode;
}

/** Order sibling rows without flattening their hierarchy. Shared PickerList owns
 * expansion and switches to flat matching results while searching. */
function orderDestinations(items: PickerListItem[], compare: (a: PickerListItem, b: PickerListItem) => number) {
  const children = new Map<string | null, PickerListItem[]>();
  for (const item of items) {
    const siblings = children.get(item.parentId) ?? [];
    siblings.push(item);
    children.set(item.parentId, siblings);
  }
  const result: PickerListItem[] = [];
  const visited = new Set<string>();
  function append(parentId: string | null, level: number) {
    for (const item of (children.get(parentId) ?? []).sort(compare)) {
      if (visited.has(item.id)) continue;
      visited.add(item.id);
      result.push({ ...item, level, section: undefined });
      append(item.id, level + 1);
    }
  }
  append(null, 0);
  return result;
}

export function MoveDestinationPicker({
  anchorRef,
  returnFocusRef,
  open,
  onClose,
  onEscape,
  onDismiss,
  items,
  onSelect,
  onCreate,
  rootAvatar,
  autoHighlightFirst,
  side,
  alignment,
  offset,
  spaces,
  spaceId,
  onSpaceChange,
  status,
  footer,
  recentDestinationIds,
  label = 'Move to',
  placeholder = 'Search folders',
  title = 'Choose a destination',
}: MoveDestinationPickerProps) {
  const compare = useMemo(() => {
    const ranks = new Map((recentDestinationIds ?? []).map((id, index) => [id, index]));
    return (a: PickerListItem, b: PickerListItem) => {
      const rootA = a.isRoot || a.id === ROOT_DESTINATION_ID;
      const rootB = b.isRoot || b.id === ROOT_DESTINATION_ID;
      if (rootA !== rootB) return rootA ? -1 : 1;
      return (ranks.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (ranks.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    };
  }, [recentDestinationIds]);
  const destinations = useMemo(() => orderDestinations(items, compare), [items, compare]);
  const header = spaces && spaceId && onSpaceChange
    ? <MoveSpaceSelector spaces={spaces} value={spaceId} onChange={onSpaceChange} />
    : rootAvatar ? <span className="move-destination-picker__space-label"><SpaceAvatar {...rootAvatar} />{rootAvatar.name}</span>
      : title;

  const select = (id: string | null) => {
    if (open) onSelect(id);
  };

  const card = (
      <PickerCard
        title={header}
        listKey={spaceId}
        status={status}
        footer={footer}
        onClose={onDismiss ?? onClose}
        items={destinations}
        placeholder={placeholder}
        showPath={false}
        showSectionTitles={false}
        compareSearchItems={compare}
        autoHighlightFirst={autoHighlightFirst}
        onSelect={(item) => select(item.id === ROOT_DESTINATION_ID ? null : item.id)}
        onCreate={onCreate}
      />
  );
  return anchorRef ? (
    <Popover className="move-destination-picker" anchorRef={anchorRef} returnFocusRef={returnFocusRef} open={open} onClose={onClose} onEscape={onEscape} side={side} alignment={alignment} offset={offset} modal aria-label={label}>
      {card}
    </Popover>
  ) : (
    <Overlay className="move-destination-picker" open={open} onClose={onClose} onEscape={onEscape} returnFocusRef={returnFocusRef} position="centered" modal aria-label={label} top={Math.round(window.innerHeight * 0.2)} backdrop="tinted">
      {card}
    </Overlay>
  );
}
