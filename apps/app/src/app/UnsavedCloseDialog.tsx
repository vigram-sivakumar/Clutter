import { Confirmation } from '../components/confirmation/Confirmation';
import { Dialog } from '../components/dialog/Dialog';
import { unsavedCloseCopy, type UnsavedAction } from './unsavedCloseCopy';
import type { UnsavedCloseChoice } from './windowCloseHandler';

interface UnsavedCloseDialogProps {
  /** How many notes still have unsaved changes, or null when no action is waiting on the user. */
  readonly unsavedCount: number | null;
  /** What the user was doing, which words the question: closing Clutter, or switching to another space. */
  readonly action?: UnsavedAction;
  readonly onAnswer: (choice: UnsavedCloseChoice) => void;
}

/**
 * The question asked when Clutter is closed, restarted for an update, or leaves a Space while notes still have unsaved
 * changes. Dismissing it any way other than the destructive button is "cancel": the user goes back to their notes and
 * nothing has been discarded.
 */
export function UnsavedCloseDialog({
  unsavedCount,
  action = 'close',
  onAnswer,
}: UnsavedCloseDialogProps) {
  const copy =
    unsavedCount === null
      ? null
      : unsavedCloseCopy(unsavedCount, action);

  return (
    <Dialog aria-label={copy?.title}
      open={copy !== null}
      onClose={() => onAnswer('cancel')}
      size="medium"
    >
      {copy && (
        <Confirmation
          title={copy.title}
          description={copy.description}
          confirmLabel={copy.confirmLabel}
          cancelLabel={copy.cancelLabel}
          defaultAction="cancel"
          onConfirm={() => onAnswer('close')}
          onCancel={() => onAnswer('cancel')}
        />
      )}
    </Dialog>
  );
}
