import { EditorView } from '@codemirror/view';
import { forceParsing } from '@codemirror/language';
import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '@features/markdown/editor/codemirror/buildEditorExtensions';
import { createEditorView } from '@features/markdown/editor/codemirror/createEditorView';
import '@features/markdown/editor/editorSurfaceStyles';
import { SNAPSHOT_GEOMETRY } from './snapshotGeometry';

/** The actual editor's semantic inputs, supplied by the future Space adapter.
 * No lookup, source mutation, or action callbacks belong to this surface.
 */
export type SnapshotResolvers = Pick<BuildEditorExtensionsOptions,
  'resolveWikiLink' | 'resolveEmbedImage' | 'resolveEmbedPdf' |
  'resolvePageEmbed' | 'resolveImageSrc' | 'resolveTag' | 'resolveDate'>;

/** Existing editor widget states are the readiness authority. A resolved
 * media load failure is not a successful image of the shared invalid card;
 * known unresolved references and invalid note embeds remain settled. */
export type SnapshotMediaState =
  | { status: 'ready' }
  | { status: 'pending'; reason: 'image-probe' | 'image-decode' | 'pdf-document' | 'pdf-paint' | 'thumbnail' | 'other-image' }
  | { status: 'failed'; reason: 'image-failed' | 'pdf-failed' };

export function inspectSnapshotMedia(parent: HTMLElement): SnapshotMediaState {
  let pending: Extract<SnapshotMediaState, { status: 'pending' }>['reason'] | undefined;
  for (const media of parent.querySelectorAll<HTMLElement>(
    '.cm-image-container, .cm-pdf-embed, .cm-invalid-embed[data-image-source-revealed], .cm-invalid-embed[data-source-revealed]',
  )) {
    if (media.closest('[hidden]')) continue;
    if (media.classList.contains('cm-invalid-embed')) {
      if (media.dataset.imageReference !== 'true') return {
        status: 'failed', reason: media.hasAttribute('data-image-source-revealed') ? 'image-failed' : 'pdf-failed',
      };
    } else if (media.classList.contains('cm-image-container')) {
      const image = media.querySelector<HTMLImageElement>('img.tok-image');
      if (image?.complete && !image.naturalWidth) return { status: 'failed', reason: 'image-failed' };
      if (!image) pending ??= 'image-probe';
      else if (!image.complete) pending ??= 'image-decode';
    } else {
      if (media.dataset.pdfPageFailed === 'true') return { status: 'failed', reason: 'pdf-failed' };
      const canvas = media.querySelector('canvas');
      if (media.dataset.pdfPagePending === 'true' || !canvas) pending ??= 'pdf-document';
      else if (canvas.dataset.pdfPainted !== 'true') pending ??= 'pdf-paint';
    }
  }
  for (const image of parent.querySelectorAll('img')) {
    if (image.closest('[hidden]')) continue;
    // CodeMirror inserts source-less image elements beside uneditable
    // inline widgets as cursor anchors, not as visual media. They have no
    // image resource to decode and naturalWidth is permanently zero.
    // Keep the exception limited to that exact internal DOM identity.
    if (image.matches('.cm-widgetBuffer[aria-hidden="true"]:not([src]):not([srcset])') &&
        image.closest('.cm-content')) continue;
    // A WikiLink thumbnail may intentionally become its normal icon on
    // error; wait for that DOM transition instead of capturing a glyph.
    const thumbnail = image.classList.contains('app-thumbnail__image');
    if (!image.complete || !image.naturalWidth ||
        (thumbnail && image.closest('.app-thumbnail')?.getAttribute('data-thumbnail-state') === 'loading')) {
      pending ??= thumbnail ? 'thumbnail' : 'other-image';
    }
  }
  return pending ? { status: 'pending', reason: pending } : { status: 'ready' };
}

export function snapshotMediaReadiness(parent: HTMLElement): SnapshotMediaState['status'] {
  return inspectSnapshotMedia(parent).status;
}

/** Conservative evidence for rejecting a uniform native raster. Inspect
 * actual visible editor text inside the capture, not the Markdown source:
 * empty-looking syntax, cropped content and solid media can be legitimate. */
export function snapshotExpectsForeground(parent: HTMLElement, capture: DOMRect): boolean {
  const host = parent.querySelector<HTMLElement>('.markdown__editor');
  if (!host) return false;
  const background = getComputedStyle(host).backgroundColor;
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let i = 0; i < 512; i++) {
    const node = walker.nextNode();
    if (!node) break;
    const element = node.parentElement;
    if (!node.textContent?.trim() || !element?.closest('.cm-content') ||
        element.closest('[hidden], svg, button, .cm-media-block, .pdf-viewer__page')) continue;
    const style = getComputedStyle(element);
    if (!style.color || style.color === background || style.color === 'transparent' ||
        style.color === 'rgba(0, 0, 0, 0)' || style.visibility !== 'visible') continue;
    const fill = style.getPropertyValue('-webkit-text-fill-color');
    if (fill === 'transparent' || fill === 'rgba(0, 0, 0, 0)' || fill === background) continue;
    let visible = true;
    for (let ancestor: HTMLElement | null = element; ancestor && ancestor !== parent; ancestor = ancestor.parentElement) {
      const s = getComputedStyle(ancestor);
      if (s.display === 'none' || s.visibility !== 'visible' || Number(s.opacity || '1') === 0) {
        visible = false;
        break;
      }
    }
    if (!visible) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const bounds = range.getBoundingClientRect();
    if (bounds.width > 0 && bounds.height > 0 && bounds.left >= capture.left &&
        bounds.right <= capture.right && bounds.top >= capture.top && bounds.bottom <= capture.bottom) return true;
  }
  return false;
}

export interface SnapshotRenderInput {
  readonly pageId: string;
  readonly markdown: string;
  readonly resolvers: SnapshotResolvers;
}

/**
 * The sole reusable body host within the hidden renderer document. Each
 * capture mounts a fresh read-only editor; the previous view is destroyed
 * first. Native lifecycle, frozen resolver transport, appearance, font/media
 * readiness and capture deadlines are supplied by the renderer entry/bridge.
 * This class never creates, reveals or focuses a native window.
 */
export class SnapshotRenderSurface {
  private readonly host: HTMLElement;
  private view: EditorView | undefined;
  private disposed = false;

  constructor(parent: HTMLElement) {
    this.host = parent.ownerDocument.createElement('div');
    this.host.className = 'markdown__editor';
    this.host.setAttribute('inert', '');
    this.host.setAttribute('aria-hidden', 'true');
    // Owner-approved narrow preview layout; normal editor CSS and font
    // sizes remain shared. Native raster resolution is independent.
    this.host.style.width = `${SNAPSHOT_GEOMETRY.layoutWidth}px`;
    this.host.style.backgroundColor = 'var(--surface-raised)';
    parent.appendChild(this.host);
  }

  mount({ pageId, markdown, resolvers }: SnapshotRenderInput): void {
    if (this.disposed) throw new Error('Snapshot render surface is disposed');
    this.clear();
    const noop = () => undefined;
    this.view = createEditorView({
      doc: markdown,
      parent: this.host,
      readOnly: true,
      enableHistory: false,
      enableFolding: false,
      canEdit: () => false,
      extensions: buildEditorExtensions({
        readOnly: true,
        hostPageId: pageId,
        resolveWikiLink: resolvers.resolveWikiLink,
        resolveEmbedImage: resolvers.resolveEmbedImage,
        resolveEmbedPdf: resolvers.resolveEmbedPdf,
        resolvePageEmbed: resolvers.resolvePageEmbed,
        resolveImageSrc: resolvers.resolveImageSrc,
        resolveTag: resolvers.resolveTag,
        resolveDate: resolvers.resolveDate,
        onImageClick: noop,
        onOpenImageMenu: noop,
        onPdfEmbedClick: noop,
        onOpenPdfMenu: noop,
      }),
    });
  }

  /** Drive the existing parser/measurement for the root and mounted embeds.
   * A budget miss remains pending, never a successful partial raster. */
  prepareLayout(): 'ready' | 'layout-no-root' | 'layout-no-view' | 'layout-parse-budget' {
    if (!this.view) return 'layout-no-root';
    for (const dom of this.host.querySelectorAll<HTMLElement>('.cm-editor')) {
      if (dom.closest('[hidden]')) continue;
      const view = EditorView.findFromDOM(dom);
      if (!view) return 'layout-no-view';
      if (!forceParsing(view, view.state.doc.length, 100)) return 'layout-parse-budget';
      view.requestMeasure();
      view.elementAtHeight(0);
    }
    return 'ready';
  }

  /** A geometry read, not a readiness claim. The native probe established
   * that this public CM6 query flushes pending layout measurement even when
   * hidden frames do not run. The bridge must still wait for media/fonts
   * and verify stable, complete painted bounds before capturing.
   */
  measure(): DOMRect {
    const view = this.view;
    if (!view) throw new Error('No mounted snapshot body');
    view.requestMeasure();
    view.elementAtHeight(0);
    return this.host.getBoundingClientRect();
  }

  clear(): void {
    const view = this.view;
    this.view = undefined;
    try {
      view?.destroy();
    } finally {
      this.host.replaceChildren();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.clear();
    } finally {
      this.host.remove();
    }
  }
}
