import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react';

/** Mount-time focus is normally immediate. An opaque startup cover may defer
 * it until the existing modal interaction boundary releases the workspace. */
export const DeferMountFocusContext = createContext(false);

/** Retain only this mounted control's existing focus intent. No shared focus
 * registry, target selection or change to normal navigation. */
export function useDeferredMountFocus(): (focus: () => void) => void {
  const deferred = useContext(DeferMountFocusContext);
  const deferredRef = useRef(deferred);
  deferredRef.current = deferred;
  const pending = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    if (deferred) return;
    const focus = pending.current;
    pending.current = null;
    focus?.();
  }, [deferred]);

  return useCallback((focus: () => void) => {
    if (deferredRef.current) {
      pending.current = focus;
    } else {
      pending.current = null;
      focus();
    }
  }, []);
}
