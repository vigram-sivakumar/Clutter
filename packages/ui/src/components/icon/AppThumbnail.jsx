import React from 'react';
import { Spinner } from '../spinner/Spinner';
import { thumbnailClassName, thumbnailStyle } from './thumbnailPresentation';
import { useImagePresentation } from '../image-picker/useImagePresentation';
export {
  useImagePresentation as useThumbnailLoadState,
  hasVisibleImage as hasVisibleThumbnail,
} from '../image-picker/useImagePresentation';
function ThumbnailFrame({
  loadState,
  fallback,
  showFallbackWhileLoading = false,
  loading = 'eager',
  referrerPolicy = 'no-referrer',
  ...appearance
}) {
  const { src, status, onLoad, onError, imageKey, retainedImage, showSpinner } =
    loadState;
  const showFallback =
    !retainedImage &&
    (status === 'failed' || (status === 'loading' && showFallbackWhileLoading));
  return (
    <span
      className={thumbnailClassName(appearance)}
      style={thumbnailStyle(appearance)}
      data-thumbnail-state={status}
      data-thumbnail-replacing={showSpinner ? '' : undefined}
    >
      {showFallback && fallback}
      {retainedImage && (
        <img
          key={retainedImage.key}
          className="app-thumbnail__image"
          data-thumbnail-retained=""
          src={retainedImage.src}
          alt=""
          draggable={false}
          referrerPolicy={referrerPolicy}
        />
      )}
      {src && status !== 'failed' && (
        <img
          key={imageKey ?? src}
          className="app-thumbnail__image"
          data-thumbnail-pending={status === 'loading' ? '' : undefined}
          src={src}
          alt=""
          draggable={false}
          loading={loading}
          referrerPolicy={referrerPolicy}
          // Keep the pending image hidden even before styles are attached.
          style={status === 'loading' ? { visibility: 'hidden' } : undefined}
          onLoad={(event) => onLoad(event.currentTarget)}
          onError={onError}
        />
      )}
      {showSpinner && <Spinner label="Loading icon…" />}
    </span>
  );
}
function ThumbnailImage({ src = '', pending = false, ...options }) {
  const loadState = useImagePresentation(src);
  return <ThumbnailFrame {...options} loadState={pending ? { ...loadState, status: 'loading' } : loadState} />;
}
/** A decorative image identity in an AppIcon-sized slot. The surrounding
 * row, link or avatar owns interaction. */
export function AppThumbnail(props) {
  if (props.loadState !== undefined) {
    const { loadState, ...options } = props;
    return (
      <ThumbnailFrame
        key={loadState.retentionScope ?? loadState.src}
        {...options}
        loadState={loadState}
      />
    );
  }
  const { src, ...options } = props;
  return <ThumbnailImage key={src} {...options} src={src} />;
}
