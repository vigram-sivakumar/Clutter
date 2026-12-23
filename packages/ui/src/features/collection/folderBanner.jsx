import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { folderDescriptor } from './collectionDescriptors.mjs';

/** The Trash banner of a folder page, in the shape `PageBanner` takes (the note equivalent is
 * `noteTrashBanner`). The wording comes from the folder descriptor; Restore runs through the caller's shared
 * folder.restore path. */
export function folderTrashBanner(folder, onRestore, disabled) {
  const banner = folder && folderDescriptor(folder).banner;
  return banner ? {
    variant: banner.variant, message: banner.message,
    actions: <Button size="small" variant="outline" disabled={disabled} onClick={onRestore}>Restore</Button>,
  } : undefined;
}
