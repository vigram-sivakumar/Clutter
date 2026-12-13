import { useLayoutEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';

import { Overlay } from '@components/overlay/Overlay';
import { Popover } from '@components/popover/Popover';
import { PickerCard } from '@components/picker-card/PickerCard';
import {
  ROOT_DESTINATION_ID,
  type PickerListItem,
} from '@components/picker-list/PickerList.types';
import type {
  OverlayAlignment,
  OverlaySide,
} from '@components/overlay/Overlay.types';

export interface MoveDestinationPickerProps {
  /** Omit the anchor for a centered picker when the triggering surface disappears. */
  anchorRef?: RefObject<HTMLElement>;
  /** Separate focus origin when the geometry anchor is not a control. */
  returnFocusRef?: RefObject<HTMLElement>;
  open: boolean;
  onClose: () => void;
  items: PickerListItem[];
  /** False requires the user to explicitly highlight or choose a destination. Defaults to true. */
  autoHighlightFirst?: boolean;
  /** `null` when the selected item is the vault root (ROOT_DESTINATION_ID). */
  onSelect: (destinationFolderId: string | null) => void;
  /**
   * Present only when the caller wants PickerList's "Create ..." row
   * offered for a non-matching search — orchestration only: this
   * component never creates a folder itself, it calls the existing
   * creation flow the caller supplies (FolderOperations.create(), via
   * PageHost.tsx/Sidebar.Notes.tsx) and then routes the returned id
   * through the exact same `onSelect` a real folder click already uses,
   * so the newly created folder becomes the Move destination and the
   * picker closes exactly the way selecting any other folder already
   * does — nothing here duplicates onSelect's caller-side close logic.
   */
  onCreateFolder?: (name: string) => Promise<string>;
  side?: OverlaySide;
  alignment?: OverlayAlignment;
}

/**
 * The one Move destination-picker surface — Popover + PickerList, shared
 * by every Move entry point (Note/Folder, topbar and sidebar) so the flow
 * (what's offered, what's excluded, what gets called) has exactly one
 * implementation. Callers only ever supply a folder list (via
 * buildMoveDestinationItems.ts) and a selection handler.
 *
 * Has no UI of its own for the vault root — no dedicated row, footer
 * action, or divider. When the caller's `items` includes the root sentinel
 * (buildMoveDestinationItems.ts prepends an item titled with the vault's
 * own physical folder name, labeled "Home", with id ROOT_DESTINATION_ID),
 * PickerList renders it as an ordinary top-level row; this component is
 * the one place that recognizes that id and translates it back to `null`
 * — the destination `PageOperations.move()`/`FolderOperations.move()`
 * already accept for "move to vault root".
 */
/**
 * The destination list as a flat, searchable list — no tree. The root rows (the vault's "Home" and
 * Templates, or an Assets root) stay first, in the builder's order, with no section title; below
 * a divider, every folder is one alphabetical row with its parent path shown under the name (the
 * `ancestors` the builder already attaches) in a "Folders" section (titled only when rows sit above it), which the card
 * can also cap with Show more / Show less.
 */
function flattenDestinations(items: PickerListItem[]): PickerListItem[] {
  const flat = (item: PickerListItem): PickerListItem => ({
    ...item,
    level: 0,
    parentId: null,
    section: 'Folders',
  });
  const isRoot = (item: PickerListItem) => item.isRoot || item.id === ROOT_DESTINATION_ID;
  const root = items.filter(isRoot).map((item) => ({ ...item, level: 0, parentId: null }));
  const folders = items
    .filter((item) => !isRoot(item))
    .map(flat)
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  return [...root, ...folders];
}

export function MoveDestinationPicker({
  anchorRef,
  returnFocusRef,
  open,
  onClose,
  items,
  onSelect,
  onCreateFolder,
  autoHighlightFirst,
  side,
  alignment,
}: MoveDestinationPickerProps) {
  const destinations = useMemo(() => flattenDestinations(items), [items]);
  // The "Folders" title only has a reason to exist when pinned root rows sit above it.
  const hasPinnedRows = destinations.some((item) => item.section === undefined);

  // Creating a folder may outlive this picker opening. Retire only the
  // continuation, not the already admitted folder operation.
  const pendingCreate = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { pendingCreate.current = null; }, [open]);
  const close = () => {
    pendingCreate.current = null;
    onClose();
  };
  const select = (id: string | null) => {
    if (!open) return;
    pendingCreate.current = null;
    onSelect(id);
  };
  const create = onCreateFolder ? (name: string) => {
    if (!open || pendingCreate.current !== null) return;
    const ticket = Symbol();
    pendingCreate.current = ticket;
    void onCreateFolder(name).then(id => {
      if (pendingCreate.current === ticket) select(id);
    }).finally(() => {
      if (pendingCreate.current === ticket) pendingCreate.current = null;
    });
  } : undefined;

  const card = (
      <PickerCard
        title="Move to"
        onClose={close}
        items={destinations}
        placeholder="Search folders"
        leadingIcon="folder"
        sectionLimit={5}
        showSectionTitles={hasPinnedRows}
        autoHighlightFirst={autoHighlightFirst}
        onSelect={(item) => select(item.id === ROOT_DESTINATION_ID ? null : item.id)}
        onCreate={create}
      />
  );
  return anchorRef ? (
    <Popover anchorRef={anchorRef} returnFocusRef={returnFocusRef} open={open} onClose={close} side={side} alignment={alignment} modal aria-label="Move to">
      {card}
    </Popover>
  ) : (
    <Overlay open={open} onClose={close} returnFocusRef={returnFocusRef} position="centered" modal aria-label="Move to" top={Math.round(window.innerHeight * 0.2)} backdrop="tinted">
      {card}
    </Overlay>
  );
}
