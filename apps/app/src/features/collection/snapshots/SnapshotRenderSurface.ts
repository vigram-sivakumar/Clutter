import { EditorView } from '@codemirror/view';
import { forceParsing } from '@codemirror/language';
import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '@features/markdown/editor/codemirror/buildEditorExtensions';
import { createEditorView } from '@features/markdown/editor/codemirror/createEditorView';
import '@features/markdown/editor/editorSurfaceStyles';
import '../components/collectionTokens.css';
import { SNAPSHOT_GEOMETRY } from './snapshotGeometry';

/** The actual editor's semantic inputs, supplied by the future Space adapter.
 * No lookup, source mutation, or action callbacks belong to this surface.
 */
export type SnapshotResolvers = Pick<BuildEditorExtensionsOptions,
  'resolveWikiLink' | 'resolveEmbedImage' | 'resolveEmbedPdf' |
  'resolvePageEmbed' | 'resolveImageSrc' | 'resolveTag' | 'resolveDate'>;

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
    this.host.style.backgroundColor = 'var(--collection-card-surface)';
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
  prepareLayout(): boolean {
    if (!this.view) return false;
    for (const dom of this.host.querySelectorAll<HTMLElement>('.cm-editor')) {
      if (dom.closest('[hidden]')) continue;
      const view = EditorView.findFromDOM(dom);
      if (!view || !forceParsing(view, view.state.doc.length, 100)) return false;
      view.requestMeasure();
      view.elementAtHeight(0);
    }
    return true;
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
