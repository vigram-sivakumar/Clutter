import { useState, type CSSProperties, type ReactNode } from 'react';
import { thumbnailClassName, thumbnailStyle, type ThumbnailAppearance } from './thumbnailPresentation';

type ThumbnailStatus = 'loading' | 'loaded' | 'failed';

export interface ThumbnailLoadState {
  readonly src: string;
  readonly status: ThumbnailStatus;
  readonly onLoad: () => void;
  readonly onError: () => void;
}

interface LoadAttempt {
  readonly src: string;
  readonly generation: object;
  readonly status: ThumbnailStatus;
}

function startAttempt(src: string): LoadAttempt {
  return { src, generation: {}, status: src.trim() ? 'loading' : 'failed' };
}

/** The actual thumbnail owns the load/error events. A layout that depends on
 * readiness (e.g. the page header and its cover overlap) may own this same
 * state instead of probing the source with a second image. */
export function useThumbnailLoadState(src: string): ThumbnailLoadState {
  const [attempt, setAttempt] = useState(() => startAttempt(src));
  // Reset before committing a changed source, not after a frame showing the
  // previous image's readiness. A generation also rejects obsolete events.
  const current = attempt.src === src ? attempt : startAttempt(src);
  if (current !== attempt) setAttempt(current);

  const settle = (status: ThumbnailStatus) => {
    setAttempt(previous => previous.generation === current.generation && previous.status !== status
      ? { ...previous, status }
      : previous);
  };
  return { src, status: current.status, onLoad: () => settle('loaded'), onError: () => settle('failed') };
}

interface ThumbnailOptions extends ThumbnailAppearance {
  readonly fallback?: ReactNode;
  /** The Space avatar uses its initial while loading, not an empty slot. */
  readonly showFallbackWhileLoading?: boolean;
  readonly loading?: 'eager' | 'lazy';
}

export type AppThumbnailProps = ThumbnailOptions & (
  | { readonly src: string; readonly loadState?: never }
  | { readonly src?: never; readonly loadState: ThumbnailLoadState }
);

function ThumbnailFrame({ loadState, fallback, showFallbackWhileLoading = false, loading = 'eager', ...appearance }: ThumbnailOptions & { loadState: ThumbnailLoadState }) {
  const { src, status, onLoad, onError } = loadState;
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
          onLoad={onLoad}
          onError={onError}
        />
      )}
    </span>
  );
}

function ThumbnailImage({ src, ...options }: ThumbnailOptions & { src: string }) {
  const loadState = useThumbnailLoadState(src);
  return <ThumbnailFrame {...options} loadState={loadState} />;
}

/** A decorative image identity in an AppIcon-sized slot. URL changes get a
 * new load attempt; the surrounding row, link or avatar owns interaction. */
export function AppThumbnail(props: AppThumbnailProps) {
  if (props.loadState !== undefined) {
    const { loadState, ...options } = props;
    return <ThumbnailFrame key={loadState.src} {...options} loadState={loadState} />;
  }
  const { src, ...options } = props;
  return <ThumbnailImage key={src} {...options} src={src} />;
}
