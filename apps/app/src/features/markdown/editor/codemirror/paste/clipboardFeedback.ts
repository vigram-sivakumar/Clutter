import { traceClipboard } from '@shared/clipboard/clipboardDiagnostics';
import type { ClipboardRejection } from '@shared/clipboard/clipboardLimits';

export interface ClipboardFeedback {
  /** Selection cannot safely accept this operation. */
  readonly onSelectionBlocked?: () => void;
  /** Explicit admission failure. */
  readonly onRejected?: (reason: ClipboardRejection) => void;
}

export function reportClipboardRejection(feedback: ClipboardFeedback | undefined, reason: ClipboardRejection): void {
  traceClipboard('clipboard.reject', () => ({ reason }));
  if (feedback?.onRejected) feedback.onRejected(reason);
  else feedback?.onSelectionBlocked?.();
}
