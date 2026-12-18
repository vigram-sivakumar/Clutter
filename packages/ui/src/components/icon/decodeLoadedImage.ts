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
