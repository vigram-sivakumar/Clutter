import {
  createContext,
  useContext,
  useLayoutEffect,
  type MutableRefObject,
} from 'react';

// A single optional back action within the nearest actual Overlay's
// lifetime. The existing dispatcher decides when it may run; no listeners
// or additional layer registry. A child Overlay provides its own slot.
export const OverlayBackContext = createContext<MutableRefObject<
  (() => void) | undefined
> | null>(null);

export function useOverlayBackAction(back?: () => void): void {
  const slot = useContext(OverlayBackContext);
  useLayoutEffect(() => {
    if (!slot || !back) return;
    slot.current = back;
    return () => {
      if (slot.current === back) slot.current = undefined;
    };
  }, [slot, back]);
}
