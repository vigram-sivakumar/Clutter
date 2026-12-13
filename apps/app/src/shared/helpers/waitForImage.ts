import { loadImageElement } from '../image/loadImageElement';

/** How long a picture may take before it is treated as not loading. */
const IMAGE_LOAD_TIMEOUT_MS = 20_000;

/** Cover application waits for a usable picture. The shared loader owns the
 * request, decode, timeout and listener retirement; this adapter only maps
 * its result to the existing boolean contract. Never rejects. */
export function waitForImage(url: string, timeoutMs: number = IMAGE_LOAD_TIMEOUT_MS): Promise<boolean> {
  if (typeof Image === 'undefined') return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    loadImageElement(new Image(), url, {
      timeoutMs,
      onReady: () => resolve(true),
      onFailure: () => resolve(false),
    });
  });
}
