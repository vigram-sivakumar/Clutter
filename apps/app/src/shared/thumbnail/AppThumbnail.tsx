import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Spinner } from '@components/spinner/Spinner';
import { thumbnailClassName, thumbnailStyle, type ThumbnailAppearance } from './thumbnailPresentation';

type ThumbnailStatus = 'loading' | 'loaded' | 'failed';

interface LoadedImage {
  readonly src: string;
  readonly key: number;
}

export interface ThumbnailLoadState {
  readonly src: string;
  readonly status: ThumbnailStatus;
  readonly onLoad: () => void;
  readonly onError: () => void;
  readonly imageKey?: number;
  readonly retentionScope?: string;
  readonly retainedImage?: LoadedImage;
  readonly retainedFallback?: string;
  readonly showSpinner?: boolean;
}

/** Explicit opt-in for a single identity owner. A changed reference means a
 * replacement, not a page change or an existing reference becoming missing. */
interface ThumbnailRetention {
  readonly scope: string;
  readonly reference?: string;
  readonly fallback?: string;
}

interface LoadAttempt {
  readonly src: string;
  readonly generation: number;
  readonly imageKey: number;
  readonly status: ThumbnailStatus;
  readonly retention?: ThumbnailRetention;
  readonly retainedImage?: LoadedImage;
  readonly retainedFallback?: string;
}

function startAttempt(src: string, retention?: ThumbnailRetention, previous?: LoadAttempt): LoadAttempt {
  const sameOwner = retention !== undefined && retention.scope === previous?.retention?.scope;
  const replacement = sameOwner && !!retention.reference &&
    retention.reference !== previous?.retention?.reference;
  const continuing = sameOwner && !!src && retention.reference === previous?.retention?.reference;
  const retain = replacement || continuing;
  const retainedImage = retain && previous?.status === 'loaded'
    ? { src: previous.src, key: previous.imageKey }
    : retain ? previous?.retainedImage : undefined;
  const retainedFallback = retain && !retainedImage
    ? previous?.retainedFallback ?? (previous?.retention?.reference ? undefined : previous?.retention?.fallback)
    : undefined;
  // Returning to the image already on screen needs no new image or wait.
  if (retainedImage && src === retainedImage.src) {
    return { src, generation: (previous?.generation ?? -1) + 1, imageKey: retainedImage.key, status: 'loaded', retention };
  }
  return {
    src, generation: (previous?.generation ?? -1) + 1, imageKey: (previous?.generation ?? -1) + 1,
    status: src.trim() ? 'loading' : 'failed', retention, retainedImage, retainedFallback,
  };
}

/** The actual thumbnail owns load/error events. Layout-sensitive consumers
 * may opt into retaining the previous visible identity during replacement.
 * Ordinary thumbnails keep their existing loading and fallback behaviour. */
export function useThumbnailLoadState(src: string, retention?: ThumbnailRetention): ThumbnailLoadState {
  const [attempt, setAttempt] = useState(() => startAttempt(src, retention));
  const sameRequest = attempt.src === src &&
    attempt.retention?.scope === retention?.scope &&
    attempt.retention?.reference === retention?.reference &&
    attempt.retention?.fallback === retention?.fallback;
  const current = sameRequest ? attempt : startAttempt(src, retention, attempt);
  if (current !== attempt) setAttempt(current);

  const replacing = current.status === 'loading' && !!(current.retainedImage || current.retainedFallback);
  const [spinnerAttempt, setSpinnerAttempt] = useState<LoadAttempt | null>(null);
  useEffect(() => {
    if (!replacing) return;
    const timer = setTimeout(() => setSpinnerAttempt(current), 300);
    return () => clearTimeout(timer);
  }, [current, replacing]);

  const settle = (status: ThumbnailStatus) => {
    setAttempt(previous => previous === current && previous.status !== status
      ? { ...previous, status,
          ...(status === 'loaded' ? { retainedImage: undefined, retainedFallback: undefined } : {}) }
      : previous);
  };
  return {
    src, status: current.status, onLoad: () => settle('loaded'), onError: () => settle('failed'),
    imageKey: current.imageKey, retentionScope: retention?.scope,
    retainedImage: current.retainedImage, retainedFallback: current.retainedFallback,
    showSpinner: replacing && spinnerAttempt === current,
  };
}

export function hasVisibleThumbnail(state: ThumbnailLoadState): boolean {
  return state.status === 'loaded' || !!state.retainedImage || !!state.retainedFallback;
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
          onLoad={onLoad}
          onError={onError}
        />
      )}
      {showSpinner && <Spinner label="Loading icon…" />}
    </span>
  );
}

function ThumbnailImage({ src, ...options }: ThumbnailOptions & { src: string }) {
  const loadState = useThumbnailLoadState(src);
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
