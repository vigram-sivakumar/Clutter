/**
 * A bounded, webview-session hint for explicitly eligible progressive
 * image sources. Only successful, admitted image loads supply evidence.
 * Exact canonical URLs keep crop, attribution and requested-width limits
 * independent. No bytes, DOM nodes, persistence, requests or subscriptions.
 * WebKit remains the owner of its actual resource cache.
 */
export function createImageQualityRegistry(limit = 256) {
  const entries = new Map<string, { src: string; width: number }>();
  return {
    preferred(source: string, initialSrc: string, minimumWidth = 0): string {
      const entry = entries.get(source);
      return entry && entry.width >= minimumWidth ? entry.src : initialSrc;
    },
    remember(source: string, src: string, width: number): void {
      if (!source || !src || !Number.isFinite(width) || width <= 0) return;
      const previous = entries.get(source);
      // A smaller or equal response cannot evict the sharper evidence.
      if (previous && previous.width >= width) return;
      entries.delete(source);
      entries.set(source, { src, width });
      while (entries.size > limit && entries.size > 0) {
        entries.delete(entries.keys().next().value!);
      }
    },
    forget(source: string, src: string): void {
      // Failure or contradicted actual-pixel evidence may retire only its matching hint.
      if (entries.get(source)?.src === src) entries.delete(source);
    },
  };
}

export const imageQualityRegistry = createImageQualityRegistry();

/** Display variants preserve the source's aspect ratio. Admit only a real
 * increase in intrinsic width, never merely a larger requested URL. */
export function isHigherImageQuality(
  candidate: Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>,
  visible: Pick<HTMLImageElement, 'naturalWidth'>,
): boolean {
  return candidate.naturalWidth > visible.naturalWidth && candidate.naturalHeight > 0;
}
