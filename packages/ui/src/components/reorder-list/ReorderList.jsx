import React, { useLayoutEffect, useRef } from 'react';
import { Entry } from '../entry/Entry.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { useSortableDrag } from '../../interaction/useSortableDrag';

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   icon?: string,
 *   checked?: boolean,
 *   locked?: boolean,
 *   pinned?: boolean,
 * }} ReorderItem
 */


/**
 * A short list whose rows can be switched on or off and put in a new order, for a menu panel (a view's properties).
 * The caller supplies the rows and what happens next; this draws them and knows nothing about what a row is.
 *
 * - A row shows whether it is on at its end: an outlined eye when `checked`, an eye with a line through it when not. Only the slashed eye is dimmed;
 *   the rest of the row looks the same either way. Clicking the row (or Enter/Space) calls `onToggle(id)`. A `locked` row
 *   is shown but cannot be switched off (Name, for a view); it can still be moved. A `pinned` row cannot be moved and keeps
 *   its place while the others move around it.
 * - A row moves by dragging it anywhere on the row (the handle marks that it can; it is not the only grip): it follows the
 *   pointer and the other rows slide out of its way (`useSortableDrag`); or from the keyboard, Alt+ArrowUp / Alt+ArrowDown
 *   on the focused row. Either ends in `onReorder(ids, movedId)`: every row's id in the new order, pinned rows keeping
 *   their place. Without `onReorder` the rows do not move.
 * - `alignGrip` keeps the empty grip slot on a list that cannot reorder, so its labels line up with a reorderable list
 *   shown beside it.
 * - `rowRole` is the ARIA role of a row: `checkbox`, or `menuitemcheckbox` when the list sits inside a menu.
 * - A row may carry an `icon` (what kind of thing it is) after the grip.
 * - The grip is the row's leading slot, always shown on a row that can move; the tick is its trailing slot.
 *
 * @param {{
 *   items: ReorderItem[],
 *   label: string,
 *   onToggle?: (id: string) => void,
 *   onReorder?: (ids: string[], movedId: string) => void,
 *   rowRole?: string,
 *   alignGrip?: boolean,
 *   className?: string,
 * }} props
 */
export function ReorderList({ items, label, onToggle, onReorder, rowRole = 'checkbox', alignGrip = false, className }) {
  const listRef = useRef(null);
  const orderable = onReorder ? items.filter((item) => !item.pinned) : [];
  const keys = orderable.map((item) => item.id);
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const refocus = useRef(null);

  // Row `from` moved to final slot `to` among the movable rows: the one move a drag and the keyboard share. Pinned rows keep
  // their own position; the movable rows fill the other positions in their new sequence.
  const reorder = (from, to, { focus = false } = {}) => {
    const next = [...keysRef.current];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    let cursor = 0;
    const ids = itemsRef.current.map((item) => (item.pinned ? item.id : next[cursor++]));
    // A keyboard move keeps focus on the row (moving its node can drop it); a drag leaves focus alone.
    if (focus) refocus.current = moved;
    onReorderRef.current?.(ids, moved);
  };

  // Dragging rearranges the rows live: the row follows the pointer and the others slide out of its way.
  const sortable = useSortableDrag({ containerRef: listRef, onMove: (from, to) => reorder(from, to) });

  // Moving a row from the keyboard reorders its DOM node, which can drop focus; put it back on the row that moved.
  useLayoutEffect(() => {
    const id = refocus.current;
    refocus.current = null;
    if (id) listRef.current?.querySelector(`[data-reorder-id="${id}"] .entry`)?.focus();
  });

  const gripFor = (movable) => (
    <span className="reorder-list__handle" aria-hidden="true" data-movable={movable || undefined}>
      {movable && <AppIcon icon="dragHandle" size={12} slotSize={12} />}
    </span>
  );

  return (
    <div ref={listRef} role="group" aria-label={label} className={['reorder-list', className].filter(Boolean).join(' ')}>
      {items.map((item) => {
        const slot = keys.indexOf(item.id);
        const movable = slot !== -1;
        // Shown or hidden: an eye, or an eye with a line through it.
        // A locked row cannot be switched off, so it has no eye (its slot stays, so the rows line up).
        const state = onToggle || item.checked !== undefined ? (
          <span className="reorder-list__state">{!item.locked && <AppIcon icon={item.checked ? 'eyeOutline' : 'eyeSlash'} />}</span>
        ) : undefined;
        const grip = onReorder || alignGrip ? gripFor(movable) : null;
        const kind = item.icon ? <span className="reorder-list__icon"><AppIcon icon={item.icon} /></span> : null;
        return (
          <div
            key={item.id}
            className={['reorder-list__row', item.locked && 'reorder-list__row--locked', item.pinned && 'reorder-list__row--pinned', onToggle !== undefined || item.checked !== undefined ? !item.checked && 'reorder-list__row--hidden' : ''].filter(Boolean).join(' ')}
            data-reorder-id={item.id}
            data-reorder-row={movable ? 'true' : undefined}
            // Alt+ArrowUp / Alt+ArrowDown on the focused row moves it. (On the wrapper: the row's own activation owns its onKeyDown.)
            onKeyDown={movable ? (event) => {
              if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || !event.target.matches('.entry')) return;
              event.preventDefault();
              if (event.key === 'ArrowUp' && slot > 0) reorder(slot, slot - 1, { focus: true });
              if (event.key === 'ArrowDown' && slot < keys.length - 1) reorder(slot, slot + 1, { focus: true });
            } : undefined}
            // A press anywhere on a movable row can start a drag. It only becomes one once the pointer travels past the shared
            // threshold, so a plain click still toggles the row, and the click that ends a real drag is swallowed.
            {...(movable ? sortable.rowProps(item.id) : {})}
          >
            <Entry
              className="reorder-list__entry"
              role={rowRole}
              aria-checked={Boolean(item.checked)}
              // A locked row has no activation of its own but stays a tab stop, so it can still be moved from the keyboard.
              tabIndex={0}
              aria-disabled={item.locked || undefined}
              onClick={onToggle && !item.locked ? () => onToggle(item.id) : undefined}
              leading={grip || kind ? <>{grip}{kind}</> : undefined}
              trailing={state}
              hideTrailingOnHover={false}
            >
              <span className="reorder-list__label">{item.label}</span>
            </Entry>
          </div>
        );
      })}
    </div>
  );
}
