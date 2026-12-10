import type { PDFPageProxy } from 'pdfjs-dist';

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
