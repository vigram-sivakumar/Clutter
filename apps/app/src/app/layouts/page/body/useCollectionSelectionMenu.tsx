import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { useToast } from '@components/toast/ToastProvider';
import type { ItemSelection } from '@components/selection/useItemSelection';
import type { SelectionMenuHandle } from '@components/selection/SelectionMenuHandle';

import type { ResourceTopBarActionsProps } from '../topbar/ResourceTopBarActions';
import { buildSelectionContextMenu } from './buildSelectionContextMenu';
import { ResourceContextMenu, type ContextMenuPoint } from './ResourceContextMenu';

export interface CollectionSelectionMenu extends SelectionMenuHandle {
  /** Render once, with the body. */
  overlay: ReactNode;
}

/**
 * The right-click menu of a Collection View's selection. `resolveFor` is the body's own single-item menu for an id
 * (a note, folder or asset — whatever the body shows); the selection's menu is composed from those
 * (`buildSelectionContextMenu`) and shown by the same `ResourceContextMenu`. The menu is built once, when it opens,
 * from the items that were selected THEN, so what its actions run on never changes while it — or a
 * confirmation or the Move picker it opened — is still on screen, however the selection moves meanwhile.
 */
export function useCollectionSelectionMenu(
  selection: ItemSelection,
  resolveFor: (id: string) => ResourceTopBarActionsProps | null
): CollectionSelectionMenu {
  const toast = useToast();
  const [open, setOpen] = useState<{
    menu: ResourceTopBarActionsProps;
    point: ContextMenuPoint;
    seq: number;
    immediate?: string;
    returnTarget?: HTMLElement;
  } | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const seqRef = useRef(0);
  const close = useCallback(() => setOpen(null), []);

  // Delete / Backspace while items are selected moves them to the archive — the menu's own Move to archive, run for the
  // selection as it is now (so a folder with contents asks the same confirmation). Only in selection mode, and never
  // while something else has the keys: a field, an editor, a menu or a dialog that is open.
  const latest = useRef({ selection, resolveFor });
  latest.current = { selection, resolveFor };
  useEffect(() => {
    if (!selection.active) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (!latest.current.selection.ownsKeyboard(event) || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return;
      }
      if (event.key !== 'Delete' && event.key !== 'Backspace') {
        return;
      }
      if (openRef.current || document.querySelector('[role="menu"], [role="dialog"], .overlay__backdrop')) {
        return;
      }
      const { selection: current, resolveFor: resolve } = latest.current;
      const composed = buildSelectionContextMenu(current.selectedIds.map(resolve), {
        total: current.total,
        selectAll: current.selectAll,
        clear: current.clear,
        toast,
      });
      // The key has no menu to choose from, so it always asks first (the menu's Move to archive asks only where the
      // existing rule does: a folder with contents).
      const count = current.selectedIds.length;
      const menu = {
        ...composed,
        archiveConfirmationTitle: composed.archiveConfirmationTitle ?? (count > 1 ? `Move ${count} items to archive?` : 'Move this item to archive?'),
        archiveConfirmationMessage: composed.archiveConfirmationMessage ?? 'You can restore them from the archive',
      };
      // Only when the selection can be moved to the archive at all.
      if (!menu.menu.some((item) => item.id === 'archive')) {
        return;
      }
      event.preventDefault();
      seqRef.current += 1;
      const active = document.activeElement;
      const returnTarget = active instanceof HTMLElement &&
        active.closest('[data-item-selection-scope]')?.getAttribute('data-item-selection-scope') ===
          current.scopeProps['data-item-selection-scope'] ? active : undefined;
      setOpen({ menu, point: { x: 0, y: 0 }, seq: seqRef.current, immediate: 'archive', returnTarget });
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selection.active, toast]);

  return {
    handle: (id, point, returnTarget) => {
      if (!selection.active || !selection.isEligible(id)) {
        return false;
      }
      const ids = selection.isChecked(id) ? selection.selectedIds : [id];
      if (!selection.isChecked(id)) {
        selection.selectOnly(id);
      }
      seqRef.current += 1;
      setOpen({
        menu: buildSelectionContextMenu(ids.map(resolveFor), { total: selection.total, selectAll: selection.selectAll, clear: selection.clear, toast }),
        point,
        returnTarget,
        seq: seqRef.current,
      });
      return true;
    },
    overlay: open ? (
      <ResourceContextMenu key={open.seq} menu={open.menu} point={open.point} returnTarget={open.returnTarget} immediate={open.immediate} onDone={close} />
    ) : null,
  };
}
