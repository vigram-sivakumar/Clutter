import React, {
  Fragment,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { trackInputModality } from '../../interaction/inputModality';
import { OverlayClosingContext, OverlayExitContext } from './OverlayExitContext';

/**
 * Lets an overlay that a caller renders only while it is needed play its exit:
 * `<OverlayPresence>{target && <EditDialog target={target} />}</OverlayPresence>`.
 * When the content goes away, its last version stays, closed, until the overlays in it have left. An overlay that closes
 * without motion goes at once. Content that returns during the exit starts fresh.
 */
export function OverlayPresence({ children }: { children?: ReactNode }) {
  const present = Boolean(children);
  const parentClosing = useContext(OverlayClosingContext);
  const parentHold = useContext(OverlayExitContext);
  const [state, setState] = useState<{
    phase: 'closed' | 'open' | 'closing';
    generation: number;
  }>({ phase: present ? 'open' : 'closed', generation: 0 });
  let current = state;
  if (present && state.phase !== 'open') {
    current = { phase: 'open', generation: state.generation + 1 };
  } else if (!present && state.phase === 'open') {
    current = { ...state, phase: 'closing' };
  }
  if (current !== state) setState(current);
  const closing = current.phase === 'closing';

  // Before the first overlay mounts, or its opening click would be read as keyboard use and get no entrance.
  useLayoutEffect(trackInputModality, []);

  const lastChildren = useRef(children);
  useLayoutEffect(() => {
    if (present) lastChildren.current = children;
  });

  const exits = useRef(0);
  const settle = useCallback(() => {
    if (exits.current > 0) return;
    setState((value) =>
      value.phase === 'closing' ? { ...value, phase: 'closed' } : value
    );
  }, []);
  const hold = useCallback(() => {
    const releaseParent = parentHold?.();
    exits.current += 1;
    return () => {
      exits.current -= 1;
      settle();
      releaseParent?.();
    };
  }, [parentHold, settle]);

  // The overlays inside have taken their holds by now (child effects run first); none means nothing is leaving.
  useLayoutEffect(() => {
    if (closing) settle();
  }, [closing, settle]);

  if (current.phase === 'closed') return null;
  return (
    <OverlayClosingContext.Provider value={parentClosing || closing}>
      <OverlayExitContext.Provider value={hold}>
        <Fragment key={current.generation}>
          {present ? children : lastChildren.current}
        </Fragment>
      </OverlayExitContext.Provider>
    </OverlayClosingContext.Provider>
  );
}
