import React from 'react';
import { AppIcon } from '../../../components/icon/AppIcon.jsx';
import { Button } from '../../../components/button/Button.jsx';
import { changeFeedback } from '../../resource-actions/changeFeedback.mjs';

/** Only feedback/orchestration. The captured inverse uses the window owner's
 * same Core move command, revision guard and retained retry operation. */
export function showFolderMoveToast(toast, source, moved, prepareUndo) {
  const leading = <AppIcon icon="arrowDownRight" />;
  const undoMove = prepareUndo(moved, { spaceId: source.spaceId, parentFolderId: source.folder.parentFolderId });
  let busy = false;
  let handle = null;
  function show(message) {
    if (handle !== null) toast.dismiss(handle);
    handle = toast.show(message);
  }
  async function undo() {
    if (busy) return;
    busy = true;
    show({ title: 'Undoing move…', leading, isDismissable: false,
      actions: (_dismiss, size) => <Button size={size} disabled>Undoing…</Button> });
    try {
      await undoMove();
      show({ title: 'Move undone', leading });
    } catch (error) {
      show({ leading, type: 'danger',
        title: error.code === 'CONFLICT' ? changeFeedback.conflict : error.uncertain ? changeFeedback.unconfirmed : error.message,
        ...(error.uncertain ? { isDismissable: false,
          actions: (_dismiss, size) => <Button size={size} onClick={() => void undo()}>Retry</Button> } : {}),
      });
    } finally { busy = false; }
  }
  show({ title: `Moved ${source.folder.name}`, leading,
    actions: (_dismiss, size) => <Button size={size} onClick={() => void undo()}>Undo</Button> });
}
