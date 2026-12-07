import { thumbnailClassName, thumbnailStyle, type ThumbnailAppearance } from './thumbnailPresentation';

export interface DomThumbnailOptions extends ThumbnailAppearance {
  readonly src: string;
  readonly fallback?: (frame: HTMLElement) => void;
  /** Existing emoji identity, preferred over the default glyph while unavailable. */
  readonly fallbackEmoji?: { readonly text: string; readonly className: string };
  readonly showFallbackWhileLoading?: boolean;
}

/** Synchronous DOM adapter for CodeMirror's own widget lifecycle. No React
 * root or separate stylesheet; the same frame owns geometry and painting. */
export function createAppThumbnail({ src, fallback, fallbackEmoji, showFallbackWhileLoading = false, ...appearance }: DomThumbnailOptions): HTMLSpanElement {
  const frame = document.createElement('span');
  frame.className = thumbnailClassName(appearance);
  for (const [key, value] of Object.entries(thumbnailStyle(appearance))) frame.style.setProperty(key, value);
  const renderFallback = () => {
    if (fallbackEmoji?.text) {
      const emoji = document.createElement('span');
      emoji.className = fallbackEmoji.className;
      emoji.textContent = fallbackEmoji.text;
      frame.append(emoji);
    } else {
      fallback?.(frame);
    }
  };
  const fail = () => {
    frame.dataset.thumbnailState = 'failed';
    frame.replaceChildren();
    renderFallback();
  };
  if (!src.trim()) {
    fail();
    return frame;
  }
  frame.dataset.thumbnailState = 'loading';
  if (showFallbackWhileLoading) renderFallback();
  const image = document.createElement('img');
  const loaded = () => {
    if (image.parentElement !== frame) return;
    frame.replaceChildren(image);
    frame.dataset.thumbnailState = 'loaded';
  };
  image.className = 'app-thumbnail__image';
  image.alt = '';
  image.draggable = false;
  image.addEventListener('load', () => {
    loaded();
  }, { once: true });
  image.addEventListener('error', () => {
    if (image.parentElement === frame) fail();
  }, { once: true });
  frame.append(image);
  image.src = src;
  if (image.complete && image.naturalWidth > 0) loaded();
  return frame;
}
