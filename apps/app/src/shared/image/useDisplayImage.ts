import { useCallback } from 'react';
import { unsplashInitialDisplayUrl, unsplashDisplayMaxWidth, unsplashDisplayUpgradeUrl } from '@core/integrations/unsplash/unsplashAttribution';
import { useProgressiveImage } from './useProgressiveImage';

/** Shared cover-fit display policy. Canonical identity, provider URL
 * eligibility and decoded quality remain with their existing owners.
 * Callers supply surface lifetime and whether an upgrade is allowed. */
export function useDisplayImage(source: string, { scope, size = 'regular', enabled = true }: {
  readonly scope: string;
  readonly size?: 'regular' | 'thumb';
  readonly enabled?: boolean;
}) {
  const initialSrc = unsplashInitialDisplayUrl(source, size);
  const progressive = size === 'regular' && initialSrc !== source;
  const selectUpgrade = useCallback((image: HTMLImageElement, current: string) => {
    const rect = image.getBoundingClientRect();
    return unsplashDisplayUpgradeUrl(source, current, {
      naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      width: rect.width, height: rect.height, pixelRatio: window.devicePixelRatio || 1,
    });
  }, [source]);
  return { ...useProgressiveImage({
    scope, initialSrc, enabled: progressive && enabled,
    qualitySource: progressive ? source : undefined, variantWidth: unsplashDisplayMaxWidth, selectUpgrade,
  }), progressive };
}
