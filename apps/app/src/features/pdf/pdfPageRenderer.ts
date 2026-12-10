import { loadedPdfRuntime, loadPdfRuntime } from './pdfWorker';
import { reportPdfPageFailure, type RenderPdfPageOptions, type RenderPdfPageHandle } from './pdfPageRenderContract';

export type { PdfPageRenderFailure, RenderPdfPageOptions, RenderPdfPageHandle } from './pdfPageRenderContract';
export { reportPdfPageFailure } from './pdfPageRenderContract';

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

/** The surface owner calls this only after cancelling its render and
 * retiring the canvas. Do not clear a still-visible preview during a drag
 * or while its replacement page is being acquired. CSS size is untouched. */
export function releasePdfCanvas(canvas: HTMLCanvasElement): void {
  delete canvas.dataset.pdfPainted;
  canvas.width = 0;
  canvas.height = 0;
}
