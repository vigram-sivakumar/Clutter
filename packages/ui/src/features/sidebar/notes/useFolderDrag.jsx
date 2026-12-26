import React, { useEffect, useRef, useState } from 'react';
import { folderMoveError } from '@clutter/core';
import { usePointerDrag } from '../../../interaction/usePointerDrag';
import { createDragAutoScroller, findScrollContainer } from '../../../interaction/dragAutoScroll';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { Button } from '../../../components/button/Button.jsx';
import { useToast } from '../../../components/toast/ToastProvider';
import { createDropFeedbackStore } from '../../../components/drag-ghost/DropFeedback';
import { collectFolderDragRows, resolveFolderDropTarget } from './folderDropTarget.mjs';

export const DRAG_REVEAL_DELAY_MS = 500;

/** Main's single-folder drag host; writes remain in WindowWorkspace/Core. */
export function useFolderDrag({ folders = [], views = [], onDrop }) {
  const rootRef = useRef(null), shown = useRef(null), updateRef = useRef(null);
  const storeRef = useRef(null);
  storeRef.current ??= createDropFeedbackStore();
  const [revealed, setRevealed] = useState({});
  const toast = useToast();
  const latest = useRef(); latest.current = { folders, views, onDrop };
  const pointer = usePointerDrag({ allowDragOutsideContainer: true,
    onCancel() { shown.current = null; },
    onRelease(source) {
      const target = shown.current; shown.current = null;
      if (!target || !latest.current.onDrop) return;
      const parent = target.kind === 'inside' ? target.folderId : target.parentId;
      const position = target.kind === 'inside' ? undefined : { anchorFolderId: target.rowId,
        edge: target.edge, expectedViewRevision: target.expectedViewRevision };
      const submit = latest.current.onDrop;
      const retry = async () => {
        try { await submit(source.id, source.revision, parent, position); }
        catch (error) { toast.show({ title: error.message, leading: <AppIcon icon="arrowDownRight" />, durationMs: 8000,
          actions: error.uncertain ? (dismiss, size) => <Button size={size} variant="ghost" onClick={() => { dismiss(); void retry(); }}>Retry</Button> : undefined }); }
      };
      void retry();
    },
  });
  useEffect(() => { updateRef.current?.(); }, [folders, views, revealed]);
  useEffect(() => {
    const drag = pointer.drag, root = rootRef.current;
    if (!drag || !root) return;
    let hovered = null, timer;
    const { session, payload: source } = drag;
    const update = () => {
      const { folders, views } = latest.current;
      const folder = folders.find(item => item.folderId === source.id);
      const canMove = parent => Boolean(folder && folderMoveError(folder, folders, folder.spaceId, parent) === null);
      const next = resolveFolderDropTarget({ pointer: session.pointer, source, rows: collectFolderDragRows(root), canMove });
      if (next?.kind === 'insert') next.expectedViewRevision = views.find(view => view.parentFolderId === next.parentId)?.revision ?? 0;
      shown.current = next; storeRef.current.set(next);
      let cap = null;
      for (const element of root.querySelectorAll('[data-cap-key]')) {
        const r = element.getBoundingClientRect(), p = session.pointer;
        if (p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y < r.bottom) { cap = element.dataset.capKey; break; }
      }
      if (cap !== hovered) { clearTimeout(timer); hovered = cap;
        if (cap !== null) timer = setTimeout(() => setRevealed(old => ({ ...old, [cap]: true })), DRAG_REVEAL_DELAY_MS); }
      scroller?.poke();
    };
    const container = findScrollContainer(session.source);
    const scroller = container ? createDragAutoScroller(container, () => session.pointer, update) : null;
    updateRef.current = update; update();
    const stop = session.subscribe(update);
    document.addEventListener('scroll', update, true);
    return () => {
      stop(); clearTimeout(timer); scroller?.stop(); updateRef.current = null;
      document.removeEventListener('scroll', update, true);
      shown.current = null; storeRef.current.set(null); setRevealed({});
    };
  }, [pointer.drag]);
  return { drag: pointer.drag, rootRef, store: storeRef.current, revealed,
    rowProps(row) {
      if (!onDrop) return {};
      return { 'data-drag-id': row.id, 'data-drag-kind': 'folder', 'data-drag-parent': row.parent ?? '',
        'data-drag-tail-hidden': row.tailHidden ? 'true' : undefined,
        onPointerDown: event => pointer.press(event, { id: row.id, parentId: row.parent, revision: row.revision }, { allowFrom: '.caret-slot' }) };
    } };
}
