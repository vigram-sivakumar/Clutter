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

/** Several moved items as one toast. Undo puts each back where it came from, last move first; one already put back is not
 * touched again when Retry resumes after an unconfirmed attempt. `moves` is `[{source, moved}]` and `prepareUndo` is called with
 * `(source, moved, original)` for each, as the single-item toast does. */
export function showFolderMovesToast(toast, moves, prepareUndo) {
  const steps = moves.map(({ source, moved }) => ({ done: false,
    run: prepareUndo(source, moved, { spaceId: source.spaceId, parentFolderId: source.folder.parentFolderId }) }));
  const undoChange = async () => {
    for (const step of [...steps].reverse()) {
      if (step.done) continue;
      await step.run();
      step.done = true;
    }
  };
  showUndoToast(toast, { icon: 'arrowDownRight', title: `Moved ${moves.length} items`,
    pendingTitle: 'Undoing move…', successTitle: 'Moves undone', undoChange });
}

export function showFolderTrashToast(toast, trashed, prepareUndo) {
  const undoChange = prepareUndo(trashed);
  showUndoToast(toast, { icon: 'trash', title: <>Moved “<span className="toast__name">{trashed.name}</span>” to Trash</>,
    pendingTitle: 'Restoring…', successTitle: 'Restored from Trash', undoChange });
}
