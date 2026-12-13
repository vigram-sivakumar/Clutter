import { useEffect, useRef, useState } from 'react';
import { useImagePresentation } from './useImagePresentation';

interface Options {
  readonly scope: string;
  readonly initialSrc: string;
  readonly enabled: boolean;
  /** The source-specific caller decides whether more pixels are useful. */
  readonly selectUpgrade: (image: HTMLImageElement, currentUrl: string) => string | null;
}

/** Progressive quality is presentation only. One mounted visible element
 * supplies the dimensions; one pending candidate is admitted by the shared
 * presentation owner. Never downgrade a loaded image. */
export function useProgressiveImage({ scope, initialSrc, enabled, selectUpgrade }: Options) {
  const [request, setRequest] = useState(() => ({ scope, initialSrc, src: initialSrc }));
  const current = request.scope === scope && request.initialSrc === initialSrc
    ? request : { scope, initialSrc, src: initialSrc };
  if (current !== request) setRequest(current);
  const presentation = useImagePresentation(current.src, { scope, reference: scope, silent: true });
  const visibleRef = useRef<HTMLImageElement>(null);

  // A hidden or actively repositioned surface should not have its visible
  // image node replaced mid-gesture. Return to the already loaded candidate
  // without a new request; a later resize may reconsider the upgrade.
  if (!enabled && presentation.status === 'loading' && presentation.retainedImage) {
    setRequest({ ...current, src: presentation.retainedImage.src });
  }

  useEffect(() => {
    if (!enabled || presentation.status !== 'loaded') return;
    const image = visibleRef.current;
    if (!image) return;
    let active = true;
    const consider = () => {
      if (!active) return;
      const upgrade = selectUpgrade(image, current.src);
      if (upgrade && upgrade !== current.src) {
        setRequest(previous => previous === current ? { ...current, src: upgrade } : previous);
      }
    };
    consider();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(consider);
    observer?.observe(image);
    window.addEventListener('resize', consider);
    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener('resize', consider);
    };
  }, [current, presentation.status, enabled, selectUpgrade]);

  return { presentation, visibleRef };
}
