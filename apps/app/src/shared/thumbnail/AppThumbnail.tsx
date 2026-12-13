import { type CSSProperties, type ReactNode } from 'react';
import { Spinner } from '@components/spinner/Spinner';
import { thumbnailClassName, thumbnailStyle, type ThumbnailAppearance } from './thumbnailPresentation';

import { useImagePresentation, type ImagePresentation } from '@shared/image/useImagePresentation';
export { useImagePresentation as useThumbnailLoadState, hasVisibleImage as hasVisibleThumbnail, type ImagePresentation as ThumbnailLoadState } from '@shared/image/useImagePresentation';

interface ThumbnailOptions extends ThumbnailAppearance {
  readonly fallback?: ReactNode;
  /** The Space avatar uses its initial while loading, not an empty slot. */
  readonly showFallbackWhileLoading?: boolean;
  readonly loading?: 'eager' | 'lazy';
}

export type AppThumbnailProps = ThumbnailOptions & (
  | { readonly src: string; readonly loadState?: never }
  | { readonly src?: never; readonly loadState: ImagePresentation }
);

function ThumbnailFrame({ loadState, fallback, showFallbackWhileLoading = false, loading = 'eager', ...appearance }: ThumbnailOptions & { loadState: ImagePresentation }) {
  const { src, status, onLoad, onError, imageKey, retainedImage, showSpinner } = loadState;
  const showFallback = !retainedImage && (status === 'failed' || (status === 'loading' && showFallbackWhileLoading));
  return (
    <span className={thumbnailClassName(appearance)} style={thumbnailStyle(appearance) as CSSProperties} data-thumbnail-state={status} data-thumbnail-replacing={showSpinner ? '' : undefined}>
      {showFallback && fallback}
      {retainedImage && (
        <img
          key={retainedImage.key}
          className="app-thumbnail__image"
          data-thumbnail-retained=""
          src={retainedImage.src}
          alt=""
          draggable={false}
        />
      )}
      {status !== 'failed' && (
        <img
          key={imageKey ?? src}
          className="app-thumbnail__image"
          data-thumbnail-pending={status === 'loading' ? '' : undefined}
          src={src}
          alt=""
          draggable={false}
          loading={loading}
          // Keep the pending image hidden even before styles are attached.
          style={status === 'loading' ? { visibility: 'hidden' } : undefined}
          onLoad={event => onLoad(event.currentTarget)}
          onError={onError}
        />
      )}
      {showSpinner && <Spinner label="Loading icon…" />}
    </span>
  );
}

function ThumbnailImage({ src, ...options }: ThumbnailOptions & { src: string }) {
  const loadState = useImagePresentation(src);
  return <ThumbnailFrame {...options} loadState={loadState} />;
}

/** A decorative image identity in an AppIcon-sized slot. The surrounding
 * row, link or avatar owns interaction. */
export function AppThumbnail(props: AppThumbnailProps) {
  if (props.loadState !== undefined) {
    const { loadState, ...options } = props;
    return <ThumbnailFrame key={loadState.retentionScope ?? loadState.src} {...options} loadState={loadState} />;
  }
  const { src, ...options } = props;
  return <ThumbnailImage key={src} {...options} src={src} />;
}
