import React from 'react';
import { Dialog } from '../../../components/dialog/Dialog';
import { NewFolderContent } from './NewFolderContent.jsx';

export function NewFolderDialog({ open, onClose, returnFocusRef, ...content }) {
  return (
    <Dialog aria-label={content.labels?.title ?? "New folder"} open={open} onClose={onClose} returnFocusRef={returnFocusRef} size="large" top={240} scrim="strong">
      <NewFolderContent onClose={onClose} {...content} />
    </Dialog>
  );
}
