import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { decodeLoadedImage } from './loadImageElement';
import { imageReadiness } from './imageReadiness.mjs';

type ImageStatus = 'loading' | 'loaded' | 'failed';

interface LoadedImage {
  readonly src: string;
  readonly key: number;
}

export interface ImagePresentation {
  readonly src: string;
  readonly status: ImageStatus;
  readonly onLoad: (image?: HTMLImageElement) => void;
  readonly onError: () => void;
  readonly imageKey?: number;
  readonly retentionScope?: string;
  readonly retainedImage?: LoadedImage;
  readonly retainedFallback?: string;
  readonly showSpinner?: boolean;
}

/** Explicit opt-in for a single identity owner. A changed reference means a
 * replacement, not a page change or an existing reference becoming missing. */
export interface ImageRetention {
  readonly scope: string;
  readonly reference?: string;
  readonly fallback?: string;
  /** Quality changes never present a blocking spinner. */
  readonly silent?: boolean;
  /** Managed identities may retire the previous source on replacement. */
  readonly retainOnFailure?: boolean;
}

interface LoadAttempt {
  readonly src: string;
  readonly generation: number;
  readonly imageKey: number;
  readonly status: ImageStatus;
  readonly retention?: ImageRetention;
  readonly retainedImage?: LoadedImage;
  readonly retainedFallback?: string;
}

function startAttempt(src: string, retention?: ImageRetention, previous?: LoadAttempt): LoadAttempt {
  const sameOwner = retention !== undefined && retention.scope === previous?.retention?.scope;
  const replacement = sameOwner && !!retention.reference &&
    retention.reference !== previous?.retention?.reference;
  const continuing = sameOwner && !!src && retention.reference === previous?.retention?.reference;
  const retain = (replacement || continuing) && (Boolean(src.trim()) || retention?.retainOnFailure !== false);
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
    status: src.trim() ? imageReadiness.has(src) ? 'loaded' : 'loading' : 'failed', retention, retainedImage, retainedFallback,
  };
}

/** The actual image element supplies load/error events. Layout-sensitive consumers
 * may opt into retaining the previous visible identity during replacement.
 * An occurrence's caller owns identity, geometry and fallback behaviour. */
export function useImagePresentation(src: string, retention?: ImageRetention, timeoutMs?: number): ImagePresentation {
  const [attempt, setAttempt] = useState(() => startAttempt(src, retention));
  const sameRequest = attempt.src === src &&
    attempt.retention?.scope === retention?.scope &&
    attempt.retention?.reference === retention?.reference &&
    attempt.retention?.fallback === retention?.fallback &&
    attempt.retention?.silent === retention?.silent &&
    attempt.retention?.retainOnFailure === retention?.retainOnFailure;
  const current = sameRequest ? attempt : startAttempt(src, retention, attempt);
  if (current !== attempt) setAttempt(current);
  const committed = useRef<LoadAttempt>();
  useLayoutEffect(() => {
    committed.current = current;
    return () => { if (committed.current === current) committed.current = undefined; };
  }, [current]);

  const replacing = !retention?.silent && current.status === 'loading' && !!(current.retainedImage || current.retainedFallback);
  const [spinnerAttempt, setSpinnerAttempt] = useState<LoadAttempt | null>(null);
  useEffect(() => {
    if (!replacing) return;
    const timer = setTimeout(() => setSpinnerAttempt(current), 300);
    return () => clearTimeout(timer);
  }, [current, replacing]);

  const settle = useCallback((status: ImageStatus) => {
    if (committed.current !== current) return;
    if (status === 'loaded') imageReadiness.set(src, true);
    else if (status === 'failed') imageReadiness.delete(src);
    setAttempt(previous => previous === current && previous.status !== status
      ? { ...previous, status,
          ...(status === 'loaded' || (status === 'failed' && previous.retention?.retainOnFailure === false)
            ? { retainedImage: undefined, retainedFallback: undefined } : {}) }
      : previous);
  }, [current, src]);
  // A blocking batch can opt into bounded settlement. Other callers retain
  // their existing load/error lifecycle; retired attempts cannot settle.
  useEffect(() => {
    if (timeoutMs === undefined || current.status !== 'loading') return;
    const timer = setTimeout(() => settle('failed'), timeoutMs);
    return () => clearTimeout(timer);
  }, [current, settle, timeoutMs]);
  return {
    src, status: current.status,
    onLoad: image => {
      const decoded = image ? decodeLoadedImage(image) : undefined;
      if (decoded) void decoded.then(() => settle('loaded'));
      else settle('loaded');
    },
    onError: () => settle('failed'),
    imageKey: current.imageKey, retentionScope: retention?.scope,
    retainedImage: current.retainedImage, retainedFallback: current.retainedFallback,
    showSpinner: replacing && spinnerAttempt === current,
  };
}

export function hasVisibleImage(state: ImagePresentation): boolean {
  return state.status === 'loaded' || !!state.retainedImage || !!state.retainedFallback;
}
