import { useEffect, useRef, useState } from 'react';
import { useImagePresentation } from './useImagePresentation';
import { imageQualityRegistry, isHigherImageQuality } from './imageQualityRegistry';

interface Options {
  readonly scope: string;
  readonly initialSrc: string;
  readonly enabled: boolean;
  /** Exact canonical identity, opt-in only for eligible quality variants. */
  readonly qualitySource?: string;
  /** Provider-specific requested width; used to skip unnecessary intermediate tiers. */
  readonly variantWidth?: (url: string) => number | null;
  /** The source-specific caller decides whether more pixels are useful. */
  readonly selectUpgrade: (image: HTMLImageElement, currentUrl: string) => string | null;
}

/** Progressive quality is presentation only. One mounted visible element
 * supplies the dimensions; one pending candidate is admitted by the shared
 * presentation owner. Never downgrade a loaded image. */
interface QualityRequest {
  readonly scope: string;
  readonly initialSrc: string;
  readonly qualitySource?: string;
  readonly src: string;
  readonly failedPreferred?: string;
  readonly rejectedUpgrades?: readonly string[];
}

export function useProgressiveImage({ scope, initialSrc, enabled, qualitySource, variantWidth, selectUpgrade }: Options) {
  const start = (): QualityRequest => ({
    scope, initialSrc, qualitySource,
    src: qualitySource ? imageQualityRegistry.preferred(qualitySource, initialSrc) : initialSrc,
  });
  const [request, setRequest] = useState(start);
  const current = request.scope === scope && request.initialSrc === initialSrc && request.qualitySource === qualitySource
    ? request : start();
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
    if (presentation.status !== 'loaded' || !qualitySource) return;
    const image = visibleRef.current;
    if (image && image.src === current.src) {
      imageQualityRegistry.remember(qualitySource, current.src, image.naturalWidth);
    }
  }, [current, presentation.status, qualitySource]);

  useEffect(() => {
    if (!enabled || presentation.status !== 'loaded') return;
    const image = visibleRef.current;
    if (!image) return;
    let active = true;
    const consider = () => {
      if (!active) return;
      const proposed = selectUpgrade(image, current.src);
      if (!proposed) return;
      const preferred = qualitySource && variantWidth
        ? imageQualityRegistry.preferred(qualitySource, proposed, variantWidth(proposed) ?? Infinity)
        : proposed;
      const admissible = (url: string) => url !== current.src &&
        url !== current.failedPreferred && !current.rejectedUpgrades?.includes(url);
      const upgrade = [preferred, proposed].find(admissible);
      if (upgrade) {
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
  }, [current, presentation.status, enabled, qualitySource, variantWidth, selectUpgrade]);

  const onLoad = (image?: HTMLImageElement) => {
    const retained = presentation.retainedImage;
    if (retained && (!image || !visibleRef.current || !isHigherImageQuality(image, visibleRef.current))) {
      // A CDN may return fewer pixels than the requested tier. Restore the
      // already mounted node and retire only this URL for this occurrence.
      // Actual pixels also contradict any matching session quality hint.
      // The restored visible node supplies its own evidence on settlement.
      if (qualitySource && image && visibleRef.current) {
        imageQualityRegistry.forget(qualitySource, current.src);
      }
      setRequest(previous => previous === current
        ? { ...current, src: retained.src, rejectedUpgrades: [...(current.rejectedUpgrades ?? []), current.src] }
        : previous);
      return;
    }
    presentation.onLoad(image);
  };

  const onError = () => {
    if (qualitySource) imageQualityRegistry.forget(qualitySource, current.src);
    if (qualitySource && current.src !== initialSrc && !presentation.retainedImage &&
        !current.failedPreferred) {
      // A remembered URL is a hint, not proof that WebKit still has it.
      // Retry the normal initial candidate without exposing a failed frame.
      setRequest(previous => previous === current
        ? { ...current, src: initialSrc, failedPreferred: current.src } : previous);
      return;
    }
    presentation.onError();
  };

  return { presentation: { ...presentation, onLoad, onError }, visibleRef };
}
