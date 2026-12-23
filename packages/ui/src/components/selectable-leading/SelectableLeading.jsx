import React from 'react';
import { Checkbox } from '../checkbox/Checkbox.jsx';
import { NESTED_INTERACTIVE_SELECTOR } from '../../interaction/buildActivationProps';

/**
 * What an item carries when it can be selected: whether it is, whether the collection is in selection mode, how to flip it,
 * and the name its checkbox is announced by. The components only draw it; where the state lives is the collection's
 * (see `useItemSelection`).
 *
 * @typedef {{
 *   id: string,
 *   checked: boolean,
 *   active: boolean,
 *   onToggle: () => void,
 *   onActivate?: (event: React.MouseEvent) => boolean,
 *   label: string,
 * }} ItemSelection
 */

/**
 * An item's leading slot when it can be selected: the item's icon, and in the same place a checkbox. The icon gives way to the
 * box while the item is hovered or has focus inside it, stays gone while the item is checked, and everywhere once any item
 * is checked (selection mode), so nothing shifts. The item's element carries `selectionRowProps(selection)`; the swap is
 * driven by what it says, not by this component's own state. A click on the box toggles the item and never opens it.
 *
 * @param {{ leading?: React.ReactNode, selection: ItemSelection }} props
 */
export function SelectableLeading({ leading, selection }) {
  return (
    <span className="selectable-leading">
      <span className="selectable-leading__rest">{leading}</span>
      <span className="selectable-leading__box">
        <span className="selectable-leading__checkbox" onClickCapture={(event) => {
          // The box is the same target as the item: a Shift or modifier click is a range or toggle, never a plain toggle.
          if (selection.onActivate?.(event)) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}>
          <Checkbox isChecked={selection.checked} ariaLabel={selection.label} onCheckedChange={selection.onToggle} />
        </span>
      </span>
    </span>
  );
}

/** The attributes an item's element carries so the leading slot and the item's look follow its selection. */
export function selectionRowProps(selection) {
  return selection ? {
    'data-selection-id': selection.id,
    'data-checked': selection.checked ? 'true' : undefined,
    'data-selecting': selection.active ? 'true' : undefined,
  } : {};
}

/**
 * An item's click, with selection mode in front of it: a modifier or Shift click selects (a range, or a toggle) and never opens;
 * while any item is checked an ordinary click flips THIS item instead of opening it; otherwise the item's own click runs. An
 * item with no click (inert) stays inert.
 */
export function withSelectionToggle(selection, onClick) {
  if (!onClick) return undefined;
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
 * The controls inside an item (a cover thumbnail, a link) normally keep their own click. In selection mode a click on one is
 * deliberately the ITEM's: it flips the item's checkbox and the control does nothing, so one click never both selects and, say,
 * opens a picker. Spread onto the item next to its activation props; it works in the capture phase, ahead of the control, and
 * only for an item that opens something. The item's own checkbox is left alone: it already toggles.
 */
export function selectionCaptureProps(selection, hasOnClick) {
  if (!selection || !hasOnClick) return {};
  return {
    onClickCapture: (event) => {
      if (!selection.active) return;
      const target = event.target;
      if (!(target instanceof Element) || !(event.currentTarget instanceof Element) || !event.currentTarget.contains(target)) return;
      if (target.closest('.selectable-leading__checkbox')) return;
      const control = target.closest(NESTED_INTERACTIVE_SELECTOR);
      if (control && control !== event.currentTarget) {
        event.preventDefault();
        event.stopPropagation();
        if (!selection.onActivate?.(event)) selection.onToggle();
      }
    },
  };
}
