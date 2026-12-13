import { useCallback, type ReactNode } from 'react';
import { useProgressiveImage } from '@shared/image/useProgressiveImage';
import { unsplashInitialDisplayUrl, unsplashDisplayMaxWidth, unsplashDisplayUpgradeUrl } from '@core/integrations/unsplash/unsplashAttribution';
import './CollectionImage.css';

export interface CollectionImageProps {
  /** A loadable image URL (the caller resolves it). Absent, or failing to load, shows `fallback` instead. */
  readonly src?: string | null;
  /** Which part of the image to keep when it is cropped to fill: the vertical focal point, 0 (top) to 100 (bottom). Default 50 (centred). */
  readonly positionY?: number;
  /** Shown in place of the image when there is no `src` or it fails to load — an icon, for one. Absent, nothing is shown. */
  readonly fallback?: ReactNode;
  /** Default empty: the image is decorative. */
  readonly alt?: string;
  readonly className?: string;
  /** Fixed compact thumbnails need only the smallest provider variant. */
  readonly displaySize?: 'regular' | 'thumb';
}

/**
 * An image that fills whatever box it is in, cropped to cover it (framed by
 * `positionY`), with a fallback for when there is nothing to show or it
 * doesn't load. It knows nothing about what the image is — a note's cover, an
 * asset, anything.
 */
export function CollectionImage({
  src,
  positionY = 50,
  fallback,
  alt = '',
  className,
  displaySize = 'regular',
}: CollectionImageProps) {
  const source = src ?? '';
  const initialSrc = unsplashInitialDisplayUrl(source, displaySize);
  const progressive = displaySize === 'regular' && initialSrc !== source;
  const selectUpgrade = useCallback((image: HTMLImageElement, current: string) => {
    const rect = image.getBoundingClientRect();
    return unsplashDisplayUpgradeUrl(source, current, {
      naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      width: rect.width, height: rect.height, pixelRatio: window.devicePixelRatio || 1,
    });
  }, [source]);
  const { presentation, visibleRef } = useProgressiveImage({
    scope: JSON.stringify([source, displaySize]), initialSrc, enabled: progressive,
    qualitySource: progressive ? source : undefined, variantWidth: unsplashDisplayMaxWidth, selectUpgrade,
  });

  if (!source || (presentation.status === 'failed' && !presentation.retainedImage)) {
    return fallback ? (
      <span className={['collection-image__fallback', className].filter(Boolean).join(' ')}>{fallback}</span>
    ) : null;
  }

  const images = [
    ...(presentation.retainedImage ? [presentation.retainedImage] : []),
    ...(!presentation.retainedImage || presentation.status !== 'failed'
      ? [{ src: presentation.src, key: presentation.imageKey! }] : []),
  ];
  const nodes = images.map(image => {
    const current = image.key === presentation.imageKey;
    const pending = current && !!presentation.retainedImage;
    return (
      <img
        key={image.key}
        ref={pending ? undefined : visibleRef}
        className={['collection-image', !progressive && className].filter(Boolean).join(' ')}
        data-quality-pending={pending || undefined}
        src={image.src}
        alt={pending ? '' : alt}
        aria-hidden={pending || undefined}
        draggable={false}
        loading={pending ? 'eager' : 'lazy'}
        style={{ objectPosition: `50% ${positionY}%` }}
        onLoad={current ? event => presentation.onLoad(event.currentTarget) : undefined}
        onError={current ? presentation.onError : undefined}
      />
    );
  });

  // Only eligible URLs need a two-layer slot. Ordinary images retain
  // their original direct layout, lazy request, and fallback contract.
  return progressive ? (
    <span className={['collection-image__quality-frame', className].filter(Boolean).join(' ')}>
      {nodes}
    </span>
  ) : <>{nodes}</>;
}
