import React from 'react';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { Button } from '../../../components/button/Button.jsx';
import { changeFeedback } from '../../resource-actions/changeFeedback.mjs';

/** Only feedback/orchestration; each captured inverse uses the window owner's
 * guarded Core operation and retained retry identity. */
function showUndoToast(toast, { icon, title, pendingTitle, successTitle, undoChange }) {
  const leading = <AppIcon icon={icon} />;
  let busy = false;
  let handle = null;
  function show(message) {
    if (handle !== null) toast.dismiss(handle);
    handle = toast.show(message);
  }
  async function undo() {
    if (busy) return;
    busy = true;
    show({ title: pendingTitle, leading, isDismissable: false,
      actions: (_dismiss, size) => <Button size={size} disabled>Undoing…</Button> });
    try {
      await undoChange();
      show({ title: successTitle, leading });
    } catch (error) {
      show({ leading, type: 'danger',
        title: error.code === 'CONFLICT' ? changeFeedback.conflict : error.uncertain ? changeFeedback.unconfirmed : error.message,
        ...(error.uncertain ? { isDismissable: false,
          actions: (_dismiss, size) => <Button size={size} onClick={() => void undo()}>Retry</Button> } : {}),
      });
    } finally { busy = false; }
  }
  show({ title, leading,
    actions: (_dismiss, size) => <Button size={size} onClick={() => void undo()}>Undo</Button> });
}

export function showFolderMoveToast(toast, source, moved, prepareUndo) {
  const undoChange = prepareUndo(moved, { spaceId: source.spaceId, parentFolderId: source.folder.parentFolderId });
  showUndoToast(toast, { icon: 'arrowDownRight', title: <>Moved “<span className="toast__name">{source.folder.name}</span>”</>,
    pendingTitle: 'Undoing move…', successTitle: 'Move undone', undoChange });
}

export function showFolderTrashToast(toast, trashed, prepareUndo) {
  const undoChange = prepareUndo(trashed);
  showUndoToast(toast, { icon: 'trash', title: <>Moved “<span className="toast__name">{trashed.name}</span>” to Trash</>,
    pendingTitle: 'Restoring…', successTitle: 'Restored from Trash', undoChange });
}
