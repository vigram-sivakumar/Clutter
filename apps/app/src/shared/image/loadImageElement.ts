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
    if (options.decode === false || typeof image.decode !== 'function') {
      settle(true);
      return;
    }
    decoding = true;
    // A successful load remains usable when the engine cannot decode via
    // the optional API (for example some animated images). Preserve the
    // existing cover preload policy; error/abort/timeout still wins.
    try {
      void image.decode().then(() => settle(true), () => settle(true));
    } catch {
      settle(true);
    }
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
