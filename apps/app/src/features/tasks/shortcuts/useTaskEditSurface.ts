import { useState, type RefObject } from 'react';
import type { SourcedTask } from '@core/application/page/EffectivePageState';
import { captureActiveOverlayReturnTarget, hasOpenOverlay } from '@components/overlay/hooks/useEscape';
import { isFocusAvailable } from '@shared/interaction/focusAvailability';
import { getLastInputModality } from '@shared/interaction/inputModality';

interface EditingTask {
  readonly task: SourcedTask;
  readonly returnFocusRef?: RefObject<HTMLElement>;
}

/** The same request-time return contract for the two hosts of Edit task.
 * The menu may unmount before the modal mounts; preserve its real opener,
 * not its transient menu container. Direct keyboard activation retains the
 * active control. Pointer and unrelated overlay paths keep modal defaults. */
export function useTaskEditSurface() {
  const [editing, setEditing] = useState<EditingTask | undefined>(undefined);
  function open(task: SourcedTask) {
    const active = document.activeElement;
    const direct = !hasOpenOverlay() && getLastInputModality() === 'keyboard' &&
      active instanceof HTMLElement && active !== document.body && active !== document.documentElement &&
      isFocusAvailable(active) ? active : null;
    const target = captureActiveOverlayReturnTarget() ?? direct;
    setEditing({ task, returnFocusRef: target ? { current: target } : undefined });
  }
  return { editing, open, close: () => setEditing(undefined) };
}
