import type { PDFPageProxy } from 'pdfjs-dist';
import { loadedPdfRuntime, loadPdfRuntime } from './pdfWorker';

export type PdfPageRenderFailure = 'canvas' | 'text';

export interface RenderPdfPageOptions {
  readonly page: PDFPageProxy;
  readonly canvas: HTMLCanvasElement;
  /** Mount point for the `TextLayerBuilder`'s own `.textLayer` div (it owns/creates that div itself; this is a pure mount point, replaced via `replaceChildren`). */
  readonly textLayerContainer: HTMLElement;
  /** The `--scale-factor` CSS variable is set here — see this module's own comment on that step for why it must live on the container that hosts both the canvas and the text layer. */
  readonly containerEl: HTMLElement;
  readonly scale: number;
  /** Report a live failure, never intentional cancellation. Text failure does not invalidate painted pixels. */
  readonly onFailure?: (stage: PdfPageRenderFailure, error: unknown) => void;
}

export interface RenderPdfPageHandle {
  /** Cancels any in-flight canvas render and text-layer render — safe to call unconditionally, including when nothing is in flight. */
  cancel(): void;
}

/** The document loader normally has already loaded the runtime. Keep a
 * cancellable cold path for callers supplied an already opened page. */
export function renderPdfPage(options: RenderPdfPageOptions): RenderPdfPageHandle {
  const runtime = loadedPdfRuntime();
  if (runtime) return runtime.renderPdfPage(options);

  let cancelled = false;
  let handle: RenderPdfPageHandle | undefined;
  void loadPdfRuntime().then((ready) => {
    if (!cancelled) handle = ready.renderPdfPage(options);
  }).catch((error) => {
    if (!cancelled) reportPdfPageFailure(options, 'canvas', error);
  });
  return {
    cancel() {
      if (cancelled) return;
      cancelled = true;
      handle?.cancel();
    },
  };
}

/** One error boundary for the warm renderer and cold module admission. */
export function reportPdfPageFailure(
  options: Pick<RenderPdfPageOptions, 'onFailure'>,
  stage: PdfPageRenderFailure,
  error: unknown
): void {
  try {
    if (options.onFailure) options.onFailure(stage, error);
    else console.error('Could not render PDF ' + stage, error);
  } catch (callbackError) {
    console.error('PDF render failure observer failed', callbackError);
  }
}

/** The surface owner calls this only after cancelling its render and
 * retiring the canvas. Do not clear a still-visible preview during a drag
 * or while its replacement page is being acquired. CSS size is untouched. */
export function releasePdfCanvas(canvas: HTMLCanvasElement): void {
  delete canvas.dataset.pdfPainted;
  canvas.width = 0;
  canvas.height = 0;
}
