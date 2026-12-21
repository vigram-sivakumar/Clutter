import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { Dialog } from '../../components/dialog/Dialog';
import { Confirmation } from '../../components/confirmation/Confirmation';
import { InlineMessage } from '../../components/inline-message/InlineMessage.jsx';

export function noteTrashBanner(metadata,onRestore,disabled) {
  return metadata?.status==='trashed' ? {
    variant:'danger', message:metadata.restoreFolderId?'This note is in a trashed folder.':'This note is in Trash.',
    actions:<Button size="small" variant="outline" disabled={disabled} onClick={onRestore}>{metadata.restoreFolderId?'Restore folder':'Restore'}</Button>,
  } : undefined;
}

export function NoteDeleteDialog({target,busy,error,onConfirm,onClose}) {
  return <Dialog open aria-label="Delete note permanently" size="medium" onClose={onClose} dismissible={!busy} scrim="strong">
    <Confirmation title="Delete note permanently?" description={'“'+target.title+'” and its owned tasks, attachments and history will be permanently deleted. This cannot be undone.'}
      confirmLabel={busy?'Deleting…':'Delete permanently'} confirmDisabled={busy} defaultAction="cancel" onConfirm={onConfirm} onCancel={onClose}>
      {error&&<InlineMessage>{error}</InlineMessage>}
    </Confirmation>
  </Dialog>;
}
