import { useState, type CSSProperties, type ReactNode } from 'react';
import { thumbnailClassName, thumbnailStyle, type ThumbnailAppearance } from './thumbnailPresentation';

export interface AppThumbnailProps extends ThumbnailAppearance {
  readonly src: string;
  readonly fallback?: ReactNode;
  /** The Space avatar uses its initial while loading, not an empty slot. */
  readonly showFallbackWhileLoading?: boolean;
  readonly loading?: 'eager' | 'lazy';
}

function ThumbnailImage({ src, fallback, showFallbackWhileLoading = false, loading = 'eager', ...appearance }: AppThumbnailProps) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>(src.trim() ? 'loading' : 'failed');
  return (
    <span className={thumbnailClassName(appearance)} style={thumbnailStyle(appearance) as CSSProperties} data-thumbnail-state={status}>
      {(status === 'failed' || (status === 'loading' && showFallbackWhileLoading)) && fallback}
      {status !== 'failed' && (
        <img
          className="app-thumbnail__image"
          src={src}
          alt=""
          draggable={false}
          loading={loading}
          // Keep the loading image hidden even before styles are attached (including CSS-free test hosts).
          style={status === 'loading' ? { visibility: 'hidden' } : undefined}
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('failed')}
        />
      )}
    </span>
  );
}

/** A decorative image identity in an AppIcon-sized slot. URL changes get a
 * new load attempt; the surrounding row, link or avatar owns interaction. */
export function AppThumbnail(props: AppThumbnailProps) {
  return <ThumbnailImage key={props.src} {...props} />;
}
