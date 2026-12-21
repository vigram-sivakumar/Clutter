import React, { useState } from 'react';
import { Dialog } from '../../components/dialog/Dialog';
import { NewFolderContent } from '../sidebar/notes/NewFolderContent.jsx';

const labels = { title: 'Edit note', nameLabel: 'Note title', namePlaceholder: 'New note', submitLabel: 'Save', failureMessage: 'Could not update the note.' };
const validTitle = () => true;

/** Compose the existing folder details form; persistence stays with the caller. */
export function NoteEditDialog({ target, readIcon, onSubmit, onClose, onDraftChange }) {
  const [busy, setBusy] = useState(false);
  return <Dialog open aria-label="Edit note" returnFocusRef={target.returnFocusRef} onClose={onClose}
    dismissible={!busy} size="large" top={240} scrim="strong">
    <NewFolderContent initialName={target.page.title} initialDescription={target.metadata.description ?? ''}
      initialIcon={target.metadata.icon} folderId={target.page.pageId} readIcon={readIcon}
      labels={labels} allowEmptyName canCreate={validTitle} withCancel onBusyChange={setBusy}
      onSubmit={onSubmit} onClose={onClose} onDraftChange={onDraftChange} />
  </Dialog>;
}
