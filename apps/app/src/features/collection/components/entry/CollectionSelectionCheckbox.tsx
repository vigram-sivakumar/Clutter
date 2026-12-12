import type { MouseEvent, ReactNode } from 'react';
import { Checkbox } from '@components/checkbox/Checkbox';
import { NESTED_INTERACTIVE_SELECTOR } from '@shared/interaction';
import { useCollectionControlTabIndex } from '../../selection/collectionNavigation';
import './CollectionEntry.css';

/**
 * What a collection item carries when it can be selected: whether it is, how to flip that, and the name the
 * checkbox is announced by. The generic components only draw it; where the state lives is the collection body's.
 */
export interface CollectionItemSelection {
  /** The item's id in its collection — what a marquee selection reports for the items it covers (`data-selection-id`). */
  readonly id: string;
  readonly checked: boolean;
  /** Selection mode: at least one item of the collection is checked, so every item shows its checkbox, not just a hovered or checked one. */
  readonly active: boolean;
  readonly onToggle: () => void;
  /** Shared modifier/range activation; true means navigation must not run. */
  readonly onActivate?: (event: MouseEvent) => boolean;
  /** The checkbox's accessible name ("Select Plan"). */
  readonly label: string;
}

/** One selection checkbox for both leading slots and media overlays. A click on it never opens the item. */
export function CollectionSelectionCheckbox({ selection, filled = false }: { selection: CollectionItemSelection; filled?: boolean }) {
  const tabIndex = useCollectionControlTabIndex();
  return (
    <span className="collection-entry__selection-checkbox" onClickCapture={(event) => {
      // The visible checkbox is the same item selection target as the row; Shift must not become a plain toggle.
      if (selection.onActivate?.(event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }}>
      <Checkbox isChecked={selection.checked} tabIndex={tabIndex} filled={filled} ariaLabel={selection.label} onCheckedChange={selection.onToggle} />
    </span>
  );
}

/** Shared fixed leading grid: the inactive icon and checkbox occupy one cell. */
export function CollectionSelectionLeading({ leading, selection }: {
  leading: ReactNode;
  selection: CollectionItemSelection;
}) {
  return (
    <div className="collection-entry__leading collection-entry__leading--swap">
      <span className="collection-entry__leading-rest">{leading}</span>
      <span className="collection-entry__leading-hover">
        <CollectionSelectionCheckbox selection={selection} />
      </span>
    </div>
  );
}

/**
 * An item's click, with selection mode in front of it: while the collection is in selection mode
 * (`selection.active`), an ordinary click flips THAT item's checkbox instead of opening it. Platform modifier
 * clicks and Shift ranges enter selection even when nothing is checked, via the shared selection owner.
 * An unmodified click outside selection mode opens the item. Absent `onClick` (an inert item) stays
 * absent, so it stays inert.
 */
export function withSelectionToggle<E extends MouseEvent>(
  selection: CollectionItemSelection | undefined,
  onClick: ((event: E) => void) | undefined
): ((event: E) => void) | undefined {
  if (!onClick) {
    return undefined;
  }
  return (event) => {
    if (selection?.onActivate?.(event)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (selection?.active) {
      event.stopPropagation();
      selection.onToggle();
      return;
    }
    onClick(event);
  };
}

/**
 * The controls inside an item (a cover thumbnail, a link, an Edit button) normally keep their own click: the item's
 * activation leaves them alone. In selection mode a click on one is deliberately the ITEM's — it flips the item's
 * checkbox and the control does nothing, so one click never both selects and, say, opens a picker. Spread this onto
 * the item next to its activation props; it works in the capture phase, ahead of the control, and only for an item
 * that opens something (`hasOnClick`) — an item being renamed keeps its editor. The item's own checkbox is the one
 * control left alone: it already toggles, and must not toggle twice.
 */
export function selectionCaptureProps<E extends MouseEvent & { currentTarget: EventTarget | null }>(
  selection: CollectionItemSelection | undefined,
  hasOnClick: boolean
): { onClickCapture?: (event: E) => void } {
  if (!selection || !hasOnClick) {
    return {};
  }
  return {
    onClickCapture: (event) => {
      if (!selection.active) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element) || !(event.currentTarget instanceof Element) ||
          !event.currentTarget.contains(target)) return;
      if (target.closest('.collection-entry__selection-checkbox')) {
        return;
      }
      const control = target.closest(NESTED_INTERACTIVE_SELECTOR);
      if (control && control !== event.currentTarget) {
        event.preventDefault();
        event.stopPropagation();
        if (!selection.onActivate?.(event)) selection.onToggle();
      }
    },
  };
}
