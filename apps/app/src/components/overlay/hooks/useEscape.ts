import { useEffect, useRef } from 'react';

interface UseEscapeOptions {
  open: boolean;
  onClose: () => void;
  /** A centred overlay with a backdrop owns Escape over the background,
   * even if the browser has left focus in the underlying editor. */
  blocksBackgroundEscape: boolean;
}

interface OpenOverlay {
  blocksBackgroundEscape: () => boolean;
}

/** The existing overlay stack is the only Escape ownership authority.
 * A nested menu closes before its parent, including when focus has stayed
 * outside the overlay. */
const openOverlays: OpenOverlay[] = [];

/** Whether a dismissible overlay currently owns Escape. */
export function hasOpenOverlay(): boolean {
  return openOverlays.length > 0;
}

export function useEscape({ open, onClose, blocksBackgroundEscape }: UseEscapeOptions) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const blocksBackgroundEscapeRef = useRef(blocksBackgroundEscape);
  blocksBackgroundEscapeRef.current = blocksBackgroundEscape;

  useEffect(() => {
    if (!open) return;

    const entry: OpenOverlay = {
      blocksBackgroundEscape: () => blocksBackgroundEscapeRef.current,
    };
    openOverlays.push(entry);

    const ownsEscape = (event: KeyboardEvent) =>
      event.key === 'Escape' && openOverlays[openOverlays.length - 1] === entry;

    function captureBackgroundEscape(event: KeyboardEvent) {
      if (!ownsEscape(event) ||
          !openOverlays.some(overlay => overlay.blocksBackgroundEscape())) return;
      // Let controls inside the overlay keep their existing target-phase
      // handling. Anchored-only pickers also retain their input-driven
      // Escape behaviour; only a backdrop-bearing centred overlay
      // establishes this background keyboard boundary.
      if (event.target instanceof Element && event.target.closest('.overlay')) return;

      // The underlying editor must not see this key, including its
      // fallback keymaps when its semantic handler declines the event.
      // Consume before closing, even if onClose synchronously unmounts us.
      event.preventDefault();
      event.stopImmediatePropagation();
      onCloseRef.current();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (!ownsEscape(event)) return;
      onCloseRef.current();
    }

    document.addEventListener('keydown', captureBackgroundEscape, true);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', captureBackgroundEscape, true);
      document.removeEventListener('keydown', handleKeyDown);
      const index = openOverlays.indexOf(entry);
      if (index !== -1) openOverlays.splice(index, 1);
    };
  }, [open]);
}
