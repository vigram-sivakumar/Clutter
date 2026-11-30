import type { PDFPageProxy } from 'pdfjs-dist';
import { loadedPdfRuntime, loadPdfRuntime } from './pdfWorker';

export interface RenderPdfPageOptions {
  readonly page: PDFPageProxy;
  readonly canvas: HTMLCanvasElement;
  /** Mount point for the `TextLayerBuilder`'s own `.textLayer` div (it owns/creates that div itself; this is a pure mount point, replaced via `replaceChildren`). */
  readonly textLayerContainer: HTMLElement;
  /** The `--scale-factor` CSS variable is set here — see this module's own comment on that step for why it must live on the container that hosts both the canvas and the text layer. */
  readonly containerEl: HTMLElement;
  readonly scale: number;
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
    if (!cancelled) console.error('Could not load PDF renderer', error);
  });
  return {
    cancel() {
      if (cancelled) return;
      cancelled = true;
      handle?.cancel();
    },
  };
}
