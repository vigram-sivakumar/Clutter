import { createContext } from 'react';

/** True inside a closing overlay or presence: every overlay within closes with it. */
export const OverlayClosingContext = createContext(false);

/** Keeps the surrounding OverlayPresence mounted while an exit plays. Returns the release. */
export const OverlayExitContext = createContext<(() => () => void) | null>(null);
