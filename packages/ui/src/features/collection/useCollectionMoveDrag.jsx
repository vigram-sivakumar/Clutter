import React, { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { folderMoveError } from '@clutter/core';
import { usePointerDrag } from '../../interaction/usePointerDrag';
import { createDragAutoScroller, findScrollContainer } from '../../interaction/dragAutoScroll';
import { createDragVisuals } from '../../components/drag-ghost/dragVisuals';
import { DropFeedback } from '../../components/drag-ghost/DropFeedback';

/** The one drop indicator of a drag: pointer frames update it, not the page. */
function createTargetStore() {
  let target = null;
  const listeners = new Set();
  return {
    get: () => target,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    set(next) {
      if (JSON.stringify(target) === JSON.stringify(next)) return;
      target = next;
      listeners.forEach(listener => listener());
    },
  };
}
function DropIndicator({ store }) {
  const target = useSyncExternalStore(store.subscribe, store.get);
  return target ? <DropFeedback shape={target} /> : null;
}

const key = (kind, id) => `${kind}:${id}`;
const find = (kind, id) => document.querySelector(`[data-drag-kind="${kind}"][data-drag-id="${CSS.escape(id)}"]`);

/**
 * Drag notes and subfolder cards of a folder page onto one of its subfolder cards to move them into it. The same drag lifecycle
 * (`usePointerDrag`: threshold, Escape, click suppression), look (`createDragVisuals`: one ghost, the originals dimmed, a count
 * for several) and indicator (`DropFeedback`, "into this") as the sidebar's folder drag. A subfolder card is only ever a place to
 * move INTO here; there is no manual order. Pressing a checked item drags every checked item (it first, the others in the
 * selection's order); pressing an unchecked one drags only it.
 *
 * `dragFor(kind, id)` gives an item's element its drag attributes and press handler (undefined when the page offers no drag).
 * `onDrop(items, folderId)` receives `[{ kind: 'note' | 'folder', id }]` and the chosen subfolder. `selection` is the page's
 * (`isChecked`, `selectedIds` as `note:<id>` and `folder:<id>`). `folders` is the Core folder list, for the move rules. `overlay`
 * is rendered once.
 */
export function useCollectionMoveDrag({ enabled, folders, selection, onDrop }) {
  const latest = useRef();
  latest.current = { folders, selection, onDrop };
  const shown = useRef(null);
  const storeRef = useRef(null);
  storeRef.current ??= createTargetStore();
  const store = storeRef.current;
  const visualsRef = useRef(null);
  visualsRef.current ??= createDragVisuals();
  const visuals = visualsRef.current;

  const { drag, press } = usePointerDrag({
    allowDragOutsideContainer: true,
    onRelease(payload) {
      const target = shown.current;
      shown.current = null;
      visuals.dispose();
      if (target) latest.current.onDrop?.(payload.items, target.folderId);
    },
    onCancel() { shown.current = null; visuals.dispose(); },
  });

  // The drag has really begun: draw its ghost before the first paint, while every item is still where it was.
  useLayoutEffect(() => {
    if (!drag) return;
    const others = drag.payload.items.slice(1).map(item => find(item.kind, item.id)).filter(Boolean);
    visuals.start(drag.session, others, drag.payload.items.length);
  // Keyed on the drag session: it starts and ends with the drag; `visuals` and `store` live as long as the host.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.session]);
  // Keyed on the drag session: it starts and ends with the drag; `visuals` and `store` live as long as the host.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => visuals.dispose(), []);

  useEffect(() => {
    if (!drag) return;
    const { session, payload } = drag;
    const dragged = new Set(payload.items.map(item => key(item.kind, item.id)));
    const movable = folderId => payload.items.every(item => {
      if (item.kind === 'note') return true;
      const record = latest.current.folders?.find(folder => folder.folderId === item.id);
      return Boolean(record) && folderMoveError(record, latest.current.folders, record.spaceId, folderId) === null;
    });
    const update = () => {
      const { x, y } = session.pointer;
      let next = null;
      for (const element of document.querySelectorAll('[data-drag-kind="folder"][data-drag-id]')) {
        const id = element.dataset.dragId;
        const rect = element.getBoundingClientRect();
        if (x < rect.left || x > rect.right || y < rect.top || y >= rect.bottom) continue;
        if (!dragged.has(key('folder', id)) && movable(id)) next = { kind: 'inside', folderId: id, rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height } };
        break;
      }
      shown.current = next;
      store.set(next);
      scroller?.poke();
    };
    const container = findScrollContainer(session.source);
    const scroller = container ? createDragAutoScroller(container, () => session.pointer, update) : null;
    update();
    const stop = session.subscribe(update);
    document.addEventListener('scroll', update, true);
    return () => {
      stop();
      scroller?.stop();
      document.removeEventListener('scroll', update, true);
      shown.current = null;
      store.set(null);
    };
  // Keyed on the drag session: it starts and ends with the drag; `visuals` and `store` live as long as the host.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.session]);

  const dragFor = enabled ? (kind, id) => ({
    'data-drag-kind': kind,
    'data-drag-id': id,
    'data-drag-ghost-size': kind === 'note' ? 'compact' : undefined,
    onPointerDown: event => {
      const { selection: current } = latest.current;
      const self = { kind, id };
      const checked = current.isChecked(key(kind, id));
      const others = checked ? current.selectedIds
        .map(value => ({ kind: value.slice(0, value.indexOf(':')), id: value.slice(value.indexOf(':') + 1) }))
        .filter(item => !(item.kind === kind && item.id === id)) : [];
      press(event, { items: [self, ...others] });
    },
  }) : undefined;
  return { dragFor, overlay: drag ? <DropIndicator store={store} /> : null };
}
