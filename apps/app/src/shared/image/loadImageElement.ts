/** Own one image request on an actual DOM element. No cache, persistence,
 * framework or surface geometry. The caller owns publication and identity;
 * abort/cancel retires callbacks, not necessarily the browser transfer. */
export interface ImageLoadOptions {
  readonly signal?: AbortSignal;
  /** Validation-only callers can accept a load event without decoding. */
  readonly decode?: boolean;
  /** Only a caller that can publish synchronously during src assignment
   * should enable this cached-image shortcut. */
  readonly checkComplete?: boolean;
  readonly timeoutMs?: number;
  readonly onReady: (image: HTMLImageElement) => void;
  readonly onFailure: () => void;
}

/** A successful load is usable even when the optional decode API rejects.
 * Return undefined when no decode is available, preserving synchronous
 * load-event semantics for callers that don't need an async boundary. */
export function decodeLoadedImage(image: HTMLImageElement): Promise<void> | undefined {
  if (typeof image.decode !== 'function') return undefined;
  try {
    return image.decode().then(() => {}, () => {});
  } catch {
    return undefined;
  }
}

export function loadImageElement(
  image: HTMLImageElement, url: string, options: ImageLoadOptions
): () => void {
  const { signal, timeoutMs, onReady, onFailure } = options;
  let active = true;
  let decoding = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cancel = () => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    image.onload = null;
    image.onerror = null;
    signal?.removeEventListener('abort', cancel);
  };
  const settle = (ready: boolean) => {
    if (!active) return;
    cancel();
    if (ready) onReady(image);
    else onFailure();
  };
  const loaded = () => {
    if (!active || decoding) return;
    decoding = true;
    const decoded = options.decode === false ? undefined : decodeLoadedImage(image);
    if (decoded) void decoded.then(() => settle(true));
    else settle(true);
  };
  if (signal?.aborted) return () => {};
  signal?.addEventListener('abort', cancel, { once: true });
  image.onload = loaded;
  image.onerror = () => settle(false);
  if (timeoutMs !== undefined) timer = setTimeout(() => settle(false), timeoutMs);
  image.src = url;
  if (options.checkComplete && image.complete && image.naturalWidth > 0) loaded();
  return cancel;
}
