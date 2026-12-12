import type { RefObject } from 'react';
import { Dialog } from '@components/dialog/Dialog';
import { NewFolderContent, type NewFolderContentProps } from './NewFolderContent';

interface NewFolderDialogProps
  extends Pick<
    NewFolderContentProps,
    'canCreate' | 'onSubmit' | 'labels' | 'initialName' | 'initialDescription' | 'initialIcon' | 'initialIconImage' | 'allowImageUpload' | 'withDescription' | 'withIcon' | 'withCancel'
  > {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly returnFocusRef?: RefObject<HTMLElement>;
}

/**
 * The shared name + description modal for all standalone New folder entry points, and, configured
 * with its own `labels`, "Create template". One modal, one layout; callers supply wording and prefilled values.
 */
export function NewFolderDialog({ open, onClose, returnFocusRef, ...content }: NewFolderDialogProps) {
  return (
    <Dialog aria-label={content.labels?.title ?? 'New folder'} open={open} onClose={onClose} returnFocusRef={returnFocusRef} size="large" top={240} scrim="strong">
      <NewFolderContent onClose={onClose} {...content} />
    </Dialog>
  );
}
