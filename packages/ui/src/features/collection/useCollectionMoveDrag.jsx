import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { folderMoveError } from '@clutter/core';
import { usePointerDrag } from '../../interaction/usePointerDrag';
import { createDragAutoScroller, findScrollContainer } from '../../interaction/dragAutoScroll';
import { createDragVisuals } from '../../components/drag-ghost/dragVisuals';
import { collectFolderDragRows, resolveFolderDropTarget } from '../sidebar/notes/folderDropTarget.mjs';
import { createDropFeedbackStore, StoredDropFeedback } from '../../components/drag-ghost/DropFeedback';
import { collectionDragOrigin, validCollectionDragOrigin, collectionDragElements, collectionDragScopes, collectionFolderAtPointer } from './collectionMoveScope.mjs';

const key = (kind, id) => `${kind}:${id}`;

/**
 * Drag notes and subfolder cards of a folder page onto a subfolder card or a sidebar folder row to move them into it. Dragging
 * only folders over the sidebar's tree (`data-folder-drop-root`) also places them between rows, exactly as the tree's own
 * reorder does (the same resolver: a line before or after a row, at the row's level, and below the last row), so the folder
 * lands where the line is. Notes have no place in a folder's order, so they only go into a folder. The same drag lifecycle
 * (`usePointerDrag`: threshold, Escape, click suppression), look (`createDragVisuals`: one ghost, the originals dimmed, a count
 * for several) and indicator (`DropFeedback`, "into this") as the sidebar's folder drag. A subfolder card is only ever a place to
 * move INTO here; there is no manual order. Pressing a checked item drags every checked item (it first, the others in the
 * selection's order); pressing an unchecked one drags only it.
 *
 * `dragFor(kind, id)` gives an item's element its drag attributes and press handler (undefined when the page offers no drag).
 * The press captures its own collection pane; only visible cards in the same folder area (and the Notes sidebar tree)
 * can receive the drag. The Inbox uses the notes folder area.
 * `onDrop(items, target)` receives `[{ kind: 'note' | 'folder', id }]` and the target: `{ kind: 'inside', folderId }` or
 * `{ kind: 'insert', parentId, rowId, edge }` (before or after the row `rowId`, in the folder `parentId`, null for the top level). `selection` is the page's
 * (`isChecked`, `selectedIds` as `note:<id>` and `folder:<id>`). `folders` is the Core folder list, for the move rules. `overlay`
 * is rendered once.
 */
export function useCollectionMoveDrag({ enabled, folders, selection, onDrop }) {
  const latest = useRef();
  latest.current = { enabled, folders, selection, onDrop };
  const resolveRef = useRef(null);
  const storeRef = useRef(null);
  storeRef.current ??= createDropFeedbackStore();
  const store = storeRef.current;
  const visualsRef = useRef(null);
  visualsRef.current ??= createDragVisuals();
  const visuals = visualsRef.current;

  const { drag, press } = usePointerDrag({
    allowDragOutsideContainer: true,
    onRelease(payload) {
      const target = resolveRef.current?.();
      resolveRef.current = null;
      visuals.dispose();
      if (target) latest.current.onDrop?.(payload.items, target);
    },
    onCancel() { resolveRef.current = null; visuals.dispose(); },
  });

  // The drag has really begun: draw its ghost before the first paint, while every item is still where it was.
  useLayoutEffect(() => {
    if (!drag || !validCollectionDragOrigin(drag.payload.origin, drag.session.source)) return;
    const others = collectionDragElements(drag.payload.origin, drag.payload.items.slice(1));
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
    const { origin, items } = payload;
    const doc = session.source.ownerDocument;
    const dragged = new Set(items.map(item => key(item.kind, item.id)));
    const hasNotes = items.some(item => item.kind === 'note');
    const firstFolder = items.find(item => item.kind === 'folder');
    const sourceValid = () => latest.current.enabled &&
      validCollectionDragOrigin(origin, session.source) &&
      items.every(item => latest.current.selection.isEligible(key(item.kind, item.id)));
    const movable = folderId => {
      const { folders = [] } = latest.current;
      if (folderId !== null) {
        const destination = folders.find(folder => folder.folderId === folderId);
        if (!destination || destination.area !== origin.area || destination.status === 'trashed') return false;
      }
      return items.every(item => {
        if (item.kind === 'note') return true;
        const record = folders.find(folder => folder.folderId === item.id);
        return Boolean(record && record.status !== 'trashed') &&
          folderMoveError(record, folders, record.spaceId, folderId) === null;
      });
    };
    const treeRoot = () => {
      if (origin.area !== 'notes') return null;
      const root = doc.querySelector('[data-folder-drop-root]');
      return root && !root.closest('[hidden], [inert], [data-sidebar-collapsed="true"]:not([data-sidebar-floating])') ? root : null;
    };
    // Use the tree's existing resolver for its hierarchy and insertion lines.
    const overTree = () => {
      const root = treeRoot();
      if (!root) return null;
      const under = doc.elementFromPoint(session.pointer.x, session.pointer.y);
      const scroll = findScrollContainer(root);
      if (!under || (!root.contains(under) && under !== scroll)) return null;
      const target = resolveFolderDropTarget({ pointer: session.pointer, rows: collectFolderDragRows(root),
        source: { id: firstFolder?.id ?? '', parentId: origin.parentId },
        canMove: movable });
      if (!target) return null;
      if (target.kind === 'inside') return dragged.has(key('folder', target.folderId)) ? null : target;
      return hasNotes || dragged.has(key('folder', target.rowId)) || !movable(target.parentId) ? null : target;
    };
    const resolve = () => {
      if (!sourceValid()) return null;
      const tree = overTree();
      if (tree) return tree;
      const element = collectionFolderAtPointer(doc, origin.area, session.pointer);
      if (!element) return null;
      const id = element.dataset.dragId;
      if (dragged.has(key('folder', id)) || id === origin.parentId || !movable(id)) return null;
      const rect = element.getBoundingClientRect();
      return { kind: 'inside', folderId: id,
        rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height } };
    };
    resolveRef.current = resolve;
    // A visible, compatible destination may have a different scrollport.
    // Reuse the existing multi-container autoscroller rather than a pane-local loop.
    const root = treeRoot();
    const containers = [...new Set([findScrollContainer(session.source),
      ...collectionDragScopes(doc, origin.area).map(scope => scope.querySelector('[data-scroll-viewport]')),
      root && findScrollContainer(root)].filter(Boolean))];
    const update = () => {
      store.set(resolve());
      scroller?.poke();
    };
    const scroller = containers.length ? createDragAutoScroller(containers, () => session.pointer, update) : null;
    update();
    const stop = session.subscribe(update);
    doc.addEventListener('scroll', update, true);
    return () => {
      stop();
      scroller?.stop();
      doc.removeEventListener('scroll', update, true);
      if (resolveRef.current === resolve) resolveRef.current = null;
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
      const origin = collectionDragOrigin(event.currentTarget);
      if (!origin) return;
      const { selection: current } = latest.current;
      const self = { kind, id };
      const checked = current.isChecked(key(kind, id));
      const others = checked ? current.selectedIds
        .map(value => ({ kind: value.slice(0, value.indexOf(':')), id: value.slice(value.indexOf(':') + 1) }))
        .filter(item => !(item.kind === kind && item.id === id)) : [];
      press(event, { items: [self, ...others], origin });
    },
  }) : undefined;
  return { dragFor, overlay: drag ? <StoredDropFeedback store={store} /> : null };
}
